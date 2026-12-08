import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

const operations = new Set([
  "auth.user", "auth.member", "query.navigation-member", "query.members", "query.groups",
  "query.attendance-events", "query.common-members", "query.common-groups", "query.role-counts",
  ...["dashboard", "attendance", "members", "member-detail", "groups", "profile", "permissions", "audit", "calendar", "feedback", "new-family", "links"].map(page => `page.${page}`),
]);
type Trace = { traceId: string; spanCount: number; measuredQueryCount: number };
const traces = new AsyncLocalStorage<Trace>();

function returnedFailure(result: unknown) {
  if (!result || typeof result !== "object") return false;
  try {
    return ("error" in result && Boolean(result.error)) || ("status" in result && result.status === "error");
  } catch {
    return false;
  }
}

export async function measureServerWork<T>(operation: string, work: () => PromiseLike<T>): Promise<T> {
  if (process.env.PERFORMANCE_LOGGING !== "1") return await work();
  const label = operations.has(operation) ? operation : "other";
  const parent = traces.getStore();
  const trace = parent ?? { traceId: randomUUID(), spanCount: 0, measuredQueryCount: 0 };
  const run = async () => {
    trace.spanCount++;
    if (label.startsWith("query.")) trace.measuredQueryCount++;
    const started = performance.now();
    let outcome: "ok" | "error" = "error";
    try {
      const result = await work();
      outcome = returnedFailure(result) ? "error" : "ok";
      return result;
    } finally {
      // Never serialize inputs, results, errors, user IDs or caller-provided labels.
      try {
        console.info(JSON.stringify({ type: "server-performance", traceId: trace.traceId,
          operation: label, outcome, durationMs: Math.round((performance.now() - started) * 10) / 10,
          ...(!parent ? { spanCount: trace.spanCount, measuredQueryCount: trace.measuredQueryCount } : {}),
        }));
      } catch { /* Diagnostics must not change application success or failure. */ }
    }
  };
  return parent ? run() : traces.run(trace, run);
}
