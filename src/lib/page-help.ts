import type { Locale } from "./i18n";
import type { NavItem } from "./navigation";
import { parseWorshipTeam, type WorshipTeam } from "./worship-workspaces";
import { publicBulletinPath } from "./public-bulletin-route";

type Tip = [label: string, description: string, englishLabel: string, englishDescription: string];
function localize([label, text, enLabel, enText]: Tip, locale: Locale) {
  return locale === "ko" ? { label, text } : { label: enLabel, text: enText };
}

function guide(title: string, englishTitle: string, ...tips: Tip[]) {
  return (locale: Locale) => ({
    title: locale === "ko" ? title : englishTitle,
    tips: tips.map(tip => localize(tip, locale)),
  });
}

function withTip(topic: ReturnType<typeof guide>, tip: Tip) {
  return (locale: Locale) => {
    const { title, tips } = topic(locale);
    return { title, tips: [...tips, localize(tip, locale)] };
  };
}

const preferences: Tip = ["화면 설정", "메뉴 아래 ‘환경 설정’에서 언어, 테마, 글자 크기를 바꿔요.",
  "Display", "Open Preferences at the bottom of the menu to change language, theme or text size."];
const gettingStarted = guide("처음 이용하기", "Getting started",
  ["바로 보기", "메뉴에서 주보와 오늘의 기도회를 로그인 없이 열 수 있어요.", "Explore", "Open the bulletin or prayer meeting from the menu without signing in."],
  ["교적 연결", "홈에서 Google로 로그인한 뒤 이름과 순 또는 새가족 주차를 적어 연결을 요청하세요.", "Join", "Sign in with Google on Home and request access with your name and small group or newcomer week."],
  preferences);
const pending = guide("교적 연결", "Membership",
  ["연결 요청", "홈에서 이름과 순 또는 새가족 주차를 입력하세요. 이미 신청했다면 승인 상태를 확인하세요.", "Request access", "Enter your name and group or newcomer week on Home. If you already applied, check your status there."],
  ["기다리는 동안", "메뉴에서 주보, 오늘의 기도회, 중보기도 요청을 이용할 수 있어요.", "While you wait", "Open the bulletin, prayer meeting or prayer request from the menu."]);
const guides = {
  "/": guide("홈", "Home",
    ["오늘의 제안", "글 없이 10초만 실천하고 완료를 눌러 보세요. 첫 실천 때 씨앗을 골라요. 매주 한 번씩 25주 동안 키우면 5주마다 손님이 찾아와요. 선물상자를 눌러 나무에 어울리는 장식을 받아 보세요. 장식은 정원에 계속 남아요. 쉬는 주에는 그대로 머물러요. ‘랜덤 뽑기’나 ‘다른 주제’로 바꿀 수 있어요. 비공개 저장한 본문은 이번 주 보관함에서 읽을 수 있어요. 일요일 0시(시애틀)에 글과 체크가 초기화되고, 7일을 다 채우면 정원에 식물이 남아요.", "For today", "Try a ten-second activity and check it off. Pick a seed with your first check. One step a week grows your tree through 25 stages, with a visitor every five stages. Tap a gift box for a permanent garden decoration unique to your tree. Skipping a week preserves your progress. Tap Surprise me for a random topic or Change topic to choose one. Save notes privately if you wish. Notes and checks reset at midnight on Sunday in Seattle. Complete all seven days to grow a plant that stays in your garden."],
    ["이번 주 소식", "주보를 열어 예배 순서와 광고를 읽고, 다가오는 일정과 이번 달 생일을 살펴보세요. 일정과 한마디는 제목을 눌러 접을 수 있어요.", "This week", "Open the bulletin for the service order and news. Check events and birthdays. Tap the headings to collapse events and community notes."],
    ["위젯 편집", "날짜 옆의 네 칸 아이콘으로 ‘오늘의 제안’ 등 홈에 표시할 항목을 선택하세요. ‘기본값 복원’으로 처음 구성으로 돌아갈 수 있어요.", "Edit widgets", "Use the grid icon by the date to choose which widgets appear, including For today. Restore defaults returns to the original selection."]),
  "/week-preview": guide("한 주 미리보기", "A week at Newave",
    ["요일 선택", "요일을 바꿔 오늘의 엽서를 열어 보세요. 화요일과 토요일에는 엽서 안의 바로가기로 찬양 목록을 열 수 있어요.", "Choose a day", "Switch days to open a different postcard. On Tuesday and Saturday, the shortcut inside the postcard opens the songs."],
    ["중보기도 엽서", "예시 주간의 일요일이나 토요일 엽서에서 순 기도제목을 열어 보세요. 엽서로 돌아오면 쓰던 메모가 그대로 남아요.", "Prayer postcard", "Open Sunday’s or Saturday’s postcard to read fictional group requests. Return to the postcard to continue your draft."],
    ["적용 질문", "목요일을 눌러 답변을 연습해 보세요. 예시 화면에서 입력한 내용은 새로고침하면 사라져요.", "Try a response", "Select Thursday to try an application question. Reloading the example clears your answer."]),
  "/guide": guide("처음 이용 안내", "Getting started",
    ["주제별로 보기", "궁금한 항목을 펼쳐 설명과 예시 화면을 확인하세요.", "Browse topics", "Expand a topic for instructions and examples."],
    ["화면별 도움말", "오른쪽 아래 물음표를 누르면 지금 화면의 사용법을 볼 수 있어요.", "Page help", "Select the question mark at the bottom right for help with the current page."],
    preferences),
  "/bulletin": guide("주보", "Bulletin",
    ["예배 순서", "‘경배와 찬양’을 펼쳐 곡별 링크를 열거나 YouTube에서 검색하세요. 성경 본문과 설교 제목도 볼 수 있어요.", "Service order", "Expand Praise & Worship to open song links or search YouTube. You can also find the Scripture passage and sermon title here."],
    ["광고와 일정", "광고에서 신청 링크를 열고, 달력에서 날짜를 눌러 행사 내용을 보세요.", "News and events", "Follow sign-up links in announcements or select a calendar date for details."],
    ["나눔", "나눔 탭에서 질문을 읽어 보세요. ‘적용 노트 열기’가 보이면 답변을 비공개로 기록할 수 있어요.", "Discussion", "Read the questions under Sharing. When Open my responses is available, you can write a private response."]),
  sermonText: guide("영문 설교", "English sermon",
    ["본문 읽기", "설교 날짜와 제목을 확인하고 아래로 내려 전문을 읽으세요.", "Read", "Check the date and title, then scroll through the sermon."],
    ["주보로 돌아가기", "위쪽 ‘Back to bulletin’을 눌러 주보를 여세요.", "Return", "Select Back to bulletin above the title."]),
  "/prayer": guide("오늘의 기도회", "Prayer meeting",
    ["순서지", "찬양과 말씀을 순서대로 따라가세요. 악보나 성경 링크를 누르면 원문이 열려요.", "Follow along", "Follow the songs and readings. Select a score or Scripture link to open it."],
    ["기도제목 나눔", "출석이 확인된 참석자는 나눔 기간에 이 항목을 펼쳐 읽고 쓸 수 있어요.", "Share requests", "Confirmed attendees can expand prayer sharing to read and post during the sharing period."],
    ["순서지 공유", "공유 아이콘을 눌러 링크를 복사하거나 QR 코드를 보여 주세요.", "Share the program", "Use the share icon to copy the link or display a QR code."]),
  "/prayer-request": guide("중보기도 요청", "Prayer requests",
    ["목사님께만", "개인 요청을 선택하고 메일 앱에서 작성한 뒤 직접 보내세요. 앱에는 기도제목이 저장되지 않아요.", "Pastor only", "Choose a personal request, then write and send it in your mail app. Newavely does not store it."],
    ["중보기도팀에", "팀 요청에서 익명 또는 이름 공개를 선택하고 기도제목을 작성해 보내세요.", "Prayer team", "Choose anonymous or named sharing, write your request and submit it."],
    ["공개 범위", "팀 요청은 최고관리자와 중보기도팀 권한이 있는 사람만 볼 수 있어요.", "Who can read it", "Only the owner and authorized prayer team members can read team requests."]),
  "/praise": guide("찬양 플레이리스트", "Worship playlists",
    ["미리 듣기", "곡을 눌러 YouTube에서 들어 보세요. 돋보기는 YouTube 검색, 시계 아이콘은 이 곡을 부른 주일을 보여줘요.", "Listen ahead", "Open a song on YouTube. Use the search icon to find recordings and the history icon to see Sundays with that song."],
    ["지난 찬양", "주일별 모아보기에서 날짜를 선택하세요. 공유 버튼으로 해당 주일의 링크를 보낼 수 있어요.", "Earlier Sundays", "Choose a date from the archive. Use Share to send a link to that Sunday."]),
  "/calendar": guide("캘린더", "Calendar",
    ["날짜 찾기", "원하는 달로 이동한 뒤 일정이 있는 날짜를 선택하세요.", "Find a date", "Go to a month and select a date with events."],
    ["일정 확인", "선택한 날짜의 일정에서 시간과 장소를 확인하세요.", "Plan ahead", "Check the listed times and locations for that day."]),
  "/community": guide("공동체", "Community",
    ["주일 출석", "주일 당일 셀프 출석이 열려 있으면 출석을 기록하고 완료 표시를 확인하세요.", "Sunday check-in", "When check-in is open on Sunday, mark your attendance and check for confirmation."],
    ["순원을 위한 기도", "‘우리 순을 위한 기도’를 열면 다른 순원이 나눈 기도제목을 하나씩 볼 수 있어요. 기도 여부는 기록하지 않아요.", "Pray together", "Open Pray for our group to read one request at a time. We don’t record whether you pray."],
    ["모임 찾기", "나의 순이나 오늘의 기도회를 열어 모임별 기록을 확인하세요.", "Gatherings", "Open your group or the prayer meeting for gathering details."]),
  group: guide("나의 순", "My small group",
    ["순원을 위한 기도", "‘우리 순을 위한 기도’를 열면 다른 순원이 나눈 기도제목을 하나씩 볼 수 있어요. 기도 여부는 기록하지 않아요.", "Pray together", "Open Pray for our group to read one request at a time. We don’t record whether you pray."],
    ["순원 보기", "현재 배정된 순과 순장, 순원을 확인하세요.", "People", "Check your assigned group, leader and members."],
    ["순모임", "출석은 모임 날짜를 선택하세요. 우리 순 기도제목은 출석과 관계없이 순원끼리 7일간 나눠요.", "Meetings", "Choose a meeting date to check in. Share prayers with your group for 7 days, even if absent."]),
  sharing: guide("기도제목 나눔", "Prayer sharing",
    ["모임 선택", "모임 날짜와 출석 확인 여부를 먼저 살펴보세요.", "Check the meeting", "Check the date and your attendance status."],
    ["함께 나누기", "나눔 기간에 참석자에게 공유할 내용을 작성하세요. 내가 쓴 글은 나의 공간에서 다시 볼 수 있어요.", "Share", "Write for attendees during the sharing period. Revisit your posts in My Space."]),
  prayerAttendance: guide("기도회 출석", "Prayer attendance",
    ["참석자 확인", "기도회 날짜를 확인하고 이름으로 참석자를 찾으세요.", "Find attendees", "Check the meeting date and search for each attendee by name."],
    ["출석과 나눔", "실제 참석과 이름 공개 동의를 확인하세요. 출석을 확정하면 해당 회차 나눔을 볼 수 있어요.", "Confirm", "Verify attendance and consent to share names. Confirmation grants access to that meeting’s sharing."]),
  "/space": guide("나의 공간", "My Space",
    ["나의 노트", "최근 노트를 열거나 나의 노트에서 지난 설교와 묵상 기록을 찾으세요.", "Notes", "Open a recent note or browse earlier sermon and reflection notes."],
    ["나의 기록", "함께 나눈 기도제목과 출석 기록을 각각 열어 보세요.", "History", "Open your shared prayers or attendance history."]),
  "/space/notes": guide("나의 노트", "My notes",
    ["종류 선택", "주일 설교와 기도회 묵상 중 원하는 종류를 고르세요.", "Filter", "Choose sermon notes or prayer meeting reflections."],
    ["다시 읽기", "날짜와 제목으로 노트를 찾아 메모와 답변을 확인하세요.", "Read", "Find a note by date and title to review your thoughts and answers."]),
  "/space/attendance": guide("나의 출석 기록", "My attendance",
    ["기록 읽기", "날짜별 예배, 순모임, 기도회 표시를 위쪽 범례와 비교하세요.", "Read the symbols", "Use the key to read attendance for worship, groups and prayer meetings."],
    ["이전 기록", "‘지난 기록’으로 이동하면 더 오래된 날짜를 볼 수 있어요.", "Earlier dates", "Use Older records to see previous dates."]),
  "/space/rotations": guide("내 순서", "My rotations",
    ["담당자 확인", "이번·다음 주일의 대표기도와 현재·다음 큐티 담당자를 확인하세요. 홈 위젯에도 추가할 수 있어요.", "Who’s next", "See this Sunday and next, or the current and next QT lead. Pin either list with Edit widgets on Home."],
    ["변경 요청", "상대방과 합의한 뒤 달력이나 순서표에서 변경을 요청하세요. 승인 후 두 사람에게 알림이 가요.", "Request a change", "Agree with the other person first, then request a change from the calendar or list. Approval notifies you both."],
    ["명단 관리", "관리자가 처음 명단을 만들고, 이후 명단에 있는 관리자만 요청과 명단을 관리해요. ‘명단만’으로 등록한 분은 차례만 표시되고 열람·교환·알림은 이용할 수 없어요.", "Roster", "Only listed admins can manage an existing roster. Roster-only participants have a turn but cannot view the list, swap turns or receive alerts."]),
  "/space/prayers": guide("함께 나눈 기도제목", "Shared prayers",
    ["내가 쓴 글", "모임 종류와 월을 선택해 내가 작성한 기도제목을 찾으세요.", "My posts", "Choose the gathering type and month to find your requests."],
    ["함께 나누기", "탭 아래 기도제목을 펼치세요. 기도회는 참석자끼리, 우리 순은 출석과 관계없이 순원끼리 나눠요.", "Sharing", "Expand the requests below each tab. Prayer meetings are for confirmed attendees. Your group can share regardless of attendance."]),
  "/links": guide("중요 링크", "Useful links",
    ["링크 찾기", "제목과 설명에서 필요한 자료를 찾으세요.", "Find a resource", "Look for the resource by title and description."],
    ["열기", "링크를 누르면 해당 사이트나 신청 양식으로 이동해요.", "Open", "Select a link to visit the site or form."]),
  "/profile": guide("내 프로필", "My profile",
    ["내 정보", "이름과 소속 순을 확인하고 ‘아바타 변경’에서 내 아이콘을 고르세요.", "My details", "Check your name and group. Select Change avatar to choose an icon."],
    ["한마디", "등록 멤버들과 나누고 싶은 짧은 글을 남기세요.", "Updates", "Share a short update with registered members."],
    ["계정 설정", "로그인 계정과 개인정보처리방침을 확인하세요.", "Account", "Check your sign-in email and the privacy policy."]),
  "/feedback": guide("피드백", "Feedback",
    ["메시지 보내기", "종류를 고르고 제목과 내용을 적어 관리자에게 보내세요.", "New message", "Choose a category, add a title and details, then send it to the administrators."],
    ["처리 상태", "목록에서 상태를 고르거나 검색한 뒤 항목을 펼쳐 본문과 처리 메모를 확인하세요.", "Status", "Filter or search the list, then expand a request to read its details and response note."]),
  "/privacy": guide("개인정보처리방침", "Privacy policy",
    ["정보 확인", "궁금한 항목을 펼쳐 어떤 정보를 왜 사용하는지 확인하세요.", "Data use", "Review what information is used and why."],
    ["보관과 문의", "보관 기간과 개인정보 관련 요청 방법을 살펴보세요.", "Retention", "Find retention periods and how to make a privacy request."]),
  "/operations/overview": guide("운영 현황", "Operations",
    ["현황 보기", "멤버와 출석 통계를 확인하고 집계 기간을 살펴보세요.", "Overview", "Review membership and attendance totals and the reporting period."],
    ["명단 확인", "순과 사역팀별로 소속 멤버를 확인하세요.", "Rosters", "Review members by small group and ministry team."]),
  "/members": guide("멤버", "Members",
    ["멤버 찾기", "이름으로 검색하거나 필터로 명단을 좁히세요.", "Search", "Search by name or narrow the list with filters."],
    ["상세보기", "같은 이름이 있으면 소속 순을 확인한 뒤 상세보기를 여세요.", "Details", "Check the group to distinguish similar names, then open member details."]),
  member: guide("멤버 상세", "Member details",
    ["기본 정보", "이름과 소속 순, 교적 상태를 확인하세요.", "Profile", "Check the name, group and membership status."],
    ["출석 기록", "출석 요약에서 기간별 기록을 살펴보세요.", "Attendance", "Review attendance for the selected period."]),
  "/groups/years": guide("연도별 순 편성", "Group planning",
    ["현재 편성", "확정된 순은 현재 편성에서 다시 엽니다. 변경 검토에서 소속과 권한을 확인하고 현재 연도를 입력해 확정하세요.", "Live groups", "Reopen the live roster, review placements and access, then type the current year to confirm."],
    ["새해 편성", "순장과 순원을 배정해 초안을 저장하세요. 권한 변경을 검토한 뒤 새 연도를 입력해 전환합니다.", "Next year", "Assign leaders and members, save the draft and review access changes. Enter the new year to switch."],
    ["보관과 복원", "보관 기록에서 과거 명단을 확인하세요. 최고관리자는 직전 편성과 권한 변경을 검토한 뒤 연도를 입력해 복원할 수 있습니다.", "History and restore", "Select a year to see past rosters. Owners can review access changes and type the previous year to undo the last switch."]),
  "/groups": guide("순 관리", "Small groups",
    ["순 찾기", "순 이름과 순장을 확인해 원하는 순을 찾으세요.", "Find a group", "Identify a group by its name and leader."],
    ["배정 확인", "순원 명단을 확인하고 배정이 필요한 멤버를 살펴보세요.", "Assignments", "Review the roster and check who still needs a group."]),
  "/attendance": guide("출석", "Attendance",
    ["출석 체크", "날짜를 고르고 이름이나 순으로 찾아 예배와 순모임 출석을 표시하세요.", "Check in", "Choose a date and find a member by name or group to mark worship and small group attendance."],
    ["멤버별", "이름을 눌러 날짜별 출석을 변경하세요. 날짜를 누르면 사유를 확인하거나 입력할 수 있어요.", "By member", "Select a member to update attendance. Select a date to review or edit a reason."],
    ["다시 확인", "출석이나 사유가 없는 회차는 결석으로 집계됩니다.", "Review", "An event counts as an absence if no attendance or excuse is recorded."]),
  "/new-family": guide("새가족", "Newcomers",
    ["신청 확인", "신청자 이름을 선택해 등록 정보와 진행 상태를 확인하세요.", "Applications", "Select an applicant to review details and progress."],
    ["수료 등록", "수료한 분은 기존 멤버와 중복되지 않는지 확인한 뒤 멤버로 등록하고 순을 배정하세요.", "Graduation", "Check for an existing member before registering a graduate and assigning a group."]),
  "/permissions": guide("내 권한·요청", "My access",
    ["권한 확인", "현재 사용할 수 있는 기능을 확인하세요.", "Review", "Check which features you can use."],
    ["추가 요청", "필요한 권한을 선택해 요청하고 처리 상태를 확인하세요.", "Request", "Select the access you need, submit a request and check its status."]),
  manageAccess: guide("권한 관리", "Manage access",
    ["요청 검토", "요청자와 필요한 기능을 확인하고 승인 여부를 결정하세요.", "Review", "Check the requester and requested feature before deciding."],
    ["멤버별 권한", "대상 멤버를 찾아 현재 역할과 개별 권한을 확인한 뒤 변경하세요.", "By member", "Find the member and review their role and grants before making changes."]),
  "/audit": guide("감사 로그", "Audit log",
    ["기록 찾기", "작업자 또는 대상 멤버를 고르고 기간과 작업 종류로 검색하세요.", "Search", "Filter by actor or affected member, date range and action."],
    ["변경값", "기록을 열어 변경 전후 값을 비교하세요.", "Changes", "Open a record to compare before and after values."]),
  "/pastoral": guide("목회실", "Pastoral desk",
    ["주간 광고", "이번 주일의 광고를 열어 내용을 검토하세요.", "Announcements", "Open this Sunday’s announcements to review them."],
    ["성도 돌봄", "돌봄 중인 성도와 최근 4주간 주일 예배에 두 번 이상 결석한 성도를 확인하세요.", "Care", "Review members in care and those who missed at least two Sunday services in the last four weeks."]),
  "/pastoral/care": guide("연락이 필요한 성도", "Pastoral contacts",
    ["연락 대상", "배정된 명단에서 연락 필요 여부를 확인하세요.", "Review", "Check which of your assigned contacts need a call."],
    ["전화하기", "전화번호가 링크로 표시되면 눌러 통화를 시작할 수 있어요.", "Call", "Select a linked phone number to open the dialer."]),
  "/sermons": guide("설교 자료", "Sermon materials",
    ["자료 찾기", "날짜·제목·설교자로 검색하고 목록에서 PDF를 바로 받으세요. 순팀은 순장 나눔자료, 예배운영팀은 설교 원고를 받을 수 있어요.", "Find a sermon", "Search by date, title or preacher and download PDFs from the list. Small groups can download leader guides and worship operations can download manuscripts."],
    ["새 설교", "설교 원고와 순장 나눔자료는 각각 PDF를 선택하거나 텍스트를 붙여넣으세요. 날짜·설교자·본문을 확인하세요.", "New sermon", "Choose a PDF or paste Korean text for each source, then check the date, preacher and Scripture."],
    ["주보 반영", "확인 및 제출하면 AI가 영문 설교와 한·영 나눔을 준비합니다. 주보 담당자가 초안을 검토하고 게시합니다.", "Bulletin", "Confirm and submit to prepare the English sermon and bilingual discussion. The bulletin editor reviews and publishes the draft."]),
  "/role-lab": guide("역할 체험", "Role preview",
    ["체험 시작", "체험 환경에서 역할과 계정을 선택해 해당 화면을 확인하세요.", "Start", "Select a role and account in the preview environment."],
    ["운영 복귀", "확인을 마치면 운영 사이트로 돌아가는 링크를 누르세요.", "Return", "Use the return link to go back to the live site."]),
  "/worship/cue": guide("예배 큐시트", "Service cue sheet",
    ["담당자별 보기", "교적 이름이 한 명과 일치하면 내 순서가 자동으로 강조돼요. 이전·다음으로 이동하고 제목을 누르면 해당 순서로 돌아가요. ‘보기 편집’에서 지난주 안내와 강조를 불러오고 저장 전에 미리 볼 수 있어요.", "View by assignment", "Your cues are highlighted when your name matches uniquely. Use Previous and Next or tap the title to jump back. Editors can load last week’s guidance and highlights in Edit view and preview before saving."],
    ["진행 시간", "시애틀 기준 시작 시각 아래에 소요 시간(분:초)이 표시됩니다. 주보 시간이 없으면 오후 2시를 기준으로 합니다.", "Timing", "Duration (min:sec) appears under the Seattle start time. The default service starts at 2 PM."],
    ["준비 순서", "준비 순서에서 원본을 확인하세요. 수정은 각 자료에서 하고, 확정된 광고는 광고 상세에서 펼쳐 보세요.", "Sources", "Open Preparation order to check each source. Expand Announcement details for confirmed notices."]),
  "/worship": guide("이번 주 예배 준비", "Worship preparation",
    ["먼저 할 일", "날짜 옆 화살표로 주일을 고르고 ‘먼저 할 일’에서 다음 업무를 여세요.", "Do next", "Choose a Sunday with the date arrows and open the task under Do next."],
    ["내 업무", "전체 진행 상황에서 ‘내 업무’를 열어 수정하세요. 원문·광고 승인·주보 게시 권한은 별도예요.", "My task", "Open tasks marked My task to edit them. Sermon text, announcement approval and bulletin publication have separate permissions."],
    ["광고 확정", "광고 슬라이드, 주보, 사회자 대본을 마무리하려면 이번 주 광고가 먼저 확정돼야 해요.", "Approval", "Confirm announcements before finishing the slides, bulletin and host script."]),
  duty: guide("담당 업무", "Your assignment",
    ["담당 주일", "선택한 주일의 진행 상태와 인계 메모를 확인하세요.", "Assigned Sunday", "Check the status and handoff note for your task."],
    ["열람 기간", "배정된 주간에만 업무가 열려요. 변경이 필요하면 관리자에게 문의하세요.", "Access period", "For changes or access outside the assigned weeks, ask an administrator."]),
  script: guide("사회자 대본", "Host script",
    ["사회자 진행 팁", "이번 주 사회자는 안내 항목을 골라 관리자에게 수정을 요청할 수 있어요.", "Host tips", "This week’s host can select a tip and suggest a change to the admins."],
    ["예배 전", "해당 주일의 공개본을 열고 호명할 이름과 시간, 장소를 확인하세요.", "Before worship", "Open the published script for your Sunday and check names, times and locations."],
    ["전체 화면", "‘전체 화면’을 누르면 본문만 보여요. 본문을 한 번 누르면 닫기 버튼이 나타나요.", "Full screen", "Select Full screen to read just the text. Tap the text to show the close button."]),
  sermon: guide("설교 원문", "Sermon source",
    ["주일 확인", "예배 날짜와 설교 제목을 먼저 확인하세요.", "Verify Sunday", "Check the service date and sermon title."],
    ["원본 보기", "연결된 원본을 열어 본문과 준비 상태를 확인하세요.", "Source", "Open the linked source and check the text and preparation status."]),
  diagnose: guide("자료 진단", "Source diagnostics",
    ["자료 확인", "선택한 주일과 각 자료의 연결 상태를 살펴보세요.", "Check sources", "Check the selected date and each source’s connection status."],
    ["문제 찾기", "누락되거나 중복된 자료가 있으면 원본 위치를 확인하세요. 진단은 읽기 전용이에요.", "Troubleshoot", "Check the source for missing or duplicate items. This report is read-only."]),
  music: guide("찬양 콘티", "Worship setlist",
    ["송폼 읽기", "화살표 순서대로 연주하세요. ×2는 두 번 반복, 4마디는 연주 길이예요.", "Follow the arrows", "Read left to right. ×2 means play twice and 4 bars is the length of the section."],
    ["파트별 가사", "곡 아래 ‘파트별 가사’를 펼쳐 각 구간의 가사를 확인하세요.", "Section lyrics", "Expand the lyrics under a song to check each section."]),
  service: guide("예배운영팀", "Service team",
    ["가사 순서 보기", "곡을 눌러 가사가 나오는 순서와 반복 횟수를 확인하세요. 다시 누르면 접혀요.", "Lyrics order", "Select a song to see the lyric sequence and repeats. Select it again to collapse."],
    ["가사 다운로드", "한 곡은 ‘TXT’, 가사가 있는 곡 전체는 ‘전체 다운로드 (ZIP)’으로 받으세요. 파일에 반복 순서도 반영돼요.", "Download lyrics", "Choose TXT for one song or Download all (ZIP) for every song with lyrics. Files include repeated sections."],
    ["예배 자료", "슬라이드를 펼쳐 파일과 인계 메모를 확인하세요. 광고와 주보는 열람 권한이 있으면 항목을 눌러 바로 열 수 있어요.", "Materials", "Expand a slide task to check files and handoff notes. Open announcements and the bulletin directly when you have access."]),
  sync: guide("주보 동기화", "Bulletin sync",
    ["변경점 검토", "주일이 맞는지 확인하고 설교, 찬양, 광고를 주보 초안과 비교하세요.", "Review", "Check the date and compare the sermon, songs and announcements with the draft."],
    ["초안 반영", "유지할 내용과 바꿀 내용을 선택하세요. 초안에 적용한 뒤에는 게시 전 다시 확인하세요.", "Apply", "Choose what to keep or update. Review the draft before publishing."]),
  "/worship/announcements/templates": guide("광고 템플릿", "Announcement templates",
    ["저장된 템플릿", "제목이나 분류로 검색하고, 항목을 펼쳐 본문을 확인하세요.", "Find a template", "Search by title or category, then expand a template to read it."],
    ["지난 광고", "검색 아래 ‘지난 광고 검토’를 펼쳐 다시 쓸 항목을 불러오세요.", "Past notices", "Open Review past announcements below search and load a notice to reuse."],
    ["저장 전 검토", "이름과 날짜, 신청 링크를 확인하고 반복해서 쓸 문구만 템플릿으로 저장하세요.", "Review", "Check names, dates and links. Save only the reusable text as a template."]),
};

const teamTitles = {
  music: ["찬양팀", "Worship team"], service: ["예배운영팀", "Service team"],
  welcome: ["웰컴팀", "Welcome team"], groups: ["순팀", "Small groups team"], admin: ["행정팀", "Administration team"],
} as const satisfies Record<WorshipTeam, readonly [string, string]>;

function teamGuide(team: WorshipTeam, ministry: boolean) {
  const [ko, en] = teamTitles[team];
  if (team === "music" && ministry) return guide(ko, en,
    ["팀 홈", "주일 콘티와 곡 보관함을 확인하세요. 콘티 수정과 확정은 예배 준비에서 할 수 있어요.", "Team home", "Review the setlist and song archive here. Edit or confirm the setlist in worship prep."],
    ["팀 활동", "로테이션에서 참석 여부를 알려 주세요. 개인 연습과 팀 회고는 주일별로 확인할 수 있어요.", "Team activities", "Respond in Rotation, then track practice and share reflections for each Sunday."]);
  const shortcuts: Record<WorshipTeam, Tip> = {
    welcome: ["새가족", "업무 바로가기에서 새가족 신청과 예배 추가 출석을 확인하세요.", "Newcomers", "Use the available shortcuts for applications and extra worship attendance."],
    groups: ["순모임", "업무 바로가기에서 일정, 순 관리, 출석 중 필요한 항목을 여세요.", "Group meetings", "Use the available shortcuts for dates, groups and attendance."],
    admin: ["일정과 링크", "업무 바로가기에서 캘린더나 중요 링크를 여세요.", "Dates and links", "Use the available shortcuts for the calendar or useful links."],
    music: ["찬양곡 선정", "이 주의 준비에서 찬양곡 선정을 열어 콘티와 송폼을 확인하세요.", "Setlist", "Open song selection under team tasks for the setlist and arrangement."],
    service: ["주간 광고", "광고를 열어 이번 주 내용을 확인하거나 이 주의 준비에서 자료별로 이동하세요.", "Announcements", "Open announcements to review this week’s notices or select a task for its materials."],
  };
  return guide(ko, en, ministry
    ? ["이번 주 예배 준비", "상단 바로가기로 우리 팀의 주일별 준비 화면을 여세요.", "Prepare for Sunday", "Open worship preparation at the top to see your team’s weekly page."]
    : ["주일 선택", "날짜 옆 화살표로 확인할 주일을 고르세요.", "Select Sunday", "Use the arrows beside the date to choose a Sunday."], shortcuts[team]);
}

const scriptEditorTip: Tip = ["대본 작성", "광고 초안으로 대본을 만들거나 직접 작성할 수 있어요. 수정한 대본을 저장하고 ‘최신 광고 확인’에서 바뀐 문단을 비교하세요. 공개는 광고 확정 후 가능합니다.", "For editors", "Start a script from draft announcements or write manually. Save before checking for changes. Compare paragraphs and publish after approval."];

const musicEditorTip: Tip = ["콘티 편집", "지난 콘티에서 곡을 검색하고 날짜별 송폼을 골라 추가하세요. 초안을 저장한 뒤 확정할 수 있어요.", "For editors", "Find a song from past setlists and add the version you want. Save the draft before confirming."];

function announcementGuide(mode?: string) {
  const check: Tip = ["주일 선택", "날짜 옆 화살표로 주일을 고르고 광고의 확정 상태를 확인하세요.", "Service date", "Use the arrows to select a Sunday and check approval status."];
  const review: Tip = ["내용 확인", "예배 전·후와 기타 광고를 구역별로 확인하세요. 번호는 구역마다 1번부터 시작해요.", "Review", "Review each section separately. Numbering starts at 1 in each section."];
  const tips: Tip[] = [check];
  if (mode === "approve" || mode === "edit" || mode === "share") {
    tips.push(["광고 음악", "광고마다 피아노 연주와 음악 재생을 따로 선택할 수 있어요. 확정 후 큐시트에서 확인하세요.", "Music", "Choose live piano, music playback or both for each notice. Approved cues appear on the cue sheet."]);
  }
  if (mode === "approve") {
    tips.push(review, ["광고 확정", "이름, 날짜, 장소를 검토한 뒤 ‘광고 확정하기’를 누르세요. 주보 게시는 별도예요.", "Approve", "Verify names, dates and places before confirming. The bulletin is published separately."]);
  } else if (mode === "edit" || mode === "share") {
    tips.push(["초안 저장", "예배 순서와 구역 내 순서를 정해 저장하세요. 시트에서 다시 불러오면 기존 광고가 교체돼요.", "Save a draft", "Choose a section and a position within it before saving. Importing from the sheet replaces existing announcements."]);
    if (mode === "share") tips.push(["검토 요청", "‘검토 링크 공유’에서 링크 복사 또는 앱으로 공유를 선택해 확정 담당자에게 전달하세요.", "Request review", "Select Share review link, then copy the link or share through an app to the approver."]);
  } else tips.push(review);
  return guide("주간 광고", "Weekly announcements", ...tips);
}

const prayerTip: Tip = ["대표기도", "예배 준비와 큐시트에는 대표기도 로스터의 순번과 승인된 교환이 반영돼요. 주보 이름은 예배 준비에서 따로 수정하세요.",
  "Prayer leader", "Worship prep and the cue sheet follow the prayer roster and approved swaps. Edit the bulletin name separately in worship prep."];

const statusTip: Tip = ["상태 변경", "업무를 펼쳐 진행 상태를 고르고 ‘상태 저장’을 누르세요. 담당자와 인계 메모도 남길 수 있어요.",
  "Change status", "Expand a task, choose a status and save. You can also add an assignee and handoff note."];

const slideTip: Tip = ["상태 변경", "슬라이드 파일을 검토한 뒤 ‘검토 완료’를 누르세요. 잘못 눌렀다면 다시 펼쳐 ‘완료 취소’를 누르세요.",
  "Review status", "After checking the file, select Review complete. Reopen the task and select Undo review if needed."];

function serviceTask(task: string | null, edit: boolean) {
  const title = task === "sermonSlides" ? ["설교 슬라이드", "Sermon slides"] :
    task === "adSlides" ? ["광고 슬라이드", "Announcement slides"] :
    task === "ads" ? ["이번 주 광고", "Weekly announcements"] :
    task === "bulletin" ? ["주보 준비", "Bulletin preparation"] : null;
  if (!title) {
    if (!edit) return guides.service;
    return guide("예배운영팀", "Service team",
      ["찬양 가사", "곡을 눌러 순서와 반복 횟수를 확인하세요. 한 곡은 ‘TXT’, 가사가 있는 곡 전체는 ‘전체 다운로드 (ZIP)’으로 받으세요.", "Song lyrics", "Select a song to check the order and repeats. Choose TXT for one song or Download all (ZIP) for every song with lyrics."],
      prayerTip,
      slideTip);
  }
  const topic = guide(title[0], title[1],
    task === "ads" ? ["확정 순서", "광고가 확정되면 광고 슬라이드와 주보를 완료할 수 있어요.", "Approval", "Announcement approval unlocks completion of the announcement slides and bulletin."] :
    task === "bulletin" ? ["주보 열기", "열람 권한이 있으면 주보를 눌러 해당 주일의 주보를 여세요.", "Open bulletin", "If you have access, select the bulletin to open the issue for that Sunday."] :
    ["준비 상태", "해당 주일의 업무를 펼쳐 담당자와 준비 상태, 인계 메모를 확인하세요.", "Status", "Expand the task for the selected Sunday to check its owner, status and handoff notes."],
    task === "ads" ? ["주간 광고", "주간 광고를 열어 순서와 확정 여부를 확인하세요.", "Announcements", "Open weekly announcements to check the order and approval status."] :
    task === "bulletin" ? ["주보 확인", "초안과 게시 상태를 구분하세요. 동기화한 내용은 초안에서 먼저 확인해요.", "Check the bulletin", "Check whether the bulletin is a draft or published. Review synced content in the draft."] :
    ["슬라이드 확인", "원본이 연결돼 있으면 열어 설교 또는 확정된 광고와 대조하세요.", "Review slides", "Open the linked file when available and check it against the sermon or approved announcements."]);
  return edit && (task === "sermonSlides" || task === "adSlides") ? withTip(topic, slideTip) : topic;
}

type Query = Pick<URLSearchParams, "get" | "has">;

export function pageHelp(path: string, query: Query, items: readonly NavItem[], signedIn: boolean, mode?: string) {
  if (path === publicBulletinPath) return guides["/bulletin"];
  if (path === "/design-preview") {
    const view = query.get("view");
    if (view === "member-home" && !["guest", "pending"].includes(query.get("state") ?? "")) return guides["/"];
    if (view === "web-bulletin" || view === "member-bulletin") return guides["/bulletin"];
    if (view === "feedback") return guides["/feedback"];
  }
  if (path === "/feedback/preview") return guides["/feedback"];
  const member = items.some(item => item.href === "/profile");
  if (path === "/worship/song-archive") return guides.music;
  if (path === "/worship/preview" && query.get("cue")==="1") return guides["/worship/cue"];
  if (path.startsWith("/bulletin/sermon/")) return guides.sermonText;
  if (path === "/worship/preview/announcements" || path === "/worship/announcements") return announcementGuide(mode);
  if (path === "/worship/preview/bulletin-sync" || (path === "/bulletin" && member && query.get("worshipSync") === "1")) return guides.sync;
  if (path === "/worship" || path === "/worship/preview" || path.startsWith("/worship/teams/")) {
    const team = parseWorshipTeam(path === "/worship/preview" ? query.get("team") ?? undefined : path.split("/")[3]);
    if (mode === "duty" && query.get("task") !== "script") return guides.duty;
    if (team === "music" && path === "/worship/preview" && query.get("view") === "space") return teamGuide(team, true);
    if (team === "music") return mode === "edit" ? withTip(guides.music, musicEditorTip) : guides.music;
    if (team === "service") return serviceTask(query.get("task"), mode === "edit");
    if (team) return teamGuide(team, false);
    if (query.get("diagnose") === "1") return guides.diagnose;
    if (query.get("task") === "script" && mode === "duty") return withTip(guides.script, ["지난 사회자 대본", "이전 주일의 공개본을 날짜별로 볼 수 있어요.", "Past host scripts", "Choose a date to read a previous published script."]);
    if (query.get("task") === "script") return mode === "edit" ? withTip(guides.script, scriptEditorTip) : guides.script;
    if (query.get("task") === "sermon") return mode === "edit" ? withTip(guides.sermon, statusTip) : guides.sermon;
    if (mode === "manage") return guide("이번 주 예배 준비", "Worship preparation",
      ["담당자 설정", "기간과 업무를 선택해 담당자를 배정·변경·해제하세요.", "Assign a member", "Choose the Sunday range and task to assign, replace or remove a member."],
      prayerTip,
      ["사회자", "담당자는 배정 기간에 지난 주일의 공개 대본도 읽을 수 있어요.", "Hosts", "Hosts can also read past published scripts while assigned."]);
    return guides["/worship"];
  }
  if (path === "/worship/preview/praise") return guides["/praise"];
  if (path.startsWith("/ministry/")) {
    const team = parseWorshipTeam(path.split("/")[2]);
    if (team) return teamGuide(team, true);
  }
  if (!member && (path === "/" || path === "/community" || path === "/space" || path.startsWith("/space/"))) {
    return signedIn ? pending : gettingStarted;
  }
  if (path === "/week-preview" && query.get("view") === "prayer") {
    return guide("순 기도 미리보기", "Group prayer preview",
      ["요일 선택", "요일을 바꾸고 ‘우리 순을 위한 기도’를 열어 첫 기도제목이 어떻게 달라지는지 살펴보세요.", "Choose a day", "Choose a day and reopen the reader to see the first request for that day."],
      ["예시 선택", "나눔이 없거나 순 배정 전인 경우도 볼 수 있어요. 실제 순원 정보는 사용하지 않아요.", "Choose an example", "Try the empty and unassigned examples. All names and requests are fictional."]);
  }
  if (path === "/community") {
    if (query.has("attendance")) return guides.prayerAttendance;
    if (query.has("session") || query.has("prayer") || query.get("kind") === "prayer") return guides.sharing;
    if (query.get("kind") === "group") return guides.group;
  }
  if (path === "/permissions" && items.some(item => item.messageKey === "navPermissionsManage")) return guides.manageAccess;
  if (path.startsWith("/members/")) return guides.member;
  return Object.hasOwn(guides, path) ? guides[path as keyof typeof guides] : gettingStarted;
}
