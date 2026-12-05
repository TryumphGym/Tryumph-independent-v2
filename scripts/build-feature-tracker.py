#!/usr/bin/env python3
"""Generate the founder-facing requirement tracker from the agreed product spec."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1] / "docs/launch"
spec = root / "MASTER_PRODUCT_REQUIREMENTS.md"
evidence_file = root / "feature-evidence.json"
out = root / "FEATURE_COMPLETION_TRACKER.md"


def requirements():
    section = None
    group = None
    examples = False
    context = ""
    seen = set()
    for paragraph in re.split(r"\n\s*\n", spec.read_text()):
        lines = paragraph.splitlines()
        if not lines:
            continue
        header = re.fullmatch(r"## (\d+)\. (.+)", lines[0])
        if header:
            section, group = int(header[1]), header[2].title()
            examples = False
            context = ""
            continue
        if section not in {*range(3, 32), 33}:
            continue
        if lines[0].startswith("### "):
            context = lines[0][4:]
            examples = False
            continue
        if all(re.match(r"(?:- |\d+\. )", line) for line in lines):
            if examples:
                continue
            statements = [re.sub(r"^(?:- |\d+\. )", "", line) for line in lines]
        else:
            statement = " ".join(line.strip() for line in lines).strip()
            examples = bool(re.search(r"examples include|for example", statement, re.I))
            if statement.endswith(":"):
                context = statement[:-1]
                continue
            if examples or statement.startswith(("The following", "The current")):
                continue
            statements = [statement]
        for statement in statements:
            name = statement.strip().rstrip(".")
            identity = re.sub(r"\s+", " ", name.casefold())
            if identity in seen or not identity:
                continue
            seen.add(identity)
            key = f"F{section:02}-{sha256(identity.encode()).hexdigest()[:10]}"
            scope = context if all(re.match(r"(?:- |\d+\. )", line) for line in lines) else ""
            meaningful = scope and len(scope) > 18
            label = f"{scope} — {name}" if meaningful else name
            yield key, section, group, name, label


def readiness_colors(facts, section):
    if section == 33 or facts.get("release") == "Deferred":
        return ("GRAY",) * 3
    implementation = facts.get("implementation")
    if not implementation or implementation == "Unassessed":
        return ("UNASSESSED",) * 3
    building = {"Fully implemented": "GREEN", "Not started": "RED"}.get(implementation, "YELLOW")
    testing = ("RED" if facts.get("testing_blocked") else
               "GREEN" if facts.get("hosted") == "Hosted verified" else "YELLOW")
    production = ("RED" if facts.get("blocked") or building == "RED" else
                  "GREEN" if facts.get("release") == "Release-ready" else "YELLOW")
    return building, testing, production


def render():
    evidence = json.loads(evidence_file.read_text())
    inventory = list(requirements())
    keys = {name for _, _, _, name, _ in inventory}
    if missing := evidence.keys() - keys:
        raise ValueError(f"Evidence references unknown requirements: {sorted(missing)}")
    scoped = [(k, s, g, n) for k, s, g, n, _ in inventory if s != 33]
    count = len(scoped)
    totals = Counter(evidence.get(name, {}).get("implementation", "Unassessed") for _, _, _, name in scoped)
    implemented = totals["Fully implemented"]
    assessed = count - totals["Unassessed"]
    accepted = sum(evidence.get(name, {}).get("hosted") == "Hosted verified" for _, _, _, name in scoped)
    sample = (f"Among reviewed rows only, implementation is {implemented}/{assessed} ({implemented/assessed:.1%}) and hosted acceptance is {accepted}/{assessed} ({accepted/assessed:.1%}). This non-random review sample does not estimate the rest of the product." if assessed else "No requirements have been reviewed.")
    ready = sum(evidence.get(name, {}).get("release") == "Release-ready" for _, _, _, name in scoped)
    colors = [Counter() for _ in range(3)]
    for _, section, _, name in scoped:
        for counts, color in zip(colors, readiness_colors(evidence.get(name, {}), section)):
            counts[color] += 1
    summaries = [
        f"| {dimension} | " + " | ".join(str(counts[state]) for state in ("GREEN", "YELLOW", "RED", "UNASSESSED", "GRAY")) + " |"
        for dimension, counts in zip(("Implementation", "Testing", "Production"), colors)
    ]
    lines = [
        "# Founder feature completion tracker",
        "",
        f"**Reviewed rows: {assessed}/{count}. Documented implementation: {implemented}/{count} ({implemented/count:.1%}). Hosted acceptance: {accepted}/{count} ({accepted/count:.1%}). Release-ready: {ready}/{count}.**",
        "",
        sample,
        "",
        "| Dimension | GREEN | YELLOW | RED | UNASSESSED | GRAY |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        *summaries,
        "",
        "Implementation GREEN means the required product behavior is built. Testing GREEN requires relevant hosted acceptance. Production GREEN requires a release-ready record. YELLOW identifies work or evidence still open. RED identifies a confirmed gap or an explicit blocker for that dimension. UNASSESSED means the evidence review has not happened. GRAY identifies explicitly deferred work.",
        "",
        "These are conservative evidence counts. Unassessed rows remain in the denominator and are not counted as missing code. The unit is one unique requirement statement in product sections 3–31. Bullets are counted individually and standalone requirement paragraphs are counted as one. Illustrative example lists, setup/process sections and the deferred feature bank are excluded from both percentages. Requirements that touch the same product feature can have separate acceptance conditions.",
        "",
        "A row is fully implemented only after its applicable frontend and backend behavior is usable. Local tests and hosted checks have separate columns. Hosted verified requires the row’s actual user or provider acceptance, not an adjacent test. Release-ready also needs remaining launch gates and approval. Update the evidence file when a requirement advances and run `python3 scripts/build-feature-tracker.py`. Run with `--check` to verify that the report is current.",
        "",
        "Unassessed origin means the existing versus new distinction is still being reconciled with branch history. Unassessed does not mean not started. The initial evidence inventory is deliberately partial.",
        "",
        "[Master specification](MASTER_PRODUCT_REQUIREMENTS.md) · [QA rollout evidence](QA_INTEGRATED_CANDIDATE.md)",
        "",
    ]
    lines += [
        "## Progress by product area",
        "",
        "| Product area | Reviewed | Implemented | Hosted verified |",
        "| --- | ---: | ---: | ---: |",
    ]
    for section in range(3, 32):
        area = [(group, name) for _, number, group, name in scoped if number == section]
        if not area:
            continue
        states = [evidence.get(name, {}) for _, name in area]
        assigned = sum("implementation" in item for item in states)
        complete = sum(item.get("implementation") == "Fully implemented" for item in states)
        hosted = sum(item.get("hosted") == "Hosted verified" for item in states)
        lines.append(f"| {area[0][0]} | {assigned}/{len(area)} | {complete}/{len(area)} | {hosted}/{len(area)} |")
    lines.append("")
    previous = None
    for key, section, group, name, label in inventory:
        if section != previous:
            lines += [f"## {section}. {group}", "", "| ID | Feature / acceptance requirement | Build status | Test status | Production status | Origin | Implementation | Frontend | Backend | Local | Hosted QA | Production | Remaining work / dependencies |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
            previous = section
        facts = evidence.get(name, {})
        default = "Deferred" if section == 33 else "Unassessed"
        fields = [key, facts.get("label", label), *readiness_colors(facts, section)]
        fields += [facts.get(k, default) for k in ("origin", "implementation", "frontend", "backend", "local", "hosted")]
        fields.append(facts.get("release", "Deferred" if section == 33 else "Pending release"))
        fields += [facts.get("remaining", "Future feature bank" if section == 33 else "Audit existing path and capture requirement-level evidence.")]
        lines.append("| " + " | ".join(value.replace("|", r"\|") for value in fields) + " |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = render()
    if args.check:
        if not out.exists() or out.read_text() != report:
            raise SystemExit("Feature tracker evidence is out of sync")
    else:
        out.write_text(report)
