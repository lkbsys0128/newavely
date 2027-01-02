import { existsSync } from "node:fs";
import { cookies } from "next/headers";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { addLeaderGroups, assignMembers, prepareDraft, type YearState } from "@/lib/group-years";
import { PastoralOverview } from "../pastoral/pastoral-overview";
import { YearPlanner } from "../groups/years/year-planner";
import { ChevronRight } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { BottomNav, GuestCover } from "@/components/member-space/navigation";
import { AuditLogPageContent } from "@/components/audit-log";
import { OnboardingPanel } from "@/components/onboarding-panel";
import { SpacePage } from "@/components/member-space/pages";
import { VisitHistory } from "@/components/member-space/visits";
import { notFound } from "next/navigation";
import { AuthPanel } from "@/components/auth-panel";
import { WeeklyEditionLink } from "@/components/weekly-edition";
import { WebBulletinDocument } from "@/components/web-bulletin";
import { BulletinPage } from "@/components/bulletin-page";
import { emptyBulletinContent, isPrayerRow, newBulletinRow } from "@/lib/bulletin-content";
import { validBulletinDate } from "@/lib/bulletin";
import { buildBibleLink } from "@/lib/bible-links";
import { PrayerMeetingPage } from "@/components/prayer-meeting-page";
import { AttendanceManager, CalendarPageContent, DashboardOverview, GroupsPageContent, LinksPageContent, MembersManager, NewFamilyPageContent, PermissionAccounts } from "@/components/dashboard";
import { CommunityHome } from "@/components/community-home";
import { getHomeShortcuts, getVisibleNavItems } from "@/lib/navigation";
import { MemberDetailPageContent } from "@/components/member-detail";
import { sampleGroups, sampleMembers } from "@/lib/sample-data";
import { WorshipTeamAssignmentForm } from "@/components/worship-team-assignment-form";
import { MemberBulkEdit } from "@/components/member-bulk-edit";
import { MemberStatusBoard } from "@/components/member-status-board";
import { buildGlobalAppStats, buildOperationsOverview } from "@/lib/app-page-data";
import { seattleDate } from "@/lib/prayer-meetings";
import { PrayerGenerationPreview } from "./prayer-generation-preview";
import { PrayerArchivePreview } from "./prayer-archive-preview";
import { PrayerApiUsageView } from "@/components/prayer-api-usage";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { MemberAttendanceRates } from "@/components/member-attendance-rates";
import { UnregisteredAccounts } from "@/components/unregistered-accounts";
import { decemberBulletin } from "./december-bulletin";
import { SermonDownloads } from "@/components/sermon-downloads";
import { SermonManager } from "@/components/sermon-manager";
import { RoleViewInspector } from "@/components/role-view-inspector";
import { PermissionCenter } from "@/components/permission-center";
import { roles } from "@/lib/rbac";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import { publicBulletinCalendarSource } from "@/lib/community-calendar";
import { makeAttendanceDesignFixture } from "./attendance-fixture";
import { makeGroupFixture } from "./group-fixture";
import { FeedbackPreview } from "./feedback-preview";

const sampleCommunityNotes = [
  { memberId: "demo-1", memberName: "한지우", groupName: "시애틀 순", message: "이번 주도 함께 예배할 수 있어 감사해요.", updatedAt: "2026-12-24T18:00:00Z" },
  { memberId: "demo-2", memberName: "윤서아", groupName: "", message: "오랜만에 친구에게 먼저 안부를 물었어요. 이번 주에는 작은 연락 한 통으로 안부를 나눠보려고 해요.", updatedAt: "2026-12-23T18:00:00Z" },
  { memberId: "demo-3", memberName: "백준호", groupName: "벨뷰 순", message: "주일에 만나요!", updatedAt: "2026-12-22T18:00:00Z" },
  { memberId: "demo-4", memberName: "서유나", groupName: "시애틀 순", message: "순모임에서 나눈 이야기 덕분에 힘이 났어요.", updatedAt: "2026-12-21T18:00:00Z" },
  { memberId: "demo-5", memberName: "강은우", groupName: "벨뷰 순", message: "다들 따뜻한 한 주 보내세요.", updatedAt: "2026-12-20T18:00:00Z" },
];

export default async function DesignPreviewPage({ searchParams }: { searchParams: Promise<{ view?: string; edit?: string; state?: string; image?: string; image2?: string; session?: string; prayer?: string; eventId?: string; date?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view, edit, state, image, image2, session, prayer, eventId, date } = await searchParams;
  if (view === "year-practice") {
    const { YearPractice } = await import("../groups/years/year-practice");
    return <main className="main-content management-content"><YearPractice scope="preview" owner /></main>;
  }
  if (view === "feedback") return <main className="main-content management-content">
    <FeedbackPreview member={state === "member" || state === "member-empty" || state === "member-failed"} empty={state === "empty" || state === "member-empty"} fail={state === "member-failed"} />
  </main>;
  if (view === "group-years" && (state === "leaders" || state === "board" || state === "review")) {
    const first = "가온 예림 도윤 소현 은우 서준 하람 지유 선우 민서 하늘 시윤 연우 지훈 준서 유나 현우 수빈 다온 지안 나래".split(" ");
    const members = Array.from({ length: 63 }, (_, i) => ({
      id: String(i).padStart(3,"0")+"abc", name: "강고권김노문박서송오유이임장전정최한허홍황"[Math.floor(i/3)]+first[(i*5)%first.length],
      groupId: String(i % 6), status: "active" as const, role: i < 6 ? "staff" as const : i === 7 ? "welcome" as const : "member" as const,
    }));
    members[34].name = members[33].name;
    const groups = ["사랑순","소망순","믿음순","기쁨순","평안순","은혜순"].map((name,i) => ({
      id: String(i), name, leaderId: members[i].id, leaderName: members[i].name, capacity: 12, rate: 80,
    }));
    const initial: YearState = {
      year: 2026, groups, members, names: null, draft: null, owner: true, revision: "", basis: "", stale: false,
      excluded: 0, savedAt: null, archives: [{ year: 2026, date: "2026-12-27T22:00:00Z", id: "demo", final: false }],
    };
    if (state === "board" || state === "review") {
      const ids = [0,4,7,10,14,19].map(i => members[i].id);
      let plan = addLeaderGroups(prepareDraft(initial), members, ids);
      const pool = members.filter(m => !ids.includes(m.id)).map(m => m.id);
      plan.names.forEach((group,i) => { plan = assignMembers(plan,group,pool.slice(i*6,i*6+6)); });
      // The review dialog requires a complete plan, with nobody left unassigned.
      const held = new Set(pool.slice(state === "review" ? 36 : -2));
      initial.names = plan.names;
      initial.draft = plan.rows.map(r => r.id === pool[0] ? {...r,duty:"assistant"} : held.has(r.id) ? {...r,duty:"hold"} : r);
      initial.savedAt = "2026-12-28T22:00:00Z";
    }
    return <main className="main-content management-content"><YearPlanner preview={{ groups, members }} initial={initial}/></main>;
  }
  if (view === "group-years") {
    const groups = ["시애틀 순", "벨뷰 순", "긴 이름으로 편성한 뉴웨이브 순"].map((name, i) => ({
      id: String(i), name, capacity: 12, leaderId: String(i), leaderName: sampleCommunityNotes[i].memberName, rate: 80,
    }));
    const members = sampleCommunityNotes.map(({memberName}, i) => ({
      name: memberName, id: String(i), groupId: String(i % 3), role: i < 3 ? "staff" as const : "member" as const, status: "active" as const,
    }));
    const recovery = state === "restore" || state === "changed";
    return <main className="main-content management-content"><YearPlanner preview={{ groups, members }} initial={{
      year: recovery ? 2027 : 2026, owner: true, revision: "", basis: "", stale: false, excluded: 0, savedAt: null,
      members, groups, names: null, draft: null, archives: [{ year: 2026, date: "2026-12-27T22:00:00Z", id: "demo", final: recovery }],
      restore: recovery ? { archive: "demo", blocked: state === "changed" ? "changed" : null, excluded: 2, unassigned: 1,
        changes: members.map(m => ({ name: m.name, from: "assistant", to: m.role })) } : null,
    }} /></main>;
  }
  if (view === "audit") return <main className="main-content management-content">
    <AuditLogPageContent role={state === "denied" ? "member" : "admin"} initial={{ total: 126, page: 1, items: [
      { id: "1", action: "member.role.update", actorName: "김예시", targetTable: "members", targetId: null,
        memberSummaries: [{ id: "target-1", name: "이하늘", group: "시애틀 순" }], eventSummaries: [], createdAt: "2026-12-15T19:12:00Z",
        beforeData: { role: "member", status: "active" }, afterData: { role: "staff", status: "active" }, metadata: {} },
      { id: "2", action: "attendance.toggle", actorName: "이하늘", targetTable: "attendance_records", targetId: null,
        memberSummaries: [{ id: "target-2", name: "김예시", group: "시애틀 순" }], eventSummaries: ["2026-12-13 · 순모임"], createdAt: "2026-12-14T00:11:00Z",
        beforeData: { status: "absent" }, afterData: { status: "present" }, metadata: {} },
    ] }} />
  </main>;
  const viewer = state === "guest" || state === "pending" ? state : {account:"preview",member:"synthetic"};
  if (view === "member-home") {
    const editionDate = date && validBulletinDate(date) ? date : undefined;
    if (viewer === "guest") return <main className="main-content"><GuestCover edition={<WeeklyEditionLink date={editionDate ?? "2026-12-13"} />} /></main>;
    if (viewer === "pending") return <OnboardingPanel user={{ id: "preview", name: "미리보기", email: "", role: "member" }} memberLinkRequests={[]} />;
    const homeRole = state === "attendance" ? "staff" : state === "attendance-welcome" ? "welcome"
      : state === "home-admin" ? "admin" : state === "home-assistant" ? "assistant" : "member";
    const homeAttendance = state === "attendance" ? { canCheck: true, canManageExtraCounts: true }
      : state === "attendance-welcome" ? { canCheck: false, canManageExtraCounts: true }
      : state === "home-assistant" || state === "home-admin" ? { canCheck: true, canManageExtraCounts: homeRole === "admin" } : null;
    const homeNavigation = getVisibleNavItems(homeRole, [], true, state === "teams" ? ["service", "welcome"] : []);
    return <CommunityHome challengeDemo
      widgets={{ memberId: "demo-home", attendance: homeAttendance,
        workShortcuts: getHomeShortcuts(homeRole, homeNavigation, homeAttendance), teams: state === "teams" ? [
        { team: "service", assigned: true, shortcuts: [] },
        { team: "welcome", assigned: true, shortcuts: ["/new-family", "/attendance"] },
        { team: "music", assigned: false, shortcuts: [] },
      ] : [] }}
      today="2026-12-25"
      edition={state === "empty" ? null : { date: editionDate ?? "2026-12-27", title: { ko: "우리 가운데 거하시는 빛", en: "The Light That Dwells Among Us" } }}
      editionState={state === "empty" ? "empty" : "ready"}
      events={state === "empty" ? [] : [
        { id: "worship", date: "2026-12-27", title: { ko: "뉴웨이브 주일예배", en: "Newave Sunday Worship" }, time: "14:00", allDay: false },
        { id: "prayer", date: "2026-12-30", title: { ko: "수요 기도회", en: "Wednesday Prayer" }, time: "19:30", allDay: false },
        { id: "groups", date: "2027-01-03", title: { ko: "새해 첫 순모임", en: "First Small Group of the Year" }, time: "15:30", allDay: false,
          location: { ko: "소그룹실", en: "Small group room" } },
      ]}
      announcements={state === "empty" ? [] : [
        { id: "retreat", theme: "trip", title: { ko: "겨울 수련회 참가 신청", en: "Winter Retreat Registration" }, status: "deadline", deadline: "2027-01-03" },
        { id: "service", theme: "night", title: { ko: "연말·새해 예배 일정 안내", en: "Year-End and New Year Worship Schedule" }, status: "important" },
        { id: "group", theme: "group", title: { ko: "새해 첫 순모임", en: "New Year Small Groups" }, status: "event", eventDate: "2027-01-03", time: "15:30" },
      ]}
      notes={state === "empty" ? [] : sampleCommunityNotes}
      birthdays={{ month: 12, members: state === "empty" ? [] : [
        { name: "김하은", day: 6 },
        { name: "박서준", day: 13 },
        { name: "이예린", day: 13 },
        { name: "최도윤", day: 24 },
        { name: "한지우", day: 27 },
      ] }}
      showCommunity
    />;
  }
  if (view === "member-bulletin") {
    const content = emptyBulletinContent();
    for (const section of content.sections) for (const row of section.rows) row.person = "";
    const prayer = content.sections[0].rows.find(isPrayerRow);
    if (prayer) prayer.person = "이예시 형제";
    content.sections[0].rows.push({ ...newBulletinRow("다음 주 기도"), person: "박예시 자매" });
    content.sections[1].rows = [{ id:"demo-news", title:"공동체 소식", body:"예배 후 순모임이 있습니다.", person:"김하은 · 찬양팀", url:"", image:"", standing:false }];
    content.sections[2].rows = [{ id:"demo", title:"적용하기", body:"1. 이번 주에 누군가의 작은 배려를 통해 하나님의 사랑을 느낀 순간은 언제였나요?\n\n2. 이번 주에 내가 먼저 안부를 묻고 싶은 사람은 누구인가요?\n\n3. 그 사람을 위해 구체적으로 어떤 일을 할 수 있을까요?", person:"", url:"", image:"", standing:false }];
    const demo = content.sections[2].rows[0];
    demo.en = { body: { source: demo.body, value: "1. When did you feel God's love through a small act of kindness this week?\n2. Who would you like to reach out to this week?\n3. What could you do for them?" } };
    return <main className="main-content bulletin-page"><WebBulletinDocument mainTitle viewer={viewer} title="주일 주보" date="2026-12-13" content={content}/></main>;
  }
  if (view === "pastoral") return <PastoralOverview day="2027-01-03" adsHref="/worship/announcements" sermons mail
    data={{ approved: false, contacts: { total: 45, needed: 12 }, lists: { care: [], absent: [] },
      week: { total: 14, capped: false, days: [1, 3, 0, 2, 3, 4, 1].map((count, i) => ({
        date: `2026-12-${25 + i}`, count,
      })) } }} />;
  if (view === "visits") return <main className="main-content mx">
    <VisitHistory records={state === "empty" ? [] : [
      { date: "2027-01-03", title: "주일 예배", status: "present" },
      { date: "2027-01-03", title: "순모임", status: "excused" },
      { date: "2026-12-30", title: null, status: "present" },
      { date: "2026-12-27", title: "주일 예배", status: "present" },
      { date: "2026-12-27", title: "순모임", status: "absent" },
      { date: "2026-12-23", title: null, status: "present" },
      { date: "2026-12-20", title: "주일 예배", status: "present" },
      { date: "2026-12-20", title: "순모임", status: "present" },
      { date: "2026-12-20", title: "특별 모임", status: "present" },
    ]} />
  </main>;
  if (view === "member-space") return <SpacePage viewer={viewer} view={edit} session={session} prayer={prayer}
    kind={state === "group" ? "group" : undefined}
    overview={{ today: "2026-12-27", worshipTime: "14:00", events: state === "empty" ? [] : [
      { id: "group", date: "2026-12-27", title: { ko: "순모임", en: "Small group" }, time: "", allDay: false, location: { ko: "각 순별 모임 장소", en: "Group locations" } },
      { id: "prayer", date: "2026-12-30", title: { ko: "수요 기도회", en: "Wednesday prayer meeting" }, time: "20:00", allDay: false, location: { ko: "새가족실", en: "Welcome room" } },
    ] }} />;
  if (view === "ai-skills") return <main className="main-content">
    {(["prayer", "sermon", "sharing", "announcements"] as const).map(kind => <AiSkillGuide key={kind} kind={kind} />)}
  </main>;
  if (view === "profile") return <main className="main-content"><MemberDetailPageContent
    user={{ id: "design-preview", name: "미리보기", email: "preview@example.test", role: "admin" }}
    member={{ ...sampleMembers[0], authUserId: "design-preview", email: "preview@example.test", attendanceHistory: ["2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"].flatMap((date, index) => ["주일 예배", "순모임"].map((title, kind) => ({ eventId: `${date}-${kind}`, eventDate: date, title, status: index === 2 ? "excused" as const : index === 3 && kind === 1 ? "absent" as const : "present" as const, note: index === 2 ? "개인 일정" : "", excuseStartDate: "", excuseEndDate: "" }))) }}
    attendanceEvents={["2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"].flatMap((date) => ["주일 예배", "순모임"].map((title, kind) => ({ id: `${date}-${kind}`, eventDate: date, title })))}
    personalProfile backHref={null} members={sampleMembers} groups={sampleGroups} customFieldDefinitions={[]} /></main>;
  if (view === "role-views") return <main className="main-content"><RoleViewInspector /></main>;
  if (view === "permissions") {
    const user = { id: "fixture-admin", name: "미리보기", role: state === "member" ? "member" : "admin", email: "preview@example.test" } as const;
    return <main className="main-content management-content"><PermissionCenter
      linkCount={state === "accounts" ? 1 : 0} me={user} members={sampleMembers.map((member) => ({ id: member.id, name: member.displayName, role: member.role, groupName: member.groupName }))}
      requests={[]} counts={roles.map((role) => ({ role, count: sampleMembers.filter((member) => member.role === role).length }))}
      unavailable={state === "error"} inspector={null} accounts={user.role === "admin" ? <PermissionAccounts
        user={user} members={sampleMembers} groups={sampleGroups} unregistered={null}
        memberLinkRequests={state === "accounts" ? [{
          id: "demo", requesterMemberId: "pending-team", requesterName: "찬양팀", requesterEmail: "music@example.test",
          requesterStatus: "new", targetMemberId: null, targetName: "", targetEmail: "", status: "pending",
          note: "찬양팀 전용 계정", createdAt: "2027-01-01T10:00:00Z", resolvedAt: null,
        }] : []} /> : null} /></main>;
  }
  if (view === "sermons" && (state === "groups" || state === "service" || state === "both")) {
    const kinds = state === "groups" ? ["group" as const] : state === "service" ? ["manuscript" as const] : ["group" as const, "manuscript" as const];
    const files = ["2027-01-03", "2026-12-27"].flatMap(day => kinds.map(kind => ({
      id: "sample-" + day, version: 1, day, kind, title: "말씀을 따라 함께 걷는 새로운 한 해", preacher: "김예시 목사",
    })));
    return <main className="main-content"><SermonDownloads files={files} kinds={kinds} /></main>;
  }
  if (view === "sermons") {
    const samples = [
      ["2026-12-27", "시작되는 새로운 삶", "김예시 목사"],
      ["2026-12-13", "작은 순종으로 들어오는 빛", "박예시 목사"],
      ["2026-12-06", "어둠 속에서 시작되는 빛", "김예시 목사"],
      ["2026-11-29", "감사를 배우는 시간", "김예시 목사"],
    ];
    if (state === "long") samples.splice(1, 0, ["2026-12-20", "긴 기다림 속에서도 사랑으로 서로를 돌보는 공동체의 소망", "Example Guest Speaker With A Long Name"]);
    return <main className="main-content"><SermonManager today={seattleDate()} initial={state === "empty" ? [] :
      samples.map(([date, title, preacher], i) => ({
        date, title, preacher, id: "sample-" + i, version: 1, updated_at: date, state: i === 1 ? "draft" : "ready",
      }))} /></main>;
  }
  if (view === "unregistered") return <main className="main-content"><UnregisteredAccounts accounts={[
    { auth_user_id: "06400000-0000-4000-8000-000000000001", name: "미승인 테스트 계정", email: "pending@example.test", created_at: "2026-11-30T00:00:00Z", legacy_member_id: null },
  ]} /></main>;
  if (view === "home") return <main className="main-content"><AuthPanel edition={<WeeklyEditionLink date={state === "empty" || state === "unavailable" ? "" : "2026-12-13"} state={state === "empty" || state === "unavailable" ? state : "ready"} />} /></main>;
  if (view === "web-bulletin" || view === "bulletin-editorial" || view === "bulletin-december" || view === "bulletin-priority" || view === "bulletin-calendar") {
    const content = view === "bulletin-december" || view === "bulletin-priority" || view === "bulletin-calendar" ? decemberBulletin() : emptyBulletinContent();
    if (view === "bulletin-calendar") {
      content.sections[3].rows.push(...content.sections[1].rows.filter(row => ["하반기 일대일 제자양육 수료식", "성탄절 세례식"].includes(row.title)).map(row => ({ ...row, id: `legacy-${row.id}`, url: "https://example.com/old-link" })));
    }
    if (view === "bulletin-priority") {
      content.sections[1].rows = [
        { id: "general", title: "수요 기도회", body: "매주 수요일 오후 8시 · 빌딩 1 새가족실", person: "", url: "", image: "", standing: false },
        { id: "important", title: "뉴웨이브 수련회 안내", body: "12월 20일 · 공동체 수련회\n참가 대상과 준비물을 확인해주세요.", person: "", url: "https://example.com/retreat", image: "", standing: false, announcementPriority: "important" },
        { id: "deadline", title: "수련회 참가 신청", body: "12월 20일 · 신청서 작성", person: "", url: "https://example.com/apply", image: "", standing: false, announcementPriority: "deadline", deadlineDate: "2026-12-13", linkLabel: "신청하기" },
      ];
    }
    if (view !== "bulletin-december" && view !== "bulletin-priority" && view !== "bulletin-calendar") {
    content.sections[0].rows[1].body = "감사함으로\n나의 안에 거하라\n목마른 사슴";
    content.sections[0].rows[3].body = "열왕기상 18:41–46";
    content.sections[0].rows[3].url = buildBibleLink(11, 18);
    content.sections[0].rows[4].body = "하늘문을 연 기도";
    content.sections[1].rows = [{ id: "notice", title: "뉴웨이브 수요 기도회", body: "매주 수요일 저녁 8시 함께 모여 찬양, 기도, 나눔의 시간을 갖습니다.", person: "빌딩 1 새가족실", url: "", image: "", standing: false }];
    content.sections[2].rows = [{ id: "notes", title: "적용하기", body: "이번 주 내가 기도할 제목은 무엇인가요?\n일상에서 실천할 한 가지를 나눠보세요.", person: "", url: "", image: "", standing: false }];
    content.sections[3].rows = [{ id: "calendar", title: "공동체 모임", body: "12월 6일 · 주일 예배 후", person: "본당", url: "", image: "", standing: false }];
    }
    const links = [
      { id: "website", title: "뉴웨이브 공식 홈페이지", url: "https://ccsnewave.org/" },
      { id: "linktree", title: "뉴웨이브 링크트리", url: "https://linktr.ee/ccsnewave" },
      { id: "youtube", title: "뉴웨이브 유튜브", url: "https://youtube.com/@ccsnewave" },
      { id: "instagram", title: "뉴웨이브 인스타그램", url: "https://instagram.com/ccsnewave/" },
    ].map(link => ({ ...link, description: "", iconKey: "website" as const }));
    if (state === "bilingual") {
      content.titleEn = { source: "뉴웨이브 주일 주보", value: "Newave Sunday Bulletin" };
      const titles: Record<string, string> = { "인도": "Worship Leader", "경배와 찬양": "Praise & Worship", "기도": "Prayer", "성경 봉독": "Scripture Reading", "말씀": "Message", "결단 찬양": "Song of Response", "축도": "Benediction", "교회소식": "Announcements", "도입": "Introduction", "묵상하기": "Reflection", "적용하기": "Application", "담당 교역자": "Pastor", "부장": "Ministry Elders", "팀장": "Ministry Team Leader" };
      for (const section of content.sections) for (const row of section.rows) {
        row.en = { ...row.en, title: { source: row.title, value: titles[row.title] ?? row.en?.title?.value ?? row.title } };
        if (row.title === "말씀") row.en.body = { source: row.body, value: "The Light That Begins in Darkness" };
        if (row.title === "성경 봉독") row.en.body = { source: row.body, value: "Isaiah 9:1–7" };
        if (row.title === "묵상하기") {
          row.en.body = { source: row.body, value: "1. The light that begins in darkness first reaches ‘the most overlooked places’.\n\n2. The light breaks down ‘the walls where we hide alone’.\n\n3. The light is fulfilled upon ‘the small shoulders of a child’." };
          row.en.reflectionNotes = { source: JSON.stringify(row.reflectionNotes ?? []), value: row.en.body.value.split("\n\n").map(text => ({ text, note: "God meets us in our places of pain and invites us to share His light with others." })) };
        }
      }
      content.linksEn = links.map(link => ({ url: link.url, title: { source: link.title, value: `Newave ${link.id === "linktree" ? "Linktree" : link.id === "website" ? "Website" : link.id === "youtube" ? "YouTube" : "Instagram"}` } }));
    }
    if (view === "bulletin-editorial") return <main className="main-content bulletin-page"><WebBulletinDocument title="뉴웨이브 주일 주보" date="2026-12-06" content={content} links={links} editorialPreview /></main>;
    const edition = view === "web-bulletin" && date && validBulletinDate(date) ? date : "2026-12-06";
    return <main className="main-content bulletin-page"><BulletinPage bulletin={{ title: "뉴웨이브 주일 주보", event_date: edition, image_path: "", version: 1, content }} imageUrl="" canEdit={edit === "1"} today={seattleDate()} error="" links={links} /></main>;
  }
  if (view === "member-teams" && state === "single") return <main className="main-content management-content">
    <section className="panel"><WorshipTeamAssignmentForm memberId="m-1" labels={["웰컴팀"]} assigned={["welcome"]} preview /></section>
  </main>;
  if (view === "member-teams") return <main className="main-content management-content">
    <MemberBulkEdit groups={sampleGroups} members={sampleMembers.slice(0, 3)}
      previewTeams={{ "m-1": { teams: ["welcome"], labels: ["웰컴팀"] }, "m-2": { teams: ["music"], labels: ["찬양팀"] },
        "m-3": { teams: ["service"], labels: ["예배운영팀"] } }} />
  </main>;
  if (view === "member-rates") {
    const today = seattleDate();
    const events = Array.from({ length: 4 }, (_, index) => {
      const day = new Date(`${today}T12:00:00Z`); day.setUTCDate(day.getUTCDate() - index * 7);
      return ["주일 예배", "순모임"].map((title, kind) => ({ id: `rate-${index}-${kind}`, title, eventDate: day.toISOString().slice(0, 10) }));
    }).flat();
    const members = sampleMembers.slice(0, 4).map((member, index) => ({ ...member,
      attendanceHistory: events.slice(index).map((event, i) => ({ eventId: event.id, eventDate: event.eventDate, title: event.title,
        status: i % 3 ? "present" as const : "excused" as const, note: "", excuseStartDate: "", excuseEndDate: "" })) }));
    return <main className="main-content"><MemberAttendanceRates members={members} events={events} groupView /></main>;
  }
  if (view === "score-viewer") return <main className="main-content prayer-page"><h1>악보 뷰어 테스트</h1><PrayerEntryLinks entry={{ title: "찬양", detail: "악보 이미지 표시 테스트", sourceUrl: image,
    additionalSourceUrls: image2 ? [image2] : [], sourceLabels: { ...(image ? { [image]: "악보 1" } : {}), ...(image2 ? { [image2]: "악보 2" } : {}) } }} /></main>;
  if (view === "prayer-usage") return <main className="main-content prayer-page"><PrayerApiUsageView report={state === "error" ? null : {
    estimated_usd: .1375, calls: 3, untracked_requests: 1, unpriced_calls: 0,
    rows: [
      { id: "00000000-0000-4000-8000-000000000001", event_date: "2026-11-14", status: "completed", calls: 3,
        vision_calls: 1, input_tokens: 30000, cached_tokens: 10000, output_tokens: 5000, search_calls: 1, estimated_usd: .1375, unpriced_calls: 0 },
      { id: "00000000-0000-4000-8000-000000000002", event_date: "2026-11-13", status: "failed", calls: 0,
        vision_calls: 0, input_tokens: null, cached_tokens: null, output_tokens: null, search_calls: 0, estimated_usd: null, unpriced_calls: 0 },
    ],
  }} /></main>;
  if (view === "prayer-archive") return <main className="main-content prayer-page"><PrayerArchivePreview /></main>;
  if (view === "prayer-generation") return <main className="main-content prayer-page"><PrayerGenerationPreview today={seattleDate()} state={state} /></main>;
  if (view === "bulletin") {
    const locale = parseLocale((await cookies()).get(localeCookie)?.value);
    const local = existsSync("public/bulletin-preview.jpeg");
    const imageUrl = local ? "/bulletin-preview.jpeg" : `/guide/bulletin-${locale}.webp`;
    const dates = local ? ["2026-10-18", "2026-10-11", "2026-10-04"] : ["2026-11-08", "2026-11-01", "2026-10-25"];
    const title = locale === "ko" ? "뉴웨이브 주일 주보" : "Newave Sunday Bulletin";
    return <main className="main-content bulletin-page"><BulletinPage
      bulletin={{ title, event_date: dates[0], image_path: "preview", version: 1 }}
      history={dates.map(date => ({ title, event_date: date, published: true, titleEn: undefined }))}
      imageUrl={imageUrl} canEdit={edit === "1"} today={local ? "2026-10-23" : "2026-11-13"} error="" /></main>;
  }
  if (view === "prayer-reader") {
    const song = (detail: string) => ({
      title: "찬양", detail, sourceUrl: "https://example.org/lyrics", additionalSourceUrls: ["https://example.org/score.png"],
      sourceLabels: { "https://example.org/lyrics": "가사" },
    });
    const history = ["2026-12-09", "2026-12-02", "2026-11-25"].map((date, i) => ({
      id: `11111111-1111-4111-8111-11111111111${i}`, event_date: date, created_at: date + "T17:00:00Z",
    }));
    return <main className="main-content prayer-page"><PrayerMeetingPage
      viewer={edit === "1" ? viewer : "guest"}
      isAdmin={edit === "1" && state === "admin"}
      meeting={{ ...history[0], updated_at: history[0].created_at, version: 1,
        leader_avatars: edit === "1" ? undefined : { "0:0": "bible-noah", "3:1": "bible-ruth" }, entries: [
        { title: "기도", detail: "시작기도 - 김하늘 형제" },
        song("주님의 사랑"), song("나의 안에 거하라"),
        { title: "기도", detail: "릴레이 기도\n마무리 기도 - 이소망" },
        { title: "묵상/나눔", detail: "시편 23:1–6\n생명의삶 — 나의 목자 되신 주님", sourceUrl: "https://example.org/passage", sourceLabels: { "https://example.org/passage": "성경 말씀" } },
        song("주의 아름다움은 말로 다"), { title: "찬양", detail: "감사함으로" },
        { title: "기도", detail: "통성기도\n마무리 기도 - 김예시" },
      ] }}
      leaders={edit === "1" ? [
        { name: "김하늘", avatar: { kind: "preset", preset: "star" } },
        { name: "이소망", avatar: { kind: "preset", preset: "sprout" } },
        { name: "김예시", avatar: { kind: "preset", preset: "heart" } },
        { name: "박예시", avatar: null },
      ] : []}
      history={history} canEdit={edit === "1"} editingRequested={edit === "1" && state === "edit"} creating={false} generationEnabled today="2026-12-09" page={1} count={history.length} error="" />
    </main>;
  }
  if (view === "prayer") return <main className="main-content prayer-page"><PrayerMeetingPage
    meeting={{ id: "11111111-1111-4111-8111-111111111111", event_date: "2026-09-21", entries: [{ title: "기도", detail: "오프닝 기도" }, { title: "찬양", detail: "주님의 사랑" }, { title: "찬양", detail: "나의 안에 거하라" }, { title: "묵상/나눔", detail: "오늘 우리에게 주신 말씀\n감사한 순간과 함께 나누고 싶은 마음" }, { title: "기도", detail: "공동체를 위한 기도" }, { title: "마무리 기도", detail: "" }], version: 1, created_at: "2026-09-21T00:00:00Z", updated_at: "2026-09-21T00:00:00Z" }}
    history={[]} canEdit={edit === "1"} creating={edit === "1" && state !== "edit"} editingRequested={state === "edit"} today="2026-09-21" page={1} count={1} error="" /></main>;
  if (view === "public-links") return <main className="main-content"><LinksPageContent user={state === "admin" ? { role: "admin" } : null}
    importantLinks={[
      { id: "linktree", title: "뉴웨이브 링크트리", description: "공동체의 소식과 안내", url: "https://linktr.ee/ccsnewave", iconKey: "links" },
      { id: "website", title: "뉴웨이브 홈페이지", description: "예배와 공동체 소개", url: "https://ccsnewave.org", iconKey: "website" },
      { id: "youtube", title: "뉴웨이브 유튜브", description: "말씀과 찬양 영상", url: "https://youtube.com/@ccsnewave", iconKey: "youtube" },
      { id: "instagram", title: "뉴웨이브 인스타그램", description: "함께하는 일상의 순간들", url: "https://instagram.com/ccsnewave", iconKey: "instagram" },
    ]} /></main>;
  if (view === "attendance") return <main className="main-content management-content"><AttendanceManager
    {...makeAttendanceDesignFixture(state, eventId)} /></main>;
  if (view === "groups") return <main className="main-content management-content"><GroupsPageContent
    user={{ id: "design-preview", name: "미리보기", email: "preview@example.com", role: state === "staff" ? "staff" : "admin" }}
    {...makeGroupFixture(state === "staff")} /></main>;
  if (view === "calendar") return <main className="main-content"><CalendarPageContent
    user={{ id: "design-preview", name: "미리보기", email: "preview@example.test", role: state === "member" ? "member" : "admin" }}
    selectedDate={date && validBulletinDate(date) ? date : undefined}
    today="2026-12-20" members={sampleMembers} groups={sampleGroups}
    calendarEvents={[
      { id: "preview-calendar", eventDate: "2026-12-20", title: "성탄 예배 준비 모임", eventType: "meeting",
        description: "15:30 · 새가족실\n예배 후 준비팀과 순서를 확인해요.", createdByName: "미리보기",
        createdAt: "2026-12-18T22:00:00Z", updatedAt: "2026-12-18T22:00:00Z" },
    ]}
    bulletinCalendar={publicBulletinCalendarSource({ event_date: "2026-12-06", published: true, content: decemberBulletin() })} />
  </main>;
  if (view === "new-family" && (state === "graduation-draft" || state === "graduation-roster")) return <main className="main-content">
    <NewFamilyPageContent graduationFixture user={{id:"design-preview",name:"미리보기",email:"preview@example.test",role:"admin"}}
      groups={sampleGroups} newFamilyApplicants={(state==="graduation-roster"
        ? Array.from({length:70},(_,i)=>`가상 새가족 ${String(i+1).padStart(2,"0")}`)
        : ["가상 새가족 A","가상 새가족 B","가상 새가족 C"]).map((name,i)=>({
        id:`00000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,sourceRowNumber:i+2,submittedAt:"2026-12-06T00:00:00Z",name,
        email:"",phone:"",groupInterest:"",expectedGroup:"",memo:"",status:state==="graduation-roster" ? (["new","contacted","week_1","week_2","week_3","completed","archived"] as const)[i%7] : (["new","week_3","completed"] as const)[i],
        sourceData:{},convertedMemberId:null,convertedAt:null,lastSyncedAt:"2026-12-10T00:00:00Z",
        createdAt:"2026-12-06T00:00:00Z",updatedAt:"2026-12-10T00:00:00Z",
      }))}/>
  </main>;
  if (view === "members" && state === "owner") return <>
    <div className="nav-current-location">
      <span><LocalizedText id="navOperations" /></span><ChevronRight size={14} aria-hidden />
      <span aria-current="page"><LocalizedText id="uiMembers" /></span>
    </div>
    <main className="main-content management-content">
      <MembersManager user={{ id: "design-preview", name: "김하늘", email: "preview@example.test", role: "owner" }}
        members={sampleMembers} groups={sampleGroups} attendanceEvents={[]} />
    </main>
    {!spaceEnabled && <BottomNav />}
  </>;
  const views = { members: MembersManager, "new-family": NewFamilyPageContent };
  const Preview = view && Object.hasOwn(views, view) ? views[view as keyof typeof views] : PreviewOverview;

  return (
    <main className="main-content">
      <Preview
        user={{ id: "design-preview", name: view === "new-family" ? "Alex" : "미리보기", email: "preview@example.com", role: "admin" }}
        members={state === "inactive-status" ? [...sampleMembers, {
          ...sampleMembers[0], id: "preview-inactive", name: "비활성 가상 멤버", displayName: "비활성 가상 멤버",
          email: "inactive@example.test", role: "member", status: "inactive", groupId: null, groupName: "",
        }] : state === "accounts" ? [
          { ...sampleMembers[0], name: "찬양팀", displayName: "찬양팀", email: "music@example.test", authUserId: "demo-music", role: "member", groupName: "", groupId: null, customFields: { ministry_account: true } },
          { ...sampleMembers[1], name: "역할 체험", displayName: "역할 체험", email: "demo@example.test", authUserId: "demo-test", groupName: "", groupId: null, customFields: { test_account: true } },
          ...sampleMembers.slice(2),
        ] : state === "participation" ? sampleMembers.map(member => ({ ...member, participationHistory: [] })) : sampleMembers}
        groups={sampleGroups}
        attendanceEvents={[]}
        memberStatusMessages={state === "timestamp-hydration" ? [{
          memberId: "timestamp-preview", memberName: "테스트 멤버", groupName: "테스트 순",
          message: "서버와 브라우저의 시간대가 달라도 같은 시간을 표시합니다.",
          updatedAt: "2026-06-29T06:30:00Z",
        }] : state === "recent-notes" ? sampleCommunityNotes : []}
        newFamilyApplicants={view === "new-family" ? [{
          id: "preview-applicant", sourceRowNumber: 2, submittedAt: "2026-12-06T00:00:00Z", name: "Jamie",
          email: "preview@example.test", phone: "", groupInterest: "청년부", expectedGroup: "", memo: "모바일 화면 검증용 가상 항목",
          status: state === "registered-assignment" || state === "registered-assigned" || state === "completed-unlinked" ? "completed" : "new",
          sourceData: {},
          convertedMemberId: state === "registered-assignment" || state === "registered-assigned" ? "preview-registered-member" : null,
          convertedAt: state === "registered-assignment" || state === "registered-assigned" ? "2026-12-10T00:00:00Z" : null,
          registeredMember: state === "registered-assignment" || state === "registered-assigned"
            ? { role: "member", status: state === "registered-assigned" ? "active" : "new", groupId: state === "registered-assigned" ? sampleGroups[0].id : null }
            : null,
          lastSyncedAt: "2026-12-10T00:00:00Z", createdAt: "2026-12-06T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z",
        }] : []}
      />
    </main>
  );
}

function PreviewOverview({ user, members, groups, memberStatusMessages = [] }: Parameters<typeof CalendarPageContent>[0]) {
  // Keep the standalone notes fixtures available without putting notes back in the overview.
  if (memberStatusMessages.length) return <MemberStatusBoard messages={memberStatusMessages} readOnly />;
  return <DashboardOverview {...buildOperationsOverview({
    currentMemberId: user.id, user, members, groups, attendanceEvents: [],
    globalStats: buildGlobalAppStats(members, groups, [], undefined, undefined, [], "dashboard", true),
  })} />;
}
