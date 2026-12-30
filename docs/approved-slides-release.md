# 뉴웨이블리 광고 제작 v2 전환 및 복구

## 현재 결정

PR #500의 `68be46924237402f52d890286560b3b87ee835bd`를 기준으로 준비했다. 이 변경을 적용해도 운영 제작은 기본적으로 꺼져 있다. 기존의 Preview v1 자동화, 사본, 버킷, 메일 계정과 데이터에 변경을 가하지 않는다. v2는 별도의 빈 대기열로 시작한다. 이력 이전은 별도 검토 대상이다.

**보관 이력 확인 결과**
2026년 12월 29일 Preview 확인 당시 v1의 함수 다섯 개가 참조하는 `public.nw_slides_approved_pv` 직접 조회가 42P01로 실패했다. 비공개 버킷 `nw-miri-pv-1227-v3`에는 객체 24개가 집계됐다. 객체 수로 어느 주일의 자료가 완전한지 판단할 수 없다. 추가 확인 결과 2026-12-29 10:02:10 UTC 마이그레이션이 기존 작업을 nw_preview_archive.slide_history에 보관한 뒤 대기열을 정리했다. 12월 27일 확정본 2판은 최초 제작 7장, MT 재제작 1장과 참조 복원 2건으로 구성된다. 마지막 순서는 1·2·8·27·3·40·16번이다. 보관소 권한과 원본은 그대로 유지한다.

NW_SLIDES_MODE가 설정되지 않은 Preview에서는 2026-12-27 확정본 2판만 읽기 전용 함수 nw-ads-v1-archive-read로 연다. 함수는 supabase/functions/nw-ads-v2/archive.ts를 별도 진입점으로 사용한다. 배포 전 비공개 manifest.json에 확인된 최종 작업 ID, 확정본 해시, 일곱 개 파일과 이전 MT 파일의 참조, 제작 시각만 넣는다. 이름과 본문은 현재 승인된 자료에서 가져온다. 매번 로그인과 권한을 검사하고 원본 크기, 해시, 해상도를 검증한다. 매니페스트는 저장소에 추가하지 않는다. 이 경로에는 제작, 발송 또는 복원 쓰기가 없다. 새 제작은 v2 설정 후에만 사용한다.

1. 프로젝트 ID와 스키마, 배포된 v1 함수의 대상, 백업 시점과 DDL 이력을 확인한다. 아래 읽기 전용 쿼리로 현재 상태를 재확인한다.
2. 필요한 경우 별도 승인 후 백업을 격리된 복구 DB로 복원한다. 작업별 날짜·revision·digest·승인 순서와 저장 경로·크기·해시를 대조한다. 파일 이름만으로 원고나 작업자를 추론하지 않는다.
3. 복구 결과와 보존 정책을 결정하기 전에는 v1에 시험 메일을 보내거나 v2에서 과거 작업을 대체하지 않는다.

```sql
select to_regclass('public.nw_slides_approved_pv') as old_jobs,
       to_regclass('public.nw_slide_jobs_v2') as new_jobs,
       (select extversion from pg_catalog.pg_extension where extname='http') as http_version;
select b.id, b.public, count(o.id) as objects
from storage.buckets b left join storage.objects o on b.id=o.bucket_id
where b.id in ('nw-miri-pv-1227-v3','nw-slides-preview-v2','nw-slides-prod-v2')
group by b.id,b.public;
```

## 코드와 마이그레이션

이 브랜치는 PR #500과 main의 131번까지 통합하도록 준비했다. 검토할 때 현재 브랜치에서 다음 테스트를 실행한다.

```sh
node --test test/approved-slide*.test.mjs src/app/worship/announcements/*.test.mjs
```

- `132_approved_slides_v2.sql`은 #537을 통해 main에 포함됐다. 테스트 DB의 132번 이력과 동일한 파일이다. 기존 설치에 다시 실행하거나 번호를 바꾸지 않는다.
- 132번 파일의 SHA-256은 `c1fc0aa757f4f9d28c0a3fff4f918cbbd0fd524071bb4f2ab17cf0b66b9026a2`이다. 신규 SQL이 필요하면 기존 승인 및 이력 검토 절차를 따른다.
- 빈 DB는 `db/schema.sql`만 적용한다. 131번까지 적용된 DB에는 `db/132_approved_slides_v2.sql`을 단일 트랜잭션으로 적용한다. 133~136을 순서대로 적용한 뒤 137번을 별도로 검토한다. 137번은 main의 번호별 잠금·이력 검사 구문을 포함한다. 신규 설치에서는 v2 라우트가 반드시 비활성 상태여야 한다. 기존 Preview 시험 설치처럼 이력 없이 게이트웨이 DDL이 이미 있는 환경에서는 세 함수의 정확한 본문 해시·인자·실행 속성·소유자/ACL과 열·제약 조건이 모두 일치할 때만 DDL을 건너뛴다. 이 경우 기존 동기화 작업이 정규 이력을 기록하며 라우트·인증값·작업 또는 권한은 수정하지 않는다. 일부만 설치되었거나 정의가 다르면 중단한다. 이미 기록된 137번은 재실행하지 않는다. `db/schema.sql`에는 신규 설치용 원래 DDL만 두고 이력 검사/조정 구문은 복사하지 않는다. 배포 전에 아래 검사로 HTTP 확장의 함수 서명과 실행 권한을 확인하고 HTTP 타임아웃은 별도로 검토한다. SQL 적용만으로는 버킷, 발신, 웹훅, 외부 호출이 생기지 않는다.
- 전체 저장소에서 lint, 타입 검사, 빌드, 접근성 검사와 Deno 환경의 `deno check supabase/functions/nw-ads-v2/index.ts`를 별도로 실행한다. 웹 앱의 TypeScript 대상에서는 Deno 전용 폴더를 제외했다. 로컬 테스트는 PGlite 0.5.15와 Auth 및 Storage 대역을 사용한다. 실제 플랫폼의 세션, SMTP, 네트워크, 썸네일 코덱 및 배포 권한은 격리 Preview에서 다시 확인한다.

## 운영 HTTP 확장 설치 전후 검사

[검사 SQL](approved-slides-production-http.sql)은 Dashboard의 `postgres` 계정으로 실행하는 읽기 전용 쿼리다. 확장 설치, 권한 수정, 외부 요청, 메일 발송과 운영 활성화는 수행하지 않는다. 이 검사는 관리자가 결과를 확인하는 절차다. 앱에서 자동으로 실행되거나 다른 관리자의 설정 변경을 차단하지 않는다.

### 설치 순서

1. Supabase Dashboard에서 운영 프로젝트 이름과 프로젝트 참조값을 운영 배포 설정과 대조한다. SQL Editor에서 검사 SQL 전체를 실행한다. 새 설치 전에는 `NOT_INSTALLED`를 확인한다. 다른 결과나 오류가 나오면 설치를 중단하고 아래 표를 확인한다.
2. 설치 직후부터 함수 권한이 열릴 수 있다. 운영 설치 승인과 권한 회수 방안을 먼저 확보한다. 특히 Supabase가 소유하는 함수라면 [Supabase 지원팀](https://supabase.com/dashboard/support)에 설치 시점부터 아래 실행 권한을 제한할 수 있는지 확인한다. 제한할 방법이 없으면 설치를 보류한다.
3. 승인된 설치 시 [Database → Extensions](https://supabase.com/docs/guides/database/extensions/http)에서 정확히 `http`를 선택한다. 이 절차의 기준은 `extensions` 스키마의 1.6 버전이다. [Supabase의 신규 설치 스키마 정책](https://supabase.com/changelog/http-extension-install-extensions-schema)을 참고한다.
4. 설치 직후와 권한 조치 후에 같은 SQL을 다시 실행한다. 결과가 정확히 한 행이고 `verdict`가 `VERIFIED_DISABLED`일 때만 이 단계가 완료된다. 설치는 별도 작업이므로 검사 실패가 설치를 자동으로 취소하지 않는다.
5. 통과 후에도 운영 자동화는 꺼 둔다. 결과는 검사 시점에만 유효하다. 운영 라우트를 처음 등록하기 직전에 다시 확인한다. 실제 제작, 발송 및 라우트 설정은 별도 승인 대상이다.

### 판정과 조치

| verdict | 확인할 사항 |
|---|---|
| `NOT_INSTALLED` | 확장이 없다. 권한 건수가 0이어도 통과가 아니다. |
| `BLOCKED_TARGET` | 환경, 실행 계정 또는 행 접근 범위를 확인한다. 역할 체험 프로젝트의 결과를 운영 검증으로 사용하지 않는다. |
| `BLOCKED_MIGRATION` | 137번 원본과 적용 이력을 대조한다. 이력을 수정하거나 SQL을 재적용하지 않는다. |
| `BLOCKED_NONEMPTY` | 비활성 행을 포함해 라우트나 작업 이력이 있다. 삭제하지 말고 담당자와 기존 설정을 검토한다. |
| `BLOCKED_EXTENSION` | 버전, 스키마, 소유자, 소속 함수 19개, 관련 타입과 137번 호출 서명을 확인한다. 다른 버전은 별도 검토한다. |
| `BLOCKED_EXECUTE` | 아래 실행 권한 건수를 확인하고 소유자에게 제한을 요청한다. 자동화가 꺼져 있어도 함수 실행 권한 문제는 남는다. |
| `BLOCKED_OPERATOR` | `postgres_usage`와 `postgres_execute_both`를 확인한다. 운영자에게 스키마 접근 또는 필요한 함수 실행 권한이 빠져 있다. |
| `VERIFIED_DISABLED` | 현재 권한 기준을 충족하며 라우트와 작업이 비어 있다. 실제 네트워크 통신이나 JWT, 메일, 제작 동작을 검증한 결과는 아니다. |

오류, 빈 결과 또는 알 수 없는 값은 모두 중단 사유다. 여러 문제가 겹치면 표에 해당하는 항목을 확인한 뒤 다시 검사한다.

`public_execute`는 PUBLIC에 열린 함수 수다. `anon_execute`, `authenticated_execute`, `service_execute`는 각 역할이 실제 실행 가능한 함수 수이며 PUBLIC과 상속 권한을 포함한다. `other_execute`는 허용된 소유자와 운영자, 이미 집계한 역할 외에 실행 권한이 직접 부여된 함수 수다. 한 함수가 여러 열에 집계될 수 있다. 다섯 열 모두 0이어야 한다.

### 권한 조치 요청

지원팀에 판정 코드와 위 건수만 전달한다. 요청 범위는 `http` 확장 소속 함수로 한정한다. 소유자는 `supabase_admin`으로 유지하고 PUBLIC, `anon`, `authenticated`, `service_role` 및 기타 비허용 역할의 실행 권한을 회수하도록 요청한다. `postgres`에는 `extensions` 스키마 USAGE와 `extensions.http(extensions.http_request)`, `extensions.http_header(varchar,varchar)` 실행 권한이 필요하다. [관리형 역할](https://supabase.com/docs/guides/database/postgres/roles) 전환을 시도하거나 스키마 전체 권한을 변경하지 않는다. 키, JWT, 광고 원문과 작업 데이터는 보내지 않는다.

## 환경별 설정

| 항목 | Preview | 운영 |
| --- | --- | --- |
| Vercel 서버 NW_SLIDES_MODE | preview-v2 | production-v2 |
| Edge NW_SLIDES_LANE 및 NW_SLIDES_ENABLED | 둘 다 preview | 둘 다 production |
| Supabase 참조 | xghrctxjtjnnhnpqvzav | 승인된 독립 프로젝트 |
| 발신 설정 접두사 | NW_SLIDES_PV_ | NW_SLIDES_PROD_ |
| 비공개 버킷 | nw-slides-preview-v2 | nw-slides-prod-v2 |
| 메일 제목 뒤에 작업 UUID 추가 | Newavely Slides PREVIEW Approved v2 | Newavely Slides PRODUCTION Approved v2 |
| 본문 뒤에 같은 UUID 추가 | NEWAVELY-SLIDES-PV-APPROVED-V2 | NEWAVELY-SLIDES-PROD-APPROVED-V2 |

1. 운영에서는 서버와 Edge 양쪽에 `NW_SLIDES_PRODUCTION_REF`를 독립적으로 고정한다. Vercel의 실제 환경과 Supabase URL이 일치해야 한다. 역할 체험은 비활성 상태를 유지한다. Preview의 NW_SLIDES_MODE가 미설정이면 보관본만 조회한다. 명시적인 `off`는 둘 다 차단한다.
2. 해당 접두사 뒤에 `FROM`, `TO`, `GMAIL_APP_PASSWORD`를 붙인 설정은 각각 고정 발신자, 수신자, 전용 앱 비밀번호다. 비밀번호는 해당 Edge의 비밀 저장소에만 둔다. 작업 요청이나 메일로 주소를 지정하지 않는다. 메일에는 광고 본문, 인증 키, 저장소 주소를 포함하지 않는다.
3. 새 비공개 버킷의 객체 크기 상한을 5 MiB로 설정하고 PNG와 카탈로그 JSON만 받는다. 일반 사용자와 익명 사용자의 직접 조회 및 쓰기를 차단한다. 기존 승인된 24개 썸네일을 키가 페이지 번호이고 값이 JPEG Base64인 JSON 객체로 내보내 `catalog/templates.json`으로 등록한다. 원본 이미지 및 기존 사본을 패치에 포함하지 않았다. 이 파일의 정확한 바이트 해시를 Edge `NW_SLIDES_CATALOG_SHA256`에 등록한다.
4. Edge 함수 이름은 `nw-ads-v2`이며 반드시 `verify_jwt=true`로 배포한다. 137번은 DB 수신 호출에 해당 프로젝트의 활성 legacy anon 서명 JWT를 Authorization 헤더와 apikey 헤더로 붙인다. `nw_slides_v2.route.callback_anon_jwt`에는 프로젝트가 발급한 **익명** JWT만 등록하며 서비스 역할 키, 서명 비밀, 사용자 세션, 공개 문서 및 Git에는 저장하지 않는다. 로컬 검사는 issuer, role, ref 및 만료를 점검하고 실제 서명은 게이트웨이에서 검증한다. /ui는 별도의 실제 사용자 토큰과 팀 권한 및 승인본을 검증하며 /receive는 작업별 일회성 dispatch, 사본 ID, 환경 및 만료를 다시 검사한다. 유효하지 않은 JWT는 작업 생성·claim·전달을 차단한다. 키나 암호문, 임시 URL은 로그에 남기지 않는다.
5. `node scripts/render-slides-webhook.mjs`는 네트워크 호출 없이 채널별 등록 문안을 출력한다. 로컬에서 위 채널 값과 SUPABASE_URL, 고정 주소만 설정한다. 실제 비밀번호는 필요 없다. 출력에는 주소가 있으므로 공유 로그에 남기지 않는다. 각 환경마다 **별도의** Gmail message_added 웹훅에 정확한 발신자, 수신자, 제목 접두사를 설정해 등록한다. v1은 수정하지 않는다. 메일 원문에서 인증과 본문을 확인하기 전에는 어떤 DB 작업도 하지 않는다. 이 템플릿은 앱에 자동 등록되지 않는다.
6. 해당 프로젝트에만 DB 관리자가 `nw_slides_v2.route` 단일 행의 lane, project_ref 및 callback_anon_jwt를 검토해 등록한다. JWT 값은 절대 로그나 결과에 출력하지 않는다. enabled 기본값은 false다. 라우팅과 권한 및 비공개 설정 확인 후 Preview 행만 활성화한다. 앱에서 요청을 열기 전에 작업 함수 실행 계정이 허용된 DB 운영자임을 확인한다. 브라우저, anon, authenticated, service_role에 작업 함수 권한을 추가하지 않는다.

## Preview 판정 기준과 장애 대응

- 먼저 권한이 없는 계정, 미확정 주일, 이전 revision, 역할 체험, 잘못된 메일로 제작이 차단되는지 본다. 발송 승인을 받은 뒤 Preview의 빈 대기열에서 원하는 광고 카드의 ‘이 광고만 시험 제작’을 선택하고 확인창에서 한 장만 요청한다. 운영에서는 첫 요청에 한 장 선택을 허용하지 않는다. 일반 전체 제작은 그대로 유지한다. 사본 한 개와 검증된 1920×1080 PNG 하나를 확인하고, 동일 메시지 재처리 시 추가 사본이 생기지 않는지 본다. 별도 승인 후 여러 장과 부분 재제작으로 확장한다.
- `queued`, `uncertain`은 SMTP 응답이 확실하지 않을 수 있다. 자동 재발송을 하지 않는다. 동일 작업의 검증된 수신만 한 번 claim한다. 202는 수신 접수다. 0, 409 또는 응답이 불명확한 경우 다시 전달하지 않는다. 네트워크 호출이 이미 시작된 뒤 DB 연결 자체가 끊기면 SQL 트랜잭션도 롤백될 수 있으므로 작업 ID와 저장 상태를 먼저 대조한다.
- 작업 식별자로 stage, detail, records만 읽는다. 각 PNG의 순번, 템플릿, 경로, 크기, 1920×1080, SHA-256 및 verified를 대조한다. 부분 재제작 시 해당 작업 내부 순번과 주일 전체 순번이 다르다. `bundle.positions`로 매핑하고 `carry`로 이전 성공 건을 유지한다. 검증된 저장이 끝나도 예배운영팀의 최종 검토를 자동 완료하지 않는다.
- 6시간 이상 멈춘 건은 운영자가 처리 중인 작업이 없는지 먼저 확인하고 해당 환경과 작업 ID로 `nw_slides_v2.expire_job`을 호출해 남은 작업 키를 정리한다. 자동 정리 cron은 없다. 실패 시 명시적인 새 작업으로 누락된 장만 요청한다. 복원은 과거 원본 PNG를 읽어 해시를 재검증한 뒤 참조만 추가한다.
- **중단 및 복구** 시 해당 환경의 DB route.enabled를 false로 바꾸고 앱 NW_SLIDES_MODE를 off로 설정해 신규 접수를 차단한다. 진행 중인 사본·파일은 보존하고 저장 상태를 대조한다. Edge 실행을 차단하고 이전 앱 배포를 복원한다. 폐기된 v1 작업 테이블을 재생성하지 않는다. 새 테이블, 기존 파일, 웹훅을 삭제하거나 동일 주문을 자동 재발송하지 않는다. 복구 후 Preview 한 장 검증과 별도 운영 승인 전까지 운영은 꺼 둔다.

## 비용과 검증 범위

Preview 배포에서 실제 메일, 미리캔버스 사본 및 Storage 쓰기는 별도 검증 대상이다. 기존 30초 상태 조회 주기를 유지하며 활성 작업을 보고 있는 탭당 10분 약 20회다. 서식 목록 최초 요청 시 비공개 JSON 읽기 한 번이 추가된다. Edge에서 검증 후 파일을 저장하고 재다운로드한다. Vercel CPU 사용량과 실제 SMTP 지연은 측정하지 않았다.

## 머지 및 배포 확인

- PR의 모든 검사와 Preview 배포가 성공하더라도, `Validate` 로그의 `LAB_PR_BASE`가 머지 직전 main의 실제 HEAD와 정확히 일치할 때만 머지한다. 실행 도중 main이 갱신되면 최신 main과 제안된 머지 결과를 대상으로 새 검사를 실행한다. 오래된 성공 상태를 재사용하지 않는다.
- 코드 배포 성공은 운영 DB의 137번 적용 또는 운영 광고 제작 활성화 승인이 아니다. 운영 DB와 라우트는 별도 검토 전까지 변경·활성화하지 않는다.

## 선택적 DB pull 방식

140번은 기존 HTTP 확장의 설치·권한을 바꾸지 않는다. 새 route.transport 기본값은 http이며 기존 lane, 설정 및 기록은 그대로 유지한다. queue는 확장 없는 환경에서 선택하는 별도 전송 방식이다. 운영 설치 제안(#554)은 이 방식에 필요하지 않다.

### 흐름 및 권한

1. 승인된 앱 요청의 202는 신규 job 등록만 뜻한다. queue 모드에서는 Edge가 submit에서 SMTP 발송하지 않는다.
2. 서버 액션은 그 UUID와 lane만 Vercel Workflow에 전달한다. Workflow step 내부에서만 비밀과 프로젝트 설정을 읽는다. 브라우저가 닫혀도 durable sleep이 요청별 검사를 계속한다.
3. Edge queue-step은 동일 프로젝트의 서명된 익명 JWT 게이트웨이와 독립된 worker 비밀을 검증한다. service_role 전용 RPC가 정확한 job의 mail_attempt를 원자적으로 예약하고 해당 요청만 발송하도록 한다.
4. Gmail 인증·claim·사본 생성·bind·export는 기존 webhook 계약을 그대로 사용한다. 동일 deliver 함수는 queue route에서 URL 암호문만 RLS 비공개 packet 테이블에 원자적으로 넣고 202를 반환한다. 외부 URL이나 private key를 Vercel, 브라우저, webhook, 로그에 전달하지 않는다.
5. Edge RPC가 승인본, 작업자, 사본, lane, 만료, stage를 다시 검사하고 saving으로 전환하면서 한 번만 암호문과 private key를 Edge에 반환한다. DB의 private key와 dispatch는 기존 guard로 소거하고 packet은 같은 트랜잭션에서 삭제한다. 다운로드·PNG 검증·비공개 저장·해시·저장본 proof는 기존 saveFiles가 담당한다.
6. Workflow에는 wait/stored/failed/stop 상태만 돌아온다. 상태 조회는 재개해도 이미 예약한 SMTP나 소비한 packet을 재실행하지 않는다. SMTP/packet 인수 결과가 불명확할 경우 자동 발송·재전달하지 않는다. 실제 전송 권한이 없거나 승인이 변경되거나 만료되면 중단한다.

### 별도 승인 및 격리 배포

- 최신 main, 139번까지의 원장 및 140번 해시를 확인한 뒤 지정된 격리 DB approval을 별도로 받는다. 운영 마이그레이션은 별도 승인 없이 실행하지 않는다. 기존 테스트 DB나 운영 DB의 확장, 권한, 승인 기록을 덮어쓰지 않는다.
- Preview에만 DB 140을 적용하고, 해당 lane을 비활성화한 상태에서 compatible Edge와 앱 Preview를 검증한다. transport 전환은 비활성 상태이고 모든 기존 job이 terminal인 경우만 허용된다. 진행 중인 job을 삭제하거나 강제로 완료시키지 않는다. 원래 HTTP route를 변경하지 않는 별도 격리 대상부터 검증한다.
- Vercel 서버 NW_SLIDES_MODE=preview-v2-queue, Edge NW_SLIDES_TRANSPORT=queue. production-v2-queue는 운영이 독립적으로 승인된 뒤에만 사용한다. 기존 NW_SLIDES_ENABLED, lane, project, role-lab 제한, private bucket, SMTP 고정 주소, 승인된 카탈로그 및 verify_jwt=true 유지.
- 각 lane별 독립된 32-byte 랜덤 hex worker secret을 Vercel 서버와 해당 프로젝트 Edge secret에 NW_SLIDES_QUEUE_WORKER_SECRET으로 설정한다. 공개 env, workflow 인자, Git, 메일, SQL에 기록하지 않는다. 서버 NEXT_PUBLIC_SUPABASE_ANON_KEY는 해당 프로젝트의 만료되지 않은 legacy anon JWT여야 한다. secret 및 설정 생성·변경은 별도 승인 대상이다. service-role key를 콜백 인증으로 보내지 않는다.
- 모든 대상 앱/Edge/DB의 transport 일치 확인, DB route.enabled=false 확인, 기존 진행 작업 0건 확인과 권한 테스트 후에만 queue로 전환·활성화한다. 다른 기존 Preview webhook과 route는 수정하지 않는다. 승인 받은 실제 Preview 시험 제작 1건을 수행하고 PNG hash/시각 proof까지 확인하여야 운영 검토 가능하다.

### 실패와 비용

- 앱 submit 성공 후 Workflow 시작 응답이 끊기면 메일을 자동 발송/재시작하지 않는다. 정확한 job의 상태와 Workflow 실행을 조회하고 보내지 않았음이 확인되어도 명시적으로 복구·만료 후 신규 요청만 만든다.
- SMTP 예약 또는 packet 소비 후 Edge가 종료되면 상태는 queued/saving에 머무를 수 있다. 중복 부작용 방지를 위해 같은 작업을 자동 재시도하지 않는다. 기존 expire_job 및 검증된 기록 대조 절차를 따른다. 보관된 기존 PNG 및 미리캔버스 사본은 삭제하지 않는다.
- 첫 15분은 30초, 이후 최대 60초 간격으로 요청당 최대 375회, 기존 6시간 만료 조건까지 상태를 조회한다. 신규 요청이 없을 때에는 0회이며 전역 cron/상시 폴링을 추가하지 않는다. Workflow sleep은 대기 중 CPU를 점유하지 않지만 실행·DB·네트워크 사용량은 실제 Preview에서 측정해야 한다. 임시 PNG 링크 수명, 다중 PNG Edge 처리 시간, Workflow cold starts/실행 한도/비용은 실험 전에는 확인되지 않았다.
- 실제 운영 에러가 발생하면 route.enabled=false로 신규 접수·인수를 막는다. 앱 모드를 off로 변경하고 기존 데이터는 보존한다. 모든 활성 작업이 terminal임을 확인하고 별도 승인 후 route transport를 변경할 수 있다. 140을 되돌리기 위해 DB 테이블·기록을 삭제하거나 기존 http 확장 권한을 변경하지 않는다.
