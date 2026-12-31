import {
  worshipCues, worshipCueFocus, worshipCuePeople, worshipCueRoles,
  type CueEdits, type CueView, type CueViews, type CueSources,
} from "./worship-cue";

type Cues = ReturnType<typeof worshipCues>;
type Settings = Pick<CueEdits, "guides" | "views">;

// Never transport a previous roster, running order, materials or cue notes to the editor.
export function previousViewSettings(previous: CueSources, target: CueSources): Settings {
  const edits = previous.cueSettings?.edits ?? {};
  // The same cueAfter slot can represent either closing announcements or community time.
  const titles = new Map(worshipCues(target).map(cue => [cue.id, cue.title]));
  const slots = new Set(worshipCues(previous).filter(cue => titles.get(cue.id) === cue.title).map(cue => cue.id));
  const views: CueViews = {};
  for (const [key, view] of Object.entries(edits.views ?? {})) {
    if (key.startsWith("lead:") && !slots.has(key.slice(5))) continue;
    const marks = Object.fromEntries(Object.entries(view.marks ?? {}).filter(([id]) => slots.has(id)));
    if (view.guide || Object.keys(marks).length) views[key] = { guide:view.guide, marks };
  }
  return { guides:edits.guides ?? {}, views };
}

export function carryOptions(cues: Cues, myNames: string[], current: Settings, previous: Settings) {
  const people = worshipCuePeople(cues);
  const values = [
    ...Object.keys(worshipCueRoles).map(role => "role:" + role),
    ...(people.some(name => myNames.includes(name)) ? ["mine"] : []),
    ...people.filter(name => !myNames.includes(name)).map(name => "person:" + name),
  ];
  const seen = new Set<string>();
  return values.flatMap(value => {
    const focus = worshipCueFocus(cues, value, myNames);
    if (!focus || seen.has(focus.viewKey)) return [];
    const key = focus.viewKey;
    seen.add(key);
    const roleGuide = key.startsWith("role:") ? focus.guides[0] : undefined;
    const old = previous.views?.[key];
    const now = current.views?.[key];
    const existing = roleGuide ? current.guides?.[roleGuide] : now?.guide;
    const guide = existing ? undefined : roleGuide ? previous.guides?.[roleGuide] : old?.guide;
    // Match even reordered/custom cues by stable slot ID, never by position, title or name.
    const marks: NonNullable<CueView["marks"]> = {};
    for (const {id} of cues) {
      const mark = old?.marks?.[id];
      if (mark && !now?.marks?.[id]) marks[id] = mark;
    }
    return guide || Object.keys(marks).length ? [{ key, value, roleGuide, guide, marks }] : [];
  });
}

export type CarryOption = ReturnType<typeof carryOptions>[number];

export function carryIntoDraft(current: Settings, options: CarryOption[]) {
  const views = { ...current.views };
  const guides = { ...current.guides };
  for (const {key, roleGuide, guide, marks} of options) {
    if (guide && roleGuide) guides[roleGuide] = guide;
    if (Object.keys(marks).length || (guide && !roleGuide)) {
      views[key] = { ...views[key], marks:{ ...marks, ...views[key]?.marks },
        ...(guide && !roleGuide && {guide}) };
    }
  }
  return { views, guides };
}
