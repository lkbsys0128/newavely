// Restore only the removed row; preserve all subsequent edits to surviving rows.
export function restoreRemovedRow<T extends { key: string }>(rows: T[], removed: { row: T; index: number }): T[] {
  if (rows.length >= 100 || rows.some(row => row.key === removed.row.key)) return rows;
  const index = Math.min(Math.max(0, removed.index), rows.length);
  return [...rows.slice(0, index), removed.row, ...rows.slice(index)];
}
