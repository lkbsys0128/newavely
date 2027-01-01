import "server-only";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createServiceRoleClient } from "./supabase/service-role";
import { allAnnouncementRows } from "./bulletin-announcements";
import { emptyBulletinContent, validBulletinContent, type BulletinContent } from "./bulletin-content";
import { parseBibleLink } from "./bible-links";
import { upcomingSunday } from "./sermons";
import { seattleDate } from "./prayer-meetings";
import { isSunday, shiftWeek } from "./weekly-worship";
import { effectiveAnnouncements } from "./worship-sources";
import { reconcileBulletinWorship, type BulletinSyncChoice, type BulletinSyncConflict,
  type BulletinSyncHistory, type BulletinWorshipSources } from "./bulletin-worship-sync";

type CheckedAds = Awaited<ReturnType<typeof effectiveAnnouncements>>;
export type BulletinSyncSnapshot = {
  source: {
    sermon: { id: string; version: number; title: string; passage: string; url: string } | null;
    adsDigest: string | null;
    musicTitles?: string[] | null;
  };
  draft: { title: string; content: BulletinContent | null; version: number; imageOnly: boolean } | null;
  history: { revision: number; entries: BulletinSyncHistory } | null;
};
export type BulletinSyncView = { token: string; conflicts: BulletinSyncConflict[]; updated: number; atCapacity: boolean; adsUnavailable: boolean };
export type BulletinSyncResult = { view: BulletinSyncView } | { error: "unavailable" | "closed" | "image" | "stale" | "forbidden" };
type Review = { token: string; choices: ReadonlyMap<string, BulletinSyncChoice> };
type SyncOptions = { actor?: string; review?: Review; ads?: CheckedAds; only?: "sermon" | "music" };

const fingerprint = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");

async function checkedAnnouncements(day: string, digest: string, checked?: CheckedAds) {
  const result = checked?.digest === digest ? checked : await effectiveAnnouncements(day);
  if (result.digest !== digest) throw new Error("announcement_changed");
  // The existing bulletin link review stays explicit. Only ad text is
  // eligible for unattended import from the confirmed sheet.
  const rows = allAnnouncementRows(result.parsed).map(row => ({
    key: "worship-ad-" + fingerprint(row.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()),
    row: { ...row, url: "" },
  }));
  if (new Set(rows.map(({ key }) => key)).size !== rows.length) throw new Error("duplicate_announcement_titles");
  return rows;
}

export async function syncBulletinWorshipDraft(day: string, options: SyncOptions = {}): Promise<BulletinSyncResult> {
  const sunday = upcomingSunday(seattleDate());
  if (!isSunday(day) || day < sunday || day > shiftWeek(sunday, 1)) return { error: "closed" };
  try {
    const db = createServiceRoleClient();
    for (let attempt = 0; attempt < 3; attempt++) {
      const read = await db.rpc("read_bulletin_worship_sync", { p_day: day });
      if (read.error) return { error: "unavailable" };
      const snapshot = read.data as BulletinSyncSnapshot | null;
      if (!snapshot) return { error: "closed" };
      if (snapshot.draft?.imageOnly) return { error: "image" };
      const { source, draft, history } = snapshot;
      if (options.only === "music" && !source.musicTitles) return { error: "unavailable" };
      const version = draft?.version ?? 0;
      const revision = history?.revision ?? 0;
      const sources: BulletinWorshipSources = {};
      if (options.only !== "music" && source.sermon?.title && source.sermon.passage && parseBibleLink(source.sermon.url)) {
        const { title, passage, url } = source.sermon;
        sources.sermon = { title, passage, url };
      }
      if (options.only !== "sermon" && source.musicTitles) sources.musicTitles = source.musicTitles;
      let adsUnavailable = false;
      if (source.adsDigest && !options.only) {
        try { sources.announcements = await checkedAnnouncements(day, source.adsDigest, options.ads); }
        catch { adsUnavailable = true; }
      }

      const tokenFor = (version: number, revision: number) =>
        fingerprint([day, version, revision, source, sources]);
      if (options.review && options.review.token !== tokenFor(version, revision)) return { error: "stale" };

      const tracked = history?.entries ?? {};
      const plan = reconcileBulletinWorship(draft?.content ?? emptyBulletinContent(day), tracked, sources, options.review?.choices);
      let token = tokenFor(version, revision);
      if (plan.updated || JSON.stringify(plan.entries) !== JSON.stringify(tracked)) {
        if (!validBulletinContent(plan.content)) return { error: "unavailable" };
        const save = await db.rpc("commit_bulletin_worship_sync", {
          p_day: day, p_version: version, p_revision: revision, p_source: source,
          p_content: plan.content, p_entries: plan.entries, p_actor: options.actor ?? null,
        });
        if (save.error?.code === "40001") {
          if (options.review) return { error: "stale" };
          continue;
        }
        if (save.error || !save.data) return { error: "unavailable" };
        token = tokenFor(save.data.version, save.data.revision);
        if (save.data.changed) revalidatePath("/bulletin");
      }
      const { conflicts, updated, atCapacity } = plan;
      return { view: { token, conflicts, updated, atCapacity, adsUnavailable } };
    }
    return { error: "stale" };
  } catch {
    return { error: "unavailable" };
  }
}
