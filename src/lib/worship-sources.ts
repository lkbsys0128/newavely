import "server-only";
import { createHash } from "node:crypto";
import { announcementSourceUrl, announcementSpreadsheetId, parseAnnouncementCells } from "./bulletin-announcements";
import { readGoogleSheetTabCells, worshipMetadataToken } from "./google-sheets";
import { archiveMatches, matchesSunday, matchesWorshipTitle, scriptRows, type Materials } from "./worship-materials";
import type { Week } from "./weekly-worship";

const songDoc = "1XRkspYWkzw57ZzSTFKpck4GnU3K_N5mUxDgZGjjhu-0";
const slideFolder = "1LxDRG64U6f7xnblBLQgsg_XMax37nLT0";

type Entry = {id: string; name: string; mimeType: string; modifiedTime: string};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function google<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { cache:"no-store", redirect:"error", signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer "+token} });
  if (!res.ok) throw new Error("source");
  return res.json();
}

async function songs(day: string) {
  // Only current top-level tabs: an archived 12/13 might be from a different year.
  const token = await worshipMetadataToken("docs");
  const doc = await google<{tabs?: {tabProperties:{title:string;tabId:string}}[]}>(
    "https://docs.googleapis.com/v1/documents/"+songDoc+"?includeTabsContent=true&fields=tabs(tabProperties(title,tabId))",token);
  if (!doc.tabs) throw new Error("tabs");
  const matches = doc.tabs.map(t=>t.tabProperties).filter(t=>matchesWorshipTitle(t.title,day));
  if (matches.length>1) throw new Error("ambiguous");
  return {tab:matches[0]?.tabId};
}

async function slides(day: string) {
  const token = await worshipMetadataToken("drive");
  const base = "https://www.googleapis.com/drive/v3/files";
  await google(base+"/"+slideFolder+"?supportsAllDrives=true&fields=id",token);
  async function list(parent: string, folders: boolean) {
    if (!/^[a-zA-Z0-9_-]+$/.test(parent)) throw new Error("invalid");
    const files: Entry[] = [];
    let pageToken = "";
    let pages=0;
    do {
      if (++pages>5) throw new Error("too many files");
      const params = new URLSearchParams({q:"'"+parent+"' in parents and trashed=false"+
        (folders ? " and mimeType='application/vnd.google-apps.folder'" : ""),
        fields:"nextPageToken,incompleteSearch,files(id,name,mimeType,modifiedTime)", pageSize:"1000",
        supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
      if (pageToken) params.set("pageToken",pageToken);
      const data = await google<{nextPageToken?:string;incompleteSearch?:boolean;files:Entry[]}>(base+"?"+params,token);
      if (data.incompleteSearch) throw new Error("incomplete");
      files.push(...data.files);
      pageToken=data.nextPageToken ?? "";
    } while (pageToken);
    return files;
  }
  const folders = (await list(slideFolder,true)).filter(f=>matchesWorshipTitle(f.name,day));
  if (folders.length>1) throw new Error("ambiguous");
  if (!folders.length) return {};
  const folder=folders[0].id;
  const files=await list(folder,false);
  function signature(kind:"sermon"|"ads") {
    const matches=files.filter(f=>f.mimeType!=="application/vnd.google-apps.folder" && archiveMatches(f.name,kind))
      .map(f=>f.id+":"+f.modifiedTime).sort();
    return matches.length ? hash(matches) : undefined;
  }
  return {folder,sermonZip:signature("sermon"),adsZip:signature("ads")};
}

export class WorshipSheetError extends Error {
  constructor(readonly issue:NonNullable<Materials["sheetIssue"]>,readonly sheetId:number) {
    super(issue);
  }
}

export async function announcements(day:string) {
  const sheet=await readGoogleSheetTabCells(announcementSpreadsheetId,"이번주 광고");
  let parsed;
  try {
    parsed=parseAnnouncementCells(sheet.cells);
  } catch {
    throw new WorshipSheetError("layout",sheet.sheetId);
  }
  // Service dates belong to section headings, not to event times in the notices.
  for (const section of parsed.sections) {
    const dates=section.name.matchAll(/(?<!\d)(?:\d{4}[년./_-]\s*)?\d{1,2}(?:[월./_-]\s*\d{1,2}|\s+\d{1,2}\s+\d{4})(?!\d)/g);
    for (const date of dates) {
      // Keep the suffix: matchesSunday distinguishes a trailing year from a service time.
      if (!matchesSunday(section.name.slice(date.index),day)) throw new WorshipSheetError("wrong_week",sheet.sheetId);
    }
  }
  if (parsed.warnings.length) throw new WorshipSheetError("ambiguous_link",sheet.sheetId);
  const rows=scriptRows(parsed.sections);
  if (!rows.some(row=>row.phase==="start")) throw new WorshipSheetError("no_opening",sheet.sheetId);
  return {digest:hash([day,sheet.sheetId,parsed.sections]),sheetId:sheet.sheetId,rows};
}

export async function checkWorshipSources(day: string): Promise<Materials> {
  const [music,files,sheet]=await Promise.all([
    songs(day).catch(()=>({docsError:true})),
    slides(day).catch(()=>({driveError:true})),
    announcements(day).then(({digest,sheetId,rows})=>({digest,sheetId,count:rows.length}))
      .catch(error=>error instanceof WorshipSheetError
        ? {sheetError:true,sheetIssue:error.issue,sheetId:error.sheetId} : {sheetError:true}),
  ]);
  return {...music,...files,...sheet};
}

// Google still enforces the viewer's file permissions. Never accept a URL from a task.
export function withLinks(week:Week):Week {
  const {tab,folder,sheetId}=week.materials ?? {};
  const ads=new URL(announcementSourceUrl);
  if (typeof sheetId==="number" && Number.isSafeInteger(sheetId) && sheetId>=0) ads.hash="gid="+sheetId;
  const drive="https://drive.google.com/drive/folders/"+encodeURIComponent(folder || slideFolder);
  return {...week,links:{
    sermon:week.canSermon ? "/sermons" : undefined,
    bulletin:week.canBulletin ? "/bulletin?date="+week.day : undefined,
    music:"https://docs.google.com/document/d/"+songDoc+"/edit"+(tab?"?tab="+encodeURIComponent(tab):""),
    ads:ads.href,sermonSlides:drive,adSlides:drive,
  }};
}
