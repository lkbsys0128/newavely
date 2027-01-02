# Newavely Agent Guide

이 문서는 Newavely 개발용 AI agent가 작업을 시작할 때 반드시 읽어야 하는 프로젝트 컨텍스트입니다. 목적은 매번 같은 배경지식, 권한 모델, 개발 흐름, 안전 기준을 공유한 상태에서 일하게 하는 것입니다.

## 프로젝트 한 줄 요약

Newavely는 Community Church of Seattle · Newave 공동체 운영을 위한 내부 관리 웹앱입니다. 멤버/순/출석/권한/새가족/피드백/링크/감사 로그를 관리하며, Supabase Auth와 Postgres를 사용하고 Vercel에 배포합니다.

## 핵심 원칙

- 기존 멤버 roster와 새가족 신청 roster는 분리해서 관리합니다.
- 권한과 개인정보는 기능보다 우선입니다.
- 관리자 화면에서 보이는 통계/공통 수치는 역할에 따라 달라지면 안 됩니다. 단, raw 개인 정보 노출 범위는 역할별로 제한할 수 있습니다.
- aggregate count를 맞추기 위해 raw 데이터를 넓게 노출하지 않습니다. 필요한 경우 서버 전용 service-role query로 count만 계산합니다.
- 새 로그인 사용자는 자동으로 관리자/리더가 되면 안 됩니다. 기본은 `member`이며, 교적 연결은 관리자 승인 흐름을 거칩니다.
- 삭제/복구/권한 변경/출석 변경/새가족 전환 같은 control-plane 작업은 감사 로그 대상입니다.
- UI는 모바일을 항상 고려합니다. 특히 modal, 메뉴, 출석 체크 화면은 모바일에서 실제 조작 가능해야 합니다.

### 성도 참여 기능에서 지킬 원칙

성도가 부담 없이 참여하고 예배와 순모임에서 서로 가까워지도록 돕습니다. 개인의 인기나 신앙생활을 비교하거나 참여를 압박하는 기능은 만들지 않습니다.

- **소통** — 익명 자유게시판, 공개 댓글·대댓글, 성도 간 개인 메시지(DM), 팔로우·친구 추가 기능을 도입하지 않습니다.
- **인기 비교** — 좋아요 수를 공개하거나 인기 성도·인기 게시물을 선정하지 않습니다.
- **신앙생활과 출석** — 순별 출석 경쟁, 신앙생활 연속 기록 순위, 기도제목별 기도 참여자 수 공개를 도입하지 않습니다.
- **거래** — 개인 간 중고거래 기능을 도입하지 않습니다.

기능을 설계하고 리뷰할 때 이름을 가려도 개인의 선택이나 불참을 유추할 수 있는지, 공개 수치가 사실상 순위로 쓰이는지 확인합니다. 기존의 권한별 출석 통계, 동의한 범위의 기도제목 공유, 담당자에게 보내는 문의는 본래 목적과 공개 범위를 유지합니다.

## 모든 변경의 기본 제약: Vercel Hobby

- 개발 시작 전에 [Hobby 예산 기준](docs/hobby-budget.md)을 적용합니다. 팀 전체 최근 30일 Fluid Active CPU **목표 3시간, 기본 상한 4시간**, 7일 목표 42분입니다. 임시 부스트를 여유로 쓰지 않습니다. 출석·예배·로그인·데이터 정확성·권한·개인정보 보호가 절감보다 우선입니다.
- 설계 때 새 요청이 언제, 누구에게, 얼마나 자주 발생하는지 확인합니다. 특히 전역 폴링, 숨긴 화면, 인증, RSC 미리 읽기, 전체 명단/이력 조회, 재시도, cron과 Preview를 점검합니다. 영향 있는 변경은 격리 환경에서 같은 조건으로 전후를 검증합니다. 운영 부하 테스트나 개인 데이터 공유 캐시는 금지합니다.
- PR과 완료 보고에 **Hobby 영향**을 남깁니다. 영향이 없으면 근거 한 줄, 있으면 요청·CPU 근거, 잔여 위험, 검증/복구 방법을 적습니다. 실측과 추정, 확인 불가를 구분합니다. 급증·한도 위험은 발견 즉시 사용자에게 알립니다.
- 안전한 무료 대안으로 정상 사용량을 감당하기 어렵다면 근거와 비용·대안을 갖춰 **Pro 검토를 권고**합니다. 사용자 승인 없이 요금제·유료 기능·운영 설정을 바꾸거나 기능을 제한하지 않습니다.

## 기술 스택

- Next.js App Router
- React Server Components + Server Actions
- TypeScript
- Supabase Auth, Postgres, Row Level Security
- Vercel Git Integration, Preview/Production deployments
- Google Sheets API for roster export and new-family intake sync

## 자주 보는 파일

- `src/app/actions.ts`: server actions. 데이터 변경, 감사 로그, 권한 체크가 모여 있습니다.
- `src/lib/app-page-data.ts`: 로그인 사용자 기준 공통 데이터 로더. 페이지별로 필요한 데이터만 가져오도록 유지합니다.
- `src/lib/supabase/data.ts`: Supabase read query 모음. ambiguous embed 관계는 반드시 명시합니다.
- `src/lib/rbac.ts`: 역할과 permission 정의.
- `src/lib/role-policy.ts`: 역할 변경/삭제 가능 여부.
- `src/lib/member-visibility.ts`: 역할별 멤버 visibility.
- `src/lib/supabase/service-role.ts`: 서버/cron/service-role client. 절대 client component에서 import하지 않습니다.
- `src/components/dashboard.tsx`: 여러 페이지의 주요 UI 컴포넌트가 모여 있습니다. 크기가 크므로 수정은 좁게 합니다.
- `src/app/globals.css`: 전역 스타일, responsive/dark mode 스타일.
- `db/schema.sql`: 전체 초기 스키마.
- `db/0xx_*.sql`: 운영 DB에 순차 적용하는 migration.
- `test/*.test.mjs`: 권한, visibility, Supabase query, UI 구조 회귀 테스트.

## 주요 라우트

- 성도 경험은 [docs/member-experience.md](docs/member-experience.md) 및 075 참조. `/space`, `/community`, 주보 개인노트는 앱·DB 별도 활성화가 필요합니다. 개인 본문은 공개 주보·기도회·SSR·로그·브라우저 영속 저장에 넣지 않습니다. 순장 행정 출석은 기도제목 읽기 권한이 아닙니다. `test/member-experience.test.mjs`와 `test/member-space-api.test.mjs`로 변경을 검증합니다.

- `/sermons`: 등록된 owner/admin 또는 개별 sermons 권한으로 설교 작성. `068_sermon_materials.sql`의 비공개 원본·버전 이력과 감사 RPC를 사용합니다. 설교 원고와 순장 나눔자료 확인·제출(각각 PDF 또는 텍스트 붙여넣기)은 열린 주일에만 기존 110 동기화 RPC로 설교·본문·한영 나눔을 초안에 반영합니다. 수동 수정 충돌 시 중단하고, 공개본 변경이나 일반 주보 권한 부여는 금지합니다. 영문 설교는 `agent/newavely-english-sermon/SKILL.md`, 나눔은 `agent/newavely-group-sharing/SKILL.md`만 사용합니다. 주보 광고 문구는 `agent/newavely-bulletin-announcements/SKILL.md`만 사용합니다. 전체 주보 편집 지침과 사회자 대본 스킬은 광고 문구 생성에 넣지 않습니다. `BULLETIN_AI_ENABLED`는 Preview 연결 검증 전 활성화하지 않습니다. 자세한 흐름은 `docs/sermon-bulletin-workflow.md`를 따릅니다.

- 웹형 주보는 `065_web_bulletins.sql`의 `content` 공개 스냅샷과 `draft_content` 관리자 초안을 분리합니다. `save_web_bulletin`만 저장하며 게시 전 초안은 공개 RPC에 포함하지 않습니다. 숨긴 영역은 공개 응답에서도 제거합니다. `bulletin-assets`는 비공개이며 `/api/bulletin-image`는 사용자 RLS로 최신 공개 이미지 또는 관리자 접근만 허용합니다. 기존 이미지형 주보는 계속 지원합니다.
- 주보 QR은 `/bulletin`을 유지합니다. 기본 설정의 비로그인 GET/HEAD만 비공유 리다이렉트로 별도 ISR 주소 `/bulletin/public`을 사용합니다. 이 주소에는 세션, 초안, 서명 이미지 URL을 넣지 않습니다. 로그인·설정·편집 URL과 이미지형 대체 화면은 동적입니다. 공개본을 변경하는 서버 액션은 `revalidatePublicBulletin()`으로 데이터 태그와 HTML 경로를 함께 무효화하며 초안 저장만으로는 공개본을 바꾸지 않습니다.

- 주보 이력은 `051_bulletin_history.sql`로 날짜별 저장합니다. 관리자만 `get_bulletin_history()`를 호출하며 익명/비관리자는 날짜 파라미터를 무시하고 최신 한 건만 조회합니다. 저장은 날짜별 버전 검사이며, 이력에 연결된 Storage 파일도 삭제 정책에서 보호합니다. 기존 교체본 파일의 날짜를 추정해 복구하지 않습니다.

- `/bulletin`: 공개 최신 주보 이미지. 등록된 owner/admin만 업로드·교체합니다. `050_public_bulletin.sql`의 비공개 Storage 버킷, 현재 이미지만 공개 조회하는 정책과 버전 검사·감사 로그 RPC를 사용합니다. JPEG/PNG 3MB 제한, 실제 파일 시그니처 검사, 익명·가입 대기 쓰기 금지를 유지합니다. 이미지 바이너리는 DB dump 백업에 포함되지 않습니다.

- `/prayer`: 오늘의 기도회. 메뉴 상단 바로가기에서 주보와 캘린더 사이에 배치합니다. 익명은 최신 날짜 하나만 공개 읽기, 활성 등록 멤버는 모든 역할에서 생성/수정/과거 조회.
- `/`: 등록 멤버 공통 읽기 전용 홈. 최신 공개 주보·공지, 가까운 일정, 한마디, 이번 달 생일을 보여줍니다.
- `/operations/overview`: 기존 운영 대시보드. 멤버·출석 통계와 순·사역팀 명단, 운영자 출석 바로가기를 유지합니다.
- `/profile`: 내 프로필
- `/members`: 멤버 관리
- `/members/[id]`: 멤버 상세
- `/new-family`: 새가족 신청 roster
- `/groups`: 순 관리
- `/attendance`: 출석 체크/통계
- `/links`: 공개 중요 링크. 익명은 읽기 전용이며 `get_public_important_links()` RPC로 표시 필드만 조회합니다. 멤버 roster/작성자 정보는 보내지 않습니다. 추가/삭제는 기존 로그인 권한 및 감사 로그를 유지합니다 (`db/043_public_important_links.sql`).
- `/feedback`: 관리자 피드백 창구
- `/permissions`: 권한/계정 연결 요청/복구
- `/audit`: 감사 로그

## 역할 모델

- 역할 체험은 `docs/role-lab.md`의 비운영 Preview 전용입니다. 운영 역할을 임시 수정하거나 client role만 덮어쓰지 않습니다. 실제 테스트 계정 세션으로 기존 액션/RLS를 검증하며, 원래 최고관리자 확인·서명된 controller·fixture allowlist·감사 기록을 유지합니다. 외부 연동은 기본 차단합니다. 테스트 프로젝트의 owner 승격과 운영 launch URL 설정은 별도 승인을 받습니다.

역할은 `src/lib/rbac.ts`의 `roles`가 기준입니다.

- `owner`: 최고 관리자. owner 관련 변경과 최상위 관리 권한.
- `admin`: 운영 관리자. 대부분의 운영/권한/감사 관리.
- `leader`: 리더. 멤버/출석/순 운영 권한.
- `staff`: 순장. 본인이 리드하는 순 멤버의 상세 정보 수정과 출석 체크가 가능하며, 다른 순 raw 정보는 제한합니다.
- `assistant`: 부순장. 본인 순 출석 체크와 사유 입력이 가능합니다. 회차 생성은 별도 출석 관리 권한이 필요합니다. 같은 날짜의 예배·순모임 회차가 모두 본인 생성이고 본인 순 밖의 기록과 연결된 모임이 없을 때만 삭제할 수 있습니다. 멤버 정보 수정·권한 변경·일반 삭제 권한은 없습니다.
- `welcome`: 웰컴팀. 일반 멤버 기본 접근 + 새가족 read/write + 출석 페이지의 총 출석 보정 입력 권한. 멤버 출석 체크/멤버/권한 관리는 할 수 없습니다.
- `member`: 일반 멤버. 본인 프로필, 본인 출석 history/stat, 기본 dashboard 정보 중심.

중요한 기대값:

- 새 Google 로그인은 항상 `member`로 시작합니다.
- `owner` 변경은 `owner`만 할 수 있어야 합니다.
- `leader`는 전체 운영 권한을 가지며, `staff`는 본인이 리드하는 순으로 변경 범위가 제한됩니다.
- 순장 이상(`owner`, `admin`, `leader`, `staff`)은 `member`를 `assistant`로 지정하거나 `assistant`를 `member`로 되돌릴 수 있습니다. 단, `staff`는 본인 순 멤버만 가능합니다.
- `assistant`는 `attendance:read/write`를 가지지만 앱 액션에서 본인 순 멤버 출석으로 제한해야 합니다. `assistant`에게 `members:write`, `roles:manage`, `new-family:*`를 주면 안 됩니다.
- `welcome`은 새가족 페이지를 읽고 수정할 수 있고 `attendance:extras:write`로 총 출석 보정값을 입력할 수 있지만 `members:write`, `attendance:write`, `roles:manage`는 없어야 합니다.
- 멤버 삭제는 최소 leader/staff 이상이며, 자기보다 낮은 권한의 멤버만 삭제 가능해야 합니다.

## 공통 통계와 권한 페이지 숫자

대시보드/권한 페이지의 통계 숫자는 모든 역할에서 같은 값을 보여야 합니다.

- 멤버가 보는 dashboard metric, 권한 페이지 role count 등이 관리자와 다르면 버그로 봅니다.
- raw 멤버 상세 목록은 역할별 visibility를 유지합니다.
- 테스트 계정은 `members.custom_fields.test_account = true`로 저장하며, roster에는 보여도 모든 공통 통계와 role count에서는 제외합니다. 새 멤버 추가/교적 연결 승인에서 관리자 이상만 설정할 수 있습니다.
- 출석 페이지와 출석 통계에서는 운영용 `공동체 리더` 순을 보여주지 않습니다. 관련 기준은 `src/lib/group-filters.ts`의 `getAttendanceVisibleGroups`를 사용합니다.
- 권한 페이지 역할별 카운트는 `SUPABASE_SERVICE_ROLE_KEY`를 쓰는 서버 전용 service-role query가 우선입니다.
- `db/032_public_permission_role_counts.sql`의 RPC는 fallback입니다. RLS 때문에 viewer-scoped count가 나오지 않도록 주의합니다.
- 관련 코드는 `src/lib/member-filters.ts`의 `isStatsExcludedMember`, `src/lib/app-page-data.ts`의 `buildGlobalAppStats`와 permission role count 흐름입니다.
- 관련 테스트는 `test/supabase-queries.test.mjs`, `test/member-visibility.test.mjs`, `test/rbac.test.mjs`, `test/role-policy.test.mjs`입니다.

## Supabase query 주의사항

`members`와 `groups`, `members`와 `attendance_records` 사이에는 관계가 2개 이상 있습니다. embed query는 반드시 관계명을 명시합니다.

예:

```txt
groups!members_group_id_fkey(name)
attendance_records!attendance_records_member_id_fkey(status)
care_followups!care_followups_member_id_fkey(...)
```

`PGRST201` ambiguous relationship 에러가 다시 생기지 않게 `test/supabase-queries.test.mjs`를 유지합니다.

## 새가족 기능 컨텍스트

- 시트 필드는 고정 열 번호로 추정하지 않습니다. `new-family-fields.ts`에서 실제 한/영 헤더를 해석하고 생년월일/방문일/성별 값을 검증합니다. 원본 헤더 값은 보존하며, 기존 잘못된 canonical 값은 건너뛰고 유효한 원본 값을 읽습니다. 상세보기/통계/멤버 전환은 같은 해석 함수를 사용하고 만 나이는 생년월일 기준으로 계산합니다.

새가족 신청은 Google Form 응답 Sheet에서 들어오며 기존 `members` roster와 분리합니다.

- DB table: `new_family_applicants`
- Migration: `db/027_new_family_applicants.sql`
- Page: `/new-family`
- Sync helper: `src/lib/new-family-sync.ts`
- Cron route: `/api/cron/sync-new-family`
- 기본 Sheet ID: `1T-DD9i7lBoFqK6qHXKSKeEgs-FOsq24c8dWzwLWFGrg`

새가족이 수료/등록되면 관리자가 “멤버로 등록” 액션을 통해 `members`에 추가합니다. 원본 Google Form 응답은 `source_data` JSONB에 보존합니다.

동기화 overwrite 기준:

- `source_key` 기준으로 upsert합니다.
- Sheet에서 다시 갱신되는 값: 이름, 이메일, 전화번호, 원본 관심/예정 순, Sheet 메모, `source_data`, sync timestamp.
- 앱에서 관리자가 바꾸고 유지되어야 하는 값: `status`, `expected_group`, `converted_member_id`, `converted_at`.
- 현재 `memo`는 Sheet 메모와 앱 메모가 같은 컬럼입니다. 운영 메모 분리가 필요하면 `admin_memo` 같은 새 컬럼을 추가하는 방향이 안전합니다.

필요 env:

```txt
GOOGLE_SERVICE_ACCOUNT_EMAIL
GOOGLE_PRIVATE_KEY
SUPABASE_SERVICE_ROLE_KEY
CRON_SECRET
NEW_FAMILY_SHEET_ID
NEW_FAMILY_SHEET_NAME
```

`SUPABASE_SERVICE_ROLE_KEY`는 서버/cron에서만 사용합니다. 클라이언트 코드에 노출하면 안 됩니다.

## Google Sheets 연동

- 멤버 roster export는 `replaceGoogleSheetValues`를 사용합니다.
- 새가족 import는 `readGoogleSheetValues`와 `syncNewFamilyApplicantsFromSheet`를 사용합니다.
- Google Sheet는 service account 이메일에 공유되어 있어야 합니다.
- private key env 값은 줄바꿈 처리에 주의합니다. 앱은 `\\n`을 실제 newline으로 변환합니다.

## Vercel Cron

Cron은 `vercel.json`의 `crons` 배열에 정의합니다.

중요:

- cron route는 반드시 `Authorization: Bearer ${CRON_SECRET}`를 확인해야 합니다.
- cron은 production deployment에서만 실행됩니다.
- Hobby plan은 cron 개수/주기에 제한이 있으니 새 cron을 추가하기 전 기존 cron 개수를 확인합니다.

## 개발 워크플로우

반드시 feature branch에서 작업합니다.

```bash
git checkout main
git pull
git checkout -b feature/short-description
```

작업 중에는 아래 검증 기준에 따라 확인합니다. 커밋 전에는 `git status --short`와 `git diff --check`로 범위와 공백을 확인하고, 스테이징했다면 `git diff --cached --check`도 실행합니다. 게시할 때는 관련 파일만 선택합니다.

```bash
git add ...
git commit -m "Short imperative message"
git push -u origin feature/short-description
gh pr create
```

`main`에 직접 커밋하지 않습니다. Production 반영은 PR merge 후 Vercel Git integration을 통해 합니다.

### 로컬 검증과 Vercel 배포

- 문서나 테스트만 바꾸고 웹 프리뷰가 필요 없는 새 브랜치는 `no-preview-설명` 형식으로 만듭니다. 예를 들어 `no-preview-guide`는 GitHub 검사를 그대로 실행하고 Vercel 브랜치 배포를 생략합니다. 화면·권한·DB·외부 연동 변경과 프리뷰 요청은 기존 브랜치 규칙을 사용합니다.
- UI는 `npm run dev`로 먼저 확인합니다. 모바일과 데스크톱에서 레이아웃, 글자 크기, 간격, 조작을 점검하고 변경이 모이면 검토용 Vercel Preview를 올립니다. 실제 로그인, 권한, 외부 연동처럼 배포 환경이 필요한 검증은 격리 Preview에서 진행합니다.
- 같은 화면의 관련 수정은 한 PR에 묶습니다. 간격, 정렬, 문구처럼 함께 검토할 수 있는 변경을 모으고, 인증·권한·DB 변경에는 기존의 별도 검증 절차를 적용합니다.
- Vercel Hobby 배포가 몰리면 최근 24시간의 운영, 일반 Preview, Role Lab 배포를 함께 확인합니다. 한도에 가까우면 긴급하지 않은 Preview를 미뤄 운영 배포 여유를 확보합니다.

## 테스트 기준

- 출석 토글은 `useOptimistic`으로 서버 props 위에 변경을 반영합니다. 멤버별 ref 잠금을 서버 응답뿐 아니라 React transition 완료까지 유지하고, 다른 멤버는 연속 체크할 수 있게 합니다. 실패 시 해당 이벤트만 복구하며 전체 명단을 이전 snapshot으로 되돌리지 않습니다. `모두` 성공 후 중복 `router.refresh()`를 추가하지 않습니다. 서로 다른 브라우저의 동시 수정은 기존 서버의 마지막 저장 우선 정책을 유지합니다.

- 상세 출석 통계는 기본 전체 기간으로 조회하며, 최근 4주/12주 및 시작/종료일 포함 범위 선택을 지원합니다. `attendance-trend.ts`는 날짜별 예배/순모임 중복 출석을 한 명으로 계산하며 이벤트 중복도 제거합니다. 공통 그래프의 `dailyGroupTrend`/`dailyTotals`는 서버의 공통 통계 명단으로 만들고, 역할별 raw 명단으로 덮어쓰지 않습니다. 청년 출석과 총 출석을 함께 표시하며 총 출석은 교역자/팀장 이상 실제 예배 출석 및 방문자/새가족 수기 인원을 포함합니다. 리더와 청년 명단이 겹쳐도 한 명으로 계산하고 테스트/비활성은 제외합니다. 특정 순에는 공동체 추가 인원을 배분하지 않습니다. 이벤트 없음(null)과 출석 0명을 구분합니다.

- 순 일괄 배정은 관리자/최고관리자만 `bulk_assign_group_members` RPC로 수행합니다 (`db/040_bulk_group_assignment.sql`). 멤버 이동과 원본 순장 지정 해제는 원자적으로 처리하며 대상 순장/개인 역할/출석 기록은 변경하지 않습니다.

- 출석 체크의 `모두` 버튼은 같은 날짜의 주일 예배/순모임을 한 번의 upsert로 변경합니다. `toggleBothAttendance`에도 단일 체크와 동일한 멤버별 권한 검사를 유지합니다.
- 출석 명단은 현재 멤버의 순 배정을 사용합니다. `명단 새로고침`은 서버 데이터를 다시 읽으며 기존 출석/사유 기록을 삭제하거나 초기화하지 않습니다.
- 출석 명단/서버 통계는 `member-filters.ts`의 `isAttendanceRosterMember`를 공유합니다. `active`, `care`, 그리고 순에 배정된 `new` 멤버를 포함하며 비활성/테스트/병합 멤버는 제외합니다. 기존 출석 기록 유무로 명단을 제한하면 안 됩니다.

### 변경 범위에 맞춰 검증하기

- 먼저 `node scripts/validation-plan.mjs`로 작업 트리의 권장 검사를 확인합니다. 스테이징한 파일과 추적 전 파일도 포함합니다. `--run`을 붙이면 표시된 검사를 실행하고 성공 로그를 요약합니다. 이미 커밋한 브랜치는 `node scripts/validation-plan.mjs --base "$(git merge-base origin/main HEAD)"`로 누적 변경을 확인합니다.
- 디자인을 반복해서 다듬을 때는 바뀐 화면과 조작부터 확인합니다. 디자인이 정리되면 관련 자동 검사를 한 번 실행합니다. 같은 파일 내용과 환경에서 통과한 검사는 반복하지 않습니다. 실패 시 해당 검사부터 다시 실행합니다.
- 변경 범위가 여러 곳이면 필요한 검사를 합칩니다. 아래 예시는 `scripts/validation-plan.mjs`의 명시적 목록에 해당할 때만 적용합니다. 분류가 실제 변경보다 좁으면 더 넓게 확인합니다.

| 변경 | 기본 검증 |
|---|---|
| 문서 또는 개별 테스트 | 문서 관련 검사 또는 변경된 테스트와 코드 린트 |
| 홈·엽서·주보·광고의 등록된 화면 스타일 | 관련 회귀 테스트, 해당 화면의 모바일·데스크톱 접근성 및 레이아웃 |
| 등록된 표시용 컴포넌트 | 위 화면 검사, 변경 코드 린트와 타입 검사 |
| 등록된 공용 스타일·언어 파일 | 관련 테스트, 전체 화면 접근성, 빌드 및 Chrome 91 호환성 검사. TypeScript 변경 시 린트와 타입 검사도 포함 |
| 로그인·권한·출석·개인정보 처리·저장·API·DB·라우팅·의존성·CI, 파일 삭제·이름 변경, 미등록 경로 또는 범위 불명 | 전체 검사와 위험에 맞는 별도 검증 |

- 전체 검사는 린트, 타입, 전체 단위·통합 테스트, 빌드, 클라이언트 호환성, Chrome 접근성·화면 이동, 모바일 WebKit 복귀 검사를 포함합니다. 개발 중에는 해당 기능부터 검증하고, 최종 통합본은 로컬 또는 같은 내용의 GitHub 검사에서 전체 결과를 확인합니다. 운영 DB에는 테스트 데이터를 쓰지 않습니다.
- GitHub Validate는 PR의 실제 병합 부모, main 푸시의 이전 커밋을 기준으로 선택합니다. PR 병합 기준 및 마이그레이션 검사는 항상 유지합니다. 전체 검사를 강제하려면 GitHub Actions의 Validate에서 Run workflow를 실행합니다.
- 브라우저 검사에서는 `scripts/preview-readiness.mjs`를 활용해 실제 검사할 본문과 조작 가능한 상태를 기다립니다. 클릭 뒤에는 해당 동작의 완료 결과를 확인합니다. 색 대비는 글꼴과 화면 배치가 적용되고 색상 전환이 끝난 뒤 측정합니다. 로딩 지연은 고정 대기나 검사 재시도 없이 화면 상태를 기준으로 처리합니다.
- 출력은 변경 부분과 실패 지점 위주로 확인합니다. 긴 로그는 저장소 밖에 두고 성공 시 결과와 건수만 보고합니다. 오류가 나면 관련 구간부터 읽습니다. 동일 문서·스크린샷을 반복해서 읽지 않고 CI는 완료 대기 또는 상태 전환 위주로 확인합니다.

권한/visibility/통계 관련 변경이면 테스트를 추가하거나 기존 테스트를 업데이트합니다. 특히 모든 역할에서 공통 통계 수치가 달라지지 않는지 확인합니다.

## UI/UX 기준

- 프로필 아바타는 `069_member_avatars.sql`의 `save_my_member_avatar` RPC와 기독교 테마 preset 20종/기본 실루엣을 사용합니다. 사진 업로드·Storage 버킷·사진 API는 추가하지 않습니다. active/care 등록 멤버끼리 아바타·이름·순만 공유하며 연락처·출석·메모 제한은 유지합니다. 본인만 RPC로 변경하며 일반 custom-fields 저장/교적 병합은 아바타를 덮어쓰지 않습니다. preset allowlist, 충돌 확인, 감사 로그, 익명·가입 대기·비활성·삭제 계정 차단을 유지합니다.
- 캘린더의 주보 일정은 `community-calendar.ts`에서 최신 `get_public_bulletin()` 공개 스냅샷만 합칩니다. 초안/숨김 섹션/과거 주보 조회를 추가하지 않습니다. 날짜·제목·시간 중복 제거는 표시 단계에서만 수행하고 기존 수동 일정은 삭제하지 않습니다.

### 공식 디자인: Quiet Wave

모든 UI 변경은 작업 시작 전 루트 [DESIGN.md](DESIGN.md)를 읽고 해당 화면과 컴포넌트 기준을 적용합니다. 문구·CSS만 수정하는 경우도 포함합니다. PR 전에 [완료 기준](DESIGN.md#15-definition-of-done)을 다시 확인하고 검증한 화면 크기와 미검증 항목을 남깁니다.

Wave Line, 실제 공개 주보 날짜 기반 Weekly Edition, 작은 고정 Seasonal Pixel Landscape를 공식 시그니처로 유지합니다. 공통 토큰은 `globals.css`, 화면 표현은 `quiet-wave.css`, 계절 아트는 `christmas-theme.css`가 담당합니다. 계절 테마에서 UI 팔레트를 덮어쓰거나 별도 테마 시스템을 추가하지 않습니다.

- 콘텐츠, 타이포그래피, 여백, 얇은 구분선을 기본으로 합니다. 페이지 섹션을 카드로 감싸거나 카드 안에 카드를 만들지 않습니다.
- 픽셀 아트 에셋·시즌 판단·사용자 설정은 보존합니다. 풍경 높이는 모바일 48px, 태블릿 64px, 데스크톱 80px 이하이며 하단 여백을 동기화합니다. 짧은 가로 화면은 32px, 입력 포커스·편집·대화상자는 장식보다 우선합니다.
- 날짜는 실제 공개 스냅샷만 사용합니다. 공개 데이터가 없거나 실패하면 빈 상태를 보여주고 초안·과거 주보·교적 데이터로 대체하지 않습니다.
- 한/영, 라이트/다크, 계절 on/off, 모바일·키보드·reduced-motion 검증을 포함합니다. 새 폰트·애니메이션 의존성·데이터 노출 범위는 디자인을 이유로 늘리지 않습니다.

- 새 기능과 수정하는 UI의 문구는 한국어/영어를 함께 제공합니다. `src/lib/i18n.ts`의 동일한 message key에 두 언어를 정의하고 client에서는 `useLanguage().t`, server에서는 `translate(locale, key)`를 사용합니다. `LanguageProvider`의 KOR/ENG 선택은 쿠키로 유지합니다. 새로운 네비게이션 경로는 `navMessageKeys`에도 등록합니다. 사용자 작성 내용, 이름, 찬양 제목을 자동 번역하지 않습니다. 버튼, 접근성 레이블, 로딩/빈 상태/오류 문구를 포함하고 한국어/영어 모바일 레이아웃을 모두 검사합니다. 문서 기본 `lang`은 사용자가 선택한 UI 언어와 동기화합니다(P5). 원문이 한국어인 말씀·광고·대본 등에는 실제 언어를 별도로 표시하고, 번역된 영역은 해당 언어를 지정합니다. 사용자가 작성한 문구를 자동 번역하지 않습니다.

- 디자인 색상은 `DESIGN.md`의 Quiet Wave를 구현한 `globals.css` 라이트/다크 토큰을 사용합니다. 바닐라/제이드/라벤더/가넷 실험 팔레트를 다시 적용하지 않습니다. `autumn-theme.css`의 선택/hover 토큰은 `--accent`, `--soft` 계열을 상속합니다.
- 폰트 굵기는 `--font-weight-ui`(650), 색상은 기존 공통 토큰을 사용합니다. 새 화면에 800~950 굵기나 색상 하드코딩을 추가하지 않습니다. 완료/경고/미출석 같은 의미 있는 상태 색상은 유지합니다. 뉴웨이브 로고는 파란 원본 `/newave-icon.png`를 보존하고 `.newave-logo`를 사용합니다. 다크 모드에서는 계절과 관계없이 로고, 선택된 메뉴·탭과 주요 날짜·순서 표시에 `--highlight-ink`를 사용합니다.
- Newavely는 내부 운영 도구입니다. 예쁘지만 과장된 랜딩 페이지가 아니라 빠르고 명확한 업무 화면이어야 합니다.
- 모바일에서 메뉴는 접히고, 페이지 선택 후 닫혀야 합니다.
- modal은 모바일에서 내부 스크롤이 가능해야 합니다.
- 버튼은 hover/active feedback이 있어야 합니다.
- 출석 체크는 모바일에서 한 화면에 최대한 많이 보이고, 바로 조작 가능해야 합니다.
- 다크모드는 읽기 쉬운 contrast가 우선입니다.
- 삭제/복구 같은 위험 액션은 확인 UI와 audit log를 유지합니다.

## UI 정렬/폼 품질 기준

- 편집 화면은 `src/app/editor-design.css`의 공통 문서형 스타일을 사용합니다. 큰 박스형 섹션 버튼 대신 `EditorSectionNav`, 상세창 닫기는 `EditorCloseButton`을 재사용합니다. 긴 편집기는 `editor-workspace` / `editor-toolbar` / `editor-save-bar`를 사용하고 활성 편집 영역에는 `data-editor-active="true"`를 지정해 계절 장식이 폼을 가리지 않게 합니다. 권한 승인·출석 토글·삭제 확인의 기존 동작과 의미 색상은 그대로 유지합니다.

- 메뉴/탭/필터 선택은 `--interaction-selected/ink/border`, hover는 `--interaction-hover`, 주요 버튼은 `--interaction-solid/solid-ink` 토큰을 공통 사용합니다. 선택 상태에는 `aria-current` 또는 `aria-pressed`를 노출하고, 출석/완료/경고의 의미 색상과 혼동하지 않습니다.
새 기능이나 새 UI를 만들 때 아래 기준을 반드시 먼저 확인합니다. 사용자가 반복해서 정렬 문제를 지적하지 않도록, 구현 단계에서 기본 품질로 처리합니다.

- label과 input/select/textarea가 inline으로 붙어 보이면 안 됩니다. 폼 필드는 기본적으로 label 텍스트 위, control 아래의 grid 레이아웃을 사용합니다.
- 새 폼을 만들면 기존 공통 폼 클래스(`member-form`, `management-form`, `reason-form` 등)를 우선 재사용합니다. 새 전용 폼 클래스를 만들 경우 `src/app/globals.css`의 공통 label/control/focus/dark-mode selector에도 반드시 포함합니다.
- input/select/textarea는 같은 화면 안에서 높이, padding, border, radius, focus ring이 일관되어야 합니다.
- 버튼은 필드와 붙어 있으면 안 됩니다. 최소한의 gap을 두고, primary/secondary/danger 스타일을 기존 패턴과 맞춥니다.
- UI를 만들거나 수정할 때 [DESIGN.md의 텍스트 안쪽 여백](DESIGN.md#텍스트-안쪽-여백)을 적용합니다. 읽기 전용 송폼 라벨은 **좌우 7px, 상하 4px**, 구분선 양쪽은 각각 5px입니다. 진행 기호 `›`는 앞 파트와 함께 줄바꿈하고 마지막에는 생략합니다. 촘촘한 목록의 보조 버튼과 편집용 파트는 **좌우 9px, 상하 5px**로 두되 터치 높이는 44px 이상 유지합니다. 일반 버튼과 입력란의 기본 여백은 좌우 12px, 상하 8px입니다.
- [목록과 구분선 사이 여백](DESIGN.md#목록과-구분선-사이-여백)을 확인합니다. 여러 줄 목록 행의 기본 상하 여백은 16px, 일반 행은 12px, 한 줄짜리 고밀도 행은 최소 8px입니다. 긴 문구와 4건 이상의 예시를 넣고 날짜·이름·상태 등 실제 첫 줄과 마지막 줄에서 선까지의 거리를 잽니다. 고정 높이나 그리드 축소로 마지막 줄이 잘리면 행 높이를 내용에 맞게 조정합니다.
- 모바일 디자인과 정기 검증에는 [모바일 화면 검증 기준](DESIGN.md#모바일-화면-검증-기준)의 세 가지 세로 화면을 사용합니다. **360×780**은 최소 기준, **390×844**는 기본 시안, **430×932**는 대형 화면 기준입니다. 단위는 CSS 픽셀입니다. 자동 검사에서는 [공통 화면 크기](scripts/mobile-viewports.mjs)를 사용합니다.
- PR 전에 브라우저에서 기본·호버·포커스·선택 상태의 계산된 `padding`과 실제 간격을 확인합니다. 상위 `button` 초기화나 모바일 규칙이 여백을 없애면 해당 규칙의 적용 범위를 좁힙니다. 데스크톱과 모바일 세 규격 모두에서 한국어·영어의 기본·큰 글자로 긴 문구를 점검하고, 공간이 부족하면 용도별 여백을 유지한 채 문구나 버튼 그룹을 줄바꿈합니다.
- 모바일에서는 폼이 한 칼럼으로 자연스럽게 내려가야 하며, label과 control이 서로 밀리거나 화면 밖으로 넘치지 않아야 합니다.
- modal 안의 폼은 중앙 정렬만이 아니라 내부 스크롤, 닫기 버튼, 바깥 클릭 닫기, 모바일 높이 제한까지 확인합니다.
- 새 UI를 만든 뒤 `rg`로 비슷한 클래스와 기존 패턴을 확인하고, 같은 문제의 UI가 다른 페이지에도 있으면 함께 고칩니다.
- 다크모드에서도 field background, border, placeholder, disabled 상태가 읽히는지 확인합니다.

## 성능 기준

- 멤버/순 페이지의 등록 멤버 공개 프로필은 `get_member_profile_directory()`와 `mergeProfileDirectory`로 보완합니다. 이름·순·검증된 아바타만 추가하며 기존 RLS 원본 조회, 출석·연락처 권한, 공통 통계 입력은 넓히지 않습니다. 가입 대기·익명·삭제 계정은 RPC에서 차단합니다.

- `getAppPageData`는 모든 페이지에서 모든 auxiliary data를 가져오면 안 됩니다.
- 페이지별로 필요한 데이터만 fetch합니다.
- 긴 리스트는 `content-visibility` 같은 렌더링 최적화를 유지합니다.
- 외부 font CSS import처럼 render-blocking 요청을 추가하지 않습니다.
- 큰 client component를 더 키우는 변경은 조심합니다. 가능하면 새 로직은 lib로 분리합니다.

## 데이터/보안 주의

- 로그인 조회는 교적을 자동 생성하지 않습니다 (`064_request_only_registration.sql`). 교적이 없는 로그인은 `id: ""`, `status: new`인 미승인 상태로 처리하고 roster/통계 쿼리를 하지 않습니다. 요청 시 `request_account_registration` RPC가 교적과 요청·감사를 원자적으로 생성합니다. `get_unregistered_accounts`는 active/care owner/admin 전용이며 요청 전 Auth 계정과 기존 new 계정을 표시합니다. 관리자 연결 검토도 pending 요청까지만 만들고 기존 승인/병합 경로를 거칩니다. 자동 이메일 매칭, 승인 우회, 기존 new 교적 일괄 삭제는 금지합니다.

- 기도회 자동 생성은 `052_prayer_generation_requests.sql`, `053_prayer_responses_dispatch.sql`, `054_prayer_server_completion.sql`과 `docs/prayer-generation.md`를 따릅니다.
  Responses 모드는 웹 검색/strict JSON 결과만 요청하며 capability·MCP URL을 모델에 보내지 않습니다.
  Vercel Workflow가 서버에서 결과를 조회하고 실제 악보 이미지 검증 후 기존 저장 RPC를 사용합니다.
  workflow 인자에는 요청 ID/날짜/곡명만 넣고 비밀은 step 내부에서 읽습니다. 054의 claim으로 동시 워커/UI를 제한합니다.
  별도 도메인/Preview 보호 해제는 필요 없으며, Responses 모드에서 MCP POST는 닫습니다.
  Responses 실행은 `053_prayer_responses_dispatch.sql`의 capability 기반 실행 예약을 먼저 사용합니다.
  접수 불명 상태에서 POST를 자동 재시도하지 않습니다. 서버의 이미지 입력 검증 실패 시 저장하지 않습니다.
  `OPENAI_API_KEY`는 서버 전용이고 provider 종료와 실제 DB 저장 완료를 구분합니다.
  등록 멤버의 고정 날짜·네 곡 요청에만 24시간 capability를 부여하며, DB에는 해시만 저장합니다.
  callback은 요청자의 현재 등록 상태를 재확인하고 기존 `save_prayer_meeting`의 검증·감사를 사용합니다.
  provider run 완료를 저장 완료로 표시하거나, 기존 날짜를 자동 덮어쓰거나, service-role로 대신 쓰지 않습니다.
  서버 Workspace token은 설정된 API 채널에만 사용합니다. capability와 provider 정보는 공개 결과·로그·브라우저로 반환하지 않습니다.
  생명의삶 URL은 검증 자료에만 남기며 순서지 링크에서 제외합니다. 실제 생성·검증·저장 Preview 확인 전에는 자동 생성을 활성화하지 않습니다. MCP 연결은 Workspace 모드에만 필요합니다.

- 기도회 링크 표시 텍스트는 `049_prayer_link_labels.sql`의 선택적 `sourceLabels`(URL별 최대 120자, 최대 10개)를 사용합니다. 검색/직접 입력 모드는 URL 보안 정책을 바꾸지 않습니다. 렌더링은 React 텍스트로만 하며 HTML을 해석하지 않습니다. 저장 시 삭제된 링크의 텍스트를 제거하고 템플릿 내용 초기화 시 함께 비웁니다.

- 기도회 다중 링크는 `048_prayer_multiple_links.sql`을 사용합니다. 기존 `sourceUrl`과 추가 `additionalSourceUrls`(최대 9개)를 함께 검증하고 표시합니다. 공개 보기에서 모든 URL을 검증하며 템플릿 내용 초기화 시 추가 링크도 제거합니다. 첫 링크 외 찬양 검색 결과는 기존 찬양 제목을 덮어쓰지 않습니다.

- 묵상/나눔의 말씀 링크는 `bible-links.ts`의 66권/장 범위로 생성하며 `047_prayer_bible_links.sql`을 사용합니다. HolyBible의 지정된 HTTP 장 링크만 허용하고 일반 HTTP나 임의 쿼리를 허용하지 않습니다. 본문은 수집하지 않습니다. 공개 뷰도 `safePrayerSourceUrl`로 검증하며 찬양 검색은 기존 HTTPS 전용 검증을 유지합니다.

- 기도회 템플릿은 `046_prayer_templates.sql`의 등록 멤버 공용 데이터입니다. 직접 테이블 쓰기는 금지하고 버전 검사/감사 로그가 있는 저장·삭제 RPC를 사용합니다. 템플릿을 적용해도 날짜/기존 기도회는 바꾸지 않습니다. `preparePrayerTemplate`은 독립된 clearContents/clearPrayerNames 옵션으로 찬양·묵상 내용/링크 및 기도 항목 각 줄의 ‘기도’ 뒤 텍스트를 지우며 원본 배열은 변경하지 않습니다.

- 가입 대기 접근 경계는 `registration-access.ts`와 `045_onboarding_access_boundary.sql`을 사용합니다. 서버 액션은 등록 상태 검사가 기본이며 교적 연결 요청만 명시적으로 예외입니다. 가입 화면에서 전체 roster/통계/출석을 읽지 않습니다. 승인 전 후보 검색을 재도입하거나 자기 members 상태 업데이트를 허용하지 않습니다. 최신 기도회와 공개 링크는 전용 RPC로 읽고, 기존 복구 요청은 유지합니다.

- 기도회 권한은 `canManagePrayer`의 상태 allowlist(`active`, `care`)를 사용합니다. 최초 로그인 계정도 members 행이 있지만 `new`이므로 편집/생성/과거 조회/원문 검색을 허용하지 않습니다. DB RLS와 RPC도 `044_prayer_registered_members.sql`의 동일한 null-safe 조건을 유지합니다.

- 기도회 공유는 `PrayerShare`의 링크 복사/QR 표시를 사용합니다. QR은 qrcode.react로 브라우저에서 생성하며 외부 QR 서비스에 URL을 보내지 않습니다. 지난 회차를 보더라도 공유 주소는 ID 없이 https://newavely.com/prayer 로 고정합니다. 등록 멤버의 개별 회차 탐색은 유지하고 익명은 계속 최신 기도회만 조회합니다. QR은 다크모드에서도 흰 배경/검은 패턴과 4모듈 여백을 유지합니다.

- 기도회(`db/041_prayer_meetings.sql`)는 공개 데이터입니다. 익명 조회는 인자 없는 `get_latest_prayer_meeting()` RPC만 사용하고, query string의 ID/페이지로 과거 데이터를 노출하지 않습니다. 공통 멤버 데이터 로더를 공개 페이지에 사용하지 않습니다.
- 기도회 날짜는 unique이며 저장은 버전 검사와 감사 로그를 함께 처리하는 `save_prayer_meeting` RPC만 사용합니다. 모든 활성 등록 역할이 편집 가능하지만 미연결 계정/비활성 멤버는 제외합니다. 직접 테이블 쓰기나 익명 SELECT 권한을 추가하지 않습니다.
- 기도회 UI는 번호/항목/내용 순서지와 행 편집을 유지합니다. 지난 목록은 생성 최신순, 공개 이벤트는 기도회 날짜 최신순입니다. 실패한 저장은 입력을 유지하고 동시 수정은 자동 덮어쓰기하지 않습니다.
- 기도회 행 이동은 dnd-kit 손잡이를 통한 포인터/터치/키보드 정렬입니다. 폼 필드 전체를 드래그 대상으로 만들지 않습니다. 항목 선택은 기도/찬양/묵상·나눔/직접 입력이며 기존 자유 입력과 직접 입력 전환 중 내용을 보존합니다. 외부 가사 자동 수집은 제공처의 API 및 공개 표시/저장 허용 범위 확인 전에는 추가하지 않습니다.
- `test/sql/prayer-meetings.sql`은 운영 DB가 아닌 빈 임시 PostgreSQL에서만 실행하는 RLS/RPC 통합 테스트입니다.
- 찬양 원문 링크 검색은 SerpApi Google 검색 API와 서버 전용 `SERPAPI_API_KEY`를 사용합니다 (Google 공식 API 아님). 검색 1회당 API 1회, 한국어/한국 지역 검색 결과를 중복 제거 후 최대 6개 후보로 표시합니다. 키가 포함된 요청 URL은 로그에 남기지 않습니다. `042_prayer_source_links.sql`은 선택적 `sourceUrl` 및 멤버별 분당 20회 검색 제한을 추가합니다. 활성 등록 멤버만 검색하며 검색어 외 교적 정보를 제공처에 보내지 않습니다. 가사 본문은 가져오지 않고 후보 선택 후 HTTPS 링크만 저장합니다. 공개 뷰는 URL을 다시 검증하고 새 탭/noopener로 엽니다. 검색 결과 제목은 HTML로 렌더링하지 않습니다.

- 실제 교적 CSV, 출석 CSV, private SQL chunk는 GitHub에 올리지 않습니다.
- service role key, Google private key, Supabase DB password는 절대 커밋하지 않습니다.
- 민감 정보 노출 범위를 넓히는 변경은 명확한 이유와 테스트가 필요합니다.
- RLS policy와 app-level permission check를 둘 다 고려합니다.

## 운영 체크리스트

DB migration을 추가하면:

- 120~122 이후에는 Supabase 기본 권한에 의존하지 않습니다. 새 테이블은 RLS를 켜고 필요한 역할·열·명령만 명시합니다. 함수는 생성과 같은 트랜잭션에서 서명별로 PUBLIC, anon, authenticated, service_role 실행 권한을 회수한 뒤 실제 호출자만 허용합니다. public 스키마 기본값만으로 PostgreSQL 전역 PUBLIC EXECUTE가 제거되지는 않습니다.
- 직접 SQL, 등록·비등록 사용자, 공개 주보·기도회·링크, 서버 전용 작업을 구분해서 테스트합니다. 역할 체험의 제한 정책이나 열 권한을 운영 수준으로 넓혀 차이를 없애지 마세요. 출석 보정은 일반 출석 명단 조회 권한이 아닙니다.
- 운영 PR/머지는 Role Lab 동기화·승인 등록·DB 비교를 자동 실행하지 않습니다. 운영 CI는 마이그레이션 번호·이력·보호 구문·트랜잭션 경계 검사를 유지하고, DB 변경 시 기존 테스트 전체를 실행합니다. Role Lab 동기화가 별도 요청된 경우에만 main의 검증·운영 배포 성공 후 수동 Sync role lab 및 Database drift 비교 단계를 실행합니다. 예외는 양쪽 정의를 대조한 정확한 지문만 [검사 절차](docs/role-lab.md#database-drift)에 따라 검토합니다. 자동 재기준화·권한 복사·운영 SQL 자동 실행은 금지합니다.
- 137부터 `node scripts/migration-guard.mjs NNN_name.sql`로 생성하고 잠금·이력 검사 아래에만 본문을 추가합니다. `db/schema.sql`에는 검사 구문 없이 최종 스키마만 반영합니다.
- 운영 적용 직전 같은 번호의 이력과 파일 해시를 확인합니다. 명시적 승인 후 Supabase `apply_migration`에 파일명(확장자 제외)과 파일 전체를 한 번만 보냅니다. 응답 불명·BUSY·ALREADY_APPLIED 시 재전송하지 말고 [재확인 절차](docs/role-lab.md#migration-replay-prevention)를 따릅니다. 이력 삭제, 보호 구문 제거, 본문만 실행은 금지합니다.
- `README.md` migration 순서 반영
- 필요한 테스트 추가
- RLS 정책을 바꾸면 신규 설치용 `db/schema.sql`과 기존 DB에 순차 적용한 결과의 정책명, 명령, 대상 역할, 허용·제한 방식, `USING`과 `WITH CHECK`를 대조합니다. 이름만 바꿀 때는 119처럼 `ALTER POLICY ... RENAME TO`를 사용하고, 재적용과 테스트 DB 전용 제한 정책 보존을 검증하세요.
- 운영과 역할 체험 DB의 함수 기본 권한이 다를 수 있습니다. 새 RPC는 인자 타입까지 명시해 `PUBLIC`, `anon`, `authenticated`, `service_role` 실행 권한을 회수한 뒤 필요한 역할에만 부여하세요. 기존 RPC를 교체할 때도 이전 권한이 유지되므로 실제 호출 주체와 대조합니다. 전역 기본 권한 변경으로 해결하지 않습니다.
- 사용자 세션 전용 RPC와 서버 전용 RPC를 구분해 `has_function_privilege`로 두 DB의 실제 실행 권한을 검증하고, 함수 내부 권한 검사도 테스트합니다. 예: 118의 개별 권한 RPC 3개는 `authenticated`만, 115의 중보기도 접수는 `service_role`만 호출합니다.
- 번호를 정하기 전과 운영 적용 직전에 최신 main, 미머지 PR의 DB 파일, 테스트 원장의 마지막 번호와 해시를 비교하세요. 번호가 겹치면 SQL 적용 전에 순서를 조정하고, 이미 적용된 파일을 덮어쓰거나 원장을 초기화하지 않습니다.

현재 중요한 최근 migration:

- `db/030_welcome_team_role.sql`: `welcome` 역할 추가
- `db/031_welcome_team_new_family_policies.sql`: 웰컴팀 새가족 RLS
- `db/032_public_permission_role_counts.sql`: 권한 페이지 공통 role count fallback RPC
- `db/033_test_account_stats_exclusion.sql`: 테스트 계정 통계 제외와 public dashboard payload 보강
- `db/034_attendance_extra_counts.sql`: 날짜별 교역자/팀장 이상/방문자/새가족 추가 출석 집계
- `db/037_assistant_role.sql`: 부순장 역할, 출석 권한, RLS policy

새 환경 변수를 추가하면:

- 앱 환경변수는 `test/role-lab-env.test.mjs`에서 플랫폼·환경별·외부 연동으로 분류합니다. 공개 가능한 공통 기능 스위치만 `src/lib/release-features.mjs`의 `sharedFlags`, 타입 선언과 `.env.example`에 등록하고 서버에서 `releaseFeatures(process.env)`로 읽습니다. 운영 비밀값·연동 설정을 체험 환경으로 복사하지 않습니다. [체험 환경 동기화](docs/role-lab.md#automatic-sync-after-merge)
- README에 추가
- Vercel Production/Preview env 설정 필요 여부 명시
- 클라이언트 노출이 필요한 값인지 `NEXT_PUBLIC_` 여부 확인

새 페이지를 추가하면:

- `src/app/.../page.tsx` 추가
- `src/components/mobile-aware-nav.tsx` 메뉴 추가 여부 판단
- `src/lib/app-page-data.ts` page kind와 page-scoped data loading 반영
- 모바일/다크모드 CSS 확인

## Agent 응답 스타일

- 사용자는 한국어를 주로 사용합니다. 기본 응답은 한국어로 합니다.
- 작업 결과는 간단히 요약하고, 테스트 결과와 PR 링크를 알려줍니다.
- 막히면 무엇이 막혔는지와 다음 선택지를 명확히 말합니다.
- 사용자 변경사항을 되돌리지 않습니다.
