import { DISCOVERY, DISCOVERY_DISCLAIMER } from "@/lib/discovery";

const groupLabels = {
  goal: "Fitness goals",
  life_stage: "Life stages",
  body_area: "Body area",
  accessibility: "Accessibility & modifications",
};

export function DiscoveryFilters({
  value,
  onChange,
  editor = false,
  regionLabel,
  showActive = true,
}: {
  value: readonly string[];
  onChange: (v: string[]) => void;
  editor?: boolean;
  regionLabel?: string;
  showActive?: boolean;
}) {
  return (
    <div role={regionLabel ? "region" : undefined} aria-label={regionLabel} className="my-4 space-y-2">
      {!editor && showActive && value.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Active focus filters">
        {Object.values(DISCOVERY).flatMap(items => items.filter(([id]) => value.includes(id)).map(([id,label]) => (
          <button type="button" key={id} className="chip chip-active max-w-full whitespace-normal" aria-label={`Remove ${label} filter`} onClick={() => onChange(value.filter(item => item !== id))}>{label} ×</button>
        )))}
      </div>}
    <details className="card p-4">
      <summary className="cursor-pointer font-semibold">
        {editor ? "Content focus labels" : "Goals, life stages & accessibility"}
        {value.length ? ` · ${value.length} selected` : ""}
      </summary>
      <p className="my-2 text-xs">
        {editor
          ? "Select the focus of this content. These selections do not verify qualifications."
          : "Matches all selected focus labels. Free browsing; no diagnosis or paid membership required."}
      </p>
      <div
        role="region"
        aria-label="Focus filter choices"
        tabIndex={0}
        className="grid max-h-[min(55vh,24rem)] min-w-0 gap-3 overflow-y-auto overscroll-contain p-1 focus-visible:outline focus-visible:outline-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Object.entries(DISCOVERY).map(([group, items]) => (
          <fieldset className="min-w-0" key={group}>
            <legend className="font-semibold">
              {groupLabels[group as keyof typeof groupLabels]}
            </legend>
            {items.map(([id, label]) => (
              <label className="my-2 flex items-start gap-2 text-sm" key={id}>
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={value.includes(id)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...value, id]
                        : value.filter((v) => v !== id),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <button
        className="btn btn-ghost"
        type="button"
        onClick={() => onChange([])}
      >
        Clear focus filters
      </button>
      <p className="text-xs text-muted-foreground">{DISCOVERY_DISCLAIMER}</p>
    </details>
    </div>
  );
}
