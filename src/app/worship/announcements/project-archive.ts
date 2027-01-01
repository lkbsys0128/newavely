"use server";

import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { archiveEnabled, archiveOrigin } from "./archive-settings";
import { checkSlideApproval } from "./slide-action";

const bucket = "newavely-poster-projects";
const limit = 32_000_000;
const filename = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/;

export type TeamCopy = { file: string; savedAt: string; bytes: number };
type Result<T> = { status: "ok"; value: T } | { status: "denied" | "changed" | "unavailable" };

// The normal Preview may inherit production settings. Never use those for team files.
// A signed upload can add one object only. It cannot overwrite any prior save.
async function access<T>(day: string, revision: number, create: boolean,
  run: (storage: SupabaseClient["storage"], folder: string) => Promise<T>,
  empty?: T): Promise<Result<T>> {
  try {
    if (!archiveEnabled()) return { status: "unavailable" };
    const status = await checkSlideApproval(day, revision);
    if (status !== "ok") return { status };
    const { storage } = createClient(archiveOrigin, process.env.POSTER_PREVIEW_STORAGE_KEY!, {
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
    return { status: "ok", value: await run(storage, day + "/r" + revision + "/") };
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
