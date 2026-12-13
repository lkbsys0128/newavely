# 데이터베이스 백업 운영 가이드

Newavely 운영 데이터에는 교적, 출석, 돌봄 기록처럼 민감한 정보가 포함됩니다. 백업은 반드시 암호화된 상태로만 외부에 보관합니다.

## 자동 백업

`.github/workflows/database-backup.yml`이 매주 월요일 11:00 UTC, 시애틀 기준 월요일 새벽 시간대에 실행됩니다.

백업 산출물:

- `schema.sql`: 현재 DB schema-only dump
- `full.dump`: `pg_dump --format custom`으로 생성한 전체 DB snapshot
- `manifest.txt`: 생성 시간과 복구 명령 힌트

위 파일들은 `tar.gz`로 묶은 뒤 GPG AES256 대칭키 방식으로 암호화됩니다. GitHub Actions artifact에는 `.tar.gz.gpg` 파일만 업로드되며, 평문 백업 파일은 workflow 안에서 삭제됩니다.

Artifact 보관 기간은 기본 30일입니다. 장기 보관이 필요하면 encrypted artifact를 내려받아 별도 안전한 저장소에 보관합니다.

Ubuntu 24.04 runner에서 `postgresql-client-17`을 설치하고 `/usr/lib/postgresql/17/bin`을 우선 사용합니다. Supabase PostgreSQL 17과 이전 `pg_dump` 16의 버전 불일치를 방지합니다. 서버 major 버전이 올라가면 클라이언트 버전도 함께 검토해야 합니다.

업로드 전에 두 덤프가 비어 있지 않은지, `pg_restore --list`로 custom dump를 읽을 수 있는지 확인합니다. 암호화 결과를 스트림으로 복호화해 원본과 비교하며 평문 복호화 파일은 만들지 않습니다. 이 검사는 실제 DB 복구 테스트를 대신하지 않습니다.

## GitHub Secrets

Repository Settings > Secrets and variables > Actions에 아래 secrets를 추가해야 합니다.

```txt
SUPABASE_DB_URL
BACKUP_GPG_PASSPHRASE
```

`SUPABASE_DB_URL`은 Supabase Dashboard에서 확인한 Postgres connection string입니다. 비밀번호가 포함되므로 GitHub Secret에만 저장하고 코드, README, 이슈, PR comment에 노출하지 않습니다.

권장 형식:

```txt
postgresql://postgres.[PROJECT_REF]:[PASSWORD]@[HOST]:5432/postgres?sslmode=require
```

Supabase에서 direct connection과 pooler connection이 모두 보이면, 백업에는 가능하면 direct connection을 우선 사용합니다. 네트워크 정책이나 플랜 제한으로 direct connection이 안 되면 session pooler connection을 사용합니다.

`BACKUP_GPG_PASSPHRASE`는 복구할 때도 필요합니다. 1Password 같은 password manager에 별도로 보관합니다.

## 수동 실행

GitHub Actions > Database Backup > Run workflow에서 언제든지 수동 실행할 수 있습니다.

첫 설정 후에는 반드시 한 번 수동 실행해서 artifact가 생성되는지 확인합니다.

## 복구 런북

### 1. 복구 범위와 시점 결정

- 담당자와 승인자를 지정하고 사고 발생 시각, 마지막 정상 상태, 복구할 데이터 범위를 기록합니다.
- 단일 항목 실수라면 앱의 복구 기능 또는 테스트 DB에서 추출한 해당 레코드 복구를 우선 검토합니다. 전체 DB 복원은 이후 정상 변경까지 잃을 수 있습니다.
- 주 1회 백업이므로 정상 실행 시에도 최대 약 7일의 변경이 빠질 수 있습니다. 실패가 이어졌다면 실제 손실 범위는 마지막 성공 백업부터입니다. 30일 artifact 만료 전에 별도 암호화 보관이 필요합니다.
- 운영 복구 전 쓰기 요청, cron, 새가족 동기화 등 외부 쓰기를 중단할 계획과 실패 시 되돌릴 계획을 승인받습니다. 현재 앱에 자동 유지보수 잠금이 있다고 가정하지 않습니다.
- **이 문서의 예시 명령은 격리된 테스트 대상용입니다. 운영 DB에 그대로 실행하지 않습니다.**

### 2. 백업 선택과 다운로드

1. GitHub 저장소의 **Actions > Database Backup**에서 성공한 실행을 선택합니다. 단순히 가장 최신 실행을 고르지 말고 사고 이전 시점인지 확인합니다.
2. 실행 브랜치, 커밋, 실행 시간(UTC), artifact 이름과 만료일을 기록합니다. 정기 실행은 기본 브랜치 workflow를 사용하므로 수정 PR의 수동 실행 성공과 정기 실행 적용은 구분합니다.
3. **Artifacts > `newavely-db-backup-...-encrypted`**를 다운로드합니다. GitHub가 제공한 ZIP을 풀면 `.tar.gz.gpg` 파일이 나옵니다. ZIP 자체가 DB 덤프는 아닙니다.
4. `BACKUP_GPG_PASSPHRASE`를 비밀번호 관리자에서 확인합니다. GitHub Secret은 저장된 값을 다시 보여주지 않습니다. 비밀번호를 바꿔도 옛 백업의 암호는 바뀌지 않으므로 백업별 암호 버전을 보관합니다.

암호화 파일을 보관할 때 SHA-256도 기록합니다. 이 해시는 이후 파일 변조/손상 비교용이며 최초 파일의 진위를 보장하지는 않습니다.

```bash
shasum -a 256 /absolute/path/backup.tar.gz.gpg
```

### 3. 격리된 작업 공간에서 복호화

암호화된 디스크의 로컬 작업 공간을 사용하며 Git 저장소, 공유 폴더, 자동 클라우드 동기화 폴더는 피합니다. PostgreSQL 17의 `pg_restore`, `psql`, GnuPG가 필요합니다. 아래 명령은 같은 터미널 세션에서 순서대로 실행합니다.

```bash
umask 077
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/newavely-restore.XXXXXX")"
chmod 700 "$WORK_DIR"
pg_restore --version
gpg --output "$WORK_DIR/backup.tar.gz" --decrypt /absolute/path/backup.tar.gz.gpg
```

암호는 GPG 프롬프트에 입력합니다. 명령행 인자, 채팅, 로그에 붙여넣지 않습니다. GPG가 실패하면 생성된 불완전 파일을 사용하지 말고 중단합니다.

```bash
tar -tzf "$WORK_DIR/backup.tar.gz"
```

목록에 예상한 단일 `newavely-db-backup-.../` 디렉터리와 `schema.sql`, `full.dump`, `manifest.txt`만 있는지 확인합니다. 절대 경로, `..`, 예상하지 않은 파일은 중단 사유입니다. 확인 후 압축을 풉니다.

```bash
tar -xzf "$WORK_DIR/backup.tar.gz" -C "$WORK_DIR"
BACKUP_DIR="$WORK_DIR/newavely-db-backup-YYYY-MM-DDTHH-MM-SSZ"
test -s "$BACKUP_DIR/full.dump"
cat "$BACKUP_DIR/manifest.txt"
pg_restore --list "$BACKUP_DIR/full.dump" > "$WORK_DIR/archive-list.txt"
```

`BACKUP_DIR`의 날짜 부분은 실제 폴더명으로 바꿉니다. 오류가 없고 예상 테이블이 archive 목록에 있어야 다음 단계로 진행합니다. **목록 검사와 복호화 성공만으로 복구 가능 판정을 내리지 않습니다.**

### 4. 복구 대상 준비와 제약 확인

현재 파일은 일반 `pg_dump` 결과이지 Supabase 프로젝트 전체 이미지가 아닙니다.

- `full.dump`에는 덤프 계정이 읽은 DB 객체·데이터가 포함됩니다. `schema.sql`은 별도의 실행에서 만들어져 full dump와 정확히 같은 시점은 아닙니다. 전체 복원에는 `full.dump`만 사용하며 `schema.sql`을 먼저 적용하지 않습니다.
- `--no-owner --no-acl`로 생성하므로 소유권과 GRANT/REVOKE는 복원되지 않습니다. 전역 DB 역할·비밀번호도 별도입니다. RLS 정책이 있더라도 역할, 테이블/RPC 권한, 함수 소유자를 검증해야 합니다.
- Supabase의 `auth`/`storage` 관리 스키마, 확장, 사전 정의 역할과 함수 때문에 빈 일반 PostgreSQL에 그대로 복원하면 실패할 수 있습니다. 새 Supabase 프로젝트도 이미 관리 객체가 있으므로 무조건 전체 덤프를 덮어쓰면 안 됩니다.
- Storage 실제 파일, Vercel 환경 변수, Google OAuth·Sheets 설정, Edge Function 코드 등은 이 DB 덤프만으로 복구되지 않습니다. 프로젝트 간 이동에서는 Supabase 암호화 키 의존 데이터도 별도 확인해야 합니다.

우선 PostgreSQL 17과 필요한 확장·역할을 갖춘 **격리된 테스트 환경**을 준비합니다. 운영 데이터가 들어가므로 접근을 제한하고 이메일, 웹훅, cron 등 외부 전송을 비활성화합니다. 대상 주소가 운영 프로젝트와 다른지 두 사람이 확인합니다.

Supabase 관리 객체 충돌이 예상되면 archive 목록을 검토하고 복구 대상 객체 목록을 별도로 승인받습니다. `public`만 골라 복원하는 것은 `auth.users` 등 외부 의존성을 해결한 전체 복구가 아닙니다. 오류를 무시하거나 운영 DB의 관리 스키마를 삭제해서 통과시키지 않습니다.

### 5. 테스트 복원

아래는 **필요 의존성이 준비되고 복원 객체가 아직 없는 테스트 DB**용 예시입니다. `PGSERVICE`는 로컬 `pg_service.conf`의 테스트 전용 항목이며 운영 접속 정보와 분리합니다. DB 비밀번호는 `-W` 프롬프트로 입력합니다. 원격 연결은 서비스 설정에 `sslmode=require`를 지정합니다.

```bash
export PGSERVICE=newavely_restore_test
psql -X -W -v ON_ERROR_STOP=1 -c 'select current_database(), current_user, inet_server_addr(), version();'
```

서비스 설정의 호스트/프로젝트 ref와 위 결과가 승인한 테스트 대상인지 확인한 다음 실행합니다.

```bash
pg_restore -W \
  --dbname "service=$PGSERVICE" \
  --single-transaction \
  --exit-on-error \
  --no-owner \
  --no-acl \
  "$BACKUP_DIR/full.dump" \
  > "$WORK_DIR/restore.stdout.log" 2> "$WORK_DIR/restore.stderr.log"
```

종료 코드가 0이어야 합니다. 이 예시는 기존 객체를 지우는 `--clean`을 사용하지 않습니다. 실패하면 오류와 의존성을 검토한 뒤 새 테스트 대상에서 다시 시작합니다. `--single-transaction`은 해당 복원 명령의 DB 변경을 원자적으로 처리하지만 외부 서비스 설정을 되돌려주지는 않습니다. 복원 로그에도 개인정보가 포함될 수 있으므로 공개 이슈에 원문을 올리지 않습니다.

### 6. 복원 후 검증

- `members`, `groups`, `attendance_events`, `attendance_records`, `new_family_applicants`, `prayer_meetings`, `prayer_templates`, `audit_logs`의 건수·최근 날짜·참조 관계를 확인합니다. 정상 백업 시점의 수치와 비교하며 운영 원본이 이후 변경된 경우 현재 건수와 단순 비교하지 않습니다.
- UUID, foreign key, unique 제약, 시퀀스, 인덱스, RLS 활성 상태와 정책, RPC 정의와 실행 권한을 확인합니다.
- owner/admin/leader/staff/assistant/welcome/member 계정의 조회·변경 경계를 테스트합니다. 순장·부순장의 다른 순 출석 변경 거부, 웰컴팀의 제한된 추가 출석 변경을 포함합니다.
- 익명은 최신 기도회·공개 링크만 읽고 수정할 수 없는지, 가입 대기는 운영 페이지를 조회·수정할 수 없는지 확인합니다.
- 멤버·새가족 상세, 출석 통계, 기도회 다중 링크·템플릿, 로그인·계정 연결과 감사 로그가 정상인지 테스트합니다. 테스트 계정 제외 통계도 비교합니다.
- 접근 권한 복원을 위해 저장소의 검토된 스키마/마이그레이션을 참고합니다. 모든 migration을 무조건 재실행하거나 `GRANT ALL`로 오류를 덮지 않습니다.

테스트 DB의 쓰기 검증만 수행하고 운영 데이터로 테스트 기록을 만들지 않습니다. 복원 시간과 검증 결과를 남긴 뒤에만 운영 복구 승인 단계로 넘어갑니다.

### 7. 운영 복구와 실패 시 대응

1. 승인자에게 복구 시점, 예상 데이터 손실, 대상 프로젝트, 검증 결과, 작업 시간과 되돌리기 계획을 확인받습니다.
2. 사용자에게 변경 중단을 알리고 앱·cron·동기화·관리자 SQL 등 모든 쓰기 경로를 중단합니다. 중단 여부를 확인합니다.
3. 가능하면 현재 상태의 새 암호화 백업을 생성하고 별도로 보존합니다. 손상됐더라도 사고 이후의 정상 변경을 추출할 수 있습니다. 백업 불가 시 그 위험을 승인자에게 알립니다.
4. 검증된 별도 프로젝트로 복원 후 전환하는 방식을 우선 검토합니다. 같은 DB에 복원해야 한다면 테스트한 전용 명령/객체 목록을 승인받습니다. manifest의 `--clean` 힌트는 실행 승인이 아니며, 이 문서는 운영용 파괴적 일괄 명령을 제공하지 않습니다.
5. 새 프로젝트 전환 시 앱 URL/키, OAuth callback, service role, cron, Sheets 연동, Storage 등을 확인합니다. 오래된 앱 버전과 복구 스키마가 맞는지도 확인합니다.
6. 쓰기가 중단된 상태에서 6단계 검증을 수행하고 승인 후 재개합니다. 실패하면 쓰기를 재개하지 않고, 보존한 이전 프로젝트/백업과 검증된 되돌리기 계획을 사용합니다. 재개 후 발생한 새 쓰기를 무시한 단순 역전환은 금지합니다.
7. 복구 후 새 백업을 실행하고 다음 정기 실행도 성공했는지 확인합니다.

### 8. 정리와 기록

검증에 사용한 평문 압축 파일·덤프·로그와 임시 DB를 삭제하고 접근 권한을 회수합니다. 삭제 전 정확한 작업 경로를 확인하며 wildcard 삭제는 피합니다. SSD에서는 `shred`로 완전 삭제를 보장할 수 없으므로 처음부터 암호화 디스크와 제한된 보관 기간을 사용합니다. 암호화 원본과 필요한 복구 암호는 보존 정책에 맞춰 별도 보관합니다.

운영 기록에는 아래만 남기고 개인정보·키·비밀번호는 넣지 않습니다.

```text
사고/훈련 일시 및 담당자·승인자:
백업 run URL / 브랜치 / 커밋 / artifact / UTC 생성 시각:
암호화 파일 SHA-256 / 암호 버전 식별자(값 아님):
대상 환경 식별자 / PostgreSQL 버전:
복구 범위 / 예상 데이터 손실 / 소요 시간:
덤프·복호화 검사 / 실제 복원 / 권한·기능 검증 결과:
운영 전환 여부 / 되돌리기 계획 / 쓰기 재개 시각:
임시 데이터 삭제 확인 / 후속 조치:
```

최소 분기 1회와 큰 스키마 변경 후 복구 훈련을 수행합니다. 현재 확인된 성공 실행은 [39561918463](https://github.com/lkbsys0128/newavely/actions/runs/39561918463)이며 덤프 생성·목록 검사·암호화 왕복 비교·업로드만 검증했습니다. **실제 DB 복원 훈련은 아직 완료하지 않았습니다.**

### 자동 복원 훈련과 최근 결과

GitHub Actions의 Database Backup → Run workflow에서 `restore_test`를 켜면 새 백업을 업로드한 뒤 동일한 artifact를 다시 다운로드합니다. 기본값은 꺼짐이며 정기 백업에는 영향을 주지 않습니다.

`scripts/verify-backup-restore.py`는 암호화 파일의 SHA-256 비교, 복호화, 안전한 압축 해제, dump 목록 검사를 수행합니다. 이후 네트워크가 차단된 임시 PostgreSQL 17 컨테이너에 전체 dump 복원을 시도하고, 성공한 경우에만 멤버·새가족·출석 이벤트·출석 기록 테이블의 건수를 확인합니다. 운영 DB URL을 받지 않으며 오류 원문이나 데이터 행을 출력하지 않습니다. 실패해도 컨테이너와 평문 임시 파일을 정리합니다.

복원 전 archive TOC의 확장 목록을 대상의 `pg_available_extensions`와 비교합니다. 누락된 확장이 있으면 실제 복원 전에 실패하며, 확장을 제외하거나 부분 성공으로 바꾸지 않습니다. 이 사전 검사는 확장 버전·설정·다른 관리 객체 의존성까지 보장하지 않으며 실제 복원의 오류 중단 검증도 유지합니다.

컨테이너에는 고유 이름과 소유 라벨을 부여하고 ID를 작업 폴더에 기록합니다. 스크립트의 `finally`와 workflow의 `--cleanup` 경로에서 해당 컨테이너만 삭제합니다. 다른 컨테이너나 잘못된 ID는 삭제하지 않습니다. Docker 정리에 실패하면 성공으로 숨기지 않고 실패 상태와 식별 파일을 남기므로 작업자가 정리를 확인해야 합니다. 정상·오류 종료 모두 평문 작업 폴더를 제거하며 강제 종료 시 workflow 정리가 보완합니다.

호스트 포트와 마운트 없이 `--network none`을 유지하며 CPU 2개, 메모리 1GiB, 프로세스 256개와 데이터 디렉터리 tmpfs 1GiB로 제한합니다. 제한 초과는 검증 실패입니다. 백업 크기가 커지면 제한을 검토하되 운영/공유 DB로 대체하지 않습니다. 외부 명령은 기본 5분, 복원은 10분 제한을 두며 시간 초과 시에도 비공개 출력을 로그로 보내지 않습니다.

2026-10-21 UTC [실행 39567562887](https://github.com/lkbsys0128/newavely/actions/runs/39567562887) 결과:

- 다운로드 파일 SHA-256 일치: 통과
- 복호화·압축 해제·dump 목록 읽기: 통과
- 전체 복원: 실패. 일반 PostgreSQL 이미지에 `supabase_vault` 확장이 없음
- 복원 후 테이블 건수·참조 관계·권한 검사: 미실행
- 운영 DB 변경: 없음

이는 백업 파일 손상 증거가 아니라 복원 환경 의존성 문제입니다. 그렇다고 복구 가능성이 입증된 것도 아닙니다. 다음 훈련은 해당 확장과 관리형 객체 의존성을 갖춘 별도 Supabase 호환 환경에서 진행해야 합니다. 확장을 무작정 제외하거나 부분 복원 성공을 전체 복원 성공으로 처리하지 않습니다. 현재 자동 훈련은 이 의존성이 해결되기 전까지 실패를 표시합니다.

### 2026-12-08 검증 보강 (검토용 브랜치)

- GitHub 실행 메타데이터를 다시 조회한 최근 정기 백업 5회는 성공입니다. 최신은 [47953084709](https://github.com/lkbsys0128/newavely/actions/runs/47953084709)입니다. artifact 내용은 다운로드하지 않았고 운영 백업 작업을 새로 실행하지 않았습니다.
- `python3 test/backup_restore_test.py`: 표준 라이브러리 기반 10개 테스트. 안전한 압축 해제, 오류 출력 비공개 처리, 확장 사전 검사, 실패 정리, 다른 컨테이너/심볼릭 링크 보호를 검사합니다. `npm test`에서도 실행됩니다. Python 3.11 이상이 필요합니다.
- `python3 scripts/audit/verify-restore-fixture.py`: Docker의 로컬 `postgres:17.6` 이미지로 합성 DB를 만들고 custom dump 전체를 별도 컨테이너로 복원했습니다. 네 개 핵심 테이블의 행, RLS 활성·정책, 함수, 외래키, identity 시퀀스와 감사 트리거 동작이 통과했습니다.
- 같은 합성 DB에 테스트 전용 확장을 추가한 dump는 빈 대상에 쓰기 전에 정확히 거부됐습니다. 성공·실패 컨테이너와 작업 파일이 제거됐고 잔여 테스트 컨테이너는 0개였습니다.
- 로컬 호스트의 `pg_restore`는 16.4였으므로 합성 검사에서는 컨테이너의 PostgreSQL 17 클라이언트로 TOC를 읽었습니다. workflow의 PostgreSQL 17 클라이언트 설치는 그대로 유지합니다.
- 이번 검증은 **실제 운영 dump 복구, GPG 암복호화 재실행, GitHub artifact 다운로드 왕복, Supabase Auth 로그인, 전체 역할별 접근권한 복원, Storage 바이너리 복구를 입증하지 않습니다.** `--no-owner --no-acl` 백업의 기존 제약도 그대로입니다.
- Storage 파일은 DB 백업에 포함되지 않으므로 별도 백업·복구 정책이 필요합니다. [Supabase 공식 안내](https://supabase.com/docs/guides/platform/backups)도 Storage 메타데이터와 실제 파일을 구분합니다.

운영 반영은 별도 승인 후 PR을 병합해야 합니다. SQL·환경변수·백업 주기·보관 기간 변경은 없습니다. 필요하면 해당 커밋을 되돌려 기존 수동 복구 훈련 경로로 복귀할 수 있습니다. 이후 Supabase 호환 복구 환경을 준비하고 승인된 실제 artifact로 전체 복구 훈련을 완료하기 전까지 복구 가능 판정이나 RTO 달성 주장을 하지 않습니다.

### 암호화 복원 경로 추가 검증 (2026-12-08)

검토용 workflow는 GPG 비밀번호를 명령행 인자가 아닌 `--passphrase-fd 0`과
표준입력으로 전달합니다. 프로세스 인자에 비밀번호를 남기지 않기 위한 변경이며,
기존 GitHub Secret·암호화 형식·일정·보관 기간은 그대로입니다. 운영 workflow는
PR 병합 전까지 변경되지 않습니다.

합성 복원 스크립트가 기존 로컬 PostgreSQL 17.6 이미지 안의 GnuPG 2.4.7을
사용해 아래 경로를 실제 실행했습니다. 비밀번호는 매 실행 임시 난수이며 운영
암호나 데이터는 사용하지 않습니다.

- custom dump와 schema/manifest를 tar.gz로 묶고 AES256으로 암호화
- 로컬 복사본의 SHA-256 일치, 변조된 복사본의 불일치 확인
- 잘못된 비밀번호 거부, 올바른 비밀번호로 복호화, 압축 해제 후 dump 바이트 일치
- 복호화한 dump 전체 복원과 RLS·정책·함수·외래키·감사 트리거·시퀀스 확인
- 필요한 확장이 없으면 복원 전에 차단, 성공·실패 컨테이너와 임시 파일 정리

Python 회귀 검사 11개와 workflow 쉘 블록 6개의 구문 검사가 통과했습니다.
이는 GitHub 업로드/다운로드가 아닌 **로컬 파일 왕복**이며, 실제 운영 백업,
Supabase Auth 로그인·Storage 파일 복구·운영 RTO를 검증한 것은 아닙니다.

### 읽기 전용 백업 상태 점검 명령

```sh
node scripts/audit/check-backup-health.mjs
```

기존 `gh` 인증으로 실행 이력·작업 단계·artifact 메타데이터만 조회합니다.
백업 실행, 다운로드, 복호화, DB 접속, 환경변수나 알림 설정 변경은 하지 않습니다.
8일 이내 성공 백업, 같은 실행의 암호화 artifact, 유효한 만료일과 파일 크기,
덤프·암호화·업로드 단계의 성공을 각각 확인합니다. 최신 실패/진행 중 실행,
2일 이내 파일 만료, 최신 백업의 복원 단계 미검증은 별도 주의 상태입니다.

- `ok`: 조회한 항목 통과. Supabase 전체 복구 가능 판정은 아닙니다.
- `attention`: 사용 가능한 백업은 있으나 주의 항목이 있습니다. 종료 코드 0.
- `blocked`: 최근 성공/유효한 파일/필수 단계 증거가 없습니다. 종료 코드 1.
- 메타데이터 조회·해석 실패: 종료 코드 2. 정상으로 처리하지 않습니다.

자동 스케줄이나 알림 연결은 추가하지 않았습니다. 2026-12-08 재확인 결과,
최근 정기 백업 7회가 성공했고 최신 파일은 957,275바이트로 보관 중이며
2027-01-07 00:22:47 UTC(Seattle 1월 6일 오후 4:22)에 만료됩니다.
최신 실행 시작은 2026-12-08 00:22:10 UTC(Seattle 12월 7일 오후 4:22)로,
선언된 월요일 11:00 UTC보다 약 13시간 22분 늦습니다. 선언된 Cron 시각을
실제 완료 시각으로 대신하지 않습니다. 최근 실행의 복원 단계는 skipped여서
스크립트는 `restore_not_verified_for_latest_backup` 주의를 반환했습니다.
이 점검은 파일 내용이나 실제 복구 여부를 검증하지 않습니다.

### 참고 문서

- [PostgreSQL 17 pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html): 아카이브 검사, 트랜잭션, 오류 중단, 기존 객체 삭제 옵션.
- [Supabase 백업·복구 안내](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore): 관리형 프로젝트 이전과 별도 설정. 이 문서의 Supabase CLI 전용 dump 절차를 우리 custom-format 파일에 그대로 적용하지 않습니다.

## 운영 원칙

- 평문 백업 파일을 GitHub artifact, Slack, 이메일, 로컬 Downloads 폴더에 오래 두지 않습니다.
- 복구 테스트 후 평문 파일은 삭제합니다.
- 백업 암호와 Supabase DB 비밀번호는 같은 값을 쓰지 않습니다.
- 누가 백업을 다운로드했고 어디에 장기 보관했는지 운영 메모를 남깁니다.
- 스키마 변경이 큰 PR을 merge하기 전에는 수동 백업을 한 번 실행합니다.

## 추후 개선 TODO

- Supabase Storage 또는 별도 object storage에 장기 encrypted backup 보관
- 월 1회 복구 테스트 결과를 GitHub Issue 또는 운영 문서에 기록
- 백업 성공/실패 알림을 이메일 또는 Slack/Discord로 전송
- Production DB와 별도 staging DB를 만든 뒤 restore rehearsal 자동화
# December 10, 2026 validation refresh

PR #267 was refreshed against main `d4f3773`. Fresh checks passed: 392 Node
tests, typecheck, production build, targeted JavaScript lint, 11 Python tests,
and syntax checks for all six workflow shell steps.

The synthetic encrypted archive round trip and network-isolated PostgreSQL 17.6
restore passed again, including wrong-passphrase rejection, tamper detection,
missing-extension preflight, RLS/policy/RPC/FK/trigger/identity checks and cleanup.
No rehearsal containers remained. This did not download or decrypt real backups.

Read-only GitHub metadata still identifies successful run `47953084709`
(`2026-12-08T00:22:10Z`) and one retained encrypted artifact. The check reports
`attention` solely because restoration of that latest real backup is unverified.
It does not report a failed backup or prove full Supabase Auth/Storage recovery.
No scheduled workflow, secrets, production database or deployment was changed.

## 실제 운영 백업 격리 복구 검증

2026-12-13 UTC에 2026-12-08 운영 백업 실행 `47953084709`의 기존 암호화
파일 `16120616043`을 표준 GitHub Actions 러너에서 검증했습니다. 보관 파일
SHA-256, GPG 복호화와 안전한 압축 해제, 필수 확장 확인을 통과했습니다.
공식 Supabase PostgreSQL 이미지 `17.6.1.136`에 custom-format 덤프 전체를
단일 트랜잭션으로 복구했습니다. 대상 컨테이너의 네트워크와 호스트 포트는
차단했습니다. 복구된 멤버, 새가족, 출석 이벤트, 출석 기록을 조회했습니다.
운영 DB에 접속하지 않았고 새 백업을 생성하지 않았습니다.

첫 실행 `49057820916`은 러너의 PostgreSQL 클라이언트가 덤프 목록 검사에
실패했습니다. 복구 이미지의 클라이언트를 사용한 두 번째 실행
`49057914981`은 복구와 리소스 정리를 통과했습니다. 둘 다 결과물 업로드는
0건입니다. 저장소의 백업 상태 도구가 임시 복구 실행을 운영 백업으로
오인할 수 있어 임시 실행 기록과 브랜치를 정리했습니다.

이 결과의 범위는 기존 PostgreSQL 백업 파일입니다. 실제 Auth 로그인,
Storage 파일 바이트, 백업에 포함되지 않은 역할·권한의 재구성은 별도
검증 대상입니다. 무료 표준 러너를 사용했습니다.

### 독립 복구 기록으로 백업 상태 확인

기본 점검은 `scripts/audit/backup-restore-evidence.json`에 있는 확인 기록을
읽습니다. 별도 기록을 검토할 때는
`node scripts/audit/check-backup-health.mjs --restore-evidence <file.json>`을
사용합니다. JSON에는
`scope` (`postgresql-dump`), `runId`, `artifactId`, `digest`
(GitHub의 `sha256:` 값), `verifiedAt` (UTC 시각)을 넣습니다.
이 값은 실제 복구 성공을 확인한 뒤 기록합니다.

도구는 기본 브랜치의 최신 성공 백업, 보관 중인 파일의 ID와 SHA-256을
대조합니다. 파일 또는 백업 실행이 바뀌면 이 기록은 적용되지 않습니다.
보고서에서 `restoreVerificationSource`로 백업 워크플로 단계
(`backup-workflow`)와 별도 운영자 확인 (`operator-record`)을 구분합니다.
