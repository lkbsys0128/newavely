"use client";

import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";

import { MemberNames } from "@/components/member-name";
import { useAnnouncementUpdate } from "./announcement-updates";
import { PageShare } from "@/components/prayer-share";


import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Undo2, FolderOpen, ChevronDown, ChevronLeft, ChevronRight, Clock3, Music2, Megaphone, Presentation, GalleryHorizontalEnd, Newspaper, ListMusic, RefreshCw, ExternalLink, CloudDownload, ScanSearch } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { isSunday, labels, recentSteps, shiftWeek, stateLabels, steps,
  type Step, type Task, type Update, type Week } from "@/lib/weekly-worship";
import { adsConfirmed, materialLabel, needsReview, sheetErrorLabel, type Notice } from "@/lib/worship-materials";
import { isSlideTask, worshipTaskProgress, worshipTaskStatus, worshipWaitsForAds } from "@/lib/worship-progress";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { cueHref, ministryTeamHref, tasksForWorshipView, worshipHref, worshipSermonHref, worshipTaskView, worshipTeamIds, worshipTeams,
  type WorshipPreviewParams, type WorshipTeam, type WorshipView } from "@/lib/worship-workspaces";
import { WorshipTaskStatusForm } from "./worship-task-status-form";
import { TaskSegments, TaskStatus } from "./task-progress";
import { WorshipProgressShare } from "./worship-progress-share";
import { WorshipOverview, WorshipTeamShortcuts } from "./worship-overview";
import { readWorshipTeamWeek, refreshWorshipWeek, setNextWorshipOpen, worshipAction } from "./actions";
import { publicationIssue, type ScriptPosition } from "@/lib/worship-mc";
import type { Fallback } from "@/lib/worship-script-ai";
import { ScriptWriter, type ScriptSample } from "./script-writer";
import { CopyScript, ReviewFlags, ScriptText } from "./script-reader";
import { ScriptEditor, ScriptReader } from "./script-editor";
import { saveAndPublishScript } from "./script-publication";
import { WorshipMusicEditor } from "./worship-music-editor";
import { ServiceIllustration } from "./service-illustration";
import type { MaterialFiles } from "./material-files";
import { WorshipMaterialDownloads } from "./worship-material-downloads";
import type { WorshipMusicPlan } from "@/lib/worship-music";
import type { WorshipSongExport, WorshipSongExportList } from "@/lib/worship-song-export";
import css from "./worship.module.css";

import type { Slot } from "@/lib/worship-duties";
import { PrayerEditor } from "./prayer-assignment";
import type { PrayerAssignment } from "./prayer-actions";
import { MinistryTeamRoster } from "./ministry-team-roster";
import { DutyManager } from "./duty-manager";

const serviceIcons: Partial<Record<Step, typeof Megaphone>> = { ads: Megaphone, sermonSlides: Presentation, adSlides: GalleryHorizontalEnd, bulletin: Newspaper };

function fields(task?:Task):Update {
  return {state:task?.state ?? "todo", assignee:task?.assignee ?? "", note:task?.note ?? "", script:task?.script, host:task?.host};
}

type BoardProps = {
  initial: Week;
  tips?: React.ReactNode;
  roster?: Slot[] | null;
  teamRoster?: string[] | null;
  prayer?: { initial: PrayerAssignment | null; canPublish: boolean };
  current: string;
  team?: WorshipTeam;
  task?: Step;
  preview?: Notice[];
  previewParams?: WorshipPreviewParams;
  scriptSample?: ScriptSample;
  canOpenAds?: boolean;
  permittedTeams?: readonly WorshipTeam[];
  musicPlan?: WorshipMusicPlan;
  songExports?: WorshipSongExportList;
  previewSongs?: readonly WorshipSongExport[];
  slidePreview?: boolean;
  materialFiles?: MaterialFiles;
  canSyncBulletin?: boolean;
  canDiagnose?: boolean;
};

function taskFields(week: Week, key: Step) {
  const value = fields(week.tasks[key]);
  if ((key === "sermon" && week.sermon === "ready") ||
      (key === "ads" && needsReview(week, key)) || (isSlideTask(key) && value.state === "done")) {
    value.state = worshipTaskProgress(week, key);
  }
  return value;
}

export function WorshipBoard({ initial, current, tips, roster, teamRoster, prayer, team, task, musicPlan, songExports, previewSongs,
  preview, previewParams, scriptSample, permittedTeams, materialFiles, canDiagnose = false, slidePreview = false, canSyncBulletin = false, canOpenAds = false }: BoardProps) {
  const { locale, t } = useLanguage();
  const [savedTask, setSavedTask] = useState<Step>();
  const taskButtons = useRef<Partial<Record<Step, HTMLButtonElement | null>>>({});
  const router = useRouter();
  const scopedTeam = permittedTeams ? team : undefined;
  const service = team === "service";
  const teamMasthead = service || team === "music";
  const allowAdsLink = canOpenAds || !!preview;
  const [week, setWeek] = useState(initial);
  const [open, setOpen] = useState<Step | undefined>(
    task === "bulletin" || (service && allowAdsLink && task === "ads" && (initial.materials?.managedAds || scopedTeam)) ||
    (task === "music" && musicPlan) || (task==="script" && initial.tasks.script?.state==="done" &&
      initial.tasks.script.published && !needsReview(initial,"script") && adsConfirmed(initial)) ? undefined : task);
  const [draft, setDraft] = useState<Update>(() => task ? taskFields(initial, task) : fields());
  const [verified,setVerified]=useState(false);
  const [busy,setBusy]=useState(false);
  const [greetingEditingBusy,setGreetingEditingBusy]=useState(false);
  const [checking,setChecking]=useState(false);
  const [refreshFailed,setRefreshFailed]=useState(false);
  const [musicEditing, setMusicEditing] = useState(false);
  const [prayerDirty, setPrayerDirty] = useState(false);
  const [musicDirty, setMusicDirty] = useState(false);
  const [fallbacks,setFallbacks]=useState<Fallback[]>([]);
  const [notice,setNotice]=useState<MessageKey>();
  const [position,setPosition]=useState<ScriptPosition>();
  const [error,setError]=useState<MessageKey>();
  const { day, tasks } = week;
  const showMaterialDownloads = service && (!week.overviewTeams || week.overviewTeams.includes("service"));
  const editor = week.editor && day >= current;
  const availableTeams = (permittedTeams ?? week.overviewTeams ?? worshipTeamIds).filter(id => tasksForWorshipView(id).length > 0);
  const assigned = (key: Step) => day >= current && !!week.editableSteps?.includes(key);
  const scriptEditor = editor || assigned("script");
  const editingStep = editor || (!!open && assigned(open));
  const limitedDates = !!week.overviewTeams && !availableTeams.length && !canOpenAds;
  const canEditSetlist = team === "music" && musicPlan?.editable === true;
  const dashboard = !team && !task;
  const showPrayer = prayer && (dashboard || service) && day >= current && week.canBulletin && week.basis?.bulletin;
  const hostPage = task === "script";
  const [newAds, clearUpdate] = useAnnouncementUpdate(day, hostPage && editor && !preview);
  const script = tasks.script;
  const scriptClean = hostPage && JSON.stringify(draft) === JSON.stringify(fields(script));
  const finalScript = hostPage && !needsReview(week, "script") && adsConfirmed(week) ? script?.published : undefined;
  const teamTasks = team ? tasksForWorshipView(team) : [];
  const shownTasks = team ? teamTasks.filter(key => (key !== "music" || !musicPlan) &&
    (!week.overviewTeams || week.overviewTeams.includes(team) || week.dutySteps?.includes(key))) : task ? [task] : [];
  const done = steps.filter(key => worshipTaskProgress(week, key) === "done").length;
  const { materials, checked } = week;
  const showSheetIssue = (dashboard || service) && materials?.sheetIssue;
  // The source trigger also sets sheetError for a managed draft awaiting approval.
  const sheetFailed = materials?.sheetError && !materials.managedAds && !materials.sheetIssue && !scopedTeam;
  const incomplete = dashboard ? materials?.docsError || materials?.driveError || sheetFailed
    : service ? materials?.driveError || sheetFailed
    : team === "music" && !musicPlan?.version && materials?.docsError;
  const showTeamSourceTools = (team === "music" || service) &&
    (incomplete || showSheetIssue || refreshFailed || (service && materials?.docsError));
  const directAds = service && allowAdsLink && Boolean(materials?.managedAds || scopedTeam);
  const teamDone = shownTasks.filter(key => worshipTaskProgress(week, key) === "done").length;
  const recent = recentSteps(tasks).filter(key => key !== "bulletin" && key !== "ads" && key !== "music");
  const isCurrent = current === day;
  const early = day > current;
  const previousDay = shiftWeek(day, -1);
  const nextDay = shiftWeek(day, 1);
  const canAdvance = day < current || (isCurrent && week.nextOpen);
  const taskForOtherWeek = team ? undefined : task;
  const demoKey = previewParams ? `newavely:worship-preview:${new URLSearchParams(previewParams)}:${initial.day}` : undefined;

  useEffect(() => {
    if (!demoKey) return;
    const restore = window.setTimeout(() => {
      try {
        const snapshot = sessionStorage.getItem(demoKey);
        if (!snapshot) return;
        const saved = JSON.parse(snapshot) as Week;
        if (saved.day !== initial.day || saved.editor !== initial.editor) return;
        setWeek(saved);
        if (task) setDraft(taskFields(saved, task));
        if (task==="script") setOpen(saved.tasks.script?.state==="done" && saved.tasks.script.published &&
          !needsReview(saved,task) && adsConfirmed(saved) ? undefined : task);
      } catch {
        // Preview storage can be unavailable in a protected browser context.
      }
    }, 0);
    return () => window.clearTimeout(restore);
  }, [demoKey, initial.day, initial.editor, task]);

  useEffect(() => {
    if (savedTask && !busy) taskButtons.current[savedTask]?.focus();
  }, [busy, savedTask]);

  function updateWeek(next: Week) {
    setWeek(next);
    if (!demoKey) return;
    try {
      sessionStorage.setItem(demoKey, JSON.stringify(next));
    } catch {
      // Preview-only state is optional.
    }
  }

  function onOverwrite(next:Week,issues:Fallback[]) {
    updateWeek(next);
    setDraft(fields(next.tasks.script));
    setFallbacks(issues);
    setOpen("script");
    setVerified(false);
    setError(undefined);
    setNotice("mcOverwriteSaved");
  }

  const hrefFor = (view: WorshipView = {}, date = day) => worshipHref(view, date, previewParams);
  const adsPage = preview
    ? "/worship/preview/announcements?" + new URLSearchParams({
      date: day, role: editor ? "owner" : "reader", ...(previewParams?.first && { first: "1" }),
      ...(scopedTeam && { teamOnly: "1" }),
    })
    : canOpenAds ? announcementWorkspaceHref(day) : undefined;
  const studioHref = service && (slidePreview || !!preview) && adsPage
    ? adsPage + "&studio=1#approved-slides" : undefined;
  function bulletinHref() {
    if (preview) return editor ? "/worship/preview/bulletin-sync" : undefined;
    if (week.bulletin) return week.links?.bulletin;
    // Opening a missing date normally falls back to the latest issue.
    if (canSyncBulletin) return `/bulletin?date=${day}&worshipSync=1#worship-bulletin-sync`;
  }
  function taskHrefFor(key: Step) {
    if (key === "ads" && adsPage && (day >= current || materials?.managedAds)) return adsPage;
    if (key === "sermon" && week.canSermon && week.sermon) {
      return preview ? worshipHref({}, day, { ...previewParams, view: "sermon" }) : worshipSermonHref(day);
    }
    return hrefFor(worshipTaskView(key));
  }
  const paused=!!preview || day<current || busy || !!open || musicEditing;
  const directLanding = task === "bulletin" || (directAds && task === "ads");
  useEffect(()=>{
    if (paused) return;
    let stopped=false;
    let running=false;
    let timer:number;
    function schedule(delay:number) {
      window.clearTimeout(timer);
      if (!stopped && !document.hidden && navigator.onLine) timer=window.setTimeout(refresh,delay);
    }
    async function refresh() {
      if (stopped || running || document.hidden || !navigator.onLine) return;
      running=true;
      try {
        const result:Awaited<ReturnType<typeof worshipAction>> = scopedTeam ? await readWorshipTeamWeek(day, scopedTeam)
          : early ? await worshipAction({day}) : await refreshWorshipWeek();
        if (stopped || document.hidden) return;
        if ("error" in result) {
          if (result.error==="wwForbidden") window.location.replace("/");
          if (result.error==="wwLocked") window.location.replace(worshipHref({ team, task }, current));
          setRefreshFailed(true);
          return;
        }
        if (result.week.day!==day || (early && result.week.currentSunday!==current)) {
          window.location.replace(worshipHref({ team, task }, current));
          return;
        }
        setWeek(result.week);
        // A published script can become stale while this page is open.
        if (task==="script" && (result.week.editor || result.week.editableSteps?.includes("script")) &&
            (needsReview(result.week,"script") || !result.week.tasks.script?.published || !adsConfirmed(result.week))) {
          setDraft(taskFields(result.week,"script"));
          setOpen("script");
        }
        setRefreshFailed(false);
      } catch {
        if (!stopped) setRefreshFailed(true);
      } finally {
        running=false;
        schedule(60_000);
      }
    }
    const resume=()=>schedule(0);
    // The direct link replaces an initially open panel. Reuse the server snapshot on arrival.
    if (directLanding) schedule(60_000);
    else resume();
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    return ()=>{
      stopped=true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
    };
  },[paused,day,early,current,team,task,scopedTeam,directLanding]);
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"UTC",month:"long",day:"numeric",year:day.slice(0, 4) === current.slice(0, 4) ? undefined : "numeric",
    weekday:locale==="ko"?undefined:"short",
  }).format(new Date(day+"T12:00:00Z"))+(locale==="ko"?" 주일":"");
  const stamp=(task:Pick<Task,"at">)=>new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"America/Los_Angeles",month:"numeric",day:"numeric",hour:"numeric", hour12: true,minute:"2-digit",
  }).format(new Date(task.at));

  const taskDirty = !!open && editingStep && JSON.stringify(draft) !== JSON.stringify(taskFields(week, open));
  useUnsavedDraftGuard(prayerDirty || musicDirty || taskDirty, t("wwDiscard"));
  function canLeave(navigating = true) {
    return !(taskDirty || musicDirty || (navigating && prayerDirty)) || window.confirm(t("wwDiscard"));
  }
  // The shared capture guard handles dirty navigation, so links only check busy state.
  function beforeNavigate(event: { preventDefault: () => void }) {
    if (busy) event.preventDefault();
  }
  function toggle(key:Step, focusRow = false) {
    if (!canLeave(false)) return;
    if (focusRow) taskButtons.current[key]?.focus();
    setSavedTask(undefined);
    setOpen(open===key ? undefined : key);
    setDraft(taskFields(week, key));
    setVerified(false);
    setError(undefined);
    setNotice(undefined);
  }

  async function toggleOpening() {
    if (busy || open || !isCurrent || !week.canManageOpening) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const nextOpen=!week.nextOpen;
      if (preview) {
        updateWeek({ ...week, nextOpen });
      } else {
        const result=await setNextWorshipOpen(nextDay,nextOpen);
        if ("error" in result) setError(result.error);
        else setWeek(result.week);
      }
    } catch { setError("wwError"); }
    finally { setBusy(false); }
  }

  async function change(key?: Step, sync = false, publish?: "standard"|"manualReview") {
    if (busy || (!key && !canLeave(false))) return;
    setSavedTask(undefined);
    setBusy(true);
    setChecking(sync);
    setPosition(undefined);
    setError(undefined);
    setNotice(undefined);
    try {
      const update=key ? {key, revision:tasks[key]?.revision ?? 0, ...draft,
        ...(isSlideTask(key) && {state:worshipTaskProgress(week,key) === "done" ? "todo" as const : "done" as const}),
        ...(key==="script" && {state:publish?"done" as const:"review" as const,reviewed:!!publish}),
        ...(publish==="manualReview" && draft.host && {host:{...draft.host,manual:true as const}}),
        basis:week.basis?.[key],digest:preview?undefined:materials?.digest} : undefined;
      let next=week;
      let syncDeferred = false;
      if (preview && !update) {
        if (sync && editor && early) {
          next={...next,checked:new Date().toISOString(),materials:{sheetPending:true,tab:"sample",sermonZip:"sample"}};
        } else if (sync && editor) {
          const digest="revised";
          next={...next,checked:new Date().toISOString(),materials:{...materials,digest,count:preview.length+1,
              sheetError:undefined,sheetIssue:undefined},
            basis:{...week.basis,ads:digest,bulletin:digest,adSlides:digest,script:digest}};
        }
      } else {
        const submit: (value: Parameters<typeof worshipAction>[0]["update"]) => ReturnType<typeof worshipAction> = async value => {
          if (!preview) return scopedTeam ? readWorshipTeamWeek(day, scopedTeam)
            : worshipAction({day,update:value,sync:sync ? week.sourceRevision ?? 0 : undefined});
          if (!value || !editor) return {error:"wwForbidden"};
          const release=value.key==="script" && value.state==="done";
          if (release && value.host) {
            let position:ScriptPosition | undefined;
            const issue=publicationIssue(value.host,value.script ?? "",preview,at=>{position=at;});
            if (issue) return {error:issue,position};
          }
          const task:Task={...draft,host:value.host,state:value.state,published:release?value.script:next.tasks[value.key]?.published,
            note:draft.note.trim(),assignee:draft.assignee.trim(),revision:value.revision+1,
            basis:value.basis,at:new Date().toISOString(),who:t("wwDemo")};
          return {week:{...next,tasks:{...next.tasks,[value.key]:task},
            versions:value.key==="script"?[task,...(next.versions ?? [])]:next.versions}};
        };
        const result=publish && update && (!scriptClean || publish==="manualReview")
          ? await saveAndPublishScript(update,submit,saved=>{
            next=saved;
            updateWeek(saved);
            setDraft(fields(saved.tasks.script));
          })
          : await submit(update);
        if ("error" in result) {
          if (result.error==="wwForbidden") window.location.replace("/");
          setPosition(result.position);
          setError(result.error);
          return;
        }
        next=result.week;
        syncDeferred = "syncDeferred" in result && Boolean(result.syncDeferred);
      }
      updateWeek(next);
      setRefreshFailed(false);
      setVerified(false);
      if (hostPage && !publish) {
        clearUpdate();
        setDraft(fields(next.tasks.script));
        setOpen(next.tasks.script?.state==="done" && next.tasks.script.published &&
          !needsReview(next,"script") && adsConfirmed(next) ? undefined : "script");
      } else if (sync && open && isSlideTask(open)) {
        setDraft(taskFields(next, open));
      } else {
        setOpen(undefined);
        if (key && !hostPage) setSavedTask(key);
      }
      setNotice(syncDeferred ? "worshipSyncSourceSaved" : key ? "wwSaved" : "wwRefreshed");
    } catch {
      setError("wwError");
    } finally {
      setBusy(false);
      setChecking(false);
    }
  }

  const sources = <div className={css.sources}>
    <small>{checked ? <>{t("wwChecked")} <time dateTime={checked}>{stamp({at:checked})} PT</time></> : t("wwUnchecked")}</small>
    <button className={css.icon} type="button" disabled={busy} onClick={()=>change()}
      title={t("wwReload")} aria-label={t("wwReload")}><RefreshCw size={17} aria-hidden /></button>
    {canDiagnose && <a href={"/worship?date="+day+"&diagnose=1"} target="_blank" rel="noopener noreferrer">
      <ScanSearch size={16} aria-hidden/>{t("wwDiagnose")}
    </a>}
    {editor && <button type="button" disabled={busy} onClick={()=>change(undefined,true)}
      title={t(preview?"wwSampleSync":"wwSync")}>
      <CloudDownload size={16} aria-hidden/>{t(checking?"wwSyncing":"wwSync")}
    </button>}
  </div>;
  const teamPicker = team && availableTeams.includes(team) && availableTeams.length > 1 && <label className={css.teamPicker}>
    <span>{t("wwSwitchTeam")}</span>
    {teamMasthead && <ChevronDown size={16} aria-hidden/>}
    <select value={team} disabled={busy} onChange={event => {
      const selected = availableTeams.find(id => id === event.target.value);
      if (selected && canLeave()) router.push(hrefFor({ team: selected }));
    }}>
      {availableTeams.map(id => <option key={id} value={id}>{t(worshipTeams[id].title)}</option>)}
    </select>
  </label>;
  const heading = team ? worshipTeams[team].title : task ? (task === "script" ? "wwScriptText" : labels[task][0]) : "wwProgressTitle";
  const localEdit = hostPage ? scriptEditor && isCurrent : team ? shownTasks.some(assigned) : task ? assigned(task) : !!week.editableSteps?.length;
  const teamNames = team && !task && teamRoster !== undefined && <MinistryTeamRoster names={teamRoster} />;
  const helpEditable = team === "music" ? canEditSetlist : localEdit || (editor && (!hostPage || isCurrent));
  return <div className={`${css.board} ${dashboard ? css.dashboard : ""}`} lang={locale}
    data-team={team} data-with-songs={service && songExports ? true : undefined} data-with-materials={showMaterialDownloads ? true : undefined}
    data-help-mode={dashboard && week.canManageOpening && day >= current ? "manage" : helpEditable ? "edit" : undefined}
    aria-busy={busy} data-pwa-blocked={musicDirty || prayerDirty || (editingStep && !!open)} data-editor-active={editingStep && open ? "true" : undefined}>
    <header>
      {!dashboard && (!scopedTeam || (teamMasthead && teamPicker)) && <nav className={css.workspaceNav} aria-label={t("wwProgressTitle")}>
        {!scopedTeam && <Link href={hrefFor()} prefetch={false} onNavigate={beforeNavigate}>
          <ArrowLeft size={16} aria-hidden />{t("wwBackToBoard")}
        </Link>}
        {teamMasthead && teamPicker}
      </nav>}
      <div data-help-row className={css.workspaceHeader}>
        <div className={teamMasthead ? css.teamTitle : dashboard ? css.overviewTitle : undefined}>
          <h1>{t(heading)}<TitleHelp /></h1>
          {dashboard && <WorshipProgressShare day={day} />}
          {team && !teamMasthead && <p>{t(worshipTeams[team].description)}</p>}
        </div>
        <div className={css.date}>
          {!limitedDates && isSunday(previousDay) ? <Link className={css.icon} aria-label={t("wwPrevious")} title={t("wwPrevious")}
            href={hrefFor({ team, task: taskForOtherWeek }, previousDay)} onNavigate={beforeNavigate} prefetch={false}>
            <ChevronLeft size={18} aria-hidden />
          </Link> : !teamMasthead && <span className={css.icon} />}
          <time dateTime={day}>{date}</time>
          {!limitedDates && canAdvance && isSunday(nextDay) ? <Link className={css.icon} aria-label={t("wwNext")} title={t("wwNext")}
            href={hrefFor({ team, task: taskForOtherWeek }, nextDay)} onNavigate={beforeNavigate} prefetch={false}>
            <ChevronRight size={18} aria-hidden />
          </Link> : !teamMasthead && <span className={css.icon} />}
        </div>
        {teamMasthead && <ServiceIllustration team={team} />}
      </div>
      <div className={css.workspaceMeta}>
        {(!week.overviewTeams || availableTeams.length > 0) && (dashboard || service || (!task && team === "music")) &&
          <Link data-cue-primary={dashboard || undefined} href={cueHref(day, previewParams)} prefetch={false} onNavigate={beforeNavigate}>
            {teamMasthead ? <ListMusic size={18} aria-hidden /> : <Clock3 size={dashboard ? 18 : 16} aria-hidden />}
            <span>{t("cueTitle")}</span>
            {dashboard && <ChevronRight size={18} aria-hidden />}
          </Link>}
        {team === "music" && availableTeams.includes("music") &&
          <Link href={preview ? worshipHref({team}, day, {...previewParams,view:"space"}) : ministryTeamHref(team, day)}
            prefetch={false} onNavigate={beforeNavigate}><Music2 size={17} aria-hidden />{t("navTeamPages")}</Link>}
        {!teamMasthead && teamPicker}
        {showMaterialDownloads && <a href="#worship-material-files">
          <CloudDownload size={17} aria-hidden />{t("worshipMaterialDownloads")}
        </a>}
        {!editor && <small className={canEditSetlist ? css.setlistAccess : undefined}>
          {t(canEditSetlist ? "worshipMusicCanEdit" : localEdit ? "wwAssignedEdit" : showPrayer ? "prepPrayerAccess" : day < current ? "wwPast" : "wwReadOnly")}
        </small>}
        {hostPage && week.dutySteps?.includes("script") && <Link href={hrefFor({ task:"script" })+"&reading=1"}
          prefetch={false} onNavigate={beforeNavigate}>{t("dutyPast")}</Link>}
        {!limitedDates && !isCurrent && <Link href={hrefFor({ team, task: taskForOtherWeek }, current)} prefetch={false}
          onNavigate={beforeNavigate}>{t("wwCurrent")}</Link>}
        {isCurrent && dashboard && week.canManageOpening && <label className={css.opening}>
          <input type="checkbox" role="switch" checked={!!week.nextOpen} disabled={busy || !!open} onChange={toggleOpening} />
          {t("wwOpenNext")} <time dateTime={nextDay}>{nextDay.slice(5).replace("-", "/")}</time>
        </label>}
      </div>
      {showPrayer && dashboard &&
        <PrayerEditor key={day} day={day} basis={showPrayer} initial={prayer.initial} rosterPrayer={week.rosterPrayer}
          publish={prayer.canPublish && week.bulletin === "published"} preview={!!preview} onDirty={setPrayerDirty}
          onSaved={published => {
            setWeek(prev => ({ ...prev, bulletin: published ? "published" : "draft" }));
            if (!preview) void worshipAction({ day }).then(result => {
              if ("week" in result) setWeek(result.week);
              else setRefreshFailed(true);
            }).catch(() => setRefreshFailed(true));
          }} />}
      {early && <small className={css.early}>{t("wwEarlyInfo")}</small>}
      {dashboard && <div className={css.progressCard}>
        <div className={css.summary}><span>{t("wwProgress")}</span><strong>{done} / {steps.length} {t("wwDone")}</strong></div>
        <div role="progressbar" className={css.track} aria-label={t("wwProgress")} aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length}>
          <TaskSegments tasks={steps} week={week} current={current} />
        </div>
      </div>}
      <span className={notice === "worshipSyncSourceSaved" ? css.sheetWarning : css.sr}
        role="status">{notice && t(hostPage && notice==="wwSaved" && !open ? "mcShareDone" : notice)}</span>
      {showSheetIssue && <p className={css.sheetWarning} role="status">{t(sheetErrorLabel(showSheetIssue))}</p>}
      {service && materials?.driveError && <p className={css.sheetWarning} role="status">{t("wwSlidesUnavailable")}</p>}
      {service && sheetFailed && <p className={css.sheetWarning} role="status">{t("wwAdsSheetUnavailable")}</p>}
      {incomplete && !service && !hostPage && <small role="status">{t("wwPartial")}</small>}
      {refreshFailed && day>=current && <small role="status">{t("wwRefreshFailed")}</small>}
      {showTeamSourceTools && <details className={css.prepSources}>
        <summary>{t("wwPrepSources")}</summary>
        {service && materials?.docsError && <p>{t("wwMusicSourceUnavailable")}</p>}
        {sources}
      </details>}
      {error && (!open || (hostPage && !scriptEditor)) && <p role="alert">{t(error)}</p>}
    </header>

    {!showMaterialDownloads && teamNames}
    {dashboard && <WorshipOverview week={week} current={current} hrefFor={hrefFor} taskHrefFor={taskHrefFor}
      canOpenAds={!!adsPage && (day >= current || materials?.managedAds)} beforeNavigate={beforeNavigate} />}
    {dashboard && week.canManageOpening && day >= current && (preview || roster !== undefined) &&
      <DutyManager current={current} day={day} initial={roster ?? null} preview={!!preview} />}
    {preview && team && !teamTasks.length && <WorshipTeamShortcuts team={team} shortcuts={[]} day={day} preview />}
    {musicPlan && <WorshipMusicEditor initial={musicPlan} previous={tasks.music}
      hideArchive={!editor && !!week.dutySteps?.includes("music") && !week.overviewTeams?.includes("music")}
      preview={!!preview} onChange={(editing, dirty) => { setMusicEditing(editing); setMusicDirty(dirty); }}
      onSaved={music => {
        if (preview) updateWeek({ ...week, tasks: { ...week.tasks, music } });
        else setWeek(current => ({ ...current, tasks: { ...current.tasks, music } }));
      }} />}
    {hostPage && <section className={`${css.panel} ${css.hostPage}`}>
      {isCurrent && tips}
      {editor && isCurrent && open==="script" && <div className={css.scriptSourceBar}>
        <span role="status">{newAds ? t("wwSheetChanged") : adsConfirmed(week) ? t("wwApproved") : t(week.canImport ? "mcParallel" : "mcDraftOnly")}</span>
        <button type="button" className={css.hostAction} disabled={busy || !scriptClean} onClick={()=>change()}>
          {t("mcRefreshAds")}
        </button>
        {!scriptClean && <small>{t("mcSaveFirst")}</small>}
      </div>}
      {notice==="mcOverwriteSaved" && script?.script && <ReviewFlags text={script.script} issues={fallbacks}/>}
      {notice==="wwRefreshed" && <small role="status">{t(notice)}</small>}
      {finalScript && (!scriptEditor || !open) && <div className={css.finalReader}>
        <div className={css.hostToolbar}>
          <span>{t("mcLive")}</span>
          {preview ? <CopyScript text={finalScript}/> : <PageShare title={t("wwScriptText")} description={t("shareInternal")} text={finalScript} buildLink={origin=>new URL(worshipHref(worshipTaskView("script"),day),origin).href} />}
          {scriptEditor && isCurrent && <button type="button" className={css.hostAction} disabled={busy}
            onClick={()=>toggle("script")}>{t("mcEdit")}</button>}
          <ScriptReader text={finalScript}/>
        </div>
        {editor && week.canImport && isCurrent && <details className={css.regenerate}>
          <summary>{t("mcRegenerate")}</summary>
          <ScriptWriter onOverwrite={onOverwrite} sample={scriptSample} key={JSON.stringify([script?.revision,week.basis?.script])} week={week} previous={finalScript} preview={preview} busy={busy} setBusy={setBusy}
          apply={(next,value,host)=>{
            updateWeek(next);
            setDraft({...fields(next.tasks.script),script:value,host,state:"review"});
            setOpen("script");setNotice(undefined);setError(undefined);
          }}/></details>}
        <ScriptText text={finalScript}/>
      </div>}
      {!scriptEditor ? <>
        {!finalScript && <p>{t("mcNoScript")}</p>}
        {script?.note && <><strong>{t("wwNote")}</strong><p>{script.note}</p></>}
      </> : open==="script" ? <form onSubmit={event=>event.preventDefault()}>
        <fieldset disabled={busy && !greetingEditingBusy}>
          <ScriptEditor position={error?position:undefined} closePublished={()=>toggle("script")} onOverwrite={onOverwrite} sample={scriptSample} key={JSON.stringify([script?.revision,week.sourceRevision,checked,week.basis?.script,materials?.digest,adsConfirmed(week)])}
            week={week} current={isCurrent} preview={preview} refreshBasis={updateWeek} draft={draft} busy={busy} setBusy={setBusy} setGreetingEditingBusy={setGreetingEditingBusy}
            setDraft={value=>{setDraft(value);setError(undefined);setNotice(undefined);}}
            clean={scriptClean}
            error={error} save={()=>change("script")}
            reload={()=>change()} sync={()=>change(undefined,true)} publish={mode=>change("script",false,mode)} />
        </fieldset>
      </form> : null}
    </section>}
    {!hostPage && shownTasks.length > 0 && <section data-worship-tasks className={css.section}>
      <div className={css.teamSectionHeading}>
        <h2>{t(service ? "wwServiceTasks" : team ? "wwTeamTasks" : "wwTaskDetails")}</h2>
        {team && <small>{service ? <b>{teamDone}</b> : teamDone} / {shownTasks.length} {t("wwDone")}</small>}
      </div>
      {service && <div className={css.serviceProgress} role="progressbar" aria-label={t("wwProgress")}
        aria-valuemin={0} aria-valuenow={teamDone} aria-valuemax={shownTasks.length}>
        <TaskSegments tasks={shownTasks} week={week} current={current} />
      </div>}
      {shownTasks.map(key => {
        const TaskIcon = service && serviceIcons[key];
        const task = tasks[key];
        const managedAds = key === "ads" && !!materials?.managedAds;
        const label = early && key === "ads" ? "wwAdsLater" : materialLabel(week, key);
        const hideLink = (team === "music" && key === "music") || (key === "ads" && (!isCurrent || managedAds));
        const link = hideLink ? undefined : week.links?.[key];
        const waitingForAds = worshipWaitsForAds(week, key, current);
        const slide = isSlideTask(key);
        const taskStatus = worshipTaskStatus(week, key, current);
        const { state: shownState, label: statusKey, file } = taskStatus;
        const slideBlocked = slide && file !== "wwSlideFileUploaded";
        const blocked = slide && (waitingForAds || slideBlocked);
        const badge = slide && waitingForAds ? "wwAdsWaiting"
          : slideBlocked && file === "wwSlideFileMissing" ? "wwSlideAwaitingFile"
          : statusKey === "wwBulletinDraftPending" ? "bulletinDraft" : statusKey;
        const badgeState = badge === "wwSlideAwaitingFile" ? "todo" : badge === "wwAdsWaiting" ? "review" : shownState;
        const fileDetail = file && badge !== "wwSlideAwaitingFile" && shownState !== "done" ? file : undefined;
        const statusLabel = t(badge);
        const status = <TaskStatus long={service && (badge === "wwAdsLater" || badge === "wwAdsWaiting")}
          status={{ state: badgeState, label: badge }} />;
        const expanded = open === key;
        const [name, taskTeam] = labels[key];
        // A verified legacy sheet can still use its dated approval flow.
        const legacyAds = key === "ads" && !managedAds && isCurrent && Boolean(materials?.digest) && !materials?.sheetError;
        const canEditTask = (editor || assigned(key)) && (key === "sermon" || slide || legacyAds);
        const autoComplete = key === "sermon" && week.sermon === "ready";
        const actionLabel = t(canEditTask && !slide && !autoComplete ? "wwChangeStatus" : key === "ads" && adsPage ? "wwReviewAdsAction" : "wwOpenTask");

        const passiveSlide = slide && !canEditTask && !blocked && !link && !task?.note && !(key === "sermonSlides" && studioHref);
        if (key === "bulletin" || (directAds && adsPage && key === "ads") || passiveSlide) {
          const confirmed = shownState === "done";
          const href = key === "ads" ? adsPage : key === "bulletin" ? bulletinHref() : undefined;
          const row = <>
            {TaskIcon && <TaskIcon className={css.taskIcon} size={21} strokeWidth={1.7} aria-hidden />}
            <span className={css.detail}>
              <strong>{t(key === "ads" ? "adsWorkspace" : name)}</strong>
              {fileDetail && <small>{t(fileDetail)}</small>}
              {task?.assignee && <small><MemberNames inline names={task.assignee} /></small>}
              {key === "bulletin" && waitingForAds && !confirmed && <small>{t(early ? "wwAdsLater" : "wwAdsWaiting")}</small>}
            </span>
            <span className={css.rowAction}>
              {status}
              {href && <ChevronRight size={18} aria-hidden />}
            </span>
          </>;
          return <div key={key} className={css.item} id={"prep-" + key}>
            {href
              ? <Link className={css.row} href={href} onNavigate={beforeNavigate} prefetch={false} data-state={badgeState}>{row}</Link>
              : <div className={css.row} data-state={badgeState}>{row}</div>}
            {key === "ads" && isCurrent && !confirmed && <p className={css.sr}>{t("wwServiceAdsHint")}</p>}
            {task?.note && <p className={css.taskNote}>{t("wwNote")} · {task.note}</p>}
          </div>;
        }

        return <div key={key} className={css.item} data-open={expanded}>
          <button ref={button => { taskButtons.current[key] = button; }}
            type="button" className={css.row} disabled={busy} aria-expanded={expanded} aria-controls={"prep-" + key}
            aria-label={t("wwTaskAction").replace("{task}", t(name)).replace("{status}", statusLabel).replace("{action}", actionLabel)}
            data-state={badgeState} onClick={() => toggle(key)}>
            {TaskIcon && <TaskIcon className={css.taskIcon} size={21} strokeWidth={1.7} aria-hidden />}
            <span className={css.detail}>
              <strong>{t(name)}</strong>
              {!service && status}
              {key === "sermon" && (!autoComplete || week.sermonInfo) && <span className={css.sermonSummary}>{week.sermonInfo?.title || t("wwSermonMissing")}{week.sermonInfo?.passage && <small>{week.sermonInfo.passage}</small>}</span>}
              {(fileDetail || task?.assignee) && <small className={css.fileStatus}>
                {fileDetail && t(fileDetail)}{fileDetail && task?.assignee && " · "}
                {task?.assignee && <MemberNames inline names={task.assignee} />}
              </small>}
            </span>
            <span className={css.rowAction}>{service ? status : actionLabel}
              <ChevronDown className={css.arrow} size={service ? 18 : 15} aria-hidden />
            </span>
          </button>
          {savedTask === key && <p className={css.taskSaved}>{t("wwSaved")}</p>}
          <div id={"prep-" + key} hidden={!expanded}>
            {expanded && slide && <div className={css.slidePanel}>
              {task?.note && <p><strong>{t("wwNote")}</strong> · {task.note}</p>}
              {waitingForAds && <p>{t(early ? "wwAdsLater" : "wwAfterApproval")}</p>}
              {slideBlocked && !waitingForAds && <p>{t("wwSlideFileRequired")}</p>}
              {canEditTask && !blocked && needsReview(week, key) && <p>{t("wwSlideChanged")}</p>}
              {error && <p role="alert">{t(error)}</p>}
              <div className={css.slideActions}>
                {key === "sermonSlides" && studioHref && <Link href={studioHref} prefetch={false} onNavigate={beforeNavigate}>
                  <GalleryHorizontalEnd size={17} aria-hidden />{t("slideHead")}<ChevronRight size={16} aria-hidden />
                </Link>}
                {link && <a href={link} target="_blank" rel="noopener noreferrer">
                  <FolderOpen size={17} aria-hidden />{t("worshipMaterialDrive")}
                </a>}
                {waitingForAds && isCurrent && (adsPage
                  ? <Link href={adsPage} prefetch={false} onNavigate={beforeNavigate}>{t("wwReviewAdsAction")}<ChevronRight size={16} aria-hidden /></Link>
                  : shownTasks.includes("ads") && <button type="button" disabled={busy} onClick={() => toggle("ads")}>{t("wwReviewAdsAction")}<ChevronRight size={16} aria-hidden /></button>)}
                {slideBlocked && editor && !waitingForAds && <button type="button" disabled={busy} onClick={() => change(undefined, true)}>
                  <RefreshCw size={16} aria-hidden />{t(checking ? "wwSyncing" : "wwSlideRecheck")}
                </button>}
                {canEditTask && !blocked && <button type="button" disabled={busy} data-complete={shownState === "done"}
                  onClick={() => change(key)}>
                  {shownState === "done" ? <Undo2 size={17} aria-hidden /> : <Check size={17} aria-hidden />}
                  {t(shownState === "done" ? "wwSlideUndo" : "wwSlideReviewed")}
                </button>}
              </div>
            </div>}
            {expanded && !slide && <div className={`${css.panel} ${css.taskPanel}`}>
              <div className={css.source}>
                <span className={css.sourceDate}><time dateTime={day}>{date}</time>{week.checked && <small>{t("wwChecked")} · <time dateTime={week.checked}>{stamp({at:week.checked})} PT</time></small>}</span>
                <span>{!service && t(taskTeam) + " · "}{t(file ?? label)}{key === "ads" && materials?.count && !materials.sheetError ? " · " + materials.count + t("wwCount") : ""}</span>
                {key === "ads" && adsPage &&
                  <Link href={adsPage} prefetch={false} onNavigate={beforeNavigate}>{t("adsWorkspace")}</Link>}
                {key === "sermon" && week.canSermon && week.sermon &&
                  <Link href={taskHrefFor(key)} prefetch={false} onNavigate={beforeNavigate}>{t("wwSermonOpen")}<ChevronRight size={14} aria-hidden /></Link>}
                {link && <a href={link} target="_blank" rel="noopener noreferrer">{t("wwSource")}<ExternalLink size={14} aria-hidden /></a>}
              </div>
              {canEditTask && needsReview(week, key) && !blocked && <p className={css.warning}>{t("wwChanged")}</p>}
              {canEditTask ? <WorshipTaskStatusForm
                draft={draft} busy={busy} verified={verified} automatic={autoComplete}
                needsDateConfirmation={key === "ads" && Boolean(materials?.digest)}
                day={day} error={error}
                onChange={setDraft} onVerify={setVerified}
                onClose={() => toggle(key, true)} onSave={() => { void change(key); }} />
                : (!service || task?.note) && <><strong>{t("wwNote")}</strong><p>{task?.note || t("wwNoNote")}</p></>}
              {task && <small>{task.who && task.who + " · "}<time dateTime={task.at}>{stamp(task)} PT</time></small>}
            </div>}
          </div>
        </div>;
      })}
    </section>}

    {showMaterialDownloads && <WorshipMaterialDownloads week={week} songExports={songExports}
      files={materialFiles && { ...materialFiles, deck: week.sourceRevision === initial.sourceRevision && week.materials?.digest === initial.materials?.digest ? materialFiles.deck : null }}
      previewSongs={preview ? previewSongs : undefined} studioHref={studioHref}
      hasAdsReviewRow={directAds && !!adsPage && shownTasks.includes("ads")}
      preview={!!preview} beforeNavigate={beforeNavigate} />}
    {showMaterialDownloads && teamNames}
    {dashboard && <details className={css.prepSources}>
      <summary>{t("wwPrepSources")}</summary>
      {sources}
    </details>}

    {dashboard && recent.length > 0 && <details className={css.recent}>
      <summary>{t("wwRecent")}</summary>
      {recent.map(key=>{
        const task=tasks[key]!;
        return <div key={key}><time dateTime={task.at}>{stamp(task)} PT</time>
          <span>{task.who && task.who+" · "}{t(labels[key][0])} · {t(stateLabels[task.state])}</span></div>;
      })}
    </details>}
  </div>;
}
