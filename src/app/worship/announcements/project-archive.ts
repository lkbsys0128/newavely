"use server";

import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { archiveEnabled, archiveOrigin, productionArchive } from "./archive-settings";
import { isSunday } from "@/lib/weekly-worship";
import { checkSlideApproval, readSlideSource } from "./slide-action";

const bucket = "newavely-poster-projects";
const limit = 32_000_000;
const filename = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/;

export type TeamCopy = { file: string; savedAt: string; bytes: number };
type Result<T> = { status: "ok"; value: T } | { status: "denied" | "changed" | "unavailable" };

// The normal Preview may inherit production settings. Never use those for team files.
// Team copies are immutable. Private saves can replace only the caller’s own file.
async function access<T>(day: string, revision: number, create: boolean,
  run: (storage: SupabaseClient["storage"], folder: string) => Promise<T>,
  empty?: T, draftOwner?: string): Promise<Result<T>> {
  try {
    if (!archiveEnabled()) return { status: "unavailable" };
    let folder = "";
    if (draftOwner !== undefined) {
      const { getRequestAuth } = await import("@/lib/supabase/request-auth");
      const { user, error } = await getRequestAuth();
      if (error || !user || user.id !== draftOwner) return { status: "denied" };
      const source = await readSlideSource(day);
      if (!source) return { status: "denied" };
      if (source.revision !== revision) return { status: "changed" };
      folder = "drafts/" + user.id + "/" + day + "/";
    } else {
      const status = await checkSlideApproval(day, revision);
      if (status !== "ok") return { status };
      folder = day + "/r" + revision + "/";
    }
    const { storage } = productionArchive()
      ? (await import("@/lib/supabase/service-role")).createServiceRoleClient()
      : createClient(archiveOrigin, process.env.POSTER_PREVIEW_STORAGE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    let info = await storage.getBucket(bucket);
    if (info.error && (String(info.error.statusCode) === "404" || info.error.message === "Bucket not found")) {
      if (!create && empty !== undefined) return { status: "ok", value: empty };
      if (create) {
        await storage.createBucket(bucket, { public: false, allowedMimeTypes: ["application/json"], fileSizeLimit: limit });
        // Also handle simultaneous first saves. Verify the actual bucket in either case.
        info = await storage.getBucket(bucket);
      }
    }
    const settings = info.data;
    if (info.error || settings?.public !== false || !settings.file_size_limit ||
        Number(settings.file_size_limit) > limit || settings.allowed_mime_types?.length !== 1 ||
        settings.allowed_mime_types[0] !== "application/json") return { status: "unavailable" };
    return { status: "ok", value: await run(storage, folder) };
  } catch {
    return { status: "unavailable" };
  }
}

export async function listTeamProjects(day: string, revision: number) {
  return access<TeamCopy[]>(day, revision, false, async (storage, folder) => {
    const { data, error } = await storage.from(bucket).list(folder.slice(0, -1), {
      limit: 10, sortBy: { column: "created_at", order: "desc" },
    });
    if (error) throw error;
    return data.flatMap(item => {
      const bytes = Number(item.metadata?.size);
      return filename.test(item.name) && item.created_at && Number.isFinite(Date.parse(item.created_at)) && bytes > 0 && bytes <= limit
        ? [{ file: item.name, savedAt: item.created_at, bytes }] : [];
    });
  }, []);
}

export async function prepareTeamUpload(day: string, revision: number) {
  return access(day, revision, true, async (storage, folder) => {
    const file = randomUUID() + ".json";
    const { data, error } = await storage.from(bucket).createSignedUploadUrl(folder + file, { upsert: false });
    if (error) throw error;
    return { file, url: data.signedUrl };
  });
}

export async function openTeamProject(day: string, revision: number, file: string) {
  if (typeof file !== "string" || !filename.test(file)) return { status: "denied" } as const;
  return access(day, revision, false, async (storage, folder) => {
    const { data, error } = await storage.from(bucket).createSignedUrl(folder + file, 30);
    if (error) throw error;
    return data.signedUrl;
  });
}

// Only return Sunday folder names. Opening a week requires a fresh approval
// check for that exact date and revision, including when browsing history.
export async function archiveDays(day: string, owner: string, revision: number) {
  if (!owner || typeof owner !== "string") return { status: "denied" } as const;
  return access<string[]>(day, revision, false, async storage => {
    const { data, error } = await storage.from(bucket).list("", {
      limit: 105, sortBy: { column: "name", order: "desc" },
    });
    if (error) throw error;
    return data.filter(item => !item.id && isSunday(item.name) && item.name <= day).map(item => item.name);
  }, [], owner);
}

export async function pastProjects(day: string) {
  if (!archiveEnabled()) return null;
  const source = await readSlideSource(day);
  if (!source?.approved || !source.approvedAt) return null;
  const result = await listTeamProjects(day, source.revision);
  return result.status === "ok" ? { revision: source.revision, copies: result.value } : null;
}

// One private recovery slot per account and Sunday. Never issue a token for
// another account. Check for other saves before signing a replacement.
export async function personalProject(day: string, revision: number, owner: string,
  action: "inspect" | "open" | "write", expected?: string) {
  if (!owner || typeof owner !== "string" || !["inspect","open","write"].includes(action))
    return { status: "denied" } as const;
  return access<{ stamp: string; url?: string; conflict?: boolean }>(day, revision, action === "write",
    async (storage, folder) => {
      const store = storage.from(bucket);
      const { data, error } = await store.list(folder.slice(0,-1), { limit: 1 });
      if (error) throw error;
      const stamp = data[0]?.updated_at ?? "";
      if (action === "inspect") return { stamp };
      if (stamp !== expected || (!stamp && action === "open")) return { stamp, conflict: true };
      const path = folder + "current.json";
      const link = action === "open" ? await store.createSignedUrl(path, 30)
        : await store.createSignedUploadUrl(path, { upsert: !!stamp });
      if (link.error) throw link.error;
      return { stamp, url: link.data.signedUrl };
    }, { stamp: "" }, owner);
}

// A personal upload is not a team approval. Keys are scoped to the signed-in
// operator, independent of the selected week. Reuse updates the same object.
export async function recentArtwork(day: string, revision: number, owner: string, offset = 0) {
  if (!owner || typeof owner !== "string" || !Number.isSafeInteger(offset) || offset < 0)
    return { status: "denied" } as const;
  return access<(TeamCopy & { url: string })[]>(day, revision, false, async storage => {
    const { data, error } = await storage.from(bucket).list("artwork/" + owner, {
      offset, limit: 12, sortBy: { column: "updated_at", order: "desc" },
    });
    if (error) throw error;
    const files = data.flatMap(item => {
      const bytes = Number(item.metadata?.size);
      return /^[a-f0-9]{64}\.json$/.test(item.name) && item.updated_at && bytes > 0 && bytes <= limit
        ? [{ file: item.name, savedAt: item.updated_at, bytes }] : [];
    });
    if (!files.length) return [];
    const links = await storage.from(bucket).createSignedUrls(files.map(f => "artwork/" + owner + "/" + f.file), 120);
    if (links.error) throw links.error;
    return files.map((file,i) => {
      const url = links.data[i]?.signedUrl;
      if (!url) throw Error("sign");
      return { ...file, url };
    });
  }, [], owner);
}

export async function prepareArtwork(day: string, revision: number, owner: string, file: string) {
  if (!owner || typeof owner !== "string" || typeof file !== "string" ||
      !/^[a-f0-9]{64}\.json$/.test(file))
    return { status: "denied" } as const;
  return access(day, revision, true, async storage => {
    const store = storage.from(bucket);
    const path = "artwork/" + owner + "/" + file;
    const link = await store.createSignedUploadUrl(path, { upsert: true });
    if (link.error) throw link.error;
    return link.data.signedUrl;
  }, undefined, owner);
}
