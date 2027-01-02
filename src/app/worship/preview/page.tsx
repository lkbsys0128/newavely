import { MusicTeamSpace } from "../../ministry/[team]/music-team-space";
import { PreviewContext } from "@/components/preview-context";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { LocalizedText } from "@/components/language-provider";
import { adsConfirmed, scriptAdsSource } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields } from "@/lib/worship-mc";
import { personalizeScript } from "@/lib/worship-script-style";
import { prepareScript, reviewScriptReply, assembleScript, finalQualityIssues } from "@/lib/worship-script-ai";
import { notFound } from "next/navigation";
import { isSunday, shiftWeek, steps, type Progress, type Step, type Task, type Week } from "@/lib/weekly-worship";
import { parseWorshipTask, parseWorshipTeam, worshipHref, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import type { Notice } from "@/lib/worship-materials";
import { McTips } from "../mc-tips";
import { DutyReader } from "../duty-reader";
import { WorshipBoard } from "../worship-board";
import { SharedWorshipDashboard } from "../shared-worship-dashboard";
import { worshipTaskProgress } from "@/lib/worship-progress";
import { cueItemIds } from "@/lib/worship-cue";
import { weeklyCueRoles } from "@/lib/worship-cue-personal";
import { CueSheet } from "../cue/cue-sheet";
import { emptyWorshipSong, type WorshipMusicPlan } from "@/lib/worship-music";
import { splitWorshipFlow, worshipPartTone } from "@/lib/worship-song-flow";
import { worshipSongTextFile } from "@/lib/worship-song-export";

export const dynamic = "force-dynamic";
export const metadata = { robots:{index:false, follow:false} };

const exampleSongs = [
  ["새벽을 여는 노래", "G", "Intro (4) → Verse 1 → Verse 1 → Pre-Chorus → Chorus → Chorus → Interlude (8) → KEY UP → Chorus"],
  ["우리의 발걸음", "D", "Intro (8) → Verse → Verse → Hold (1) → Pre-Chorus → Chorus → Bridge → Bridge → Bridge → Bridge → Chorus 2 → Bis"],
  ["함께 걷는 길", "A", "Verse 1 → Chorus → Verse 2 → Chorus → Chorus → Chorus → Outro (4)"],
  ["묵상 연주", "G", "Intro (4) → Instrumental (8) → Ending"],
  ["설교 후 찬양: 새벽을 여는 노래", "G", "Intro (4) → Verse 1 → Pre-Chorus → Chorus"],
].map(([title, key, flow]) => ({
  ...emptyWorshipSong(), title, key, flow,
  partLyrics: [...new Set(splitWorshipFlow(flow))]
    .filter(label => !["neutral", "cue"].includes(worshipPartTone(label)))
    .map(label => ({ label, text: label + " 예시 줄" })),
}));

export default async function Preview({ searchParams }: { searchParams: Promise<{
  tab?: string; q?: string; cue?: string; ready?: string; assignee?: string; mine?: string;
  view?: string; draft?: string; partial?: string; changed?: string; first?: string; wrongWeek?: string; pending?: string; noSermon?: string; greeting?: string; date?: string; team?: string; task?: string;
}> }) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const params=await searchParams;
  const first=params.first==="1";
  const ready=params.ready==="1";
  const wrongWeek=params.wrongWeek==="1";
  const current = first ? "2027-01-03" : "2026-12-27";
  const day = typeof params.date === "string" && isSunday(params.date) ? params.date : current;
  const team = parseWorshipTeam(params.team);
  const assignedTeam = params.view === "team" ? team : undefined;
  const task = parseWorshipTask(params.task, team);
  if ((params.team !== undefined && !team) || (params.task !== undefined && !task) || day > shiftWeek(current, 1)) notFound();
  const previewParams: WorshipPreviewParams = {
    ...(params.view === "shared" && { view: "shared" }),
    ...(params.draft==="1" && {draft:"1"}),
    ...(ready && {ready:"1"}),
    ...(params.partial==="1" && {partial:"1"}),
    ...(first && { first: "1" }),
    ...(wrongWeek && { wrongWeek: "1" }),
    ...((params.changed==="1" || params.changed==="0") && {changed:params.changed}),
    ...(params.pending === "1" && { pending: "1" }),
    ...(params.noSermon === "1" && { noSermon: "1" }),
    ...(params.greeting === "1" && { greeting: "1" }),
    ...((params.view === "read" || params.view === "editor") && { view: params.view }),
    ...(assignedTeam && { view: "team" }),
  };
  const saturday = new Date(Date.parse(day + "T12:00:00Z") - 86_400_000).toISOString().slice(0, 10);
  const notices:Notice[]=[
    first ? {phase:"start",title:"예배 환영",body:"현장과 온라인으로 함께하신 분들을 환영합니다."}
      : {phase:"start",title:"뉴웨이브 MT",body:"- 1월 8일에 함께 모입니다.\n- 참여하실 분은 미리 신청해 주세요."},
    {phase:"start",title:"새가족 모임",body:"예배 후 웰컴 데스크에서 만나요."},
    {phase:"start",title:"수요 기도회",body:"이번 수요일 오후 8시에 모입니다."},

  ];
  const saved=params.draft==="1" && task==="script" && params.view==="editor" && !first && day===current;
  if (saved) notices[1]={phase:"start",title:"새가족 환영",body:"지난주 뉴웨이브에 등록하신 분들을 환영합니다.\n(김예시, 이가명)"};
  const partial=params.partial==="1" && !first && task==="script" && params.view==="editor";
  if (partial) notices[0].body="- 1월 8-9일 빌딩2에서 MT가 열립니다.\n- RSVP를 통해 신청해 주세요.";
  if (first && task==="script") {
    notices.push(
      {phase:"end", title:"생일 축하", body:"명단: 한가온, 이새봄"},
      {phase:"end", title:"새가족 안내", body:"등록 새가족: 김예시, 이가명\n예배 후 웰컴팀을 찾아주세요."},
      {phase:"end", title:"12월 뉴웨이브 성경 완독자", body:"최가명, 박예시"},
      {phase:"end", title:"새가족 수료", body:"오예시, 안가명"},
      {phase:"end", title:"MT", body:"신년 MT가 진행됩니다! ☃️\n원활한 준비를 위해 RSVP 부탁드립니다!!\n📅 일시: 2027년 1월 8일(금) 6:30PM\n📍 장소: 형제교회 빌딩 2"},
      {phase:"end", title:"새로운 순배정", body:"새로운 순 편성표에서 본인의 이름을 확인하시고 해당 순장님을 찾아주시면 되겠습니다."},
    );
  }
  const styleExample=first && task==="script" && params.view==="editor" && params.partial==="1";
  if (styleExample) {
    // Structured event and personal notices use the local reading rules.
    notices[2]={phase:"start",title:"신년 사경회",body:"- 주제: 다시 시작하는 믿음 (룻기서 강해)\n- 강사: 김가명 교수 (전 예시대 교수) 구약학\n- 일시: 2027. 1. 11(월) - 15(금) 저녁 7시 30분\n- 장소: 예시캠퍼스 빌딩 1 본당 (1200 Example St, Bothell, WA 98021)\n- 현장 참가비: 어른 $20 (메인로비 등록테이블에서 받습니다.)"};
    notices.splice(3,notices.length-3,
      {phase:"end",title:"새가족 등록/수료",body:"한가명 (수료), 이예시, 박가명"},
      {phase:"end",title:"전출: 윤가명",body:"예배 후 인사"},
      {phase:"end",title:"축 결혼 - 이예시 형제, 최가명 자매",body:""},
    );
  }
  notices.push({phase:"end",title:"순모임 안내",body:"예배 후 각 순별로 모여주세요."});
  const sample = (state:Task["state"], assignee:string, time:string, note=""):Task => ({
    state, assignee, revision:1, at:saturday+"T"+time+":00-08:00", who:assignee, note,
  });
  const rosterPrayer = day >= "2027-01-03" && day >= current && params.draft !== "1" ? "이하람" : undefined;
  const week:Week = {
    rosterPrayer,
    day, sourceRevision:1, editor:!assignedTeam && params.view!=="read" && day >= current,
    canManageOpening:!assignedTeam && params.view!=="read" && params.view!=="editor", nextOpen:false,
    canBulletin: !assignedTeam && params.view !== "read", canImport:!assignedTeam, canSermon:!assignedTeam, ...(params.noSermon==="1" ? {sermonInfo:null} : {sermon:"ready" as const,sermonInfo:{title:"세상의 빛",passage:"마태복음 5:14-16"}}),
    bulletin:ready || day < current ? "published" : "draft", checked:saturday+"T21:00:00-08:00",
    materials:{tab:"sample",sermonZip:"sample",...(ready && {adsZip:"sample"}),count:notices.length,digest:"sample",
      ...(wrongWeek && {sheetError:true,sheetIssue:"wrong_week" as const})},
    basis:{ads:"sample",bulletin:"sample",sermonSlides:"sample",adSlides:"sample",script:"sample"},
    tasks:{
      sermon:sample(params.noSermon==="1" ? "todo" : "done","김하늘","14:12"),
      music:{...sample(params.draft==="1" ? "working" : "done","이하람","20:32"),basis:"native-music:1"},
      ads:day >= current && params.pending==="1" ? sample("review","박지안","21:15")
        : {...sample("done","박지안","21:15","이번 주 광고를 확인했습니다."),basis:"sample"},
      sermonSlides:ready ? {...sample("done","최시온","19:10"),basis:"sample"} : sample("todo","최시온","19:10"),
      adSlides:ready || day < current ? {...sample("done","최시온","18:28"),basis:"sample"} : sample("working","최시온","18:28"),
      bulletin:day < current ? {...sample("done","한서준","20:10"),basis:"sample"} : sample("working","한서준","20:10"),
      script:day < current ? {...sample("done","정유진","14:05"),basis:"sample"} : sample("todo","정유진","14:05"),
    },
  };
  if (task === "script" && params.pending === "1" && params.view === "editor" && !wrongWeek && day === current) {
    week.materials={...week.materials,managedAds:true,sheetError:true,digest:undefined};
    week.advertisementsConfirmed=false;
  }
  if (team === "service" && params.pending === "1" && !wrongWeek && day === current) {
    week.materials = { managedAds: true, sheetError: true, ...(params.partial === "1" && { driveError: true }) };
    week.tasks = {};
    week.basis = {bulletin:"sample"};
  }
  if (params.greeting==="1" && params.view==="editor" && task==="script" && !wrongWeek && day===current) {
    // Saved default greeting from before the sermon was entered, plus a hand edit.
    const confirmed=adsConfirmed(week);
    const source=confirmed?"before-sermon":`draft:${week.sourceRevision}:before-sermon`;
    const {text,host}=draftFromAnnouncements(notices,{...hostFields(day),source,adsSource:scriptAdsSource(week)},"all","",confirmed,!!week.materials?.managedAds);
    const script={...sample("review","정유진","14:05"),basis:"before-sermon",host,
      script:text.replace("예배 후 웰컴 데스크에서 만나요.","예배 후 웰컴 데스크에서 직접 인사 나눌게요.")};
    week.tasks.script=script;
    week.versions=[script];
  }
  if (params.view==="editor" && task==="script" && !wrongWeek && day===current &&
      (params.changed==="1" || params.changed==="0")) {
    const changed=params.changed==="1";
    const fields={...hostFields(day,week.sermonInfo),source:changed?"previous":"sample"};
    const {text,host}=draftFromAnnouncements(notices,fields,"all","",true);
    week.tasks.script={...sample("done","정유진","14:05"),basis:host.source,published:changed?undefined:text,script:text,host};
    if (changed && week.materials) {
      notices.splice(1,0,{phase:"start",title:"주차 안내",body:"이번 주일은 북쪽 주차장을 이용해 주세요."});
      week.materials.count=notices.length;
      if (params.pending==="1") week.materials={...week.materials,managedAds:true,sheetError:true,digest:undefined};
    }
  }
  if (saved && !wrongWeek && params.pending!=="1") {
    const {text,host}=draftFromAnnouncements(notices,{...hostFields(day,week.sermonInfo),source:"sample"},"all","",true);
    const script={...sample("review","정유진","14:05"),basis:"sample",host,
      script:text.replace("김예시, 이가명 형제자매님들입니다.","김예시, 이가명님입니다.")};
    week.tasks.script=script;
    week.versions=[script];
  }
  if (params.view==="read" && task==="script" && !wrongWeek && params.pending!=="1") {
    const {text}=draftFromAnnouncements(notices,{...hostFields(day,week.sermonInfo),source:"sample"},"all","",true);
    week.tasks.script={...sample("done","정유진","14:05"),basis:"sample",published:text};
  }
  if (params.view === "sermon") {
    const sermon = week.sermonInfo;
    return <main className="main-content"><PreviewContext worship />
      <Link href={worshipHref({ task: "sermon" }, day, previewParams)} prefetch={false}>
        <LocalizedText id="wwStatus" />
      </Link>
      <time dateTime={day}>{day}</time>
      <h1>{sermon?.title}<TitleHelp /></h1>
      <p>{sermon?.passage}</p>
    </main>;
  }
  if (params.view === "shared") {
    if (day !== current) notFound();
    if (params.cue === "1") return <main className="main-content"><PreviewContext worship /><CueSheet
      preview={previewParams} initial={{ day, current, early:false, shared:true, publishedOnly:true, time:"14:00",
        order:[{title:"기도",person:"이하람"},{title:"축도",person:"김하늘 목사"}], songs:exampleSongs.map(song=>song.title),
        canAds:false,hasClosing:first,cueSettings:{version:0,editable:false,edits:{}} }} /></main>;
    const progress = Object.fromEntries(steps.map(key => [key, worshipTaskProgress(week,key)])) as Record<Step,Progress>;
    return <main className="main-content"><PreviewContext worship /><SharedWorshipDashboard
      data={{day,progress}} teams={[]} preview={previewParams} /></main>;
  }
  if (params.cue==="1") {
    const scoped = assignedTeam === "music" || assignedTeam === "service" ? assignedTeam : undefined;
    const missing = params.draft==="1";
    const mine = params.mine === "host" ? ["정유진"] : params.mine === "prayer" ? ["이하람"]
      : params.mine === "guest" ? ["김은서"] : [];
    const demo = typeof params.mine === "string" && ["host","music","slides","multi","lead","prayer","guest"].includes(params.mine) ? params.mine : "";
    const roles = weeklyCueRoles(day, [
      ...(demo === "host" ? [{day:current, task:"script" as const}] : []),
      ...(["slides","multi","lead"].includes(demo) ? [{day:current, task:"adSlides" as const}] : []),
    ], day === current && (demo === "music" || demo === "multi"));
    return <main className="main-content"><PreviewContext worship /><CueSheet canEditPrayer={week.canBulletin} key={day} myNames={mine}
      roster={{roles,lead:demo === "lead",preferenceKey:"preview-"+(demo || "open")}}
      preview={{...previewParams, ...(demo && {mine:demo}), ...(params.assignee==="1" && {assignee:"1"})}} initial={{
      day, current, early:false, team:scoped, time:"14:00", draft:missing,
      cueSettings: { version:0, editable:week.editor, edits:params.assignee==="1" ? {
        layout: [...cueItemIds.slice(0,3), {
          id:"custom-f438fd8e-2e89-434c-a46d-16212d4d16f5", title:"새가족 간증", assignee:"person:김은서",
          seconds:180, mic:"W-18", note:"사회자 소개 후 무대로 올라와 주세요.",
        }, ...cueItemIds.slice(3)],
      } : {} },
      host:missing ? undefined : "정유진", rosterPrayer, prayer:missing || rosterPrayer ? undefined : "이하람",
      order:missing ? undefined : [{title:"축도", person:"김하늘 목사"}],
      sermon:missing ? undefined : {title:"세상의 빛", passage:"마태복음 5:14-16", preacher:"김하늘 목사"},
      songs:missing ? [] : exampleSongs.map(s=>s.title),
      canAds:scoped!=="music", ads:scoped==="music" || params.pending==="1" ? undefined : notices.filter(n=>first || n.phase==="start")
        .map((n, i) => ({ ...n, ...(i === 1 && { piano:true }), ...(i === 2 && { playback:true }) })),
      pianoSlots:scoped==="music" && params.pending!=="1" ? [{ phase:"start", number:2 }] : undefined,
      slides:scoped==="music" ? undefined : {sermonSlides:ready,adSlides:ready},script:!scoped && ready,
    }} /></main>;
  }
  const manager = !params.view || params.view === "admin";
  const tips = task === "script" && day === current ? <McTips day={day} preview initial={{
    manager, host:params.view==="host", revision:1, items:[
  {"title": "예배 전 · 19번 마이크", "body": "별도 안내가 없으면 19번을 써 주세요. 미리 마이크 하단 스위치를 켜고 배터리가 절반 이하면 교체한 뒤 음향 테스트를 마쳐 주세요. 교체가 어려우면 찬양팀이나 예배운영팀에 물어보세요."},
  {"title": "시작 1분 전 · 무대에 오르기", "body": "타이머가 1분 남으면 찬양팀과 함께 무대에 올라 대기해 주세요. 오프닝 영상이 끝나고 조명이 켜지면 마이크를 켜고 바로 인사를 시작하세요."},
  {"title": "첫인사 · 성도들과 눈 맞추기", "body": "첫인사는 가급적 성도들과 눈을 맞추며 건네 주세요. 광고를 읽을 때도 틈틈이 고개를 들어 성도들을 바라봐 주세요."},
  {"title": "말하는 속도 · 천천히 또렷하게", "body": "발음이 뭉개지지 않도록 평소보다 조금 천천히 말해 주세요. 예배 전에 대본을 소리 내어 읽으며 연습해 보세요."},
  {"title": "광고 사이 · 3~5초 쉬기", "body": "성도들이 내용을 충분히 이해할 수 있도록 광고 하나를 마칠 때마다 3~5초 쉬어 주세요."}
],
    requests: manager ? [{ id:"sample", sunday:day, topic:"예배 전 · 19번 마이크", author:"김예시",
      message:"여분의 배터리를 어디에서 받는지도 알려주세요.", resolved:false }] : [],
  }} /> : null;
  if (params.view==="host" && task==="script") {
    const {text}=draftFromAnnouncements(notices,{...hostFields(day,week.sermonInfo),source:"sample"},"all","",true);
    return <main className="main-content"><PreviewContext worship /><DutyReader tips={tips} preview initial={{task, day, assigned:[current],
      history:[shiftWeek(current,-1),shiftWeek(current,-2)], published:params.pending==="1"?null:text}} /></main>;
  }
  // Exercise the same validation and fallback paths with fictitious data only.
  let scriptSample;
  if (styleExample && adsConfirmed(week)) {
    const plan=prepareScript(day,"sample",week.sermonInfo,notices);
    const styleWeeks=personalizeScript(plan,[
      "1. 봄 사경회\n먼저, 봄 사경회 소식을 전해 드립니다.\n\n2. 새가족 환영\n함께 예배드리게 되어 반갑습니다.",
      "1. 전출\n다음으로, 따뜻한 축복을 부탁드립니다.",
    ]);
    scriptSample={...plan.base,styleWeeks,issues:finalQualityIssues(plan.base.text)};
  }
  if (partial && week.sermonInfo && params.pending!=="1" && !wrongWeek) {
    const plan=prepareScript(day,"sample",week.sermonInfo,notices);
    const items=plan.input.items.map(({id,title})=>({id,warnings:[],text:title==="뉴웨이브 MT"
      ? "1월 8일부터 9일까지 빌딩2에서 함께 MT를 떠납니다. RSVP로 신청해 주세요."
      : title==="주차 안내" ? "이번 주일에는 북쪽 주차장에 주차해 주세요."
      : "이번 수요일 오후 9시에 다 함께 기도해요."}));
    scriptSample=assembleScript(plan,reviewScriptReply(plan,{items,warnings:[],greeting:"우리의 작은 친절로 이웃을 비춰요!"}),notices);
  }
  const musicPlan: WorshipMusicPlan | undefined = team === "music" ? {
    day, editable: day >= current && (week.editor || assignedTeam === "music"), version: 1, ready: params.draft !== "1", memo: "", task: null,
    songs: params.draft !== "1" ? exampleSongs : [
      { ...emptyWorshipSong(), title: "예시 곡 A", key: "G", flow: "Intro → Verse 1 → Chorus → Bridge", partLyrics:[{label:"Chorus",text:"앱에서 편집한 예시"}] },
      { ...emptyWorshipSong(), title: "기존 예시 곡", key: "D", flow: "Verse → Chorus → Ending" },
    ],
  } : undefined;
  if (musicPlan && params.view === "space") {
    const view = typeof params.tab === "string" && ["archive","rotation","practice","retrospective"].includes(params.tab) ? params.tab : "overview";
    return <MusicTeamSpace day={day} view={view} query={typeof params.q === "string" ? params.q.slice(0,120) : ""} limit={20}
      manager={false} sample={{ plan: musicPlan, params: previewParams }} />;
  }
  const songExports = team === "service" && params.view !== "read" ? {
    version: 1, ready: true, songs: exampleSongs.map((song, index) => ({
      title: song.title, downloadable: Boolean(worshipSongTextFile(song, index)),
    })),
  } : undefined;
  return <main className="main-content"><PreviewContext worship />
    <WorshipBoard key={`${day}:${team ?? ""}:${task ?? ""}`} initial={week} current={current} tips={tips}
      team={team} task={task} teamRoster={team && !task ? ["김예시", "박가명", "이가온", "최하람"] : undefined} musicPlan={musicPlan} songExports={songExports} previewSongs={songExports ? exampleSongs : undefined}
      prayer={week.canBulletin ? { initial: { name: params.draft === "1" ? "" : rosterPrayer ? "김예시" : "이하람", rotation: "" }, canPublish: !!week.canManageOpening } : undefined}
      preview={notices} previewParams={previewParams} scriptSample={scriptSample ?? undefined}
      permittedTeams={assignedTeam ? [assignedTeam] : undefined} />
  </main>;
}
