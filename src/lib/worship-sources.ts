import "server-only";
import { worshipSermonHref } from "./worship-workspaces";
import { createHash } from "node:crypto";
import { announcementSourceUrl, announcementSpreadsheetId, parseAnnouncementCells } from "./bulletin-announcements";
import { readGoogleSheetTabCells, worshipMetadataToken } from "./google-sheets";
import { archiveMatches, isSlideArchive, matchesSunday, matchesWorshipTitle, scriptRows, type Materials } from "./worship-materials";
import type { Week } from "./weekly-worship";
import { announcementWorkspaceHref } from "./announcements";
import { readManagedAnnouncementSnapshot } from "./supabase/announcement-snapshot";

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

type Tab = {tabProperties:{title:string;tabId:string};childTabs?:Tab[]};

async function songTabs(includeArchive = false) {
  const token = await worshipMetadataToken("docs");
  const fields = includeArchive ? "tabs(tabProperties(title,tabId),childTabs(tabProperties(title,tabId)))"
    : "tabs(tabProperties(title,tabId))";
  const doc = await google<{tabs?: Tab[]}>(
    "https://docs.googleapis.com/v1/documents/"+songDoc+"?includeTabsContent=true&fields="+fields,token);
  if (!doc.tabs) throw new Error("tabs");
  return doc.tabs;
}

async function songs(day: string) {
  // Only current top-level tabs: an archived 12/13 might be from a different year.
  const matches = (await songTabs()).map(t=>t.tabProperties).filter(t=>matchesWorshipTitle(t.title,day));
  if (matches.length>1) throw new Error("ambiguous");
  return {tab:matches[0]?.tabId};
}

async function slideDirectory() {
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
  return { folders: await list(slideFolder,true), contents: (id:string)=>list(id,false) };
}

type SlideKind = "sermon" | "ads";
function slideEntry(file:Entry, category?:SlideKind, parent?:string) {
  const folder=file.mimeType==="application/vnd.google-apps.folder";
  const usable=!folder && file.mimeType!=="application/vnd.google-apps.shortcut" && isSlideArchive(file.name);
  const sermon=archiveMatches(file.name,"sermon"), ads=archiveMatches(file.name,"ads");
  return {
    id:file.id, modifiedTime:file.modifiedTime, folder, name:parent ? parent+" / "+file.name : file.name,
    sermon:usable && (category ? category==="sermon" && !ads : sermon),
    ads:usable && (category ? category==="ads" && !sermon : ads),
  };
}

// The team uploads to YYYYMMDD/{설교,광고}. Never recurse into arbitrary
// folders, follow shortcuts, or treat an empty folder as a finished upload.
async function slideInventory(contents:(id:string)=>Promise<Entry[]>, id:string, inspect:boolean) {
  const direct=(await contents(id)).map(file=>slideEntry(file));
  if (!inspect) return {files:direct,incomplete:false};
  const nested=await Promise.all((["sermon","ads"] as const).map(async kind=>{
    const label=kind==="sermon" ? "설교" : "광고";
    const folders=direct.filter(f=>f.folder && f.name.normalize("NFKC").trim()===label);
    if (!folders.length) return [];
    if (folders.length>1) return null;
    const children=await contents(folders[0].id).catch(()=>null);
    return children?.map(file=>slideEntry(file,kind,label)) ?? null;
  }));
  return {files:[...direct,...nested.flatMap(group=>group ?? [])],incomplete:nested.includes(null)};
}

async function slides(day: string) {
  const directory=await slideDirectory();
  const folders = directory.folders.filter(f=>matchesWorshipTitle(f.name,day));
  if (folders.length>1) throw new Error("ambiguous");
  if (!folders.length) return {};
  const folder=folders[0].id;
  const {files,incomplete}=await slideInventory(directory.contents,folder,true);
  if (incomplete) throw new Error("incomplete");
  function signature(kind:"sermon"|"ads") {
    const matches=files.filter(f=>f[kind])
      .map(f=>f.id+":"+f.modifiedTime).sort();
    return matches.length ? hash(matches) : undefined;
  }
  return {folder,sermonZip:signature("sermon"),adsZip:signature("ads")};
}

// Candidates explain nonstandard names but never become synchronization evidence.
function dateCandidate(name:string, day:string) {
  const [,m,d]=day.split("-");
  const label=name.normalize("NFKC").replace(/월/g,"/");
  return new RegExp("(^|[^0-9])0?"+Number(m)+"[ ./_-]+0?"+Number(d)+"(?![0-9])").test(label)
    || label.includes(m+d);
}

async function diagnoseTabs(day:string) {
  const tabs=await songTabs(true);
  const active=tabs.map(tab=>tab.tabProperties.title);
  const matched=active.filter(name=>matchesWorshipTitle(name,day));
  const archived=tabs.filter(tab=>tab.tabProperties.title.trim().toLowerCase()==="archived")
    .flatMap(tab=>tab.childTabs ?? []).map(tab=>tab.tabProperties.title)
    .filter(name=>matchesWorshipTitle(name,day));
  return {matched,archived,candidates:active.filter(name=>!matched.includes(name) && dateCandidate(name,day))};
}

async function diagnoseSlides(day:string) {
  const {folders,contents}=await slideDirectory();
  const matches=folders.filter(folder=>matchesWorshipTitle(folder.name,day));
  const choices=matches.length ? matches : folders.filter(folder=>dateCandidate(folder.name,day));
  // Inspect category folders only under one unambiguous Sunday.
  const items=await Promise.all(choices.slice(0,4).map(async folder=>{
    const inventory=await slideInventory(contents,folder.id,matches.length===1).catch(()=>null);
    const files=inventory?.files;
    return {name:folder.name, incomplete:inventory?.incomplete, count:files?.length, files:files?.slice(0,60).map(file=>({
      name:file.name, folder:file.folder, sermon:file.sermon, ads:file.ads,
    })) ?? null};
  }));
  return {items,matched:matches.length,total:choices.length};
}

export async function diagnoseWorshipSources(day:string) {
  const [music,slides]=await Promise.all([
    diagnoseTabs(day).catch(()=>null),diagnoseSlides(day).catch(()=>null),
  ]);
  return {music,slides};
}

export type WorshipDiagnostics = Awaited<ReturnType<typeof diagnoseWorshipSources>>;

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
  return {digest:hash([day,sheet.sheetId,parsed.sections]),sheetId:sheet.sheetId,rows,parsed};
}

export async function effectiveAnnouncements(day: string) {
  const managed = await readManagedAnnouncementSnapshot(day);
  if (!managed) return announcements(day);
  if (!managed.approved) throw new Error("announcement_awaiting_approval");
  return managed;
}

export async function checkWorshipSources(day: string, early=false, nativeMusic?: Pick<Materials, "tab">,
  managedAds=false): Promise<Materials> {
  const [music,files,sheet]=await Promise.all([
    nativeMusic ?? songs(day).catch(()=>({docsError:true})),
    slides(day).catch(()=>({driveError:true})),
    early ? {} : managedAds ? {sheetError:true} : announcements(day).then(({digest,sheetId,rows})=>({digest,sheetId,count:rows.length}))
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
    sermon:week.canSermon ? worshipSermonHref(week.day) : undefined,
    bulletin:week.canBulletin ? "/bulletin?date="+week.day : undefined,
    music:"https://docs.google.com/document/d/"+songDoc+"/edit"+(tab?"?tab="+encodeURIComponent(tab):""),
    ads:week.materials?.managedAds ? announcementWorkspaceHref(week.day) : ads.href,sermonSlides:drive,adSlides:drive,
  }};
}

// Keep body reads separate from the metadata-only worship dashboard. No child
// tabs (archives), formatting, URLs or caller-supplied document IDs.
export async function musicDocumentText(day: string) {
  type Block = { paragraph?: { elements?: {textRun?: {content?: string}}[] } };
  type MusicTab = Tab & { documentTab?: {body?: {content?: Block[]}} };
  const token = await worshipMetadataToken("docs");
  const fields = "tabs(tabProperties(title,tabId),documentTab(body(content(paragraph(elements(textRun(content)))))))";
  const doc = await google<{tabs?: MusicTab[]}>(
    "https://docs.googleapis.com/v1/documents/"+songDoc+"?includeTabsContent=true&fields="+fields+
    "&suggestionsViewMode=PREVIEW_WITHOUT_SUGGESTIONS",token);
  const matches = doc.tabs?.filter(tab => matchesWorshipTitle(tab.tabProperties.title,day));
  if (matches?.length !== 1) return null;
  const blocks = matches[0].documentTab?.body?.content ?? [];
  return blocks.map(block => (block.paragraph?.elements ?? []).map(e=>e.textRun?.content ?? "").join("")
    .replace(/\n$/,"")).join("\n");
}
