"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { canManageBulletin, type Bulletin } from "@/lib/bulletin";
import { validBulletinContent } from "@/lib/bulletin-content";
import { bulletinCard } from "@/lib/bulletin-poster";
import { applyPosters, posterPairs, type PosterSelection } from "@/lib/poster-plan";
import { saveWebBulletin } from "@/app/bulletin/actions";
import { checkSlideApproval } from "./slide-action";
import { prepareSlides } from "./slide-design";

// Always re-read with the caller's credentials. Only a bulletin manager may
// stage designs. Never return the draft or issue a publish request here.
async function context(day: string, revision: number) {
  const { user, supabase } = await getRequestAuth();
  if (!user || !(await checkSlideApproval(day, revision) === "ok")) return;
  const member = await readCurrentMemberRow(supabase, user.id);
  if (member.error || !canManageBulletin(member.data)) return;
  const [history, week] = await Promise.all([supabase.rpc("get_bulletin_history"),
    supabase.rpc("read_weekly_announcements", { p_day: day })]);
  if (history.error || week.error || week.data?.day !== day || week.data.revision !== revision ||
      !week.data.approvedAt || week.data.approved !== true) return;
  const issue = (history.data as Bulletin[]).find(b => b.event_date === day);
  const content = issue?.draft_content ?? issue?.content;
  if (!issue || !validBulletinContent(content) || !content.sections[1].visible) return;
  const titles = prepareSlides(week.data.rows, day).map(s => s.title);
  return { issue, content, titles, rows: content.sections[1].rows };
}

export async function readPosterTargets(day: string, revision: number) {
  try {
    const input = await context(day, revision);
    if (!input) return null;
    const { rows, titles, issue } = input;
    const targets = posterPairs(titles, rows).map(({ row, index }) => {
      const card = bulletinCard(row, "ko");
      return { index, id: row.id, title: card.art.title, body: card.art.body, personal: card.row !== row };
    });
    return { version: issue.version, targets };
  } catch { return null; }
}

export async function stagePosterDesigns(day: string, revision: number, version: number, selected: PosterSelection[]) {
  try {
    if (!Array.isArray(selected) || !selected.length || selected.length > 50) return false;
    const input = await context(day, revision);
    if (!input || input.issue.version !== version) return false;
    const { issue, content, titles, rows } = input;
    for (const row of rows) {
      if (bulletinCard(row, "ko").row !== row && selected.some(s => s.id === row.id && s.background)) return false;
    }
    content.sections[1].rows = applyPosters(day, revision, titles, rows, selected);
    return (await saveWebBulletin({ date: day, title: issue.draft_title || issue.title, version, content, publish: false })).ok;
  } catch { return false; }
}
