import { z } from "zod";
import { prepareDraft, review, validName, type Draft, type History, type YearState } from "./group-years";

type Practice = { state: YearState; history: Map<string, History> };

export function startPractice(owner: boolean): Practice {
  const names = ["가람순", "누리순", "다솜순"];
  const members: YearState["members"] = ["한지우", "서유나", "백준호", "윤서아", "강은우", "이하람", "최지안", "김나래"].map((name, i) => ({
    id: "demo-" + i, name, groupId: "original-" + i % 3, role: i < 3 ? "staff" : "member", status: "active",
  }));
  const groups = names.map((name, i) => ({
    id: "original-" + i, name, leaderId: members[i].id, leaderName: members[i].name, capacity: 12,
  }));
  const draft = members.map(({ id }, i) => ({
    id, group: i === 1 ? "" : names[i % 3],
    duty: (["member", "hold", "staff", "staff", "staff", "member", "member", "member"] as const)[i],
  }));
  return { state: {
    members, groups, names, draft, year: 2026, owner, archives: [], excluded: 0,
    basis: "practice", revision: "0", stale: false, savedAt: null,
  }, history: new Map() };
}

// Replay only synthetic edits; never accept a roster, account role or archive from storage.
const entry = z.object({
  action: z.enum(["save", "activate", "revise"]),
  date: z.iso.datetime(),
  draft: z.object({
    names: z.array(z.string().max(60)).max(100),
    liveIds: z.array(z.string().max(64).nullable()).max(100).optional(),
    rows: z.array(z.object({ id: z.string().max(32), group: z.string().max(60),
      duty: z.enum(["member", "staff", "assistant", "hold"]) })).length(8),
  }),
});
export type PracticeEdit = z.infer<typeof entry>;

export function applyPractice({ state, history }: Practice, edit: PracticeEdit): Practice {
  const { action, date } = edit;
  const live = action === "revise";
  const draft: Draft = action === "activate" ? prepareDraft(state) : edit.draft;
  const { names, rows, liveIds } = draft;
  const ids = liveIds?.filter(id => id !== null) ?? [];
  if (live !== !!liveIds || (liveIds && liveIds.length !== names.length) ||
      ids.some(id => !state.groups.some(g => g.id === id)) || new Set(ids).size !== ids.length ||
      names.some((name, i) => !validName(names.slice(0, i), name)) ||
      rows.length !== state.members.length || !state.members.every(m => rows.some(row => row.id === m.id)) ||
      (action === "activate" && (state.stale || !state.draft))) throw new Error("Invalid practice edit");

  const revision = String(Number(state.revision) + 1);
  if (action === "save") return {
    state: { ...state, revision, names, draft: rows, savedAt: date, stale: false }, history,
  };
  const result = review(state, draft);
  if (!result.ready) throw new Error("Incomplete practice plan");
  const groups = names.map((name, i) => {
    const leaderId = rows.find(row => row.group === name && row.duty === "staff")!.id;
    return { id: liveIds?.[i] ?? revision + "-" + i, name, leaderId, capacity: 12,
      leaderName: state.members.find(m => m.id === leaderId)!.name };
  });
  const members = state.members.map(person => {
    const row = rows.find(r => r.id === person.id)!;
    const role = result.changes.includes(row) ? (row.duty === "hold" ? "member" : row.duty) : person.role;
    return { ...person, role, groupId: groups.find(g => g.name === row.group)?.id ?? null };
  });
  const next = { ...state, groups, members, revision };
  if (live) return { state: { ...next, stale: !!state.draft }, history };
  const archive = { id: revision, year: state.year, date, final: true };
  const snapshots = new Map(history);
  snapshots.set(archive.id, { groups: state.groups.map(g => ({ ...g, rate: null })), members: state.members });
  return { state: { ...next, year: state.year + 1, archives: [archive, ...state.archives],
    draft: null, names: null, savedAt: null, stale: false }, history: snapshots };
}

export function resumePractice(owner: boolean, saved: string | null) {
  const edits = saved ? z.array(entry).parse(JSON.parse(saved)) : [];
  return { practice: edits.reduce(applyPractice, startPractice(owner)), edits };
}
