# Newavely

## Hobby CPU·배포 점검

[CPU 점검](https://github.com/lkbsys0128/newavely/actions/workflows/hobby-usage.yml)은 매일 시애틀 전날까지, [배포 점검](https://github.com/lkbsys0128/newavely/actions/workflows/hobby-deployments.yml)은 15분마다 팀 전체 최근 24시간을 확인합니다. 배포 기록이 70·85·95·100회 단계에 새로 진입하면 GitHub Actions 실패 알림을 사용합니다. 두 점검은 같은 Actions 전용 Secret `VERCEL_USAGE_TOKEN`을 쓰며 앱이나 Vercel 환경변수 변경은 없습니다. [설정·알림·검증·중지](docs/hobby-budget.md#github-actions)

## 역할 체험 환경

`main` 검사와 운영 배포 성공 후 `Sync role lab`이 해당 버전의 공개 기능 상태와 테스트 DB 마이그레이션·정책을 확인하고 동일한 코드를 역할 체험 Preview로 배포합니다. 현재 `MEMBER_EXPERIENCE_ENABLED`의 켜짐·꺼짐만 자동 반영합니다. 운영 DB·인증 정보·외부 API 설정은 복사하지 않습니다. [동기화와 새 환경변수 분류](docs/role-lab.md#automatic-sync-after-merge)

GitHub Actions 전용 Secret `ROLE_LAB_DB_URL`에는 테스트 프로젝트 Session pooler(5432) 주소만 등록합니다. Vercel이나 클라이언트에는 설정하지 않습니다. PR에서 SQL을 먼저 검사하며 열·인덱스 추가, RLS를 켜는 새 테이블, 제한된 호출자 권한 함수는 머지 후 테스트 DB에 자동 적용합니다. 삭제·권한 변경 등은 머지 전에 검토한 파일만 Actions 변수 `ROLE_LAB_SQL_APPROVALS`로 승인합니다. 운영 DB는 자동 적용 대상이 아닙니다. [적용 범위 및 재실행](docs/role-lab.md#test-database-migrations)

자동 정리는 전용 GitHub App과 저장소 Actions Secret `ROLE_LAB_APP_PRIVATE_KEY`를 사용합니다. 역할 체험 배포 검증 후 필요할 때만 설치 토큰을 발급해 이번 변경에 추가되고 테스트 DB 이력까지 일치하는 임시 승인만 제거합니다. 인증 실패 시 승인을 유지하며 개인 토큰으로 대체하지 않습니다. Vercel 환경변수는 필요 없습니다. [설정과 재시도](docs/role-lab.md#temporary-approval-cleanup)

최고관리자의 실제 역할별 화면/동작 확인은 별도 테스트 Supabase와 Preview에서 수행합니다. 운영 계정의 역할을 수정하지 않으며, 실제 테스트 계정 세션과 기존 서버 권한/RLS를 사용합니다. 설정과 검증 절차, `ROLE_LAB_*` 환경 변수는 [역할 체험 가이드](docs/role-lab.md)를 참고하세요. 기본 비활성이며 운영 DB migration은 없습니다.

## Pull Request Validation

Use Node.js from `.node-version`. The `Validate` GitHub workflow runs locked dependency
installation, changed-file lint, full typechecking, tests and a production build
without application credentials. It never deploys or runs migrations. See
[CI validation and rollout](docs/ci-validation.md) for local commands, limitations
and the separate approval needed to make this check mandatory before merging.

## 운영 준비와 장애 대응

주일 핵심 서비스 확인, 장애 분류, Cron 확인, 승인 후 적용 순서와 복구 한계는
[운영 준비 런북](docs/operations-readiness.md)을 참고합니다. 문서의 제안은
운영 설정 변경이나 배포 승인을 의미하지 않습니다.
최적화 PR별 검증 범위와 미완료 외부 검증은 [검토 현황](docs/optimization-progress.md)에 정리합니다.

## 요청 전 미승인 계정 (064)

- `db/064_request_only_registration.sql`을 063 이후, 앱 배포 전에 적용합니다.
- Google 로그인은 Auth 계정만 만들며 교적을 자동 생성하지 않습니다. `관리자에게 요청`을 누르면 임시 교적과 연결 요청을 하나의 감사 가능한 트랜잭션으로 생성합니다.
- 권한 페이지의 `요청 전 미승인 계정`은 활성 owner/admin만 조회합니다. 새 Auth 계정과 기존 `new` 교적 중 요청 이력이 없는 계정을 표시하며, 삭제 차단 계정은 제외합니다.
- 관리자가 `교적 연결 검토`를 누르면 대기 요청으로 이동합니다. 기존 교적을 선택하고 승인해야 실제 연결됩니다. 요청 생성은 계정별 잠금으로 중복을 막고, 기존 거절/승인 이력은 우회하지 않습니다.
- 기존 미승인 교적은 자동 삭제하지 않습니다. 실제 연결은 기존 `approveMemberLinkRequest`와 병합/감사 경로를 사용합니다.

## Bulletin Announcement Priority

Administrators can mark announcements General, Important, or Deadline approaching, with an explicit deadline date.
At most two active priority announcements are featured; expired deadlines remain visible without promotion.
Sheet synchronization preserves priority, deadline, and link labels by unique normalized title (or unique title/content/link match for duplicates), never sheet row position alone.
Unmatched or ambiguous imports start as General. Sheet titles/content/links remain authoritative.
Optional row metadata is stored in the existing web-bulletin JSON through `save_web_bulletin`; no SQL migration is required.
Draft/public separation, administrator access, audit records, and optimistic version checks remain unchanged.

## Global Seasonal Theme

Apply `db/066_global_seasonal_setting.sql` after 065 and before deploying the global seasonal setting UI.
Only registered active/care owners can change the site-wide auto/on/off default.
The default refreshes within one minute on open visible pages; writes are audited and version-checked.
All visitors can override it on their own browser using the menu's seasonal icon.
Personal on/off choices use `newavely-seasonal-personal-v1` local storage and never write to the DB.
Choosing Site default removes that override. Legacy personal storage keys remain ignored.
English sermon reading routes always disable seasonal decorations, regardless of either setting.
No additional environment variables are required.

### 프로필 아바타 (069)

`db/069_member_avatars.sql`을 068 다음에 적용합니다. 성경 인물·상징 아바타 20종을 활성화하려면 087 다음에 `db/088_bible_avatar_presets.sql`을 **비운영 DB에서 먼저 검증**하고 앱 배포 전에 적용합니다. 기존 아이콘을 선택한 프로필은 그 아이콘으로 계속 표시됩니다. active/care 등록 멤버는 새 이미지 또는 기본 실루엣을 선택할 수 있습니다. 추가 환경 변수와 Storage 버킷은 필요하지 않습니다. 등록 멤버끼리 아바타·이름·순만 공유하고 연락처·출석·메모의 기존 권한을 유지합니다.

저장 RPC는 본인만 변경, preset allowlist, 충돌 검사, 감사 로그를 원자적으로 처리합니다. 가입 대기·비활성·삭제 계정·익명은 저장할 수 없습니다. 일반 custom-fields 수정과 교적 병합으로 다른 사람의 아바타를 덮어쓰지 않습니다.

`get_member_profile_directory()`는 등록 멤버에게 이름·순·아바타만 반환합니다. 기존 members RLS를 넓히지 않으며 멤버/순 화면에서만 부족한 공개 프로필을 보완합니다. 공통 통계에는 이 목록을 사용하지 않습니다.

`npm test`의 `member-avatar-sql.test.mjs`는 격리된 PGlite에서 기존 선택, 아바타 일러스트 80종의 저장·조회, 권한·충돌·감사와 디렉터리 반환 필드를 검사합니다. 운영 DB에는 마이그레이션을 자동 적용하지 않습니다.

캘린더는 `get_public_bulletin()`의 최신 게시본 일정과 기존 앱 일정을 합쳐 표시합니다. 주보 초안·숨긴 섹션은 제외하며 날짜·정규화한 제목·시간 기준으로 중복을 제거합니다. 같은 제목이라도 시간이 다른 일정은 유지합니다. DB에 복사하지 않으며, 게시/삭제 후 다음 조회에 반영됩니다. 주보 조회 실패 시 기존 일정은 유지합니다.

### 출석 이벤트 원자적 생성 (071)

`db/071_atomic_attendance_events.sql`은 068까지 적용된 DB에 앱 배포 **전에** 적용합니다. 069 아바타 마이그레이션과 독립적입니다. 자동/수동 생성이 동일 RPC를 사용하여 재시도·동시 요청 시 기존 이벤트를 보존하고 누락된 항목만 생성합니다. 이벤트와 감사 기록은 함께 커밋되거나 롤백됩니다. 기존 중복 행이나 출석 기록은 삭제·병합하지 않습니다. 부순장은 기존 출석을 조회·체크하지만 이벤트 자동 생성을 시도하지 않습니다. 새 환경변수나 Cron 스케줄 변경은 없습니다. 검증·적용·롤백은 `docs/attendance-event-provisioning.md`를 참고합니다. 운영 적용에는 별도 승인이 필요합니다.

`db/072_permission_requests.sql`은 071 적용 후 실행합니다. 최고관리자 지정·해제는 최고관리자만 가능하며 기존 부순장 지정 범위는 유지합니다.

`db/073_individual_permissions.sql`은 072 이후, 앱 배포 전에 적용합니다. 기존 역할 변경은 별도 관리 동작이며 이전 역할 요청의 처리·취소만 유지합니다. 활성·돌봄 멤버는 역할을 유지하며 웹 주보 초안 작성, 저장본 게시, 광고 시트 가져오기, 설교 자료 관리, 일정 관리를 각각 신청합니다. 관리자 이상만 승인·거절·직접 부여·회수할 수 있습니다. 작성·게시 담당자는 웹 주보의 이전 초안도 열람하며 게시 단독 권한으로는 저장된 제목과 내용 그대로만 게시합니다. 시트 내용을 저장하려면 초안 작성도 필요합니다. AI 실행, 이미지 업로드, 주보 삭제는 위임되지 않습니다.

만료일은 시애틀 현지 기준 해당 날짜까지 포함합니다. 역할 변경 시 대기 요청을 취소하며, 이미 부여한 권한은 계정 재연결·비활성화·관리자 승격·회수·만료 전까지 유지됩니다. 개별 권한은 역할 통계나 권한 체험의 역할 기본값을 바꾸지 않습니다. 새 환경변수는 없습니다.

`db/075_member_experience.sql`은 074 이후 적용합니다. 단독으로는 활성화되지 않습니다. 서버 전용 `MEMBER_EXPERIENCE_ENABLED=true`와 별도 DB 정책이 모두 필요합니다. 역할 체험은 배포된 운영 버전의 스위치를 따르며 테스트 DB 정책은 독립적으로 유지합니다. [활성화 전 검토 사항 및 롤백](docs/member-experience.md).

`db/076_worship_self_checkin.sql`은 075 이후 적용합니다. 기존 멤버 기능 스위치와 당일 `주일 예배` 이벤트를 사용합니다. 관리자가 공동체에서 출석을 열면 등록 멤버는 현장 코드로 체크인할 수 있습니다. 예배에는 기도제목 공유가 없습니다. 별도 환경변수나 cron 추가는 필요하지 않습니다.

`db/077_sunday_worship_self_checkin.sql`은 076 이후 적용합니다. 등록 멤버는 시애틀 기준 주일 당일에 공동체에서 본인 예배 출석을 직접 기록할 수 있습니다. 그날 예배 이벤트가 없으면 첫 체크인에서 생성하고, 이미 저장된 출석과 사유는 그대로 사용합니다. 077 적용을 확인하기 전에는 기존 화면으로 연결됩니다. 순모임과 기도회는 기존 현장 코드 흐름을 사용합니다.

`db/078_reopen_group_checkin.sql`은 077 적용 후, 앱 배포 전에 적용합니다. 담당 순장은 시애틀 기준 당일에 마감된 순모임 출석을 최대 90분간 다시 열 수 있습니다. 현장 코드를 교체하고 기존 출석과 기도제목 공유 기한을 유지합니다. 회차 공유 취소는 기존대로 영구 적용됩니다.

`db/079_restore_cancelled_group_checkin.sql`은 078 적용 후, 앱 배포 전에 적용합니다. 담당 순장은 시애틀 기준 당일 취소된 순모임을 ‘마감’으로 복구한 뒤 기존 ‘순모임 출석 다시 열기’로 새 코드를 발급할 수 있습니다. 복구는 감사 로그에 남으며 기존 출석 기록과 확인 이력은 유지됩니다. 취소된 회차의 기도제목 공유는 종료 상태를 유지합니다.

`db/080_prayer_sharing.sql`은 079 이후 앱 배포 전에 적용합니다. 기존 성도 경험 스위치를 재사용합니다. 새 기도회 출석 QR과 참석자별 기도제목, 담당자 출석 정정·대리 작성 및 비공개 묵상노트를 지원합니다. [참석·열람·동의 기준](docs/member-experience.md).

`db/083_managed_prayer_attendance.sql`은 082 이후 앱 배포 전에 적용합니다. 기도회 순서지를 저장하면 해당 회차의 출석 페이지에 접근할 수 있습니다. 최고관리자·관리자와 해당 회차의 지정 담당자가 시애틀 기준 당일에 출석을 기록합니다. 기도회 출석 QR과 현장 코드 사용은 종료됩니다. [출석과 권한 기준](docs/member-experience.md#기도회-출석-083)

`db/086_prayer_attendance_self_check.sql`은 085 이후 앱 배포 전에 적용합니다. 기도회 출석 담당자는 당일에 본인 출석을 기록할 수 있습니다. 다른 담당자가 확인하면 기도제목 열람이 가능해집니다.

`db/087_prayer_attendance_dates.sql`은 086 다음에 적용합니다. 출석 페이지의 관리자용 기도회 날짜 선택과 본인·관리자용 개인 출석 이력을 제공합니다. 명단은 기존 출석 API로만 조회하며, 기도제목은 출석 화면에 포함하지 않습니다.

`db/089_prayer_admin_attendance.sql`은 088 이후 적용합니다. 관리자·최고관리자는 오늘과 지난 기도회에서 본인 출석을 직접 확정하고 출석 명단을 정정할 수 있습니다. 기존 본인 기록은 일괄 승인하지 않고 직접 다시 확인합니다. 대리 담당자는 당일에만 출석을 기록하며 본인 기록은 별도 확인이 필요합니다. 지난 기도회 정정은 원래 나눔 기한을 연장하지 않습니다. 취소된 회차와 미래 출석은 변경할 수 없습니다.

`db/090_prayer_topic_avatars.sql`은 089 이후 적용합니다. 나눔 열람이 허용된 참석자에게만 기존 기도제목 응답에 프로필 아바타를 함께 제공합니다. 이름이 같아도 멤버별로 구분하며, 설정이 없으면 기본 실루엣을 표시합니다. 별도 환경 변수는 없습니다.

`db/091_prayer_resource_research.sql`은 090 이후 적용합니다. 기도회 Responses 검색의 요청 내부 검증·재검색 기록과 과거 공개 자료 조회용 RPC를 추가합니다. 별도 환경 변수는 없으며 격리 환경에서 검증한 뒤 앱과 운영 DB를 각각 승인받아 반영합니다.

`db/092_prayer_regeneration.sql`은 091 이후 적용합니다. 공개된 기도회의 AI 재생성을 비공개 초안으로 저장합니다. 편집기가 기존 기도회 ID와 버전을 검사해 명시적으로 게시합니다.

`db/093_community_notes_visibility.sql`은 092 이후 앱 배포 전에 적용합니다. 대시보드의 한마디 조회에서 테스트 계정과 비공개 대상 작성자를 제외하고 최신 순서로 반환합니다. 기존 글과 프로필에서 내 글을 수정하는 흐름은 유지합니다.

`db/094_public_prayer_leader_avatars.sql`은 093 이후 적용합니다. 최신 공개 기도회 응답에 기도 행·줄 번호와 허용된 아바타 프리셋만 추가합니다. 담당자 이름 원문과 기존 로그인·과거 회차 권한을 유지합니다.

`db/095_newave_avatar_presets.sql`은 094 이후 앱 배포 전에 적용합니다. 기존 아바타 선택과 공개 범위는 유지하고 뉴웨이브 아바타 20종(예배와 찬양, 공동체와 섬김)을 저장할 수 있도록 허용 목록만 확장합니다. 별도 환경 변수나 이미지 업로드는 필요하지 않습니다.

`db/096_member_avatar_appearance.sql`은 095 이후 앱 배포 전에 적용합니다. 기존 성경·뉴웨이브 40종에 자연과 일상 일러스트 40종을 추가하고, 세 가지 테두리를 허용합니다. 기존 JSON 저장 형식과 본인 저장 RPC의 버전 검사, 감사 기록, 아바타 공개 범위를 유지합니다.

`db/097_member_activity_audit.sql`은 096 이후 적용합니다. 삭제된 계정의 복구 요청과 오늘의 한마디 등록·수정·삭제를 감사 로그의 멤버 항목에 기록합니다. 복구 사유와 한마디 본문은 감사 로그에 복제하지 않습니다.

`db/098_shared_prayer_audit.sql`은 097 이후 적용합니다. 기도회와 순모임에서 기도제목을 공유·수정·철회한 이력을 감사 로그의 기도회 항목에 기록합니다. 대리 작성·수정은 작업자와 대상 멤버를 함께 기록합니다. 기도제목 본문은 감사 로그에 복제하지 않습니다.

`db/099_prayer_board_order.sql`은 098 이후 적용합니다. 기도회 기도제목은 처음 공유한 순으로 표시하고 수정해도 순서를 유지합니다. 철회 후 다시 공유하면 새 글로 처리합니다. 이전에 수정한 글은 최초 공유 시각이 없어 마지막 동의 시각을 기준으로 정렬합니다. 적용 전에는 기존 DB 순서로 표시됩니다.

`db/100_personal_prayer_history.sql`은 099 이후 적용합니다. 나의 공간에서 기도회·순모임 기도제목과 묵상·말씀 노트를 작성한 회차의 월로 찾아볼 수 있습니다. 공유 기간이 지난 글도 본인 기록에는 표시되며, 철회·숨김·대리 작성 및 출석 자격이 취소된 글은 제외합니다. 기존 글을 그대로 조회하므로 별도 보관 사본은 만들지 않습니다.

`db/101_bulletin_prayer_roster.sql`은 100 이후 적용합니다. 주보 편집자만 기본 정보에서 공용 기도자 명단과 첫 주일을 설정합니다. 명단 저장과 주보 저장·게시는 별개입니다. 새 주보·복사 시 해당 주와 다음 주 이름만 채우며, 기존 주보는 편집자가 적용할 때만 바뀝니다. 명단을 비워 저장하면 순환이 중단됩니다. 환경변수 추가는 없습니다.

`db/102_account_withdrawal_requests.sql`은 101 이후, 탈퇴 요청 화면 배포 전에 적용합니다. 멤버 본인이 프로필에서 요청·취소하고, 권한 관리에서 관리자 또는 최고관리자가 확인 후 승인합니다. 승인하면 교적 상태를 비활성으로 바꾸며 교적, 계정 연결, 출석 등 기존 기록은 보관 정책을 따릅니다. 최고관리자의 요청은 다른 최고관리자가 처리합니다. 계정과 개인정보의 삭제 요청은 개인정보처리방침의 문의 경로를 사용합니다. 환경변수 추가는 없습니다.

`db/103_reconcile_legacy_drift.sql`은 102 다음에 한 트랜잭션으로 적용합니다. 교적 연결·출석·돌봄·복구 인덱스, 공동체 리더 필드, 하위 역할 삭제 정책, 등록 멤버 기도회 조회·검색, 비공개 초안과 링크 표시 모드를 복구합니다. 신청자별 대기 요청이 중복되면 자동 정리하지 않고 실패합니다. 기존 필드 설정과 역할 체험 전용 보호 정책은 유지합니다. 테스트 DB에서 먼저 검증하고 운영에 별도 적용합니다. 추가 환경변수는 없습니다.

`db/104_sermon_note_applications.sql`은 103 다음에 적용합니다. 적용 질문·답변은 기존 비공개 설교노트와 같은 행에 저장하며, 같은 리비전으로 함께 수정·삭제합니다. 이전 클라이언트가 메모만 보낼 때 답변은 보존됩니다. 공개 주보와 기도회 묵상노트에는 답변을 넣지 않습니다. 환경변수 변경은 없습니다.

`db/105_dashboard_birthdays.sql`은 104 이후 앱 배포 전에 적용합니다. 등록된 로그인 멤버의 대시보드에서 시애틀 기준 이번 달 생일자의 이름과 월·일을 조회합니다. 추가 환경변수는 없습니다.

`db/106_in_app_notifications.sql`은 105 이후 앱보다 먼저 적용합니다. 등록 멤버의 앱 내 알림함은 최근 30일만 표시합니다. 새 공개 주보(최신 호)와 기도회, 명확히 일치하는 담당자, 본인 권한 결과 및 관리자 대기 업무를 표시합니다. 수정 시 일반 알림을 반복하지 않으며 관리자는 수정한 최신 공개본의 편집 메뉴에서 중요 변경을 한 번 알릴 수 있습니다. 이벤트와 읽음 기록은 다음 게시 작업에서 만료분을 정리하며 원본과 설정은 지우지 않습니다. 푸시, 폴링, 새 cron 및 환경변수는 없습니다.

`db/107_activate_graduated_newcomers.sql`은 106 이후 앱 배포 전에 적용합니다. 수료/등록 시 순이 지정되면 활동으로 등록합니다. 미배정으로 수료한 교적은 첫 순 배정 시 활동으로 전환되며, 수료 연결이 있는 기본 멤버의 새가족 상태에만 적용합니다.

`db/108_ministry_inbox.sql`은 107 이후 앱보다 먼저 적용합니다. 새 환경변수·푸시·폴링·cron 없이 등록 멤버의 기존 조회 한 번으로 사역별 알림과 설정을 함께 읽습니다. 106 API는 이전 클라이언트용으로 유지합니다. 운영 반영 후 앱을 되돌릴 때도 106 읽음·설정은 유지됩니다.

- 새 순원은 현재 그 순을 맡은 순장 또는 소속 부순장에게, 새가족 신규 신청은 웰컴팀·관리자 또는 유효한 `newFamily` 권한자에게만 표시합니다. 기존 명단 소급 알림은 없습니다.
- 시애틀 이번 주일 예배 준비 열람 권한이 있어야 합니다. 담당자명은 명단 내 유일한 전체 이름만 인정하며, 사역팀 표시는 권한을 부여하지 않습니다. 설교 준비 완료 및 광고 확정은 예배운영팀·주보/게시/시트 담당·관리자와 해당 작업 담당자에게, 찬양 미등록은 정상 자료 조회 후 담당자(미지정 시 찬양팀)에게 표시합니다. 광고가 유효하게 확정된 경우에만 사회자에게 대본 준비를 안내하며 작성·시트 연동 권한이 모두 있어야 합니다. 일반 수정·재확인은 같은 주제·주일의 읽음을 초기화하지 않습니다.
- 최고관리자만 이번 주 자료 연동 실패, 시애틀 당일 기도회/주보 AI 생성 실패(종류별 하루 한 건), 기존 사용량 보고서 기준 최근 30일 기도회 API 추정액 5달러 이상(월별 한 건)을 확인합니다. 추정액은 미수집 비용 및 다른 서비스 사용량을 포함하지 않으며 결제 한도가 아닙니다.

### 이번 주 예배

`db/109_worship_team_assignments.sql`은 108 이후 앱 배포 전에 적용합니다. 관리자와 최고 관리자가 멤버 상세의 추가 정보에서 사역팀 배정을 저장하면 승인된 팀의 예배 준비 화면에 읽기 권한이 생깁니다. 기존 교적의 팀 표시는 자동 권한으로 전환하지 않습니다. 기존 예배 준비 관리 권한과 부서별 원본 자료의 접근 권한은 각 기능에서 계속 적용합니다.

`db/110_bulletin_worship_sync.sql`은 109 이후 앱보다 먼저 적용합니다. 확정된 설교와 광고를 해당 주일의 웹 주보 초안에 반영합니다. 동기화 이력은 비공개이며 공개본은 기존 게시 동작으로만 바뀝니다. 기존 서버 전용 Supabase 서비스 키를 사용합니다.

`db/111_worship_announcement_team.sql`은 110 이후 앱 배포 전에 적용합니다. 팀 전용 조회의 이번 주 광고 업무와 확인 상태를 행정팀에서 예배운영팀으로 옮깁니다. 원본 시트 ID, 사회자 대본, 편집 권한은 팀 배정만으로 부여하지 않습니다.

`db/112_worship_music_plans.sql`은 111 이후 앱보다 먼저 적용합니다. 예배 준비의 찬양팀은 주일별 찬양 콘티를 초안으로 저장하고 확정할 수 있습니다. 관리자, 예배 준비 권한자와 관리자에게 찬양팀으로 배정된 등록 멤버가 사용합니다. 확정과 준비 상태는 한 트랜잭션에 반영되며 지난 주일은 읽기 전용입니다. 기존 Google 문서는 참고 링크로 열 수 있습니다.

찬양팀의 **Google 문서 동기화**는 선택한 주일과 일치하는 최상위 탭 하나에서만 송폼과 파트 가사를 가져옵니다. 콘티 편집 권한과 기존 버전을 확인한 뒤 버튼을 누른 경우에만 문서를 읽습니다. 인도자는 선택하면 리허설 메모에 추가됩니다. Google 원본에는 쓰지 않습니다.

- 문서의 `| 송폼 |` 아래에 `1. 곡 제목`과 그다음 줄에 `Intro (4) - V1 - PC - CC - Inter (8) - C2`처럼 작성합니다. `V`, `PC`, `C`, `B`는 Verse, Pre-Chorus, Chorus, Bridge입니다. `CC`는 두 번 반복하고 `C2`는 Chorus 2를 가리킵니다. Intro·Inter·Outro의 괄호 숫자는 마디 수입니다. `(1마디 hold)`, `(KEY UP)`, `Bis`도 별도로 남습니다. 직접 입력할 때는 ‘약어 풀기’를 누릅니다.
- `| 가사 |` 아래 곡 제목, 파트명, 가사 순으로 읽습니다. 같은 파트가 서로 다른 가사로 반복되면 임의로 선택하지 않고 확인을 요청합니다. 제목이 `설교 후 찬양: 곡 제목`인 항목은 별도 순서로 저장되고 같은 곡의 해당 파트만 연결합니다. 주보의 경배와 찬양 목록에서는 이 항목을 제외합니다.
- 같은 제목의 키·링크와 기존 가사를 보존하고 비어 있는 가사를 채웁니다. 다른 가사를 교체하거나 앱에만 있는 곡을 빼려면 검토 화면에서 선택하세요. 편집기에 적용하고 확인한 뒤 **초안 저장** 또는 **콘티 확정**을 눌러야 저장됩니다. 저장 시 기존 주보 초안 동기화가 실행됩니다. `/worship/preview?team=music&view=team`에서는 가상 자료만 사용합니다.

`db/114_worship_part_lyrics.sql`은 113 이후 앱 배포 전에 적용합니다. 찬양 콘티의 파트 이름을 눌러 가사를 입력합니다. 같은 그룹 이름의 반복 파트는 가사를 공유하며, 번호가 다른 그룹은 별도로 저장합니다. 가사는 기존 콘티 권한 범위에서만 읽고 쓰며 줄바꿈과 빈 줄을 보존합니다. 감사 로그에는 가사 본문을 넣지 않습니다. 그룹을 진행 순서에서 뺐다가 같은 이름으로 다시 추가하면 기존 가사를 사용할 수 있습니다.

`db/117_worship_song_handoff.sql`은 116 이후 앱 배포 전에 적용합니다. 콘티를 저장하거나 확정하면 같은 날짜 웹 주보 초안의 경배와 찬양에 곡 제목만 순서대로 들어갑니다. 직접 편집된 곡 목록은 주보의 동기화 검토에서 유지하거나 교체할 수 있습니다. 예배운영팀과 기존 예배 관리자만 팀 준비 화면에서 곡별 UTF-8 가사 TXT를 받습니다. 입력된 가사를 송폼 순서와 번호가 포함된 그룹 이름으로 내보내며 반복 파트와 단락 구분을 보존합니다. 기존에 동일한 찬양 SQL을 116_worship_song_handoff.sql로 적용한 환경에서는 함수 정의와 해시 일치를 확인하고 중복 실행하지 않습니다.

### 목회실과 주간 광고

- `db/113_pastoral_announcements.sql`을 112 이후에 적용합니다. 최고관리자가 권한의 역할 관리에서 등록된 목사님 계정에 **목회실**을 부여합니다. 설교 자료 편집이 필요한 계정에는 기존 **설교 자료** 권한도 부여합니다. 목회실의 연락 목록은 그 계정에 배정된 미완료 돌봄 건의 이름, 연락처, 상태만 표시합니다.
- 최고관리자와 목회실 개별 권한을 받은 성도는 `/pastoral`을 열 수 있습니다. 목회실과 예배운영팀 페이지에서 `/worship/announcements`를 엽니다. 관리자와 사역팀장은 초안을 편집하고, 예배운영팀 배정을 받은 팀원은 열람합니다. 이번 주일 광고는 최고관리자 또는 목회실 개별 권한을 받은 계정이 확정합니다. 예배 시작 항목이 있는 초안을 저장한 뒤 ‘광고 확정하기’에서 날짜와 건수를 확인하고 ‘이 내용으로 확정’을 선택합니다. 수정본을 저장하면 다시 확정해야 합니다. 기존 시트 작업을 시작한 주차는 시트 초안을 불러오는 방식으로 전환합니다. 다음 주 초안 작성에는 기존 예배 준비의 다음 주 열기 설정이 적용됩니다.
- Google Sheets에서 가져오는 작업은 해당 주일에 버튼을 눌러 실행합니다. 지난 광고는 템플릿 페이지에서 검토한 항목만 저장합니다. 옛 날짜는 원본 안내에 표시하고, 옛 링크는 빈 칸에서 다시 확인합니다. 공개 주보는 기존 게시 권한자가 게시할 때 갱신됩니다.
- 목사님이 직접 관리하는 수신 주소를 Vercel 서버 변수 `PASTORAL_PRAYER_EMAIL`에 설정합니다. 방문자는 **안내·문의 → 중보기도 요청**(`/prayer-request`)에서 로그인 없이 기본 메일 앱으로 빈 양식을 열고 직접 작성·발송할 수 있습니다. 앱은 메일 본문·발송 기록을 받지 않으며 역할 체험의 외부 효과 차단이 적용됩니다. 주소 미설정 상태에는 준비 중 안내를 표시합니다.

### 중보기도팀 접수

- `db/115_prayer_team_requests.sql`을 114 이후에 적용하고 `db/116_prayer_inbox_owner_access.sql`을 이어서 적용합니다. 방문자는 `/prayer-request`에서 로그인 없이 팀에 요청할 수 있습니다. 익명 접수에는 계정, 이름, IP 주소를 저장하지 않습니다. 이름 공개를 선택하면 입력한 이름을 기도제목과 함께 비공개 테이블에 저장합니다.
- 최고관리자는 같은 페이지에서 접수 목록을 바로 열 수 있습니다. **권한 → 역할 관리 → 개별 권한**에서 **중보기도팀**을 부여받은 팀원도 목록을 열 수 있습니다. 부여와 회수는 기존 개별 권한 감사 흐름을 따릅니다.
- 팀 접수는 기존 서버 전용 Supabase 키를 사용합니다. 동일 제출의 재시도를 중복 접수하지 않으며, 비로그인 접수량은 전체 요청 기준 최대 1시간에 120건으로 제한합니다. 본문이나 이름은 감사 로그와 접수 응답에 넣지 않습니다.

### 개별 권한 RPC 실행 범위

117 다음에 `db/118_individual_permission_rpc_grants.sql`을 적용합니다. 개별 권한 조회·관리 RPC 3개는 기존 `authenticated` 실행 권한과 함수 내부 역할 검사를 유지하고 `PUBLIC`, `anon`, `service_role` 실행 권한을 제거합니다. 중보기도 접수는 계속 서버 전용이며 기존 권한 부여 내역과 DB 기본 권한은 변경하지 않습니다.

### 새가족 정책 이름

118 다음에 `db/119_new_family_policy_names.sql`을 적용합니다. 기존 설치의 새가족 조회·등록·수정 정책 이름을 031의 웰컴팀 포함 명칭으로 통일합니다. 새 이름이 있으면 그대로 두고, 구·신 이름이 모두 있거나 둘 다 없으면 전체 변경을 중단합니다. 권한 조건, 데이터, 역할 체험 전용 제한은 변경하지 않습니다.

### API 권한 및 DB 차이 검사

PostgreSQL 17 이상에서 119 다음에 아래 순서로 테스트 DB 검증 후 운영에 적용합니다.

1. `db/120_api_privilege_boundaries.sql`: 익명 테이블 접근, 관리용 권한과 불필요한 RPC 실행 권한을 회수합니다. 015 통계 뷰는 SQL 보고용으로 보존합니다.
2. `db/121_attendance_policy_alignment.sql`: 동일한 출석 관리 정책만 하나로 정리합니다. 웰컴팀의 직접 출석 기록 조회는 본인으로 제한하며 추가 출석 보정은 유지합니다.
3. `db/122_public_default_privileges.sql`: postgres가 public에 만드는 테이블·시퀀스·함수의 API 역할 자동 부여를 중단합니다. 함수의 전역 PUBLIC 실행 권한은 별도로 회수해야 합니다.
4. `db/123_owner_announcement_approval.sql`은 최고관리자에게 이번 주일 광고 확정 권한을 추가합니다. 목회실 개별 권한이나 돌봄 정보 접근 범위는 변경하지 않습니다.
5. `db/124_pastoral_contacts.sql`을 앱 배포 전에 적용합니다. 목회실 권한자 본인에게 배정된 미완료 연락 중 활성·돌봄 멤버를 ID 기준으로 집계합니다. 한 건이라도 연락 필요이면 우선 표시하며, 같은 우선순위에서는 최신 기록을 사용합니다. 요약은 인원수만, 상세는 50명씩 반환합니다. 기존 연락 이력은 변경하지 않습니다.

6. `db/125_group_prayers.sql`을 앱 배포 전 단일 트랜잭션으로 적용합니다. [우리 순 기도제목](docs/member-experience.md#순모임)은 출석과 별개이며, 기존 참석자 전용 글을 이전하지 않습니다. 추가 환경변수는 없습니다.
7. `db/126_worship_duties.sql`을 125 이후 앱 배포 전 단일 트랜잭션으로 적용합니다. 사역 → 이번 주 예배 준비 → 예배 준비 대시보드 → 현재 담당자 설정에서 관리자·최고관리자가 업무와 시작·마지막 주일을 선택한 뒤 연결된 활동·돌봄 멤버를 검색해 배정합니다. 이번 주를 포함해 52주 안에서 한 업무당 주일별 한 명을 배정하고 기간 일부만 교체·해제할 수 있습니다. 기존 역할·팀 권한과 담당자 메모는 바뀌지 않습니다.
   - 시애틀 월요일부터 주일까지, 다음 주 미리 열기 시에는 해당 주일 배정도 사역 메뉴에 표시합니다. 접근은 멤버와 연결 계정 모두에 귀속됩니다. 매 요청에서 다시 검사하며 새로고침 후 변경이 반영됩니다.
   - 담당자에게는 해당 준비 항목의 상태와 인계 메모, 확정 콘티·확정 광고 등 업무별 열람 화면만 제공합니다. 설교 원문 저장소, 주보 편집, 팀 전체 접근, 외부 연동 권한은 별도입니다. 사회자는 유효한 공개 대본과 지난 주일 공개본만 읽을 수 있습니다. 초안·편집 이력·광고 원본은 제공하지 않습니다. 변경 기록은 본문 없이 감사 로그에 남깁니다.

8. `db/127_group_years.sql`은 126 이후 별도 검토를 거쳐 단일 트랜잭션으로 적용합니다. 이때 2026년 순 보관본이 생성됩니다. 실제 편성은 [순 관리 → 연도별 편성](docs/group-years.md)에서 별도로 전환합니다.
9. `db/128_worship_cue.sql`을 127 이후 배포 전 단일 트랜잭션으로 적용합니다. 이번 주 예배 준비 → 큐시트(`/worship/cue`)는 대시보드 또는 예배운영·찬양팀 접근자용 읽기 전용 화면입니다. 담당자 단독 배정은 입장 권한이 아닙니다. 주보 초안·기도 순번·광고·콘티는 각 자료의 권한을 따르며 기존 주일 잠금은 유지합니다. 별도 테이블·환경변수·예약 작업은 없습니다.
10. `db/129_restore_group_year.sql`은 128 이후 별도 검토를 거쳐 단일 트랜잭션으로 적용합니다. [이전 순 편성 복원](docs/group-years.md#이전-순-편성-복원)은 **129 적용 후에 실행한 전환**부터 최고관리자가 사용할 수 있습니다. 적용 자체는 기존 보관본, 순 배정, 운영 연도를 바꾸지 않습니다.
11. `db/130_welcome_group_leaders.sql`은 129 이후 배포 전에 단일 트랜잭션으로 적용합니다. 연도별 편성에서 활동·돌봄 상태인 웰컴팀원의 순장 배정을 허용합니다. 기존 권한과 부순장 제한을 유지하며, 적용 시 초안 저장이나 순 전환은 실행하지 않습니다.
12. `db/131_group_year_draft_save_guard.sql`은 130 이후 단일 트랜잭션으로 적용합니다. 순 편성 초안을 저장할 때 현재 편성 행과 편집자가 읽은 버전이 모두 일치해야 합니다. 적용 시 기존 초안과 순 배정은 그대로 유지됩니다.

신규 설치는 최신 `db/schema.sql`을 사용합니다. [Database drift](docs/role-lab.md#database-drift)는 기존 GitHub Secrets만 사용하며 앱 환경변수는 추가하지 않습니다.

083 이후 앱 배포 전 `db/084_weekly_worship.sql`을 적용합니다. `/worship`은 시애틀 기준 다가오는 주일(당일 포함)의 7개 준비 항목을 관리합니다. 관리자 또는 권한 화면에서 **사역팀장 · 예배 준비** 개별 권한을 부여받은 등록 멤버만 수정합니다. 리더와 설교·주보·게시·광고 시트 담당자는 열람 전용입니다. 담당자 이름 입력은 권한을 부여하지 않습니다. 인계 메모는 열람자에게 공개되며 설교 원문과 개인정보를 넣지 않습니다.

084 다음에 앱 배포 전 `db/085_worship_week_access.sql`을 적용합니다. 시애틀 월요일 0시에 새 주일로 전환하며 지난 예배는 관리자 포함 모두 열람 전용입니다. 관리자·최고관리자는 이번 주 화면에서 바로 다음 주일만 미리 열거나 닫습니다. 닫아도 기록은 보존되며 다음 주로 설정이 이어지지 않습니다. 변경은 `worship.opening`으로 감사 기록을 남깁니다.

저장은 항목별 버전을 검사하고 메모·대본 본문 없이 감사 기록을 남깁니다. 개발 서버와 Vercel Preview의 `/worship/preview`는 가상 데이터를 사용하며 DB에 저장하지 않습니다. `?view=read`로 열람 전용을 확인합니다.

- 설교와 주보는 선택한 주일의 준비/게시 상태를 조회합니다. 설교 접근 권한이 있는 편집자에게만 제목·본문 범위를 제공합니다. 원문과 주보 초안은 기존 페이지의 별도 권한을 유지합니다. 같은 날 설교가 여러 개라면 준비 완료 우선, 수정 시각 내림차순입니다.
- **자료 확인**은 편집자가 실행합니다. 미리 연 주일은 찬양·슬라이드만 확인하며 광고 확인과 관련 작업 확정은 해당 주부터 가능합니다. 미리 연 화면은 1분마다 접근 여부와 저장된 현황만 다시 읽습니다. 기존 서버용 `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`를 사용합니다. Google Docs, Drive, Sheets API를 사용 설정하고 찬양 문서, 슬라이드 상위 폴더, 기존 광고 시트를 서비스 계정에 뷰어로 공유합니다. 역할 체험 모드의 외부 호출 차단은 유지합니다. 일반 새로고침은 Google을 호출하지 않습니다.
- **자동 갱신**은 시애틀 기준 이번 주일의 준비 목록이 보일 때 실행합니다. 열거나 돌아올 때와 이후 1분 간격으로 팀의 상태·설교·주보를 읽고, 마지막 자료 확인 후 5분 이상 지났거나 최초 확인이면 편집 권한으로 Google 자료도 확인합니다. 열람자는 저장된 결과만 받습니다. 역할 체험 및 Google 설정이 없는 환경에서는 자동 외부 조회를 하지 않습니다. 항목을 펼쳤을 때, 화면이 숨겨졌을 때, 오프라인일 때, 다른 주일과 예시 화면에서는 중단합니다. 별도 예약 작업은 없습니다. 수동 확인은 즉시 가능하며 자료 버전과 `worship.sync` 감사 기록을 공유합니다. 자동 확인은 담당자·진행 상태·광고 확정·대본·게시물을 직접 수정하지 않으며 AI를 호출하지 않습니다.
- 찬양은 날짜로 시작하는 최상위 탭(예: 12/20), 슬라이드는 해당 날짜로 시작하는 직속 폴더(예: 20261220) 안의 설교/말씀/sermon, 광고/announcement 압축 파일(zip, rar, 7z)을 확인합니다. 날짜 앞의 뉴웨이브·주일예배 등 정해진 표기도 허용합니다. 같은 날짜 후보가 여러 개면 자동 선택하지 않습니다. 탭 내용과 압축 파일 내부는 확인하지 않습니다.
- **자료 진단**은 등록 관리자·최고관리자만 선택한 주일(과거 포함)에 실행합니다. 고정된 문서와 폴더에서 탭·폴더·파일 이름과 인식 결과만 표시합니다(최대 4개 폴더, 각각 60개 파일). 보관 탭과 날짜 유사 후보는 준비 현황에 반영하지 않습니다. 역할 체험에서는 비활성화하며, 광고 시트·AI 호출이나 DB 저장은 하지 않습니다.
- 날짜 폴더가 하나만 일치하면 그 안의 `설교`와 `광고` 폴더도 한 단계만 확인합니다. 해당 폴더에서는 분류명이 없는 압축 파일도 인정하되 반대 분류명, 바로가기, 빈 폴더, 찬양 폴더는 제외합니다. 분류 폴더가 중복되거나 조회가 실패하면 자동 인식을 보류합니다.
- 광고는 읽기 전용으로 `이번주 광고` 탭만 조회합니다. 원본 링크에는 실제 탭 ID를 사용하며 주일·탭 ID·구역 전체를 함께 해시합니다. 광고 구역 제목의 날짜가 다르거나 링크가 모호하거나 조회가 실패하면 이전 주로 대체하지 않습니다. 행사 본문의 별도 날짜는 예배 날짜로 간주하지 않습니다. 날짜가 없는 시트는 담당자가 원본을 열어 주차를 대조한 뒤 확정합니다. 설교나 광고가 바뀌면 기존 대본을 보존하되 낭독은 재검토 후 다시 확정합니다. `/worship/preview?wrongWeek=1`에서 주차 오류와 재확인을 연습할 수 있습니다.
- 광고가 확정되면 이번 주 사회자 대본에서 AI 대본을 만들거나 기본 대본을 선택합니다. 호명 명단은 광고에서 가져오며 교적이나 신청자 전체 명단을 읽지 않습니다. 수정한 뒤 ‘초안 저장’을 누릅니다. 저장된 초안은 바로 ‘공개하기’를 선택하고 공유 대상을 한 번 확인하면 됩니다. 공개본은 ‘전체 화면’에서 읽습니다.
- 기본 대본은 로컬 규칙으로 생성합니다. 이번 주 광고 확정 후 편집자가 AI 대본 생성·재생성을 요청하면 기존 서버 설정 `BULLETIN_AI_ENABLED`, `BULLETIN_AI_MODEL`, `OPENAI_API_KEY`를 사용합니다. 시간당 계정별 12회까지, 역할 체험 및 샘플 화면은 외부 호출 차단. 입력과 대본을 감사 로그에 넣지 않습니다.
- AI 대본은 명시된 날짜 범위와 시각의 동등한 표기를 허용합니다. 예를 들어 `1월 8-9일`과 `1월 8일부터 9일까지`가 일치합니다. 대조에 실패한 광고와 인사만 한 번 더 묶어서 요청합니다. 이 호출도 시간당 한도에 포함합니다. 재시도 실패나 한도 소진 시 해당 부분은 기본 문구를 사용하고 검토 창에 이유를 표시합니다. 원본·권한·대본이 바뀌면 결과를 폐기합니다. `/worship/preview?task=script&view=editor&changed=1&partial=1`에서 검토 과정을 확인할 수 있습니다.
- 광고를 수정했다면 다시 확정하고 사회자 대본에서 대본을 다시 생성합니다. 저장된 대본에서는 ‘다시 생성하기’를 펼칩니다. 서버가 최신 확정 광고와 설교로 전체 대본을 작성하며 기존 편집 내용은 자동으로 합치지 않습니다. 결과를 검토하고 ‘기존 대본 유지’ 또는 ‘새 대본 사용’을 선택합니다. 새 대본은 초안 저장과 최종 공개가 각각 필요합니다. `/worship/preview?task=script&view=editor&changed=1`에서 예시로 비교해 볼 수 있습니다.
- 초안 저장 후 날짜·명단·장소·신청 방법·금액·인사말 등 의미를 담당자가 직접 대조합니다. 공개 직전 서버가 시트와 번호·숫자·일부 명시적 정보·진행 순서를 다시 비교합니다. 서버 전용 `SUPABASE_SERVICE_ROLE_KEY`는 검사한 기존 버전에 60초 유효 확인을 남기는 용도입니다. 실제 게시에는 작성자 본인의 인증과 권한을 다시 검사합니다. 확정본만 준비 화면 열람자에게 공유하며 익명 공개하지 않습니다. 이전 버전 복원은 저장 전 편집기에만 반영됩니다. 예배 시작 광고의 호명 문장은 이름과 순서가 같으면 ‘님입니다’ 같은 호칭도 허용합니다. 오류에 광고 번호와 제목이 나오면 ‘수정’으로 해당 문단에 이동합니다. `/worship/preview?task=script&view=editor&draft=1`에서 예시 초안으로 확인할 수 있습니다.
- 기본 규칙은 `agent/newavely-worship-host/SKILL.md`를 참고합니다. `/worship/preview?pending=1`은 광고 확정 전, `/worship/preview?first=1`은 첫째 주 예시입니다. 자료 확인 시 가상 광고 한 건이 추가되며, 다시 확정하기 전에도 대본을 비교할 수 있습니다.
- 저장된 대본을 빠르게 교체하려면 ‘비교 없이 초안 덮어쓰기’를 직접 선택하고 ‘재생성하고 초안 저장’을 누릅니다. AI 문구와 원본의 사실 대조 및 비교 창을 건너뜁니다. 저장하지 않은 수정은 사라집니다. 기존 저장본은 버전 이력에 남습니다. 광고 확정 상태, 편집 권한, 동시 수정, 명단 보호 및 형식은 계속 확인합니다. 공개는 별도이며 원본 대조가 적용됩니다.
- 기본 대본에서 기존 사회자 대본이 있으면 새 초안과 문단별로 비교합니다. 예배 시작과 예배 후를 구분해 제목을 맞추므로 중간 광고만 추가해도 번호와 기본 연결어가 정리됩니다. 순서 변경처럼 문단 대응이 불분명한 경우에는 묶어서 비교합니다. 최신 자료로 바뀌면 전체 대본을 다시 대조합니다. 원래 문구가 검증을 통과하면 변경을 적용하지 않고도 대조를 확인할 수 있습니다. 선택 적용·초안 저장과 확정본 게시는 별개입니다.
- 별도 연결 점검: 승인된 비운영 환경에서 서버용 Google 계정 설정 후 `node scripts/audit/check-worship-sources.mjs`를 실행합니다. 이번 주 실제 자료의 읽기 가능 여부와 매칭 결과만 출력합니다. 연결 불가와 날짜 불일치는 구분하며 게시·DB 쓰기·외부 AI 요청은 하지 않습니다.

`db/074_ministry_permissions.sql`은 073 이후 앱 배포 전에 적용합니다. 같은 신청·승인·회수 절차로 다음 네 업무만 추가합니다. 기본 역할은 그대로이고 기존 계정에 자동 부여하지 않습니다.

- 출석 체크: 전체 순 출석 체크와 사유 관리. 멤버 상세 편집은 포함하지 않습니다.
- 출석 관리: 출석 이벤트 생성과 방문자·새가족 인원 입력. 이벤트 삭제나 개인 출석 체크는 포함하지 않습니다.
- 새가족 관리: 신청 명단 조회·수정, 시트 동기화, 새 멤버 등록. 기존 교적 수정이나 역할 부여는 포함하지 않습니다.
- 링크 관리: 중요 링크 추가·삭제.

### 설교 자료와 주보 작성 (068)

`db/068_sermon_materials.sql`을 067 다음에 적용합니다. `/sermons`에서 승인된 관리자/최고관리자가 설교 원문과 나눔 자료를 저장하고 준비 완료로 표시합니다. 새 주보 편집기에서 설교를 선택하고, 영문 설교·나눔·광고 AI 초안을 각각 검토 후 적용합니다. 기존 주보 저장/게시와 버전 검사를 유지합니다. 최고관리자는 권한 페이지에서 역할별 메뉴를 확인할 수 있습니다.

서버 전용 `BULLETIN_AI_MODEL`, `BULLETIN_AI_ENABLED`와 기존 `OPENAI_API_KEY`를 Preview/Production에 각각 설정합니다. AI는 기본 비활성이고, Preview에서 실제 생성·저장·게시를 검증한 뒤 활성화합니다. 원문·초안은 비공개이며 자동 게시하지 않습니다. 자세한 배포 순서와 제한은 [설교/주보 작성 흐름](docs/sermon-bulletin-workflow.md)을 참고하세요.

### 주보 삭제 (067)

`db/067_delete_bulletin.sql`을 066 다음, 앱 배포 전에 적용합니다. 승인된 owner/admin만 수정 메뉴에서 날짜별 주보(게시본과 초안 포함)를 삭제할 수 있습니다. 버전 검사와 기존 저장 경로의 advisory lock으로 동시 변경을 보호하며, 감사 로그 기록 실패 시 삭제도 롤백됩니다. 최신 공개본 삭제 시 이전 게시본이 자동으로 공개되고, 게시본이 없으면 빈 상태를 보여줍니다. Storage 파일은 다른 주보에서 재사용할 수 있어 자동 삭제하지 않습니다. 새 환경 변수는 없습니다.

### 웹형 주보 (065)

`db/065_web_bulletins.sql`을 앱 배포 전에 적용합니다 (064 계정 기능과 독립적). 기존 이미지 주보와 이력을 보존하며, 관리자 전용 웹 편집·초안·게시 기능을 추가합니다. 초안은 공개되지 않으며 익명/가입 대기는 최신 게시본만 조회합니다. 이미지 첨부는 비공개 `bulletin-assets` 버킷을 사용합니다. 파일은 JPEG/PNG 3MB 이하이며 DB 백업에 바이너리는 포함되지 않습니다. 삭제된 행의 파일도 과거 이력 보존을 위해 자동 삭제하지 않습니다. 추가 환경 변수는 없습니다.

개발 미리보기: `/design-preview?view=web-bulletin&edit=1`.

광고 영역의 `시트에서 동기화`는 지정된 광고 스프레드시트 `1jxrv_b2DzmjZaXuXz5Lif8f9b226pwplnYpvhZLJgr8`의 gid=0 탭을 읽습니다. 기존 서버 전용 `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`와 시트 뷰어 공유가 필요합니다 (Production/Preview 각각 설정). 읽기 전용 Google 권한으로 A:E 최대 500행의 제목·세부 내용·실제 링크를 가져오며 시트는 수정하지 않습니다. 시작광고/예배 후 광고를 포함한 모든 구역을 시트 순서대로 불러오고, 원본 또는 AI 요약·번역 결과를 현재 편집본과 비교합니다. 기본 선택은 없으며 체크한 광고와 그에 연결된 일정만 반영합니다. 기존 광고는 위치와 중요도를 유지하고 새 광고는 끝에 추가됩니다. 시트의 행 번호만으로 덮어쓰지 않으며, 제목 변경·중복으로 일치가 불분명하면 추가 후보로 표시하고 기존 항목은 유지합니다. 구역 이름은 자유롭게 지정할 수 있으며 다음 비어 있지 않은 행의 `제목`/`세부 내용` 헤더로 구분합니다. 선택 결과가 광고 또는 일정 50개를 넘으면 적용할 수 없습니다. 주보 날짜별 자동 필터는 없으며 현재 시트 내용을 가져옵니다. 적용 후 초안 저장/게시가 필요합니다. 추가 SQL은 필요하지 않습니다.

개인 출석률은 멤버 상세/내 프로필과 순 멤버 화면에서 조회합니다. 기본 최근 12주이며 4주/전체/직접 기간을 지원합니다. 예배·순모임별 출석일 수를 선택 기간 내 행사일 수로 나누며 같은 날짜·종류의 중복 이벤트는 한 번만 계산합니다. 미확인(기록 없음/absent)과 사유는 분모에 포함하고 별도 횟수로 표시합니다. 오늘 이후 이벤트는 제외합니다. 가입/순 이동 이력에 따른 과거 대상 여부는 추정하지 않습니다. 기존 서버의 역할별 출석 기록 마스킹을 유지하며 새 SQL이나 조회 권한 확대는 없습니다.

기도회 링크별 열기 방식(`자동`, `앱 악보 뷰어`, `원문 링크`)은 `db/062_prayer_link_display_modes.sql`을 061 다음에 적용합니다. 앱 배포 전에 적용하며 기존 저장 권한, 버전 검사와 감사 로그는 유지합니다.

## 성능 개선 및 출석 저장 (063)

- `db/063_atomic_attendance.sql`을 062 다음, 앱 배포 **전에** 적용합니다. 단일/모두 출석 체크가 이 RPC를 사용하므로 migration 없이 배포하면 저장이 실패합니다. 운영 적용 전 Preview DB에서 검증합니다.
- 출석 상태 변경과 감사 기록이 한 트랜잭션입니다. 현재 등록 상태·역할·순 범위를 DB에서도 검사하고, 현재 사유를 보존하며 동일 기록은 잠금 후 변경합니다. service-role 대리 저장이나 비원자적 fallback은 없습니다.
- 페이지별로 사용하지 않는 출석/돌봄 이력과 통계 계산을 생략합니다. 상세 페이지는 해당 멤버의 이력만 포함하며 기존 멤버 visibility는 유지합니다. 출석 공통 통계는 여전히 공통 명단으로 계산합니다.
- `PERFORMANCE_LOGGING=1`은 선택적인 서버 전용 설정입니다. Preview에서 켜면 인증, 페이지 로더, 주요 조회의 시간과 성공/실패를 임의 trace ID로 연결합니다. 개인정보 ID, 쿼리, 원문 오류, 토큰은 기록하지 않습니다. 기본은 꺼짐이며 `NEXT_PUBLIC_` 접두사를 사용하지 않습니다. 범위와 해석은 [성능 측정 문서](docs/performance-instrumentation.md)를 참고합니다.
- 재현 가능한 가짜 데이터 벤치마크: `node scripts/benchmark-app-stats.mjs --baseline=3312050`. DB/네트워크 시간은 포함하지 않으며 운영 데이터에 연결하지 않습니다.
- `vercel.json`의 중복 `crons` 키를 하나로 합쳐 주일 이벤트 생성과 새가족 동기화를 모두 보존합니다. 현재 배포 플랜의 cron 개수 제한을 배포 전에 확인합니다.
- RLS 인덱스 변경, 서버 지역 이동, 사용자 간 데이터 캐시는 포함하지 않습니다. 이 항목들은 운영 실행계획/latency 측정 이후 별도 검토합니다.

## 찬양으로 기도회 자동 생성 (052–061)

- `061_prayer_partial_drafts.sql`은 확인된 자료를 요청자 전용 비공개 초안으로 보존합니다. 곡별 가사/악보 및 말씀 미확인 항목을 표시하고 직접 보완 시 확인된 링크를 유지합니다. 060 다음, 앱 배포 전에 적용합니다. 과거 실패 요청에서 버려진 자료는 자동 복구되지 않습니다.

- 다중 악보 페이지는 `db/059_prayer_score_pages.sql`을 058 다음에 적용합니다. 곡당 최대 9장의 검증된 이미지를 저장하며 앱 내부 뷰어로 표시합니다. 기존 한 장짜리 결과도 지원합니다.

- `db/060_remove_prayer_generation_budget.sql`을 059 다음에 적용합니다. 058의 앱 내부 월간 제한과 사용자 게이지를 제거합니다. 사용량 기록과 관리자 비용 조회는 유지하며 OpenAI 제한 설정은 관리자가 별도로 관리합니다.

`/prayer`의 **새 기도회 → AI로 생성**에서 날짜와 찬양을 입력하면, 연결된
OpenAI Responses API 또는 ChatGPT Workspace Agent가 자료를 확인하고 찬양 수 + 4개 순서의 기도회를 저장합니다. 기본은 앞·뒤 두 곡씩이며 총 1~8곡까지 추가·삭제할 수 있습니다.
벅스 가사 페이지와 실제 악보 이미지 링크를 넣고, 해당 날짜 생명의삶의 제목·성경 범위를
확인합니다. 생명의삶 원문 URL은 순서지에 넣지 않고 성경 장 링크만 유지합니다.

- 기존 DB에는 `051` 다음에 `db/052_prayer_generation_requests.sql`, `db/053_prayer_responses_dispatch.sql`, `db/054_prayer_server_completion.sql`, `db/055_prayer_research_tools.sql`, `db/056_prayer_api_usage.sql`, `db/057_prayer_variable_songs.sql`을 순서대로 적용합니다.
- `056`은 요청별 API 사용량을 기록합니다. 관리자/최고관리자는 기도회 페이지 하단에서 최근 30일 예상 비용과 최근 100개 요청을 확인합니다. 새 환경변수는 없으며 운영 DB 적용은 별도 승인 후 진행합니다.
  신규 DB용 `db/schema.sql`에도 포함되어 있습니다. 운영 DB에 테스트 fixture를 실행하지 않습니다.
- 등록된 `active`/`care` 멤버가 자신의 요청만 생성·조회·취소합니다. 신규 요청은 시간당 5개,
  동시에 진행할 요청은 2개이며 같은 날짜에는 진행 중 요청 하나만 허용합니다.
- Responses 모드에서는 앱 서버가 연구 결과를 받아 검증하고 저장합니다. 24시간 요청별 capability는 서버에만 유지합니다.
  서버는 날짜·곡 순서·링크·말씀을 검증하고 기존 `save_prayer_meeting` RPC와 감사 기록을 사용합니다.
  기존 기도회를 덮어쓰지 않으며, service-role 키를 에이전트나 callback에 사용하지 않습니다.
- 접수 응답이 끊기면 같은 요청 ID로 다시 확인합니다. **에이전트 run 완료**와 **기도회 저장 완료**를
  구분하며, 실제 저장된 ID가 있을 때만 완료 링크를 보여줍니다.
- 연결을 설정하기 전에는 자동 생성이 준비 중으로 표시됩니다. 기존 수동 작성은 계속 사용할 수 있습니다.

아래 값은 모두 서버 전용입니다. Vercel **Preview와 Production에 각각** 설정하고 재배포합니다.
`NEXT_PUBLIC_` 접두사를 붙이거나 비밀 값을 Git/채팅에 넣지 않습니다.

```txt
PRAYER_GENERATION_ENABLED=false
PRAYER_GENERATION_PROVIDER=responses
OPENAI_API_KEY=<server-only project key>
OPENAI_PRAYER_MODEL=gpt-5.4
PRAYER_AGENT_SIGNING_SECRET=<32바이트 이상의 난수 비밀>
```

Preview는 비운영 Supabase URL/anon key를 사용하며 운영 service-role 키를 상속하지 않습니다.
Responses 모드는 웹 검색과 strict JSON 출력을 사용하고, 저장 전 요청한 모든 악보를 별도 이미지 입력으로 검증합니다.
Vercel Workflow가 브라우저 종료 후에도 결과를 확인하며, 앱 서버가 기존 저장 RPC를 호출합니다.
외부 MCP/별도 도메인/Preview 보호 해제가 필요 없습니다. `PRAYER_AGENT_APP_URL`은 선택적 표시용 주소입니다.
실행 전 DB 예약으로 동시/재시도 POST를 막습니다. 네트워크 접수 불명 상태는 자동 재실행하지 않으며
응답 ID가 기록되지 않은 불확실한 요청은 취소 후 새 요청을 만듭니다. API 종료만으로 저장 완료 처리하지 않습니다.
실제 Preview 저장 검증 후 운영 활성화를 별도 결정합니다. Workspace 모드는
`PRAYER_GENERATION_PROVIDER=workspace`와 기존 `PRAYER_AGENT_TRIGGER_ID`, `PRAYER_AGENT_ACCESS_TOKEN`을 사용합니다.
[설정·운영 절차](docs/prayer-generation.md)를 따르세요.

`npm test`는 외부 계정·운영 DB 없이 프로토콜/재시도/검증 테스트와 PGlite 기반 임시 PostgreSQL의
RLS·RPC·감사·경합 테스트를 실행합니다. SQL만 점검할 때는
`node --test test/prayer-generation-sql.test.mjs`를 사용합니다.

웹 주보 SQL 통합 검사는 `node --test test/web-bulletin-sql.test.mjs`로 실행합니다.
Node 22.7.0 / PGlite 0.5.15 환경에서 VM 기반 TypeScript 단위 검사와 같은 파일에서
실행하면 SQL 실행 전 DB 초기화가 멈추는 현상이 재현되어, 별도 테스트 프로세스로 분리했습니다.
`npm test`는 이 검사도 포함하며 skip 옵션 없이 실행합니다. 운영 SQL이나 권한 검증은 변경하지 않습니다.

### 주보 목록 (051)
`db/051_bulletin_history.sql`을 050 다음에 적용하면 현재 주보를 보존하면서 날짜별 저장으로 전환합니다. 관리자/최고관리자는 **새 주보**로 추가하고 **저장된 주보** 목록에서 과거 날짜를 열어 수정할 수 있습니다. 같은 날짜는 한 건만 저장하며 버전 충돌을 검사합니다. 익명과 일반 멤버는 날짜 파라미터와 무관하게 날짜 기준 최신 주보만 조회합니다. 공유 버튼도 최신 주보에만 표시합니다. 과거 날짜를 수정해도 최신 공개 주보는 바뀌지 않습니다. 기존에 교체되어 파일만 남은 이미지는 날짜 정보가 없어 자동 복원하지 않으며, 현재 게시 중인 한 건부터 목록에 보존합니다. 이미지 자동 삭제는 없습니다.

## 공개 주보

`/bulletin`은 로그인 없이 현재 게시된 주보 한 장을 보여줍니다. 등록된 `owner`/`admin`만 JPEG 또는 PNG(최대 3MB)를 올리거나 교체할 수 있습니다. 배포 전에 `db/050_public_bulletin.sql`을 049 다음에 실행하세요. 비공개 `bulletins` Storage 버킷과 정책, 감사 로그·버전 충돌 검사를 포함한 게시 RPC를 생성합니다. 새 환경 변수는 없습니다. 업로드 제한을 위해 Server Actions body limit은 4MB입니다.

공개 조회는 전용 RPC와 현재 이미지에 대한 1시간 유효 서명 URL만 사용합니다. 과거 파일은 공개 목록에서 제외되고 비공개로 보관합니다(이미 발급된 서명 URL은 만료 전까지 유효). 파일 보관량은 Supabase Storage에 누적되며 **DB dump 백업에는 실제 이미지 파일이 포함되지 않습니다**. Storage 파일은 별도 백업이 필요합니다. 예시 이미지는 로컬의 Git 제외 파일 `public/bulletin-preview.jpeg`이며 배포하지 않습니다.

## 기도회 말씀 링크

- `046` 다음으로 `db/047_prayer_bible_links.sql`을 실행합니다. 기도회/템플릿 저장 검증에 HolyBible의 지정된 HTTP 장 링크만 예외로 허용합니다. 새 환경 변수는 없습니다.
- 이어서 `db/048_prayer_multiple_links.sql`을 실행합니다. 찬양·묵상/나눔에 기본 링크 외 최대 9개 링크를 추가할 수 있습니다. 기존 `sourceUrl`은 유지하고 `additionalSourceUrls`를 선택적으로 저장합니다. 템플릿 내용 비우기는 모든 링크를 초기화하며, 끄면 링크를 보존합니다. 새 환경 변수는 없습니다.
- 그다음 `db/049_prayer_link_labels.sql`을 앱 배포 전에 실행합니다. 링크마다 검색/직접 입력을 선택하며, 직접 입력은 표시 텍스트와 주소를 분리합니다. 선택적인 `sourceLabels`를 기도회·템플릿 RPC에서 검증합니다. 기존 링크는 유지되고 내용 초기화 시 표시 텍스트도 제거됩니다. 새 환경 변수는 없습니다.
- 묵상/나눔 항목에서 성경 66권과 장을 선택하면 개역개정 말씀 링크를 저장합니다. 내용은 그대로 유지하며 공개 순서지에서 책·장과 함께 표시합니다.
- 본문 수집/저장이나 iframe 삽입 없이 새 탭으로 이동합니다. 사이트 HTTPS 연결은 2026-10-06 확인 당시 지원되지 않았으며, 일반 HTTP URL은 계속 차단합니다.
- 템플릿의 찬양·묵상 내용 비우기를 선택하면 말씀 링크도 초기화됩니다.

## 기도회 템플릿

- `045` 다음으로 `db/046_prayer_templates.sql`을 실행합니다. 승인된 active/care 멤버 모두 공용 템플릿을 조회/생성/변경/삭제할 수 있습니다. 익명과 가입 대기는 접근할 수 없습니다.
- 기도회 생성/수정 화면의 템플릿에서 현재 순서를 새 템플릿으로 저장하거나 선택한 템플릿을 변경합니다. 불러오기는 날짜를 유지하며 순서만 교체합니다. 템플릿 변경/삭제는 기존 기도회에 영향을 주지 않습니다.
- 찬양·묵상 내용 초기화와 기도 담당자 초기화는 독립된 옵션이며 기본 켜짐입니다. 기도 항목은 각 줄의 ‘기도’ 뒤 텍스트를 제거하고, 항목명에 기도가 있고 상세 내용에 이름만 있으면 상세를 비웁니다. 옵션을 끄면 해당 내용은 유지합니다. 저장/삭제는 버전 검사와 감사 로그를 포함합니다.

- 새가족 시트 동기화는 고정 A/B/C 열 위치 대신 실제 한/영 헤더를 기준으로 필드를 읽습니다. 생년월일/첫 방문일의 잘못된 값은 표시하지 않고, 만 나이는 생년월일로 계산합니다. 기존 데이터는 배포 후 새가족 페이지에서 동기화를 한 번 실행해 갱신할 수 있습니다. 이 수정에는 SQL 변경이 없습니다.

## 공개 링크

- `/links`는 로그인 없이 읽을 수 있습니다. 익명 메뉴에는 오늘의 기도회와 링크만 표시됩니다.
- 배포 전에 Supabase SQL Editor에서 `db/043_public_important_links.sql`을 실행하세요. 신규 환경은 `db/schema.sql`에 포함되어 있습니다.
- 공개 RPC는 제목/설명/URL/아이콘/링크 ID만 반환합니다. 작성자 정보와 멤버 roster는 공개하지 않으며 기존 추가(순장 이상)/삭제(관리자 이상) 권한 및 감사 로그를 유지합니다. 등록된 모든 링크의 제목, 설명, URL이 공개되므로 내부 전용 주소나 비밀 토큰이 포함된 링크는 등록하지 마세요.
- `test/sql/public-links.sql`은 빈 임시 PostgreSQL에서만 실행하는 공개 조회/익명 쓰기 차단 통합 테스트입니다. 운영 DB에서 실행하지 마세요. `/design-preview?view=public-links`는 개발 전용 샘플 화면입니다.

- 새 레이아웃과 통일된 폰트는 유지하되 색상은 디자인 변경 전 `globals.css`의 기존 라이트/다크 팔레트를 사용합니다. 바닐라/제이드 등 실험 팔레트는 적용하지 않습니다.

- 대시보드/공통 메뉴 디자인 시안은 `src/app/editorial.css`로 범위를 분리합니다. 개발 서버의 `/design-preview`는 샘플 데이터만 사용하며 production에서는 404입니다. 권한별 메뉴/데이터 접근은 기존 정책을 유지합니다.
- 전체 폰트 굵기와 선택 상태는 `src/app/autumn-theme.css`의 공통 토큰을 사용하며 색상은 `globals.css`에서 상속합니다. 로고는 기존 파란 `public/newave-icon.png`를 색상 필터 없이 사용합니다. `/design-preview?view=members`에서 멤버 화면을 확인할 수 있으며 `attendance`, `calendar`, `groups`, `new-family`도 지원합니다.

## 출석 기간 통계

- 상세 출석 통계는 기본으로 전체 기간을 표시하며 시작일/종료일을 포함하는 범위로 조회합니다. 최근 4주/12주는 마지막 출석 이벤트 날짜 기준이며, 기간 직접 지정도 지원합니다.
- 라인 그래프는 청년 출석(예배 또는 순모임, 날짜별 중복 제외)과 총 출석(청년 + 교역자/팀장 이상 예배 출석 + 방문자/새가족)을 함께 표시합니다. 날짜 선택 시 추가 인원 내역도 표시합니다. 교역자/팀장 이상은 실제 예배 출석 기록을 사용하며 기존 수기 clergy/team 값은 다시 더하지 않습니다. 명단과 공동체 리더에 중복 포함된 사람도 한 번만 계산합니다.
- 특정 순 필터에서는 선택 순 출석만 표시하고 공동체 추가 인원을 임의로 순에 배분하지 않습니다. 이벤트 종류 선택은 누적 통계에 적용하며 그래프는 예배 또는 순모임 출석자 집계를 유지합니다.
- 기간과 순 필터는 그래프, 누적 출석률, 순별 비교, 결석 확인에 함께 적용됩니다. 날짜 선택으로 정확한 인원을 확인할 수 있습니다. 공통 그래프는 서버 집계만 전달하고 기존 개인 정보 권한은 유지합니다.
- 추가 DB migration이나 환경 변수는 없습니다.

## 오늘의 기도회

### 찬양 원문 링크 검색

- 찬양 행에서 곡명을 검색하고 후보를 선택하면 입력한 검색어가 찬양 제목에 자동 입력되고 원문 URL도 첨부됩니다. 검색 결과 페이지의 긴 제목은 복사하지 않습니다. 제목은 이후 직접 수정할 수 있고 링크 제거 시에도 유지됩니다. 검색 결과는 관련 페이지 후보이며 곡 일치나 가사 수록을 보증하지 않으므로 미리보기로 확인합니다. 가사 본문은 수집하지 않습니다.
- SerpApi의 Google 검색 API를 사용합니다 (Google 공식 API가 아닌 별도 업체). https://serpapi.com 에 가입한 뒤 대시보드의 API Key를 확인합니다. API 문서: https://serpapi.com/search-api
- 발급 키를 Vercel의 서버 전용 `SERPAPI_API_KEY`로 설정합니다. Production에 필요하며 Preview에서도 검색 테스트를 하려면 Preview에도 설정합니다. `NEXT_PUBLIC_` 접두사를 붙이지 않습니다. 설정 후 재배포합니다. 기존 Brave/Naver 키는 더 이상 사용하지 않습니다.
- 검색 버튼 1회당 Google 엔진을 한국어/한국 지역으로 1회 조회합니다. 일반 검색 결과를 중복 제거 후 최대 6개 표시합니다. 제목은 텍스트로만 렌더링하고 가사/검색 메타데이터는 반환하지 않습니다. 제공처는 키를 URL 파라미터로 요구하므로 요청 URL을 로그에 남기지 않습니다. 실제 한국 찬양 검색 품질은 발급 키로 검증해야 합니다.
- `db/041_prayer_meetings.sql` 다음에 `db/042_prayer_source_links.sql`을 실행합니다. 기존 순서는 유지하고 선택적 `sourceUrl`을 허용합니다. 활성 멤버만 검색하며 DB에서 멤버당 분당 20회로 제한합니다. 제공처 계정에서도 사용량 한도를 설정하세요.
- `db/043_public_important_links.sql` 적용 후 `db/044_prayer_registered_members.sql`을 반드시 실행합니다. 기도회 과거 조회/저장/찬양 검색은 등록된 `active`, `care` 계정만 허용하며 가입 요청 대기(`new`), 비활성, 미연결 계정은 최신 기도회 읽기만 가능합니다. 앱 배포만으로는 직접 RPC 호출을 차단할 수 없으므로 운영 DB migration도 필요합니다.
- 이어서 `db/045_onboarding_access_boundary.sql`을 실행합니다. 승인 대기 계정은 최신 기도회/공개 링크 읽기 및 자기 교적 연결 요청만 가능합니다. 교적 검색 대신 이름/소속 메모로 관리자에게 요청하며 전체 roster를 전송하지 않습니다. 내부 테이블과 통계 RPC, 자기 상태 변경은 DB에서도 차단합니다. 기존 역할별 권한은 등록 후 그대로 유지됩니다.
- API 키 미설정 시 안내 메시지를 표시하며 기존 순서 편집은 가능합니다. 공개 방문자는 첨부된 링크만 볼 수 있고 검색 API는 호출할 수 없습니다.

### 기본 기능

- `/prayer`는 로그인 없이 최신 **기도회 날짜**의 순서 하나만 공개합니다. 익명 사용자는 이벤트 ID를 알아도 과거 목록이나 상세를 조회할 수 없습니다.
- 등록된 활성 멤버는 모든 역할에서 기도회 생성/수정과 지난 목록 조회가 가능합니다. 계정 연결 전 사용자와 비활성 멤버는 공개 읽기만 가능합니다.
- 날짜당 한 이벤트만 저장하며, 항목/내용 행 추가·삭제·드래그 정렬을 지원합니다. 이동 손잡이는 터치와 키보드로도 조작 가능합니다. 항목은 기도/찬양/묵상·나눔/직접 입력에서 선택하며 기존 자유 입력은 보존됩니다. 지난 목록은 생성 최신순으로 20개씩 표시합니다.
- 저장 즉시 최신 날짜의 순서가 공개되므로 개인정보나 민감한 기도 제목을 입력하지 않습니다. 미래 날짜를 저장하면 그 날짜가 최신 공개 기도회가 됩니다.
- 동시 수정은 버전 검사로 덮어쓰기를 방지하고, 생성/수정을 감사 로그에 기록합니다.
- 기존 migration 적용 후 Supabase SQL Editor에서 `db/041_prayer_meetings.sql`을 실행하고 배포합니다. 신규 환경은 `db/schema.sql`을 사용합니다. 추가 환경 변수는 없습니다.
- 공개 조회는 인자가 없는 `get_latest_prayer_meeting` RPC만 사용합니다. 테이블의 익명 접근과 직접 쓰기는 허용하지 않으며, 저장은 `save_prayer_meeting` RPC로만 수행합니다.
- SQL 권한 회귀 테스트: **빈 임시 PostgreSQL DB에서만** `psql -v ON_ERROR_STOP=1 -f test/sql/prayer-meetings.sql`을 실행합니다. 테스트는 fixture와 migration을 트랜잭션으로 검증한 뒤 롤백합니다. 운영 DB에서 실행하지 않습니다.

### 순 멤버 일괄 배정

- Supabase SQL Editor에서 `db/040_bulk_group_assignment.sql`을 실행한 뒤 배포합니다.
- 관리자/최고관리자는 순 상세의 **멤버 일괄 배정**에서 순장 포함 멤버를 선택해 다른 순 또는 미배정으로 옮길 수 있습니다.
- 멤버 이동과 원본 순장 지정 해제는 하나의 DB 트랜잭션입니다. 대상 순의 순장, 개인 역할, 출석 기록은 유지됩니다. 원본 순은 자동 삭제하지 않습니다.
- 이동 직전 명단이 바뀌었거나 일부 멤버의 수정 권한이 없으면 전체 이동을 취소합니다.

Newavely는 교회 공동체 운영을 위한 웹앱입니다. 현재 목표는 순/멤버 관리, 출석 체크, 멤버별 정보 관리, 역할 기반 권한 관리, Google 소셜 로그인을 안정적으로 제공하는 것입니다.

## 기술 스택

- Next.js App Router
- React
- TypeScript
- Supabase Auth, Postgres, Row Level Security
- Vercel Git Integration 기반 Preview/Production 배포

## 프로젝트 구조

```txt
src/
  app/
    page.tsx              대시보드 overview
    members/page.tsx      멤버 목록, 상세, 멤버 추가
    members/[id]/page.tsx 멤버 상세, 커스텀 필드 값 관리
    groups/page.tsx       순 현황
    attendance/page.tsx   출석 체크
    new-family/page.tsx   새가족 Google Form 신청 roster
    permissions/page.tsx  역할/권한 매트릭스
    auth/callback/        Supabase OAuth callback route
    actions.ts            멤버 추가, 출석 체크 등 server actions
  components/
    dashboard.tsx         페이지별 주요 UI 섹션
    app-page-gate.tsx     공통 setup/auth/error 처리
  lib/
    app-page-data.ts      로그인된 사용자의 공통 앱 데이터 로더
    new-family-sync.ts    새가족 Google Sheet 읽기와 upsert 동기화
    rbac.ts               앱 역할/권한 정의
    role-policy.ts        역할 변경/삭제 가능 여부
    supabase/             Supabase browser/server client와 query
    types.ts              공통 타입
db/
  schema.sql              기본 schema, indexes, RLS functions, policies
  002_app_data_policies.sql 추가 앱 데이터 policies
  003_audit_logs.sql      감사 로그 테이블, 기록 함수, RLS policy
  004_audit_log_retention.sql 감사 로그 보관 정책 comment와 created_at index
  005_attendance_excuse_period.sql 출석 사유 기간 컬럼과 인덱스
  006_care_followups.sql 돌봄 팔로업 테이블, 인덱스, RLS policy
  007_member_link_requests.sql 첫 로그인 교적 연결 요청 테이블
  008_secure_first_login_onboarding.sql 첫 로그인 보안 정책 강화
  009_cleanup_stale_member_link_requests.sql 오래된 연결 요청 정리
  010_admin_member_delete_policy.sql 관리자 멤버 영구 삭제 정책
  011_member_link_request_admin_policy.sql 연결 요청 관리자 처리 정책
  026_public_dashboard_data.sql 모든 역할에서 동일한 공통 dashboard 통계용 RPC
  027_new_family_applicants.sql 새가족 신청 roster
  032_public_permission_role_counts.sql 권한 페이지 공통 역할별 카운트 RPC
  037_assistant_role.sql 부순장 역할, 출석 권한, RLS policy
test/
  rbac.test.mjs             역할별 권한 정의 테스트
  role-policy.test.mjs      역할 변경/삭제 정책 테스트
  member-visibility.test.mjs 역할별 멤버 visibility 테스트
  supabase-queries.test.mjs Supabase relationship embed와 운영 흐름 회귀 테스트
```

## 로컬 개발

의존성 설치:

```bash
npm ci
```

기존 체크아웃은 `npm ci`로 잠금 파일을 그대로 설치합니다. 직접 의존성은 검증된 정확한 버전으로 고정하며 `.npmrc`의 `save-exact=true`를 유지합니다. 새 패키지나 업데이트는 별도 feature branch에서 `npm install package@version --save-exact`로 명시하고, `package.json`과 `package-lock.json`을 함께 검토합니다. `npm audit fix --force`나 잠금 파일 삭제로 일괄 업데이트하지 않습니다. 자세한 검증·업데이트 절차는 [의존성 관리](docs/dependency-management.md)를 참고하세요.

로컬 환경 변수 파일에 아래 값을 추가합니다.

```txt
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-key
```

Google Sheet 동기화와 Vercel Cron을 사용할 때는 아래 서버 환경 변수도 필요합니다.

```txt
GOOGLE_SERVICE_ACCOUNT_EMAIL=google-service-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----...
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
CRON_SECRET=random-long-secret
NEW_FAMILY_SHEET_ID=1T-DD9i7lBoFqK6qHXKSKeEgs-FOsq24c8dWzwLWFGrg
NEW_FAMILY_SHEET_NAME=Form Responses 1
```

`NEW_FAMILY_SHEET_ID`는 기본값이 코드에 들어 있지만 운영에서는 Vercel 환경 변수로 명시하는 것을 권장합니다. `NEW_FAMILY_SHEET_NAME`을 비워두면 스프레드시트의 첫 번째 탭을 읽습니다.

개발 서버 실행:

```bash
npm run dev
```

PR을 열기 전에 최소한 아래 체크를 실행합니다.

```bash
npm test
npm run typecheck
npm run build
```

## 데이터베이스

Supabase SQL Editor에서 아래 순서대로 실행합니다.

1. `db/schema.sql`
2. `db/002_app_data_policies.sql`
3. `db/003_audit_logs.sql`
4. `db/004_audit_log_retention.sql`
5. `db/005_attendance_excuse_period.sql`
6. `db/006_care_followups.sql`
7. `db/007_member_link_requests.sql`
8. `db/008_secure_first_login_onboarding.sql`
9. `db/009_cleanup_stale_member_link_requests.sql`
10. `db/010_admin_member_delete_policy.sql`
11. `db/011_member_link_request_admin_policy.sql`
12. `db/012_owner_role.sql`
13. `db/013_owner_role_policies.sql`
14. `db/014_delete_role_policies.sql`
15. `db/015_attendance_observability.sql`
16. `db/016_clear_attendance_import_notes.sql`
17. `db/017_member_english_names.sql`
18. `db/018_deleted_auth_user_blocks.sql`
19. `db/019_deleted_auth_restore_requests.sql`
20. `db/020_backfill_2026_05_31_attendance_types.sql`
21. `db/021_important_links.sql`
22. `db/022_member_status_messages.sql`
23. `db/023_staff_leader_parity.sql`
24. `db/024_admin_feedback_messages.sql`
25. `db/025_self_service_member_profile.sql`
26. `db/026_public_dashboard_data.sql`
27. `db/027_new_family_applicants.sql`
28. `db/028_new_family_status_flow.sql`
29. `db/029_new_family_expected_group.sql`
30. `db/030_welcome_team_role.sql`
31. `db/031_welcome_team_new_family_policies.sql`
32. `db/032_public_permission_role_counts.sql`
33. `db/033_test_account_stats_exclusion.sql`
34. `db/034_attendance_extra_counts.sql`
35. `db/035_community_leader_attendance_roles.sql`
36. `db/036_public_dashboard_community_leader_role.sql`
37. `db/037_assistant_role.sql`

주요 테이블:

- `groups`: 순과 리더
- `members`: 멤버 프로필, Supabase Auth 연결, 역할, 상태, 순, 커스텀 정보. 한국 이름은 `name`, 영어 이름은 `custom_fields.english_name`에 분리 저장하고 화면에서는 함께 표기합니다. 테스트 계정은 `custom_fields.test_account = true`로 표시합니다.
- `attendance_events`: 출석 이벤트 날짜와 제목
- `attendance_records`: 이벤트별 멤버 출석 상태
- `attendance_extra_counts`: 날짜별 교역자/팀장 이상/방문자/새가족 추가 출석 집계
- `care_followups`: 멤버별 돌봄/연락 팔로업 기록
- `member_link_requests`: 첫 로그인 계정과 기존 교적 멤버 연결 승인 요청
- `member_custom_field_definitions`: 멤버별 커스텀 필드 정의
- `important_links`: 공동체 공식 홈페이지/소셜/신청 링크 등 중요 사이트 모음
- `member_status_messages`: 멤버별 짧은 상태 메시지/오늘의 한마디
- `new_family_applicants`: Google Form으로 들어온 새가족 신청 roster. 기존 멤버 roster와 분리해서 관리하고, 수료/등록 시 `members`로 전환합니다.
- `audit_logs`: 멤버/순/출석 변경에 대한 append-only 감사 로그

공통 통계:

- 일반 멤버/순장/관리자 등 모든 역할에서 대시보드와 권한 페이지의 **통계 숫자**는 같은 기준으로 보여야 합니다.
- raw 개인 정보는 역할별 visibility에 따라 제한할 수 있지만, aggregate count는 역할에 따라 달라지면 안 됩니다.
- 테스트 계정은 roster/관리 화면에는 남기되 모든 공통 통계와 권한 페이지 역할별 숫자에서 제외합니다.
- 출석 페이지와 출석 통계에서는 운영용 `공동체 리더` 순을 제외합니다.
- 권한 페이지의 역할별 숫자는 `SUPABASE_SERVICE_ROLE_KEY`를 사용하는 서버 전용 service-role query로 계산합니다. `db/032_public_permission_role_counts.sql`의 RPC는 fallback입니다.

중요한 관계:

- `members.group_id -> groups.id`
- `groups.leader_member_id -> members.id`
- `attendance_records.member_id -> members.id`
- `attendance_records.checked_by_member_id -> members.id`

일부 테이블은 서로 여러 관계를 가지고 있습니다. 예를 들어 `members`와 `groups`, `members`와 `attendance_records` 사이에는 관계가 2개 이상 존재합니다. 그래서 Supabase query에서 embed를 사용할 때는 관계명을 명시해야 합니다.

예:

```txt
groups!members_group_id_fkey(name)
attendance_records!attendance_records_member_id_fkey(status)
```

이 문제가 다시 생기지 않도록 `test/supabase-queries.test.mjs`에 회귀 테스트가 있습니다. Supabase select query를 수정할 때는 이 테스트도 같이 확인해주세요.

### 2026 출석 CSV import

연간 출석부 CSV를 Supabase 출석 DB로 넣을 때는 `private/import_2026_attendance_history.sql` 또는 `private/attendance_import_2026_chunks/`를 사용합니다. `private/` 폴더는 `.gitignore`에 포함되어 있으므로 민감한 교적/출석 데이터는 GitHub에 올라가지 않습니다.

import 방식:

- `2026 연간 출석 현황.csv`에서 실제 집계가 있는 주차만 import합니다. 현재 생성된 스크립트는 `2026-05-24`까지 포함합니다.
- 각 날짜마다 `주일 예배`, `순모임` 두 개의 `attendance_events`를 만듭니다.
- 각 멤버의 TRUE/FALSE는 `attendance_records.status`의 `present`/`absent`로 변환합니다.
- 멤버는 이름 기준으로 기존 `members`와 연결합니다. 괄호 안 영어 이름과 공백은 비교에서 제외합니다.
- CSV에는 있지만 앱 교적에 없는 이름은 마지막 검증 쿼리에서 따로 보여줍니다.

출석 관찰용 DB view:

- `attendance_event_group_summary`: 날짜/이벤트/순별 출석률
- `attendance_monthly_summary`: 월별 이벤트 출석률
- `attendance_member_yearly_summary`: 멤버별 연간 예배/순모임 출석률

운영 DB에 적용할 때는 먼저 `db/015_attendance_observability.sql`을 실행합니다.

그 다음 둘 중 하나를 선택합니다.

- 터미널 자동 실행: Supabase DB connection string을 `DATABASE_URL`에 넣고 `npm run import:attendance:2026`을 실행합니다.
- SQL Editor 수동 실행: `private/attendance_import_2026_chunks/` 안의 SQL 파일을 숫자 순서대로 실행합니다.

자동 실행 전에 순서만 확인하려면 `npm run import:attendance:2026 -- --dry-run`을 실행합니다.

CSV import 후 출석 사유에 `Imported from 2026 annual attendance CSV`가 남아 있으면 `db/016_clear_attendance_import_notes.sql`을 한 번 실행합니다.

## 인증과 권한

로그인은 Supabase Auth의 Google OAuth를 사용합니다. 선택적으로 [Google Identity Services 팝업 로그인](docs/google-identity-sign-in.md)을 활성화할 수 있습니다. 기존 Web OAuth Client ID를 `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`에 설정한 환경에서만 표시되며, 기존 OAuth 및 교적 승인 흐름도 계속 지원합니다.

인앱 브라우저 호환성을 검증할 때는 격리 Preview 브랜치에만 `NEXT_PUBLIC_GOOGLE_FEDCM_BUTTON=false`를 설정할 수 있습니다. 기본값은 FedCM 사용입니다.

앱 역할은 `src/lib/rbac.ts`에 정의되어 있습니다.

- `owner`: 최고 관리자. 관리자 지정/회수, 영구 삭제 같은 최상위 작업 권한
- `admin`: 운영 관리자. 멤버/순/출석/권한/감사 관리 권한
- `leader`: 멤버/출석 관리 권한
- `staff`: 순장. 본인이 리드하는 순 멤버의 상세 정보 수정과 출석 체크 가능. 다른 순은 제한된 정보만 열람
- `assistant`: 부순장. 본인 순 출석 체크와 출석 사유 입력만 가능. 멤버 정보 수정, 출석 이벤트 생성, 권한 관리는 불가
- `welcome`: 웰컴팀. 일반 멤버 기본 접근 + 새가족 페이지 read/write + 출석 페이지 총 출석 입력 권한. 멤버 출석 체크는 할 수 없습니다.
- `member`: 기본 접근 권한

부순장 운영 규칙:

- 순장 이상(`owner`, `admin`, `leader`, `staff`)만 일반 멤버를 부순장으로 지정하거나 부순장을 일반 멤버로 되돌릴 수 있습니다.
- 순장(`staff`)은 본인이 리드하는 순 안에서만 부순장을 지정할 수 있습니다.
- 부순장은 출석 페이지에서 본인 순 멤버의 주일 예배/순모임 출석 상태와 사유만 변경할 수 있습니다.
- 부순장은 멤버 정보, 순 정보, 권한, 새가족, 링크, 출석 이벤트 생성/삭제를 변경할 수 없습니다.

권한은 두 레이어에서 적용됩니다.

- Supabase Row Level Security policies
- Next.js server actions 내부의 app-level permission check

멤버 추가, 출석 체크 같은 데이터 변경은 `src/app/actions.ts`에서 처리합니다.

권한 관련 테스트:

- `test/rbac.test.mjs`: 역할별 permission 정의와 `hasPermission` 판정
- `test/role-policy.test.mjs`: 역할 변경/삭제 정책
- `test/member-visibility.test.mjs`: 역할별 멤버 visibility와 공통 roster 기준
- `test/supabase-queries.test.mjs`: RLS/RPC/query 구조 회귀 테스트

권한이나 visibility를 바꾸면 위 테스트를 함께 업데이트하고 `npm test`, `npm run typecheck`, `npm run build`를 확인합니다.

## 새가족 Google Sheet 동기화

`/new-family`의 동기화는 Google Form 응답 Sheet를 읽어 `new_family_applicants`에 upsert합니다. 기준 키는 `source_key`입니다.

동기화 때 Sheet 값으로 갱신되는 항목:

- 이름
- 이메일
- 전화번호
- 원본 관심/예정 순 값
- Sheet 메모
- `source_data`
- `last_synced_at`, `updated_at`

앱에서 관리자가 바꾸고 동기화해도 유지되는 항목:

- `status`: 새 신청, 연락 완료, 1주차, 2주차, 3주차/수료예정, 수료/등록, 보관
- `expected_group`: 앱에서 지정한 예정 순
- `converted_member_id`
- `converted_at`

주의: 현재 `memo`는 Sheet 메모와 앱 수정 메모가 같은 컬럼입니다. 운영 메모를 Sheet 값과 분리해야 하면 추후 `admin_memo` 같은 별도 컬럼으로 나누는 것이 안전합니다.

## 멤버 상세와 커스텀 필드

멤버 목록에서 `열기`를 누르면 `/members/[id]` 상세 페이지로 이동합니다.

상세 페이지에서 관리하는 정보:

- 기본 정보: 이름, 이메일, 연락처, 순, 역할, 상태, 주소, 세례/등록, 돌봄 메모
- 커스텀 필드 값: `members.custom_fields` JSONB에 저장
- 커스텀 필드 정의: `member_custom_field_definitions`에 저장

커스텀 필드 정의는 최고 관리자 또는 관리자만 추가할 수 있습니다. 필드 타입은 `text`, `number`, `date`, `boolean`을 사용합니다.

민감 정보로 표시된 필드는 `sensitive:read` 권한이 있는 역할만 볼 수 있습니다.

## 돌봄 팔로업

멤버 상세 페이지에서 돌봄 팔로업을 추가하고 상태를 관리합니다.

팔로업 상태:

- `필요`: 아직 연락이나 조치가 필요한 상태
- `연락 완료`: 연락이 완료된 상태
- `기도 요청`: 기도 제목 또는 영적 돌봄이 필요한 상태
- `해결`: 팔로업이 마무리된 상태

출석 페이지의 `미확인 연속 결석` 목록에서 멤버 상세로 이동해 바로 팔로업을 남길 수 있습니다.

## 감사 로그

앱의 주요 변경 작업은 `audit_logs`에 기록됩니다.

기록 대상:

- 멤버 생성/수정/비활성화/다시 활성화
- 순 생성/수정
- 출석 상태 변경

감사 로그는 append-only 방식으로 운영합니다.

- 앱에서 감사 로그 수정/삭제 기능을 만들지 않습니다.
- DB RLS policy도 admin read만 허용합니다.
- 쓰기는 `record_audit_log` security definer function을 통해서만 수행합니다.

승인된 관리자·최고관리자는 `/audit`에서 보관된 전체 기록을 검색할 수 있습니다. 작업자명·대상 멤버명, 작업 분류와 시애틀 기준 기간을 조합합니다. 기간은 오늘, 최근 7일·30일(오늘 포함), 직접 지정(양 끝 날짜 포함), 전체 기간입니다. 같은 이름은 함께 검색되며 삭제된 멤버의 이름은 멤버 변경 당시 기록에 남아 있을 때만 찾을 수 있습니다.

080 이후 앱 배포 전에 `db/081_audit_search.sql`을 적용합니다. 기존 003 감사 테이블과 045 등록 경계가 필요합니다. 검색 함수는 호출자 RLS를 유지하며 최신순으로 15건씩 반환합니다. 검색어는 페이지 URL에 넣지 않습니다. 변경값에서 달라진 필드만 먼저 표시하고 원본을 별도로 펼칠 수 있습니다.

081 이후 앱 배포 전에 `db/082_audit_name_scope.sql`을 적용합니다. 이름 검색 범위는 전체(기본), 작업자(변경한 사람), 대상 멤버(변경된 사람) 중 선택합니다. 이름이 비어 있으면 이름 조건 없이 작업 종류·기간만 적용합니다. 기존 081 호출은 통합 검색으로 유지됩니다.

### 감사 로그 보관 정책

기본 운영 정책은 **최소 3년간 감사 로그를 검색 가능한 상태로 보관**하는 것입니다. 3년이 지난 기록도 별도 검토 전까지 자동 삭제하거나 검색에서 제외하지 않습니다. 백업 보관 정책과는 별개입니다.

현재는 별도 압축/아카이브 기능을 구현하지 않습니다. Supabase/Postgres는 큰 JSONB 값을 내부적으로 압축할 수 있고, 지금 규모에서는 직접 gzip/decompress 계층을 만드는 것보다 조회 가능성과 단순함을 유지하는 편이 더 안전합니다.

용량 최적화 원칙:

- 감사 로그에는 변경 추적에 필요한 최소 데이터만 기록합니다.
- 최근 조회와 향후 정리 작업을 위해 `audit_logs.created_at` index를 유지합니다.
- 오래된 로그는 바로 삭제하기보다 archive/export 정책을 먼저 정한 뒤 처리합니다.

추후 TODO:

- 3년 초과 기록의 보관·파기 방식을 검토한 후 별도 승인
- archive 대상은 `audit_log_archives` 테이블 또는 Supabase Storage JSON export 중 선택
- 민감 정보가 감사 로그에 과도하게 남지 않도록 before/after payload masking 정책 검토

## 배포

Vercel이 GitHub repository와 연결되어 있습니다.

- Pull Request 생성/업데이트: Vercel Preview 배포
- `main`에 merge: Production 배포
- Production domain: `newavely.com`

Vercel에 필요한 환경 변수:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`
- `GOOGLE_SHEET_ID`
- `GOOGLE_SHEET_NAME`
- `NEW_FAMILY_SHEET_ID`
- `NEW_FAMILY_SHEET_NAME`

자세한 배포 설정은 `DEPLOYMENT.md`를 참고합니다.

### 주일 출석 이벤트 자동 생성

Production에서는 Vercel Cron이 매주 일요일 `18:00 UTC`에 `/api/cron/ensure-sunday-attendance`를 호출합니다. 이 작업은 시애틀 기준 가장 최근 주일 날짜에 `주일 예배`와 `순모임` 출석 이벤트가 모두 있는지 확인하고, 없으면 자동으로 만듭니다.

- `CRON_SECRET`: Cron route 보호용 임의의 긴 문자열입니다.
- `SUPABASE_SERVICE_ROLE_KEY`: 서버 자동화가 RLS에 막히지 않고 출석 이벤트를 만들기 위한 Supabase service role key입니다. 브라우저에 노출되면 안 됩니다.
- 누락된 주일을 수동 보정해야 하면 관리자만 Vercel 로그/route 호출 환경에서 `?date=YYYY-MM-DD` 형식으로 특정 날짜를 지정할 수 있습니다.

### Google Sheet 교적부 내보내기

관리자는 `/members`에서 `Google Sheet로 내보내기` 버튼을 눌러 현재 활성 교적부를 Google Spreadsheet에 덮어쓸 수 있습니다.

설정 순서:

1. Google Cloud에서 Google Sheets API를 활성화합니다.
2. Service Account를 만들고 JSON key를 발급합니다.
3. 대상 Google Spreadsheet를 service account 이메일에 `편집자`로 공유합니다.
4. Vercel 환경 변수에 `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_NAME`을 추가합니다.

내보내기 범위:

- 비활성 멤버는 제외합니다.
- 기본 교적 정보와 custom fields를 내보냅니다.
- `google_account_email`, `onboarding_status` 같은 내부 필드는 제외합니다.
- `member_custom_field_definitions.is_sensitive = true`로 표시된 custom field는 제외합니다.

주의: 이 기능은 Google Sheet 내용을 현재 앱 데이터로 덮어씁니다. Sheet에서 직접 수정한 값은 다음 내보내기 때 사라질 수 있으므로 Newavely를 원본 데이터로 봅니다.

## 백업

운영 DB는 GitHub Actions로 주 1회 암호화 백업을 생성합니다.

- Workflow: `.github/workflows/database-backup.yml`
- Schedule: 매주 월요일 11:00 UTC
- Artifact: GPG로 암호화된 `schema.sql` + `full.dump`
- Required GitHub Secrets: `SUPABASE_DB_URL`, `BACKUP_GPG_PASSPHRASE`

설정·수동 실행과 사고 시 백업 선택, 안전한 복호화, 격리된 테스트 복원, 권한 검증, 운영 전환·되돌리기 절차는 [백업·복구 런북](docs/database-backups.md)을 참고합니다. 백업 성공과 실제 복원 검증은 별개이며 운영 DB에 복구 명령을 바로 실행하지 않습니다.

## 협업 개발 규칙

모든 feature/fix 작업은 반드시 feature branch에서 진행하고 PR을 거쳐 `main`에 merge합니다.

추천 branch 이름:

```txt
feature/short-description
fix/short-description
chore/short-description
```

기본 작업 흐름:

```bash
git checkout main
git pull
git checkout -b feature/my-change
```

변경 후:

```bash
npm test
npm run typecheck
npm run build
npm run test:a11y
git add .
git commit -m "Describe the change"
git push -u origin feature/my-change
```

그 다음 GitHub에서 `main`을 base로 PR을 엽니다.

`npm run test:a11y`는 설치된 Chrome과 로컬 개발 서버(127.0.0.1:3477)를 사용합니다. 기존 dev 서버를 종료한 뒤 실행하세요. Validate에서도 같은 명령으로 예시 화면을 다크모드(한국어 390px, 영어 1440px)에서 검사합니다. axe-core WCAG 2.0/2.1 A·AA 자동 위반, 입력 예시 반투명 처리 또는 가로 넘침이 있으면 실패합니다. 자동 판정이 어려운 항목은 별도로 집계하며 수동 검토가 필요합니다.

`main`에 merge하기 전 필수 조건:

- Vercel Preview가 성공해야 합니다.
- 테스트와 typecheck가 통과해야 합니다.
- 최소 1명의 다른 개발자가 PR을 approve해야 합니다.
- `main`에 직접 push하지 않습니다.

## GitHub Repository 설정

`main` branch는 보호되어야 합니다. Repository owner/admin이 GitHub에서 아래 설정을 적용합니다.

1. GitHub repository의 `Settings`로 이동합니다.
2. `Rules` 또는 `Branches` 메뉴를 엽니다.
3. `main`에 대한 ruleset 또는 branch protection rule을 추가합니다.
4. `Require a pull request before merging`을 켭니다.
5. `Required approvals`를 `1`로 설정합니다.
6. `Dismiss stale pull request approvals when new commits are pushed`를 켭니다.
7. `Require status checks to pass before merging`을 켭니다.
8. PR에서 Vercel check가 한 번 나타난 뒤, 해당 Vercel check를 required status check로 선택합니다.
9. `main`에 직접 push할 수 없도록 direct push를 제한합니다.

권한 추천:

- 프로젝트 owner: repository owner/admin 유지
- 일반 협업 개발자: `Write` 권한
- repo 운영까지 맡길 개발자: 필요할 때만 `Maintain`
- `Admin` 권한은 repository 설정과 collaborator 관리까지 가능하므로 꼭 필요한 사람에게만 부여합니다.

현재 운영 원칙은 간단합니다.

```txt
feature branch -> PR -> Vercel Preview 확인 -> 다른 개발자 1명 approve -> main merge -> Production 배포
```
