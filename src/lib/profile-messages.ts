export const profileKo = {
  memberSettings: "멤버 목록 설정", memberExport: "구글 시트로 내보내기", memberExporting: "내보내는 중…", memberIncludeInactive: "비활성화 포함",
  memberSync: "새가족 시트 동기화", memberSyncing: "동기화 중…",
  profileAttendance: "나의 출석", profileRecent: "출석 흐름", profilePeriod: "조회 기간", profileFourWeeks: "최근 4주", profileTwelveWeeks: "최근 12주", profileAll: "전체 기간", profileCustom: "기간 선택",
  profileStart: "시작일", profileEnd: "종료일", profileInvalidPeriod: "시작일과 종료일을 확인해주세요.", profileWorship: "주일 예배", profileGroup: "순모임",
  profilePresent: "출석", profileAbsent: "결석", profileExcused: "사유 있음", profileUnknown: "미확인", profileNoEvents: "이 기간의 기록이 없습니다.", profileRateNote: "출석 / 전체 행사 · 사유와 미확인 포함", profileRecordHint: "날짜를 누르면 기록을 확인할 수 있습니다.", profileMore: "더 보기", profileLess: "접기",
  profileAvatar: "프로필 사진", profileAvatarEdit: "프로필 사진 변경", profileAvatarDefault: "기본 실루엣", profileAvatarSmile: "미소", profileAvatarSprout: "새싹", profileAvatarSun: "햇살", profileAvatarFlower: "꽃", profileAvatarStar: "별",
  profileAvatarUpload: "사진 선택", profileAvatarSave: "저장", profileAvatarSaving: "저장 중…", profileAvatarCancel: "취소", profileAvatarPrivacy: "등록 멤버에게 사진·이름·순이 표시됩니다. 연락처와 출석 공개 범위는 바뀌지 않습니다.", profileAvatarHelp: "JPEG·PNG, 최대 5MB. 정사각형으로 맞춰 저장합니다.", profileAvatarInvalid: "5MB 이하 JPEG 또는 PNG 사진을 선택해주세요.", profileAvatarFailed: "사진을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.", profileAvatarSaved: "프로필 사진을 저장했습니다.", profileAvatarConflict: "다른 화면에서 사진이 변경됐습니다. 새로고침 후 다시 시도해주세요.", profileView: "프로필 보기",
};

export const profileEn: Record<keyof typeof profileKo, string> = {
  memberSettings: "Roster settings", memberExport: "Export to Google Sheets", memberExporting: "Exporting…", memberIncludeInactive: "Include inactive",
  memberSync: "Sync newcomer sheet", memberSyncing: "Syncing…",
  profileAttendance: "My attendance", profileRecent: "Attendance timeline", profilePeriod: "Date range", profileFourWeeks: "Last 4 weeks", profileTwelveWeeks: "Last 12 weeks", profileAll: "All time", profileCustom: "Custom range",
  profileStart: "Start date", profileEnd: "End date", profileInvalidPeriod: "Check the start and end dates.", profileWorship: "Sunday worship", profileGroup: "Small group",
  profilePresent: "Present", profileAbsent: "Absent", profileExcused: "Excused", profileUnknown: "Unconfirmed", profileNoEvents: "No records in this period.", profileRateNote: "Present / all events, including excused and unconfirmed", profileRecordHint: "Select a date to see its record.", profileMore: "Show more", profileLess: "Show less",
  profileAvatar: "Profile picture", profileAvatarEdit: "Change profile picture", profileAvatarDefault: "Default silhouette", profileAvatarSmile: "Smile", profileAvatarSprout: "Sprout", profileAvatarSun: "Sunshine", profileAvatarFlower: "Flower", profileAvatarStar: "Star",
  profileAvatarUpload: "Choose photo", profileAvatarSave: "Save", profileAvatarSaving: "Saving…", profileAvatarCancel: "Cancel", profileAvatarPrivacy: "Registered members can see your picture, name and group. Contact and attendance permissions stay unchanged.", profileAvatarHelp: "JPEG or PNG, up to 5MB. Saved as a square crop.", profileAvatarInvalid: "Choose a JPEG or PNG photo under 5MB.", profileAvatarFailed: "Could not save your picture. Please try again shortly.", profileAvatarSaved: "Profile picture saved.", profileAvatarConflict: "Your picture changed in another window. Refresh and try again.", profileView: "View profile",
};
