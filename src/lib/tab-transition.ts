export function tabSwipeTarget(ids: readonly string[], active: string, dx: number, dy: number, elapsed: number, width = 390): string | null {
  const dragThreshold = Math.max(80, Math.min(160, width * 0.25));
  const deliberateDrag = Math.abs(dx) >= dragThreshold;
  if (elapsed < 0 || (!deliberateDrag && elapsed > 650) || Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.25) return null;
  const index = ids.indexOf(active);
  if (index < 0) return null;
  return ids[index + (dx < 0 ? 1 : -1)] ?? null;
}

export function tabDragOffset(ids: readonly string[], active: string, dx: number, width: number): number {
  const index = ids.indexOf(active);
  if (index < 0) return 0;
  const next = ids[index + (dx < 0 ? 1 : -1)];
  return next ? Math.sign(dx) * Math.min(Math.abs(dx), width * 0.85) : Math.sign(dx) * Math.min(Math.abs(dx) * 0.18, 36);
}

export function tabSlideDirection(ids: readonly string[], previous: string, active: string): number {
  const from = ids.indexOf(previous);
  const to = ids.indexOf(active);
  return from < 0 || to < 0 ? 0 : Math.sign(to - from);
}
