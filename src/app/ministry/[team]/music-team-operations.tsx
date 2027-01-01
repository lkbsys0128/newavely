import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseLocale, localeCookie, translate, type MessageKey } from "@/lib/i18n";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import type { WorshipMusicPlan } from "@/lib/worship-music";
import { ministryTeamHref } from "@/lib/worship-workspaces";
import { readWorshipMusicPlan } from "../../worship/music-actions";
import { TrackTitle } from "../../worship/worship-sequence";
import css from "../../worship/worship.module.css";

const parts = ["leader", "vocal", "keys", "acoustic", "electric", "bass", "drums", "other"] as const;
const availability = ["yes", "maybe", "no"] as const;
const views = ["rotation", "practice", "retrospective"] as const;
export type MusicTeamView = typeof views[number];
type Part = typeof parts[number];
const partKey: Record<Part, MessageKey> = {
  leader: "musicTeamLeader", vocal: "musicTeamVocal", keys: "musicTeamKeys", acoustic: "musicTeamAcoustic",
  electric: "musicTeamElectric", bass: "musicTeamBass", drums: "musicTeamDrums", other: "musicTeamOther",
};
const availabilityKey: Record<typeof availability[number] | "clear", MessageKey> = {
  yes: "musicTeamAvailable", maybe: "musicTeamMaybe", no: "musicTeamUnavailable", clear: "musicTeamNotAnswered",
};
const sunday = z.string().refine(isSunday);
const response = z.object({
  day: sunday, firstDay: sunday, self: z.uuid(), canManage: z.boolean(), canRespond: z.boolean(),
  revision: z.number().int().positive().nullable(), songCount: z.number().int().min(0).max(20),
  roster: z.array(z.object({ id: z.uuid(), name: z.string(), editable: z.boolean(),
    parts: z.array(z.enum(parts)), practiceCount: z.number().int().nonnegative() })),
  rotation: z.array(z.object({ day: sunday, member: z.uuid(), part: z.enum(parts) })),
  availability: z.array(z.object({ day: sunday, member: z.uuid(), state: z.enum(availability) })),
  practice: z.array(z.number().int().min(0).max(19)),
  notes: z.array(z.object({ member: z.uuid(), text: z.string(), updatedAt: z.string() })),
});
const mutation = z.object({
  kind: z.enum(["part", "rotation", "availability", "practice", "retrospective"]),
  day: sunday.nullable(), member: z.uuid(), part: z.enum(parts).nullable(),
  value: z.string().max(1000), revision: z.number().int().positive().nullable(),
  index: z.number().int().min(0).max(19).nullable(), expected: z.string().max(40).nullable(),
});
function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
function operationsHref(day: string, view: MusicTeamView) {
  return ministryTeamHref("music", day) + "&view=" + view;
}

async function saveMusicTeam(form: FormData) {
  "use server";
  const targetDay = text(form, "viewDay");
  const targetView = text(form, "view");
  if (!isSunday(targetDay) || !views.includes(targetView as MusicTeamView)) redirect("/ministry/music");
  const href = operationsHref(targetDay, targetView as MusicTeamView);
  const [candidate, candidatePart] = text(form, "candidate").split("|");
  const parsed = mutation.safeParse({
    kind: text(form, "kind"), day: text(form, "day") || null,
    member: candidate || text(form, "member"), part: candidatePart || text(form, "part") || null,
    value: text(form, "value"), revision: text(form, "revision") ? Number(text(form, "revision")) : null,
    index: text(form, "index") ? Number(text(form, "index")) : null, expected: text(form, "expected") || null,
  });
  if (!parsed.success) redirect(href + "&status=failed");
  const { user, supabase } = await getRequestAuth();
  if (!user) redirect("/");
  const a = parsed.data;
  let status = "failed";
  try {
    const { error } = await supabase.rpc("mutate_music_team_workspace", {
      p_kind: a.kind, p_day: a.day, p_member: a.member, p_part: a.part,
      p_value: a.value, p_revision: a.revision, p_index: a.index, p_expected: a.expected,
    });
    status = !error ? "saved" : error.code === "40001" ? "conflict" : error.code === "42501" ? "forbidden" : "failed";
  } catch {}
  if (status === "saved") revalidatePath("/ministry/music");
  redirect(href + "&status=" + status);
}

const formStyle = { display: "flex", alignItems: "end", flexWrap: "wrap", gap: 8, marginBlock: 10 } as const;
const labelStyle = { minWidth: 0, display: "grid", gap: 5, flex: "1 1 10rem" } as const;
function Hidden({ values }: { values: Record<string, string | number> }) {
  return <>{Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}</>;
}
// Read-only examples for the existing development/Preview route. No member queries or save controls.
function sampleWorkspace(day: string, plan: WorshipMusicPlan) {
  const roster = ["예시윤", "김예슬", "박하랑"].map((name,index) => ({
    id: "dfd92382-fafd-4abb-a5da-491a4797900" + index, name, editable: false,
    parts: [["leader","vocal"],["keys"],["drums"]][index], practiceCount: Math.min(index+1,plan.songs.length),
  }));
  const data = {
    day, firstDay: day, self: roster[0].id, canManage: false, canRespond: false, revision: plan.version,
    songCount: plan.songs.length, roster, practice: [], notes: [], availability: [],
    rotation: roster.map(row => ({day, member: row.id, part: row.parts[0]})),
  };
  return [{data,error:null},{plan}] as const;
}

async function readTeam(day: string, view: MusicTeamView) {
  const { user, supabase } = await getRequestAuth();
  if (!user) redirect("/");
  return Promise.all([
    supabase.rpc("read_music_team_workspace", { p_day: day }),
    view === "practice" ? readWorshipMusicPlan(day) : null,
  ]);
}

export async function MusicTeamOperations({ day, view, status, sample, prepHref }: {
  day: string; view: MusicTeamView; status?: string; sample?: WorshipMusicPlan; prepHref: string;
}) {
  const locale = parseLocale((await cookies()).get(localeCookie)?.value);
  const t = (key: MessageKey) => translate(locale, key);
  const [workspace, planResult] = sample ? sampleWorkspace(day, sample) : await readTeam(day, view);
  if (workspace.error) return <section className={css.report} role="status" lang={locale}>
    <p>{t(workspace.error.code === "42501" ? "wwForbidden" : workspace.error.code === "PGRST202" ? "musicTeamStoragePending" : "wwUnavailable")}</p>
  </section>;
  const parsed = response.safeParse(workspace.data);
  if (!parsed.success) return <p role="alert">{t("wwUnavailable")}</p>;
  const space = parsed.data;
  const common = { viewDay: day, view };
  const name = (id: string) => space.roster.find(row => row.id === id)?.name ?? "";
  const weeks = Array.from({ length: 4 }, (_, index) => shiftWeek(space.firstDay, index));
  const plan = planResult && "plan" in planResult ? planResult.plan : null;
  const ownNote = space.notes.find(note => note.member === space.self);
  const statusKey: Record<string, MessageKey> = { saved: "wwSaved", conflict: "musicTeamChanged", forbidden: "wwForbidden", failed: "wwError" };

  return <div lang={locale}>
    {status && Object.hasOwn(statusKey, status) && <p role={status === "saved" ? "status" : "alert"}>{t(statusKey[status])}</p>}
    {view === "rotation" && <>
      <section className={css.report} aria-labelledby="team-members-title">
        <h2 id="team-members-title">{t("musicTeamMembers")}</h2>
        {!space.roster.length ? <p>{t("musicTeamNoMembers")}</p> : <ul>
          {space.roster.map(member => <li key={member.id} style={{ display: "block" }}>
            <strong>{member.name}</strong>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8 }}>
              {member.parts.length ? member.parts.map(part => <div key={part}>
                {member.editable ? <form action={saveMusicTeam}>
                  <Hidden values={{ ...common, kind: "part", member: member.id, part, value: "off" }} />
                  <button type="submit" className="secondary-button" aria-label={member.name + " " + t(partKey[part]) + " " + t("musicTeamRemove")}>{t(partKey[part])} ×</button>
                </form> : <span>{t(partKey[part])}</span>}
              </div>) : <small>{t("musicTeamNoParts")}</small>}
            </div>
            {member.editable && parts.some(part => !member.parts.includes(part)) && <form action={saveMusicTeam} style={formStyle}>
              <Hidden values={{ ...common, kind: "part", member: member.id, value: "on" }} />
              <label style={labelStyle}>{t("musicTeamPart")}<select name="part" required>
                {parts.filter(part => !member.parts.includes(part)).map(part => <option key={part} value={part}>{t(partKey[part])}</option>)}
              </select></label><button type="submit" className="secondary-button">{t("musicTeamAdd")}</button>
            </form>}
          </li>)}
        </ul>}
      </section>
      <section className={css.report} aria-labelledby="team-schedule-title">
        <h2 id="team-schedule-title">{t("musicTeamRotation")}</h2>
        <p>{t("musicTeamAvailabilityHint")}</p>
        {weeks.map(week => {
          const assigned = space.rotation.filter(row => row.day === week);
          const responses = space.availability.filter(row => row.day === week);
          const own = responses.find(row => row.member === space.self);
          const candidates = space.roster.filter(row => row.editable).flatMap(row => row.parts.map(part => ({ row, part })))
            .filter(({ row, part }) => !assigned.some(a => a.member === row.id && a.part === part));
          return <section key={week} style={{ borderBlockStart: "1px solid var(--line)", paddingBlock: 16 }}>
            <h3><time dateTime={week}>{week}</time></h3>
            {assigned.length ? <ul>{assigned.map(row => <li key={row.member + row.part}>
              <span>{t(partKey[row.part])} · {name(row.member)}</span>
              {space.roster.find(member => member.id === row.member)?.editable && <form action={saveMusicTeam}>
                <Hidden values={{ ...common, kind: "rotation", day: week, member: row.member, part: row.part, value: "off" }} />
                <button className="secondary-button" type="submit">{t("musicTeamRemove")}</button>
              </form>}
            </li>)}</ul> : <p>{t("dutyEmpty")}</p>}
            {space.canManage && candidates.length > 0 && <form action={saveMusicTeam} style={formStyle}>
              <Hidden values={{ ...common, kind: "rotation", day: week, value: "on" }} />
              <label style={labelStyle}>{t("musicTeamAssign")}<select name="candidate" required>
                {candidates.map(({ row, part }) => <option key={row.id + part} value={row.id + "|" + part}>{row.name} · {t(partKey[part])}</option>)}
              </select></label><button type="submit" className="primary-button">{t("musicTeamAssign")}</button>
            </form>}
            {space.canRespond && <form action={saveMusicTeam} style={formStyle}>
              <Hidden values={{ ...common, kind: "availability", day: week, member: space.self }} />
              <label style={labelStyle}>{t("musicTeamMyAvailability")}<select name="value" defaultValue={own?.state ?? "clear"}>
                {(["clear", ...availability] as const).map(state => <option key={state} value={state}>{t(availabilityKey[state])}</option>)}
              </select></label><button className="secondary-button" type="submit">{t("wwSave")}</button>
            </form>}
            <details><summary style={{ cursor: "pointer", paddingBlock: 8 }}>{t("musicTeamAvailability")} · {responses.length}/{space.roster.length}</summary>
              <ul>{space.roster.map(member => <li key={member.id}><span>{member.name}</span>
                <span>{t(availabilityKey[responses.find(row => row.member === member.id)?.state ?? "clear"])}</span></li>)}</ul>
            </details>
          </section>;
        })}
      </section>
    </>}
    {view !== "rotation" && <nav className={css.workspaceNav} style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBlock: 16 }}>
      {!sample && day > shiftWeek(space.firstDay, -52) && <Link href={operationsHref(shiftWeek(day, -1), view)} prefetch={false}>{t("wwPrevious")}</Link>}
      <time dateTime={day}>{day}</time>
      {!sample && day < (view === "retrospective" ? space.firstDay : shiftWeek(space.firstDay, 3)) && <Link href={operationsHref(shiftWeek(day, 1), view)} prefetch={false}>{t("wwNext")}</Link>}
    </nav>}
    {view === "practice" && <section className={css.report} aria-labelledby="team-practice-title">
      <h2 id="team-practice-title">{t("musicTeamPractice")}</h2>
      <p>{t("musicTeamPracticeHint")}</p>
      {plan && plan.version === space.revision && plan.songs.length > 0 ? <>
        <Link href={prepHref} prefetch={false}>{t("worshipMusicTitle")}</Link>
        {space.canRespond && <ul>{plan.songs.map((song, index) => <li key={index}>
          <TrackTitle title={song.title} index={index} songKey={song.key} />
          <form action={saveMusicTeam}>
            <Hidden values={{ ...common, kind: "practice", day, member: space.self, revision: plan.version, index,
              value: space.practice.includes(index) ? "off" : "on" }} />
            <button type="submit" className="secondary-button" aria-pressed={space.practice.includes(index)}>
              {t(space.practice.includes(index) ? "musicTeamPracticeDone" : "musicTeamPracticeCheck")}</button>
          </form>
        </li>)}</ul>}
        <h3>{t("musicTeamPracticeProgress")}</h3>
        <ul>{space.roster.map(member => <li key={member.id}><span>{member.name}</span><strong>{member.practiceCount}/{space.songCount}</strong></li>)}</ul>
      </> : <p>{t(plan?.version ? "musicTeamChanged" : "worshipMusicEmpty")}</p>}
    </section>}
    {view === "retrospective" && <section className={css.report} aria-labelledby="team-notes-title">
      <h2 id="team-notes-title">{t("musicTeamRetrospective")}</h2>
      <p>{t("musicTeamNoteHint")}</p>
      {space.canRespond && day <= space.firstDay && <form action={saveMusicTeam} style={{ display: "grid", gap: 8 }}>
        <Hidden values={{ ...common, kind: "retrospective", day, member: space.self, expected: ownNote?.updatedAt ?? "" }} />
        <label style={labelStyle}>{t("musicTeamMyNote")}<textarea name="value" defaultValue={ownNote?.text ?? ""} rows={4} required maxLength={1000} /></label>
        <button type="submit" className="primary-button">{t("wwSave")}</button>
      </form>}
      {space.notes.length ? <ul>{space.notes.map(note => <li key={note.member} style={{ display: "block" }}>
        <strong>{name(note.member)}</strong><p style={{ whiteSpace: "pre-wrap" }}>{note.text}</p>
      </li>)}</ul> : <p>{t("musicTeamNoNotes")}</p>}
    </section>}
  </div>;
}
