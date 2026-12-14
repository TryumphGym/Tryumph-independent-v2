import type { MouseEvent } from "react";

export function WorkspaceJumpNav({ label, targets }: {
  label: string;
  targets: ReadonlyArray<readonly [id: string, label: string]>;
}) {
  function focusTarget(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(id);
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.focus({ preventScroll: true });
  }

  return (
    <nav aria-label={label} className="rounded-lg border border-border bg-card p-4">
      <details>
        <summary className="cursor-pointer font-semibold">{label}</summary>
        <ul className="mt-3 flex min-w-0 flex-wrap gap-2">
          {targets.map(([id, name]) => (
            <li key={id} className="max-w-full">
              <a className="btn btn-outline max-w-full whitespace-normal break-words text-left text-sm"
                href={`#${id}`} onClick={(event) => focusTarget(event, id)}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
