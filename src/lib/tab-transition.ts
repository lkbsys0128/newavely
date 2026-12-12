export function tabSwipeTarget(ids: readonly string[], active: string, dx: number, dy: number, elapsed: number): string | null {
  if (elapsed < 0 || elapsed > 650 || Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.8) return null;
  const index = ids.indexOf(active);
  if (index < 0) return null;
  return ids[index + (dx < 0 ? 1 : -1)] ?? null;
}

export function tabSlideDirection(ids: readonly string[], previous: string, active: string): number {
  const from = ids.indexOf(previous);
  const to = ids.indexOf(active);
  return from < 0 || to < 0 ? 0 : Math.sign(to - from);
}
