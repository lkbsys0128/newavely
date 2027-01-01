import type { MessageKey } from "./i18n";

// Only for application-defined categories. Never pass a member's name, notes or group name.
const categoryKeys = new Map<string, MessageKey>([
  ["남", "uiMale"],
  ["여", "uiFemale"],
  ["10대", "uiTeens"],
  ["20대", "uiTwenties"],
  ["30대", "uiThirties"],
  ["40대 이상", "uiForties"],
  ["학생", "uiStudent"],
  ["사회인", "uiWorking"],
  ["직장인", "uiEmployed"],
  ["기타", "uiOther"],
  ["총 사역자 수", "uiTeamTotal"],
  ["세례/입교", "uiBaptized"],
  ["유아세례", "uiInfant"],
  ["교회 처음", "uiFirstChurch"],
  ["팀장", "uiTeamLead"],
  ["장로", "uiElder"],
  ["권사", "uiDeacon"],
  ["필요", "uiNeeded"],
  ["연락 완료", "uiContacted"],
  ["기도 요청", "uiPrayerRequest"],
  ["해결", "uiResolved"],
  ["리더", "uiLeader"],
  ["미입력", "uiUnspecified"],
  ["미배정", "uiUnassigned"],
  ["교역자", "uiClergy"],
  ["찬양팀", "wwBand"],
  ["예배운영팀", "wwOps"],
  ["웰컴팀", "wwWelcomeTeam"],
  ["순팀", "wwGroupsTeam"],
  ["행정팀", "wwAdminTeam"],
  ["활동", "uiActive"],
  ["새가족", "uiNewcomer"],
  ["돌봄 필요", "uiCare"],
  ["비활성화", "uiInactive"],
]);

export function memberCategory(value: string, t: (key: MessageKey) => string) {
  const key = categoryKeys.get(value);
  return key ? t(key) : value;
}
