import type { Slide } from "./slide-design";
import { projectFile } from "./studio-project";
import { prepareArtwork, listTeamProjects, openTeamProject, prepareTeamUpload, type TeamCopy } from "./project-archive";

export async function readCopy(url: string, file: string, bytes?: number) {
  const response = await fetch(url, { cache:"no-store", credentials:"omit", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(60000) });
  if (!response.ok) throw Error("open");
  const blob = await response.blob();
  if ((bytes !== undefined && blob.size !== bytes) || blob.size > 32_000_000) throw Error("size");
  return new File([blob], file, { type:"application/json" });
}

export async function uploadCopy(url: string, file: string, raw: string, replace = false) {
  const body = new Blob([raw], { type: "application/json" });
  if (body.size > 32_000_000) throw Error("size");
  const upload = new FormData();
  upload.append("cacheControl", "0");
  upload.append("", body, file);
  const response = await fetch(url, { method:"PUT", body:upload, credentials:"omit",
    referrerPolicy:"no-referrer", headers:{ "x-upsert": String(replace) }, signal:AbortSignal.timeout(60000) });
  if (!response.ok) throw Error("upload");
}

export async function loadTeamFile(day: string, revision: number, copy: TeamCopy) {
  const source = await openTeamProject(day, revision, copy.file);
  if (source.status !== "ok") return source;
  return { status:"ok", value:await readCopy(source.value, copy.file, copy.bytes) } as const;
}

export async function archiveFinal(day: string, revision: number, raw: string) {
  const target = await prepareTeamUpload(day, revision);
  if (target.status !== "ok") return target;
  await uploadCopy(target.value.url, target.value.file, raw);
  const list = await listTeamProjects(day, revision);
  if (list.status === "ok" && !list.value.some(copy => copy.file === target.value.file)) throw Error("unconfirmed");
  return list;
}

export async function keepArtwork(day: string, revision: number, owner: string, slide: Slide) {
  // Reusing an item moves it to the front without creating another copy.
  const design = slide.finished ? { ...slide, frame:undefined, photo:undefined, artId:undefined } : slide;
  const raw = projectFile(day, revision, [design], false);
  const data = new TextEncoder().encode(slide.finished ?? slide.photo ?? JSON.stringify(JSON.parse(raw).slides[0]));
  const hash = await crypto.subtle.digest("SHA-256", data);
  const file = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("") + ".json";
  const link = await prepareArtwork(day, revision, owner, file);
  if (link.status !== "ok") throw Error("artwork");
  await uploadCopy(link.value, file, raw, true);
}
