import "server-only";

export async function measureServerWork<T>(operation: string, work: () => PromiseLike<T>): Promise<T> {
  if (process.env.PERFORMANCE_LOGGING !== "1") return await work();
  const started = performance.now();
  try {
    return await work();
  } finally {
    // Fixed operation labels only. Never log queries, identifiers, payloads or errors.
    console.info(JSON.stringify({ type: "server-performance", operation,
      durationMs: Math.round((performance.now() - started) * 10) / 10 }));
  }
}
