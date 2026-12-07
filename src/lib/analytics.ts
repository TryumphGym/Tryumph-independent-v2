/**
 * External browser telemetry is deliberately inactive for the launch candidate.
 * A build-time provider key is not permission to capture account URLs, form
 * interactions, session recordings or private fitness data. Existing explicitly
 * scoped first-party database metrics do not use this initializer.
 * Reintroducing a vendor requires independent privacy review, approved consent,
 * an event allowlist and a separate release decision.
 */
export function initAnalytics(): void {
  // Intentionally do not load or initialize a third-party analytics SDK.
}
