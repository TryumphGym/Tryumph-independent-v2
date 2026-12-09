import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** A stable focus destination and one live announcement for directory actions. */
export function DiscoveryResultState({
  label,
  pending,
  error,
  count,
  loadingText,
  errorText,
  emptyText,
  resultText,
  onRetry,
  onReset,
  retryLabel,
  resetLabel,
  children,
  headingRef,
}: {
  label: string;
  pending: boolean;
  error: boolean;
  count: number;
  loadingText: string;
  errorText: string;
  emptyText: string;
  resultText: string;
  onRetry: () => void;
  onReset?: (() => void) | undefined;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  retryLabel: string;
  resetLabel?: string;
  children?: ReactNode;
}) {
  const localHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? localHeading;
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!pending && returnFocus.current) {
      returnFocus.current = false;
      if (document.activeElement === document.body) heading.current?.focus();
    }
  }, [pending, error, count, heading]);

  function action(callback: () => void, selected: HTMLElement) {
    returnFocus.current = document.activeElement === selected;
    callback();
  }

  return (
    <section className="min-w-0 space-y-3" aria-label={label}>
      <h2
        ref={heading}
        tabIndex={-1}
        className={
          headingRef
            ? "text-lg font-semibold focus-visible:outline-2 focus-visible:outline-primary"
            : "sr-only focus:not-sr-only"
        }
      >
        {label}
      </h2>
      <div
        role={error && !pending ? "alert" : "status"}
        className="break-words text-sm"
      >
        {pending
          ? loadingText
          : error
            ? errorText
            : count
              ? resultText
              : emptyText}
      </div>
      {error && !pending && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={(event) => action(onRetry, event.currentTarget)}
        >
          {retryLabel}
        </button>
      )}
      {!pending && !error && count === 0 && onReset && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={(event) => action(onReset, event.currentTarget)}
        >
          {resetLabel ?? "Reset filters"}
        </button>
      )}
      {!pending && !error && count > 0 && children}
    </section>
  );
}
