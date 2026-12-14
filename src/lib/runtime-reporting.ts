const errorNames = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "AbortError",
  "HTTPError",
  "TimeoutError",
]);

/** Messages, stacks, provider payloads and arbitrary fields may contain account data. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Unclassified failure";
  const parts: string[] = [];
  const visited = new Set<Error>();
  let current: unknown = error;
  while (
    current instanceof Error &&
    !visited.has(current) &&
    parts.length < 5
  ) {
    visited.add(current);
    const name = errorNames.has(current.name) ? current.name : "Error";
    const status =
      Object.getOwnPropertyDescriptor(current, "status")?.value ??
      Object.getOwnPropertyDescriptor(current, "statusCode")?.value;
    parts.push(
      typeof status === "number" &&
        Number.isInteger(status) &&
        status >= 400 &&
        status <= 599
        ? `${name} (status ${status})`
        : name,
    );
    current = Object.getOwnPropertyDescriptor(current, "cause")?.value;
  }
  return parts.join(" caused by ");
}

export function reportRuntimeError(
  error: unknown,
  context: Record<string, unknown> = {},
) {
  const boundary = context["boundary"];
  const label =
    boundary === "tanstack_root_error_component"
      ? "Application route failed"
      : boundary === "hydration_recovery"
        ? "React hydration recovered"
        : boundary === "hydration_failure"
          ? "React hydration failed"
          : boundary === "profile_read"
            ? "Profile read failed"
            : boundary === "profile_write"
              ? "Profile save failed"
              : "Application error";
  console.error(label, describeError(error));
}
