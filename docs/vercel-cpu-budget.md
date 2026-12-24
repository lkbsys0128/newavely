# Newavely | Vercel Hobby CPU 예산 검증

2026-12-24, America/Los_Angeles. 기준 main 및 조회 당시 운영 c261a7cdeb1fa486e03d6f0e5e25df69a5322a40. 후보 앱 3c4ed29b6f461302f10192cc6ad15ff60bedd092. 운영 적용 전.

## 1. 판정

**Conditional (조건부 가능, 신뢰도 중하).** 같은 유입에서 4시간을 넘지 않을 여지는 있다. 3시간 또는 성장 여유는 입증하지 못했다. 초과분이 480초여도 25% 여유에는 4,080초가 필요하다. 운영에서 미리 읽기가 차지하는 **CPU 비중**을 아직 모른다. 로컬 탐색 요청 86% 감소를 팀 비용 86% 감소로 환산하면 안 된다. 보수적으로는 변화가 없거나, 느린 이동 중 재클릭 등으로 악화될 수도 있다. 이번 PR은 검토 대상이며 운영 배포 승인이 아니다.

- [Vercel Usage](https://vercel.com/newave-hub/~/usage), [CPU 유형별](https://vercel.com/newave-hub/~/usage/vercel-functions-fluid-cpu-duration): newave-hub 팀, 조회 가능한 프로젝트 newavehub 1개, 팀 및 프로젝트 표시 동일. 11/24 11:00~12/24 11:00 PST (각 19:00 UTC). 제공 스냅샷 4:07, 122K, 전송 975.18/648.53MB와 재조회 값은 차이가 있다. 아래는 재조회 값, 분 단위 반올림.
- Hobby 기본 4h, 3배 12h는 화면상 1/23까지(정확한 시각 미확인). 최근 30일 이동창이며 월초 일괄 초기화가 아니다. [Hobby 정책](https://vercel.com/docs/plans/hobby)의 제한 후 사용 가능 시점과 이동 합계 하락 시점을 동일시하지 않는다. 부스트가 끝나도 현재 속도라면 위험하다.
- [Hobby 조건](https://vercel.com/legal/terms), [비영리·후원 사례](https://community.vercel.com/t/question-about-commercial-usage/23321): 무보수·비상업 공동체 활동이라면 부합할 여지가 있으나 유급 개발/운영, 광고·유료 서비스 여부는 저장소만으로 확인 불가. 헌금 안내만으로 판단하지 말고 운영 실태를 확인 후 모호하면 Vercel에 서면 문의. 요금제 변경 없음.

## 2. 실측과 원인

|기간|함수 호출 / CDN 요청|Fluid CPU|유형 분해|일 평균|
|---|---:|---:|---|---:|
|30일|122,554 / 102,453|4h08m ≈14,880s|함수 3h23m, 미들웨어 44m41s (18.0%)|496s|
|7일 (12/17~24 동일 시각)|37,394 / 28,202|56m51s =3,411s|45m42s + 11m09s|487.3s|

앞 23일 역산 498.7s/일. 최근 호출 증가에도 단위당 지표가 다르므로 호출 수에 선형 비례한다고 보지 않는다. 30일 함수+미들웨어와 총계 차이 19초는 표시 정밀도 내 차이로 두며 아래 모형에선 미들웨어 2,681s를 빼고 나머지 12,199s를 함수 등으로 가정. 미들웨어만 전부 없애도 3h에 부족하다.

- 별도 지표: CDN 요청 CPU 22s, 메모리 14.4GB-h, 전송/원본 977.35/649.64MB, ISR 읽기/쓰기 91/0, 빌드 CPU 37h10m (7일 5h20m), cron 7회 (7일 2), 큐 전송/수신/삭제 245/175/175, Edge Middleware 0. 이 값들을 Fluid CPU에 더하지 않는다. [컴퓨트](https://vercel.com/docs/fundamentals/what-is-compute) 및 [과금 단위](https://vercel.com/docs/functions/usage-and-pricing): Routing Middleware 포함, 외부 I/O 대기·경과 시간·DB CPU와 구별.
- [무료 Functions 화면](https://vercel.com/newave-hub/newavehub/observability/vercel-functions), 목요일 11시경 직전 12h, 프로젝트 내 환경별, **단일 배포 아님**. 현재 운영 배포 생성 09:44 PST이므로 이전 배포도 섞인다. 운영 화면 총계 488, 읽은 경로 행 합계 581건/43.312s로 불일치(시점·집계 차이 미확정), Preview 총계와 행 합계 217건/19.016s. Middleware next 별도 584/229. 행 비율은 참고만. p50/p95, 30일 경로/환경·RSC 구분, 실제 DB 횟수 관측 불가. [Observability Plus](https://vercel.com/docs/observability/observability-plus) 402, 업그레이드 안 함.
- 아래 **운영 12h 행** CPU순. ms는 표시 CPU/행 호출 수로만 계산. 월 CPU(s)는 운영·Preview 12h 행 62.328s의 구성이 한 달 내내 같다고 가정한 민감도 예시(12,199 × 행 CPU / 62.328). 실측 예측값이 아니다. 마지막 열은 로컬 익명 기준 wall 중앙/95백분위 ms 및 warm 모의 Supabase 요청 수(실제 DB 쿼리 수 아님).

|경로|호출|CPU s / 건당 ms|월 CPU(s) 가정|중복 후보·권한 위험|로컬 p50/p95 · 요청|
|---|---:|---:|---:|---|---|
|/prayer|49|10 / 204|1957|홈·메뉴 RSC, 참석 제한·히스토리|7.31/9.32 · 1|
|/|31|8 / 258|1566|공통 내비·홈, 인증/통계|5.65/11.76 · 1|
|/api/member-space|54|6 / 111|1174|poll, 개인 노트·출석, 공유 금지|미측정|
|/bulletin|65|4.48 / 69|877|여러 링크, 초안·숨김 보호|5.46/6.74 · 2|
|/api/seasonal-setting|27|2.9 / 107|568|표시 중 60초 및 복귀, 공개 설정만|1.42/1.76 · 0|
|/index|37|2.07 / 56|405|플랫폼 표기, 홈과 합치지 않음|미측정|
|/_not-found|13|1.93 / 148|378|404 원인 불명|미측정|
|/community|50|1.79 / 36|350|하단 메뉴 RSC, 등록 상태|미측정|
|/guide|60|1.32 / 22|258|상단·홈 링크|6.28/11.09 · 0|
|/space/[[...page]]|47|0.87 / 19|170|하단 메뉴 RSC, 본인 자료|미측정|

상위 합 39.36s, 나머지 운영 3.952s, Preview 19.016s (홈 4.64, 기도회 3.11, 주보 2.73, 역할 체험 1.71, member-space 1.68 포함). 위 가정상 상위 약 7,703s, 기타 운영 약 774s, Preview 약 3,722s + 미들웨어 2,681s. Preview 비중을 월간 사실로 보지 않는다. 운영 하위 예: links 28건 0.30s, 출석 16건 0.16s, 관리자 권한 10건 0.185s. member-space나 홈은 익명·멤버·관리자 혼합이므로 역할별 CPU를 역산하지 않았다. 자동화·봇은 해당 경로에 포함 가능하며 별도로 더하지 않는다.

- Functions 표시 오류율 0%와 개별 로그는 다르다. 45분 운영 로그에서 홈 refresh_token_not_found(400) 2건. 개별 세션인지 재시도인지 미확정. 신규 장애/반복 폭주 증거 없음. Hobby 로그 약 1h, 1h 쿼리는 거부되어 짧은 창 사용. 이전 달, 주일 피크, 배포 전후, cron별 성공률 및 오류 급증은 미확인.
- CDN 운영 약 1.1K. 확인한 주요 동적 경로는 캐시 0% 표시(404 미확인), ground.svg 90.3%. 이는 Next 데이터 캐시 적중률이 아니다. Ahrefs 15, Googlebot 14, Bing 13, 카카오 4, GoogleOther 1 노출. 월간 봇 비율/비정상 부하는 불명. 차단·rate limit 변경 근거 부족.

## 3. 예산과 민감도

팀 월 CPU(h) = (Σ 환경·경로·기능별 호출 × 각 평균 CPU초 + 별도 미들웨어 등 미포함 CPU초)/3600. 같은 요청의 함수와 미들웨어는 각 CPU만 한 번씩. 현 총계/호출 대용치 121.4ms는 개별 함수 평균이 아니다.

|30일 목표|필요 절감|동일 혼합·단가일 때 호출 상한|현재 / 1.5배 / 2배 허용 ms|
|---|---|---:|---|
|4h|480s, 3.23%|118,600|117.5 / 78.3 / 58.8|
|3h|4,080s, 27.42%|88,950|88.1 / 58.7 / 44.1|
|2.5h|5,880s, 39.52%|74,125|73.4 / 49.0 / 36.7|

아래는 신뢰구간이 아니라 **필요 효과를 역산하는 가설**. P0에서 중복 탐색 및 미들웨어를 합쳐 팀 CPU의 10/25/40%가 순감소한다고 놓고, P1은 제거된 미리 읽기를 제외한 실제 멤버 홈에서 함수 예산의 0.5/1.5/3%를 추가 절약한다고 가정. P2 0. 로컬에서 제거된 요청은 저비용 RSC일 수도 있고 실제 멤버 비율도 미상. 고정 작업 변화 없이 전부 비례한다고 둔 스트레스 테스트.

|회수 효과|P0 h|P0+P1+P2 h|+50%|+100%|4h 도달 배수|
|---|---:|---:|---:|---:|---:|
|없음|4.13|4.13|6.20|8.27|0.97|
|낮음|3.72|3.70|5.55|7.41|1.08|
|중간|3.10|3.05|4.57|6.10|1.31|
|높음|2.48|2.38|3.57|4.76|1.68|

- 7일 속도 유지 시 30일 약 14,619s (4h04m). 기본 한도는 이미 초과, 0부터 다시 쌓는 가상 시점은 29.55일째. 이동창에서는 매일 유입−30일 전 이탈로 갱신하며 일별 이탈량 미상이라 정확한 회복일은 모른다. 현 속도면 1/23경에도 기본치 초과 가능, 12h 소진일은 예상되지 않는다.
- 중간 가정의 366s/일에 평소와 다른 주일이 4일, 그날 CPU가 2배라면 약 3.46h, 5일이 3배라면 4.07h. 이미 관측된 평소 주일에 중복 가산하지 않는다. +50%에서 4h/3h 이내에는 기존 단가 대비 35.5/51.6%, +100%에는 51.6/63.7% 절감이 필요하다. 비싼 캐시 미스·로그인 집중은 별도 관찰한다.

## 4. 변경과 위험

```text
CDN → middleware.ts (세션 갱신) → layout.tsx:60 (쿠키·언어·nav)
    → 요청 한정 getRequestAuth / getRenderMemberRow
    → 페이지 로더 또는 Server Action → Supabase RLS·RPC / 외부 API
    → 정규화·집계·렌더 → HTML 또는 Flight → Link, visibility, poll
    ↳ 발행 액션 → updateTag / revalidatePath → 다음 읽기
```

각 화살표가 별도 invocation은 아니다. 쿠키 파싱·검증·JSON·렌더는 CPU, 병렬 외부 호출은 경과 시간과 전송량에도 영향. Next 16.5.1, React 19.2.6, @supabase/ssr 0.10.3, workflow 5.5.0. 빌드 전후 /api/release-features만 정적. Middleware 존재, 별도 proxy.ts 없음. #262 계측, #263 병렬 로딩 및 기존 요청 캐시·공개 설정 캐시·출석 최적화는 절감량에 중복 포함하지 않음.

1. **P0 구현 0b67d0c.** src/components/member-space/navigation.tsx:24, weekly-edition.tsx:24, language-provider.tsx:40, mobile-aware-nav.tsx:47, navigation-tools.tsx:97. 자동 선행 요청이 관측된 동적 메뉴·하단 탭·홈 카드·바로가기에만 [Link prefetch=false](https://nextjs.org/docs/app/api-reference/components/link). 클릭, 해시, 권한별 메뉴 유지. 비공개 관리자 메뉴의 실제 prefetch 수는 미측정. 페이지 내부 편집·이력 링크는 그대로. 느린 네트워크에서 탭 응답 지연 가능.
2. **P0 같은 커밋.** middleware.ts:13 [matcher](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)에서 /, /bulletin, /prayer, /guide, /links, /api/seasonal-setting 정확 경로의 무쿠키 요청만 갱신 생략. 임의 쿠키라도 있으면 기존 처리, 중첩 경로·콜백·보호 경로 그대로. 정적 이미지/Next asset/Workflow 제외는 기존 정책. 익명의 실제 Supabase 인증 HTTP가 매번 있었다고 단정하지 않는다. 페이지의 서버 검증과 RLS 유지. Preview 보호 쿠키 및 개인 설정 쿠키가 있으면 효과가 작다.
3. **P1 구현 3c4ed29.** src/app/page.tsx:17, src/lib/app-page-data.ts:811. 삭제·비활성·가입 대기 검사 후 홈의 member만 get_community_notes와 별도 체크인으로. 기존 src/lib/supabase/data.ts:335,476의 이벤트·순·멤버(이력·돌봄 포함), 공개 순/멤버 RPC 및 연결요청 총 6개 논리 읽기와 정렬·집계 생략(정상 경로, 인증·체크인 제외 7→1). 나머지 역할·공통 통계 화면은 기존 로더. 새 통계 위젯 추가 시 이 분기도 함께 검토. 빈 통계로 대체하지 않음.
4. **보류.** src/lib/supabase/cached-public-read.ts의 익명 client·검증된 공개 설정 및 주보 발행일만 60초 캐시, src/app/bulletin/actions.ts:22,88,123 및 seasonal-actions.ts:21의 updateTag 유지. 공개 주보 본문, 최신 기도회까지 캐시하면 숨김/삭제·비공개 전환 반영 지연 위험. 서명 URL·개인 SSR·Set-Cookie를 CDN에 넣지 않음. 개인 API private,no-store. [React/Next 캐시](https://nextjs.org/docs/app/guides/caching)는 기존 요청 한정으로만 재사용. 운영 읽기 전용 확인: members/attendance_records/member_status_messages/prayer_meetings RLS 켜짐, 인덱스 6/6/2/3, 관련 RPC 존재, 095 프리셋 인식. 전체 운영 migration hash 대조 아님. 최신 기도회 동등 SELECT의 EXPLAIN만 수행: Limit → prayer_meetings_event_date_key 역방향 Index Scan. RPC·역할별 실제 시간과 다르다. 멤버별 N+1 대신 기존 embed, 필요한 조회 자체 제거. SQL·DB 연산 이전 없음. [Supabase Free 기준](https://supabase.com/docs/guides/platform/billing-on-supabase) DB 500MB/프로젝트·egress 5GB, 실제 사용량 미확인. 추가 저장·연결 풀 없음.
5. **P2 변경 없음.** vercel.json 18:00 UTC 일요일(시애틀 10/11시) 예배·순모임 보장, 월요일 03:00 UTC(시애틀 일요일 19/20시) 새가족 동기화. 예정 시간과 실제 실행은 별개. CRON_SECRET·기존 중복 방지·감사 유지. src/workflows/prayer-generation.ts:12 결과 확인 20초 간격 최대 90회 및 마지막 확인, 모델 재전송과 구별. prayer-generation-panel.tsx:150 표시 상태·직렬화, member-space/common.tsx:53 및 seasonal-setting-provider.tsx:47 숨김 탭 검사, 복귀 직후 중복 가능성은 미계측. 자동화·이미지·PDF·Sheets·AI 처리의 CPU 기여 불명이라 재시도나 타이머를 임의 축소하지 않음. actions.ts:505 출석 무효화·단일/모두 원자성·optimistic rollback 유지. 다중 revalidate가 곧바로 모든 경로 실행을 의미하지 않음.
6. **인프라 변경 없음.** Fluid Standard iad1, 기본 300초, 운영 Supabase us-east-2 / 격리 테스트 us-west-2. 서버 간 TTFB·I/O는 각 환경의 기존 로그로 분리할 것. 이 호스트에서 측정해 iad1 지연으로 해석할 수 없으며 원격 동일 쿼리 타이밍 미확보. [리전](https://vercel.com/docs/functions/configuring-functions/region) 이동은 DB·사용자 지연 상충, [Edge](https://vercel.com/docs/functions/runtimes/edge)도 Fluid이고 Node API 제한. Fluid 해제 시 과금·동시성·Workflow 호환성 재검토 필요, 별도 무료 CPU로 간주하지 않음. 다음 대안은 공개 가이드의 불변 본문만 정적 분리, 발행 시 재검증과 실패 시 이전 공개본/동적 읽기 검증. 개인 정보 복제·외부 호스팅·추가 SLA 의존 없음. 유료나 리전 전환은 별도 승인.

## 5. 재현과 결과

로컬 12/24 PST Node 24.24.0, npm ci --ignore-scripts --no-audit --no-fund. 별도 깨끗한 checkout에서 dc0461c(기준 앱+측정기)와 3c4ed29 사용. 환경 파일 없이 실행. Playwright가 로컬에 없으면 PLAYWRIGHT_PATH와 CHROME_PATH에 로컬 설치 위치 지정. 격리 자식 프로세스·빈 목록 RPC fixture이며 실사용 자료/세션 사용 금지.

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:47875 NEXT_PUBLIC_SUPABASE_ANON_KEY=synthetic-test MEMBER_EXPERIENCE_ENABLED=true NEXT_TELEMETRY_DISABLED=1 npm run build
node scripts/audit/benchmark-cpu-budget.mjs
node scripts/benchmark-app-stats.mjs --baseline=c261a7cdeb1fa486e03d6f0e5e25df69a5322a40 --member-home
node --conditions=react-server scripts/audit/verify-request-member-cache.mjs
```

직렬 1회 최초 + 20회 warm/경로. 평균/중앙/95백분위 ms. 프로세스 CPU에는 IPC·GC 등도 섞이며 Vercel 청구치가 아니다. 첫 홈만 프로세스 시작 직후, 최초 CPU/경과 247/202→204/147ms. 공개 설정 캐시 상태에 따라 최초 모의 호출 1→2. 재사용 가능한 빌드 캐시, 페이지 순서, 브라우저 프로세스 기동 차이 때문에 단독 절감으로 주장하지 않는다. 각 빌드 126회 직접 조회 HTTP 200. 바이트는 압축 해제 본문.

|경로|CPU 전 → 후|wall 전 → 후|평균 bytes 전 → 후|
|---|---|---|---:|
|홈|12.28/9.54/26.08 → 9.85/6.76/23.44|6.92/5.65/11.76 → 5.61/4.94/8.26|35166 동일|
|기도회|10.23/9.37/15.57 → 8.33/7.29/15.06|7.67/7.31/9.32 → 6.13/5.72/7.52|30266→30265|
|주보|7.77/6.64/12.24 → 6.17/5.45/9.18|5.65/5.46/6.74 → 4.40/4.10/6.13|31228 동일|
|링크|6.12/5.54/8.05 → 5.58/4.92/7.50|4.35/4.23/4.94 → 4.07/3.75/5.71|30390 동일|
|가이드|7.08/6.28/11.09 → 6.61/5.65/12.35|4.74/4.42/5.06 → 4.55/4.11/6.69|48296 동일|
|계절 설정|1.94/1.82/3.19 → 0.99/0.82/1.81|1.43/1.42/1.76 → 0.80/0.74/1.06|44 동일|

Chromium 새 컨텍스트, 직렬 각 5회, 홈 1.4초 → 보이는 메뉴 열기 0.7초 → Esc → 기도회 클릭 → URL 변경 → 1초. 문서+RSC만 집계. 정적 파일은 요청 수에서 제외하나 CPU 측정에는 포함. 외부 네트워크 차단. 첫 탐색 예: 모바일은 클릭 전 13건, 데스크톱은 홈 9 + 메뉴 4. 기도회 클릭은 별도로 1건. 후보는 두 화면 모두 홈 1, 클릭 1. 모두 이동 성공. 5회 p95는 최대값, URL 변경은 콘텐츠 완성 시각이 아니다.

|화면|요청|서버 CPU ms 평균/p50/p95|클릭→URL ms 평균/p50/p95|모의 API|
|---|---:|---|---|---|
|390×844|14→2|178.12/132.92/356.17 → 124.98/77.39/312.85|57.38/57.81/60.86 → 59.69/61.55/66.27|2~3→2|
|1440×844|14→2|142.77/127.63/185.89 → 91.12/84.12/135.71|55.21/53.88/63.76 → 62.80/62.47/72.61|2→2|

멤버 홈: 동일 합성 fixture, 기존 전체/축소 로더 각 20회, 실제 인증·DB·직렬화 제외. 기존 전체 집계와 기준 SHA 결과도 세 경우 완전 동일. 미세 시간은 타이머 오차 수준이다.

|인원×이벤트|CPU ms 평균/p50/p95 전 → 후|wall ms 평균/p50/p95 전 → 후|
|---|---|---|
|200×104|10.398/8.578/15.804 → .006/.004/.018|7.365/6.950/9.544 → .006/.004/.011|
|500×104|18.093/16.291/24.496 → .003/.002/.004|16.422/16.007/18.223 → .003/.003/.003|
|500×312|22.577/20.825/28.016 → .008/.003/.011|21.105/20.847/22.726 → .004/.003/.008|

- lint:changed 기준 SHA 전체 14개 파일, typecheck, npm test 715/715, production build 통과. 실제 RSC+가상 Supabase SDK 요청 캐시 검증 28개 역할·상태, 10개 동시 렌더, 다음 요청 권한 회수·삭제·오류 복구 확인. benchmark-public-pages 가상 대기 포함 익명 주보 31.23→31.83ms, 관리자 주보 53.96→53.94, 관리자 기도회 59.66→59.43. 기존 출석 렌더 비교기는 이미 제거된 인덱스 재계산을 전제로 하므로 현 기준 미사용.
- 커버리지: 신규 matcher·가입대기·두 사용자 격리·7역할 홈, 기존 auth·승인·개인노트·참석 제한·출석 동시성/실패·발행·cron·Sheets·AI 재시도 회귀 테스트. 실제 Google 로그인/로그아웃, 계정 전환, 주일 단말 동시 조작, 실제 저장·게시·동기화·유료 AI 실행 및 장애 주입 E2E는 하지 않음. 로컬 시험과 호스팅 확인을 구별.
- src/lib/server-performance.ts 기본 OFF. 격리 로컬에서 합성 중첩 2개 × 1,000회, OFF 8.077 CPU ms / 0줄, ON 12.293ms / 2,000줄·310KB(출력 전송 제외). 샘플링 없이 계측한 span 전부 기록, measuredQueryCount는 논리 span 일부뿐. 실사용 상시 활성화 금지. 원격 환경변수 변경 없이 유지.

## 6. 운영 절차

- 매주 월요일 및 주일 전후 동일 PST/PDT 시각에 팀과 프로젝트 Usage 7/30일, 유형별 CPU, 호출·CDN·메모리·빌드·cron·queue를 기록. 주일 13~16시, 평일 비교 창, 배포 전후를 나눠 무료 Functions/경로·오류·캐시·봇·Preview를 같은 창으로 캡처한다. 오류 로그는 즉시 45분 집계만 기록. 원문·개인 식별자·세션 저장 금지. 공식 무료 알림이 있으면 병행, 새 감시 함수/유료 API 없음.
- 기본 한도 50%(2h)부터 예상 경로 계산: 오늘 합 + 이후 일별 예상 − 창에서 빠지는 날의 실제 소비. 75%(3h)부터 owner가 비필수 Preview 반복 탐색·빌드 및 수동 재실행 조정, 큐/404/봇·캐시 확인. 90%(3h36m) 즉시 운영자에게 알림. 현재 이 선을 넘었다. 주일 출석·주보·인증·권한 유지. 자동 종료·배포·차단 금지.
- Git Preview 한 번, 보호 유지. 키 이름과 범위만: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY는 각 환경의 해당 공개값만, SUPABASE_SERVICE_ROLE_KEY는 서버 전용·Preview는 테스트만. MEMBER_EXPERIENCE_ENABLED 서버 기능 설정, PERFORMANCE_LOGGING 기본 비활성(필요 시 승인된 격리 Preview 짧은 창만), CRON_SECRET·GOOGLE_PRIVATE_KEY·OPENAI_API_KEY는 기존 서버 범위, 이번 작업에 추가 불필요. 역할 체험 설정 변경 금지. 원격 테스트 DB 연결이 확인되지 않으면 보호된 빌드/무인증 상태까지만 확인.
- 다른 개발자 검토 및 운영 승인 전 배포하지 않는다. 승인 후 주일·기도회 외 시간에 적용. 7일 2,520초 이하, 30일 10,800초 이하를 목표로 유사 요일·주일 수·실제 방문과 체크인·버전·Preview 비중을 맞춰 비교. 호출 자체가 줄어드므로 호출당 CPU만으로 판정하지 않는다. 페이지 전환 p95·오류·인증 실패·출석 저장·발행 최신성 병행. p95 유료 제한 시 동일 기기 수동/격리 반복 측정으로 따로 표시. 실제 30일 확인 전 절감 확정 금지.
- 권한·세션 오류나 주요 탐색 지연 발생 시 우선 운영자 통지, 승인하에 직전 정상 배포 복구 또는 새 PR에서 3c4ed29(멤버 홈), 0b67d0c(탐색/미들웨어)를 해당 범위만 역적용. 측정기 dc0461c는 런타임과 독립. DB 복구 불필요. 3시간 초과 지속 시 익명·멤버·관리자·자동화·Preview별 실제 비중과 미리 읽기 CPU를 먼저 확보하고 공개 가이드 분리/비필수 폴링 조정 검토.
