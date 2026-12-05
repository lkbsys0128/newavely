export type Locale = "ko" | "en";
export const localeCookie = "newavely-locale";
export function parseLocale(value: unknown): Locale { return value === "en" ? "en" : "ko"; }

const ko = {
  linksOpen: "새 창에서 열기", linksDelete: "링크 삭제", linksDeleteConfirm: "이 링크를 삭제하시겠습니까?",
  linksEmpty: "등록된 링크가 없습니다", linksFirst: "첫 링크를 추가해주세요.", linksAdd: "링크 추가", linksAdding: "추가 중…",
  linksName: "이름", linksNamePlaceholder: "뉴웨이브 공식 홈페이지", linksDescription: "설명", linksDescriptionPlaceholder: "링크에 대한 짧은 설명",
  homeWelcome: "시애틀 형제교회 뉴웨이브 공동체에 오신 것을 환영합니다.",
  homeResources: "공동체 소식", homeBulletin: "이번 주 주보", homeBulletinDetail: "예배 순서와 공동체 소식",
  homeLinks: "공동체 링크", homeLinksDetail: "홈페이지 · 영상 · 소셜 채널",
  homeAccount: "나의 공동체", homeAccountDetail: "함께 예배하고, 서로를 알아가는 뉴웨이브",
  homeGoogleSignIn: "Google로 로그인", homeSigningIn: "로그인 연결 중…", homeSignInError: "로그인을 시작하지 못했습니다. 다시 시도해주세요.",
  homeRegistrationNote: "처음 오셨나요? 로그인 후 교적 연결을 요청해주세요.",
  copyLink: "링크 복사", showQr: "QR코드 보기", back: "뒤로", expand: "크게 보기", shrink: "작게 보기", linkCopied: "링크를 복사했습니다.", copyFailed: "자동 복사를 사용할 수 없습니다. 아래 링크를 선택해 복사해주세요.", shareLink: "공유 링크", qrLabel: "공유 링크 QR코드",
  share: "공유하기", create: "만들기", edit: "수정", createWebBulletin: "웹 주보 만들기", copyBulletin: "복사해서 만들기", uploadBulletin: "이미지 주보 올리기", editContent: "내용 편집", replaceImage: "이미지 교체", viewOriginal: "원본 보기", createAi: "AI로 생성", createManual: "직접 작성",
  dashboard: "대시보드", profile: "내 프로필", members: "멤버", newcomers: "새가족",
  groups: "순", attendance: "출석", calendar: "캘린더", prayer: "오늘의 기도회",
  bulletin: "주보", links: "링크", feedback: "피드백", permissions: "권한", audit: "감사 로그",
  menu: "메뉴", mainMenu: "주요 메뉴", sections: "앱 섹션", account: "계정 메뉴",
  community: "Newave 공동체", home: "대시보드로 이동", signIn: "로그인", signOut: "로그아웃",
  signOutConfirm: "로그아웃하시겠습니까?",
  dark: "다크 모드", light: "라이트 모드", switchLight: "라이트 모드로 변경", switchDark: "다크 모드로 변경",
  seasonal: "계절 테마", seasonalAuto: "자동 · 12월", seasonalOn: "항상 켜기", seasonalOff: "끄기",
  seasonalGlobal: "전체 사이트 계절 테마", seasonalSaveError: "설정을 저장하지 못했습니다. 다시 시도해주세요.",
  seasonalConflict: "다른 최고관리자가 변경했습니다. 새로고침 후 다시 시도해주세요.",
  seasonalForbidden: "최고관리자만 변경할 수 있습니다.", seasonalUnavailable: "전역 테마 설정을 불러오지 못했습니다.",
  language: "언어 / Language",
  switchLanguage: "영어로 변경",
  prayerOrder: "기도회 순서", orderItems: "개 순서", newPrayer: "새 기도회", editPrayer: "기도회 수정", editOrder: "순서 수정", close: "닫기",
};
export type MessageKey = keyof typeof ko;
const en: Record<MessageKey, string> = {
  linksOpen: "Open in a new tab", linksDelete: "Delete link", linksDeleteConfirm: "Delete this link?",
  linksEmpty: "No links yet", linksFirst: "Add the first link.", linksAdd: "Add link", linksAdding: "Adding…",
  linksName: "Name", linksNamePlaceholder: "Newave website", linksDescription: "Description", linksDescriptionPlaceholder: "A short description of this link",
  homeWelcome: "Welcome to Newave at Community Church of Seattle.",
  homeResources: "Community resources", homeBulletin: "This week's bulletin", homeBulletinDetail: "Worship order and community news",
  homeLinks: "Community links", homeLinksDetail: "Website · Videos · Social channels",
  homeAccount: "My community", homeAccountDetail: "Worship together. Get to know one another.",
  homeGoogleSignIn: "Sign in with Google", homeSigningIn: "Connecting…", homeSignInError: "Could not start sign-in. Please try again.",
  homeRegistrationNote: "New here? Sign in to request your member connection.",
  copyLink: "Copy link", showQr: "Show QR code", back: "Back", expand: "Expand", shrink: "Shrink", linkCopied: "Link copied.", copyFailed: "Could not copy automatically. Select and copy the link below.", shareLink: "Share link", qrLabel: "Share link QR code",
  share: "Share", create: "Create", edit: "Edit", createWebBulletin: "Create web bulletin", copyBulletin: "Create from copy", uploadBulletin: "Upload image bulletin", editContent: "Edit content", replaceImage: "Replace image", viewOriginal: "View original", createAi: "Generate with AI", createManual: "Write manually",
  dashboard: "Dashboard", profile: "My Profile", members: "Members", newcomers: "Newcomers",
  groups: "Small Groups", attendance: "Attendance", calendar: "Calendar", prayer: "Prayer Meeting",
  bulletin: "Bulletin", links: "Links", feedback: "Feedback", permissions: "Permissions", audit: "Audit Log",
  menu: "Menu", mainMenu: "Main menu", sections: "App sections", account: "Account menu",
  community: "Newave Community", home: "Go to dashboard", signIn: "Sign in", signOut: "Sign out",
  signOutConfirm: "Are you sure you want to sign out?",
  dark: "Dark mode", light: "Light mode", switchLight: "Switch to light mode", switchDark: "Switch to dark mode",
  seasonal: "Seasonal theme", seasonalAuto: "Auto · December", seasonalOn: "Always on", seasonalOff: "Off",
  seasonalGlobal: "Site-wide seasonal theme", seasonalSaveError: "Could not save the setting. Please try again.",
  seasonalConflict: "Another owner changed this setting. Refresh and try again.",
  seasonalForbidden: "Only owners can change this setting.", seasonalUnavailable: "Global theme setting is unavailable.",
  language: "Language / 언어",
  switchLanguage: "Switch to Korean",
  prayerOrder: "Order of Prayer", orderItems: "items", newPrayer: "New Prayer Meeting", editPrayer: "Edit Prayer Meeting", editOrder: "Edit Order", close: "Close",
};
export const messages = { ko, en };
export function translate(locale: Locale, key: MessageKey) { return messages[locale][key]; }
export const navMessageKeys: Record<string, MessageKey> = {
  "/": "dashboard", "/profile": "profile", "/members": "members", "/new-family": "newcomers",
  "/groups": "groups", "/attendance": "attendance", "/calendar": "calendar", "/prayer": "prayer",
  "/bulletin": "bulletin", "/links": "links", "/feedback": "feedback", "/permissions": "permissions", "/audit": "audit",
};
