export type ScriptChange = {
  from: number;
  before: string[];
  after: string[];
};

function anchor(paragraph: string) {
  return paragraph.match(/^\d+\. [^\n]+/)?.[0] ?? paragraph;
}

export function reviewScript(current: string, proposed: string): ScriptChange[] {
  if (current === proposed) return [];
  const before = current.split("\n\n");
  const after = proposed.split("\n\n");
  const whole = [{ from: 0, before, after }];
  // Use numbered titles or exact paragraphs as boundaries. Ambiguous moves are reviewed together,
  // so a partial selection can't duplicate a moved announcement.
  const positions = new Map<string, number>();
  after.map(anchor).forEach((key, i) => positions.set(key, positions.has(key) ? -1 : i));
  const changes: ScriptChange[] = [];
  let left = 0, right = 0;
  function gap(i: number, j: number) {
    if (left !== i || right !== j) {
      const oldBlocks = before.slice(left, i);
      const newBlocks = after.slice(right, j);
      if (oldBlocks.length !== newBlocks.length || oldBlocks.some((text, k) => text !== newBlocks[k])) {
        changes.push({ from: left, before: oldBlocks, after: newBlocks });
      }
    }
    left = i + 1;
    right = j + 1;
  }
  for (const [i, block] of before.entries()) {
    const j = positions.get(anchor(block));
    if (!block.trim() || j === undefined || j < 0) continue;
    if (j < right) return whole;
    gap(i, j);
    if (block !== after[j]) changes.push({from:i, before:[block], after:[after[j]]});
  }
  gap(before.length, after.length);
  return changes.length > 60 ? whole : changes;
}

export function applyScriptChanges(current: string, selected: ScriptChange[]) {
  const blocks = current.split("\n\n");
  const result: string[] = [];
  let start = 0;
  for (const change of selected) {
    result.push(...blocks.slice(start, change.from), ...change.after);
    start = change.from + change.before.length;
  }
  return [...result, ...blocks.slice(start)].join("\n\n");
}
