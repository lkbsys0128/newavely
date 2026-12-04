export type Locale = "ko" | "en";
export const localeCookie = "newavely-locale";
export function parseLocale(value: unknown): Locale { return value === "en" ? "en" : "ko"; }

const ko = {
  dashboard: "대시보드", profile: "내 프로필", members: "멤버", newcomers: "새가족",
  groups: "순", attendance: "출석", calendar: "캘린더", prayer: "오늘의 기도회",
  bulletin: "주보", links: "링크", feedback: "피드백", permissions: "권한", audit: "감사 로그",
  menu: "메뉴", mainMenu: "주요 메뉴", sections: "앱 섹션", account: "계정 메뉴",
  community: "Newave 공동체", home: "대시보드로 이동", signIn: "로그인", signOut: "로그아웃",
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
  dashboard: "Dashboard", profile: "My Profile", members: "Members", newcomers: "Newcomers",
  groups: "Small Groups", attendance: "Attendance", calendar: "Calendar", prayer: "Prayer Meeting",
  bulletin: "Bulletin", links: "Links", feedback: "Feedback", permissions: "Permissions", audit: "Audit Log",
  menu: "Menu", mainMenu: "Main menu", sections: "App sections", account: "Account menu",
  community: "Newave Community", home: "Go to dashboard", signIn: "Sign in", signOut: "Sign out",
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
