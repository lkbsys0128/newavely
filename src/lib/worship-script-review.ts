import { divider, isItem, numberItem, numberItems } from "./worship-mc";

export type ScriptChange = {
  from: number;
  before: string[];
  after: string[];
  renumber?: boolean;
};

function anchors(blocks:string[]) {
  let phase="start";
  const boundary=blocks.indexOf(divider);
  const counts={
    start:blocks.slice(0,boundary<0?blocks.length:boundary).filter(isItem).length,
    end:boundary<0?0:blocks.slice(boundary+1).filter(isItem).length,
  };
  let index=0;
  let canonical=true;
  const keys=blocks.map(block=>{
    if (block===divider) {phase="end";index=0;}
    if (!isItem(block)) return phase+":text:"+block;
    if (!block.startsWith(++index+". ")) canonical=false;
    return phase+":item:"+block.slice(block.indexOf(" ")+1,block.indexOf("\n"));
  });
  return {keys,canonical,countAt:(i:number)=>boundary<0 || i<boundary?counts.start:counts.end};
}

export function reviewScript(current: string, proposed: string): ScriptChange[] {
  if (current === proposed) return [];
  const before = current.split("\n\n");
  const after = proposed.split("\n\n");
  const whole = [{ from: 0, before, after }];
  // Use numbered titles or exact paragraphs as boundaries. Ambiguous moves are reviewed together,
  // so a partial selection can't duplicate a moved announcement.
  const old=anchors(before), next=anchors(after);
  const positions = new Map<string, number>();
  next.keys.forEach((key, i) => positions.set(key, positions.has(key) ? -1 : i));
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
    const j = positions.get(old.keys[i]);
    if (!block.trim() || j === undefined || j < 0) continue;
    if (j < right) return whole;
    gap(i, j);
    if (block === after[j]) continue;
    // Don't offer a replacement just because a late notice moved the number or last-item cue.
    if (old.canonical && next.canonical && isItem(block) && old.countAt(i)!==next.countAt(j) &&
        numberItem(block,parseInt(after[j],10),next.countAt(j))===after[j]) continue;
    changes.push({from:i, before:[block], after:[after[j]]});
  }
  gap(before.length, after.length);
  if (old.canonical && next.canonical && changes.some(c=>c.before.filter(isItem).length!==c.after.filter(isItem).length)) {
    for (const change of changes) change.renumber=true;
  }
  return changes.length > 60 ? whole : changes;
}

export function applyScriptChanges(current: string, selected: ScriptChange[]) {
  const blocks = current.split("\n\n");
  const result: string[] = [];
  let cursor = 0;
  for (const change of selected) {
    result.push(...blocks.slice(cursor, change.from), ...change.after);
    cursor = change.from + change.before.length;
  }
  result.push(...blocks.slice(cursor));
  if (!selected.some(change=>change.renumber)) return result.join("\n\n");
  const boundary=result.indexOf(divider);
  const oldBoundary=blocks.indexOf(divider);
  function normalize(previous:string[],next:string[]) {
    return previous.length===next.length && previous.every((block,i)=>block===next[i]) ? next : numberItems(next);
  }
  const start=normalize(blocks.slice(0,oldBoundary<0?blocks.length:oldBoundary),
    result.slice(0,boundary<0?result.length:boundary));
  if (boundary<0) return start.join("\n\n");
  const end=normalize(oldBoundary<0?[]:blocks.slice(oldBoundary+1),result.slice(boundary+1));
  return [...start,divider,...end].join("\n\n");
}
