"use server";

import { musicDocumentText } from "@/lib/worship-sources";
import { parseMusicDocument, type MusicImport } from "@/lib/worship-music-import";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { syncBulletinWorshipDraft } from "@/lib/bulletin-worship-sync-server";
import { isSunday } from "@/lib/weekly-worship";
import { worshipMusicLink, worshipSongLimit, type WorshipMusicPlan } from "@/lib/worship-music";
import { worshipFlowLimit, worshipPartLyricsLimit, worshipPartLyricsTextLimit } from "@/lib/worship-song-flow";

const link = z.string().trim().max(2000).refine(value => !value || Boolean(worshipMusicLink(value)));
const partLyrics = z.array(z.object({
  label: z.string().min(1).max(worshipFlowLimit).refine(label => label === label.trim() && !/→|->|[\r\n\0]/.test(label)),
  text: z.string().max(worshipPartLyricsTextLimit).refine(text => !text.includes("\0")),
}).strict()).max(worshipPartLyricsLimit)
  .refine(entries => new Set(entries.map(entry => entry.label)).size === entries.length);
const planInput = z.object({
  day: z.string().refine(isSunday),
  version: z.number().int().nonnegative().max(2147483647),
  ready: z.boolean(),
  memo: z.string().trim().max(1000),
  songs: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    key: z.string().trim().max(12),
    flow: z.string().trim().max(worshipFlowLimit),
    scoreUrl: link,
    referenceUrl: link,
    partLyrics: partLyrics.optional(),
  }).strict()).max(worshipSongLimit),
}).strict().refine(plan => !plan.ready || plan.songs.length > 0);

type MusicResult = {
  plan: WorshipMusicPlan;
  bulletinNotice?: "worshipMusicBulletinUpdated" | "worshipMusicBulletinReview";
} | { error: MessageKey };

function rpcError(error: { code: string; message: string }): MessageKey {
  if (error.code === "42501") return "wwForbidden";
  if (error.code === "40001") return "worshipMusicChanged";
  if (error.message === "week_locked") return "wwLocked";
  if (error.message === "week_read_only") return "wwPast";
  return "worshipMusicError";
}

export async function readWorshipMusicPlan(day: string): Promise<MusicResult> {
  if (typeof day !== "string" || !isSunday(day)) return { error: "worshipMusicError" };
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const { data, error } = await supabase.rpc("read_worship_music_plan", { p_day: day });
    if (error) return { error: rpcError(error) };
    return data ? { plan: data as WorshipMusicPlan } : { error: "worshipMusicError" };
  } catch {
    return { error: "worshipMusicError" };
  }
}

export async function saveWorshipMusicPlan(input: unknown): Promise<MusicResult> {
  const parsed = planInput.safeParse(input);
  if (!parsed.success) return { error: "worshipMusicInvalid" };
  const plan = parsed.data;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const { data, error } = await supabase.rpc("save_worship_music_plan", {
      p_day: plan.day, p_version: plan.version, p_ready: plan.ready, p_songs: plan.songs, p_memo: plan.memo,
    });
    if (error) return { error: rpcError(error) };
    if (!data) return { error: "worshipMusicError" };
    const sync = await syncBulletinWorshipDraft(plan.day, { actor: user.id, only: "music" });
    const bulletinNotice = "error" in sync || sync.view.conflicts.length
      ? "worshipMusicBulletinReview" : sync.view.updated ? "worshipMusicBulletinUpdated" : undefined;
    revalidatePath("/worship");
    return { plan: data as WorshipMusicPlan, bulletinNotice };
  } catch {
    return { error: "worshipMusicError" };
  }
}

// No writes here. The existing version-checked save is the only way to persist.
export async function importMusicDocument(day: string, version: number): Promise<MusicImport | {error: MessageKey}> {
  if (typeof day !== "string" || !isSunday(day) || !Number.isSafeInteger(version) || version < 0)
    return { error: "worshipMusicInvalid" };
  const access = await readWorshipMusicPlan(day);
  if ("error" in access) return access;
  if (!access.plan.editable) return { error: "wwPast" };
  if (access.plan.version !== version) return { error: "worshipMusicChanged" };
  try {
    const text = await musicDocumentText(day);
    if (text === null) return { error: "musicDocDate" };
    return parseMusicDocument(text) ?? { error: "musicDocFormat" };
  } catch {
    return { error: "musicDocUnavailable" };
  }
}
