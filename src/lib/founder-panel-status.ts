type QueryResponse = { error: unknown; data?: unknown; count?: number | null };

export function readableResult<T extends QueryResponse>(result: PromiseSettledResult<T>) {
  return result.status === "fulfilled" && !result.value.error ? result.value : null;
}

export function measuredCount(result: PromiseSettledResult<QueryResponse>) {
  const count = readableResult(result)?.count;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}

export function sumMeasuredCounts(first: number | null, second: number | null) {
  return first === null || second === null ? null : first + second;
}

export function reportedGate(result: PromiseSettledResult<QueryResponse & {data: {enabled?: boolean} | null}>) {
  const enabled = readableResult(result)?.data?.enabled;
  return typeof enabled === "boolean" ? enabled : null;
}
