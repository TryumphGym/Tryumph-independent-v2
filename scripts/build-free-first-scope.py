#!/usr/bin/env python3
"""Classify the complete product inventory for the proposed free-first release."""
import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path
import runpy

tracker = runpy.run_path(str(Path(__file__).with_name("build-feature-tracker.py")))
root = tracker["root"]

MANDATORY = "Mandatory for free-first"
GATED = "Required for gated functionality"
LATER = "Post-launch enhancement"
EXTERNAL = "External dependency"

# Defaults apply only to the functional area. Exceptions below retain
# cross-cutting safety and privacy conditions even when a feature is closed.
DEFAULTS = {
    3: MANDATORY, 4: MANDATORY, 5: LATER, 6: GATED, 7: GATED, 8: LATER,
    9: MANDATORY, 10: LATER, 11: LATER, 12: MANDATORY, 13: MANDATORY,
    14: MANDATORY, 15: GATED, 16: GATED, 17: GATED, 18: GATED, 19: GATED,
    20: GATED, 21: MANDATORY, 22: LATER, 23: LATER, 24: GATED, 25: LATER,
    26: LATER, 27: GATED, 28: GATED, 29: MANDATORY, 30: MANDATORY, 31: MANDATORY,
}

# Shared policy and boundary checks still apply to the launch profile.
OVERRIDES = {
    MANDATORY: """
        F05-2e1962f781 F05-869c2914dc
        F06-b3e7a9db6d F06-a37e2e8f55 F06-4de518f354 F06-5b6d03c40d
        F07-52e860c400 F07-24760bd31b F08-689e8618d9
        F10-cf9d6919a9 F10-03a79166bc F10-09508af101 F10-ae757dfed6
        F10-a217151b90 F10-399e24f6b7
        F11-f15d5f052c F11-591bcba93f
        F19-19f8955974 F23-b7e0d34847 F24-4c9fe59ea6 F24-dfef7157f5
        F22-d4ee64847e F22-f9f1cb71cd F22-b6bb7687d9
        F22-821570940e F22-03743533c9 F22-35f087d446 F22-0d0dca4c79
        F22-8f0b5216ca F22-bdb180848b F22-724e356251 F22-32e67b26b3
        F26-64af34c9a6 F26-2b66ffd9f2 F26-d0ea5e7a70 F26-1318d37320
        F26-6e7e1c48c6 F26-4611b69883 F26-65bbef5e27 F26-8bb5b2a88f
        F26-1612081490 F26-36cc9aadac
        F27-130a6347f5 F28-47c7d3cd84
    """,
    GATED: """
        F03-771ba56356 F03-8f494059f4 F03-a3bb6678b9 F03-92ab835a34
        F03-eaef51829d F03-247594b6fd F03-661433d0b8
        F05-31ab3439b1 F10-cbfcb8199c
        F11-6600559e3f F11-4224da9493 F11-fdcad42dda F11-fa0e520c46
        F11-fe08e7e568 F11-2e4b9cc242 F11-9c8f4b5e33 F11-cc11ad44f7
        F11-aad75546d0 F11-df884281f1 F11-efeb105651
        F09-00360cfe6c F09-bc53e39cc9 F09-708d941639 F09-bf2af5f4c7
        F09-a57e423492 F09-28c8926777
        F12-b516373430 F12-db183a9150 F12-7afaaeef9b
        F13-e5351f7bbe F13-fdebae3038 F13-3b6664f981 F13-e180cf0d87
        F13-c322ccc59c F13-1773d8fa6e F13-5050625e7d F13-3687a2b5b0
        F14-895b7e4fb3
        F21-6ab217b2c6 F21-b5f91bbd47 F21-cdbbd9bb75 F21-d467d1689a
        F22-db745f5080 F22-5e0f6b003a F22-fe76341845 F22-92026d2711
        F22-be46a22b1f F22-a0d1a9e94f F22-3af2d4f443 F22-641e83e6f5
        F22-c06740c067
        F29-7d9ea45b64 F29-25bf6a1d98 F29-ba3fb62b3b F29-c87fb2122e
        F29-3dc5fe7843 F29-1997f09f85 F29-76d753cb7c F29-302acc0510
        F29-8157bcbad6
    """,
    LATER: """
        F03-035d61494d F04-dc7deb9f22 F04-2c6258ab1b
        F09-6a58008448 F09-6ee18b42fb
        F12-4b54ce28ee F12-894fd90d3c F12-ef10e48945
        F13-f83f0859fd F13-742c26efdb F13-6f2166d91f
        F14-3a52652f4f F14-6c98748675 F14-e200eb3ac4
        F21-fc4dde2d99 F31-f22e56dcbe
    """,
    EXTERNAL: """
        F06-7052ae1771 F06-bc8193069a F06-ec52b33e97 F15-bc0c63d012
        F17-22b9d8936c F21-49e4deceee F21-e0edfd8bea
        F24-66bda4142a F24-88588ca33c F27-ee6a0a64a4
        F28-2cfad89096 F29-0478efc443 F29-48eb06939e F29-5aecbd0ff5
        F29-610f777e23 F29-e9c8d40d84 F30-74fd8cccf3 F30-dbc29f9280
    """,
}

# These external requirements must close for the proposed public workouts,
# account creation and community profile. Other external items retain their
# own gate, such as insurance enforcement or paid promotion.
REQUIRED_EXTERNAL = set("""
    F29-0478efc443 F29-48eb06939e F29-5aecbd0ff5 F29-610f777e23
    F29-e9c8d40d84 F30-74fd8cccf3 F30-dbc29f9280
""".split())


def render():
    evidence = json.loads(tracker["evidence_file"].read_text())
    inventory = [row for row in tracker["requirements"]() if row[1] != 33]
    ids = {row[0] for row in inventory}
    assigned = {}
    for bucket, raw in OVERRIDES.items():
        for key in raw.split():
            if key not in ids or key in assigned:
                raise ValueError(f"Unknown or repeated scope override {key}")
            assigned[key] = bucket
    if any(assigned.get(key) != EXTERNAL for key in REQUIRED_EXTERNAL):
        raise ValueError("Every required external dependency must be explicitly classified.")
    if len(ids) != len(inventory):
        raise ValueError("Product requirement IDs are not unique.")

    output = io.StringIO(newline="")
    writer = csv.writer(output, delimiter="\t", lineterminator="\n")
    writer.writerow(["ID", "Area", "Scope", "Free-first required", "Implementation",
                     "Hosted acceptance", "Release readiness", "Requirement"])
    buckets = Counter()
    required = Counter()
    for key, section, area, name, label in inventory:
        facts = evidence.get(name, {})
        scope = assigned.get(key, DEFAULTS[section])
        if facts.get("release") == "Deferred":
            scope = LATER
        build, hosted, release = tracker["readiness_colors"](facts, section)
        needed = scope == MANDATORY or key in REQUIRED_EXTERNAL
        buckets[scope] += 1
        if needed:
            required["total"] += 1
            required["implemented"] += build == "GREEN"
            required["accepted"] += build == hosted == "GREEN"
            required["release"] += build == hosted == release == "GREEN"
        writer.writerow([key, area, scope, "Yes" if needed else "No",
                         build, hosted, release, label])
    print(f"Scope {dict(buckets)}\nFree-first {dict(required)}")
    return output.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    path = root / "FREE_FIRST_REQUIREMENT_SCOPE.tsv"
    report = render()
    if args.check:
        if not path.exists() or path.read_text() != report:
            raise SystemExit("Free-first requirement scope is out of sync")
    else:
        path.write_text(report)
