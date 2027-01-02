# Role experience (isolated Preview)

## What it does

An authenticated, registered **owner** can open the role experience link in Permissions. A dedicated Preview uses a separate Supabase project containing fictional accounts and groups. Switching signs in as a real fixture account, so navigation, server actions, RLS, group scope, and registration gates use the existing application code. It is not a client-side role override and does not change the operator's production role.

The top bar selects owner, admin, leader, staff, assistant, welcome, member, pending, or guest. Staff/assistant/member fixtures exist in two groups. Switching reloads the document to discard privileged router caches and unsaved forms. **Return to owner** signs out the local test session, clears the controller cookie, and opens production Permissions; the production session on the other hostname is unchanged.

For the poster studio, use a synthetic account assigned to the Service team and open Weekly announcements > Role Lab sample. This opens the same editor and per-slide archive dialog with sample copy and designs. Applying a design retains the current announcement copy. Nothing is saved or published, no AI request is sent, and the production archive remains disabled.

## Automatic sync after merge

Automatic sync is disabled. Production CI and deployments do not connect to or update the role lab. The dedicated Preview may be behind production until a separately requested manual sync.

Production launches the stable branch URL `https://newavehub-git-feature-role-lab-and-touch-consistency-newave-hub.vercel.app/role-lab`. Keep this branch and its Preview-only environment. Do not replace the launch URL with a deployment-specific URL or point the lab at production Supabase.

- Only an explicit **Run workflow** of **Sync role lab** on main can publish. A read-only gate checks the current main SHA and a successful **Validate** push run for that exact SHA; the script then waits for the production Vercel status. PRs, failed checks, forks, stale SHAs and manually dispatched validation do not publish. Deployment uses the built-in repository token and isolated test URL. A separate post-verification step can retire temporary SQL approvals.
- The dedicated branch is deployment-only. Its new commit has the prior preview and verified main commit as parents and the exact main file tree. The non-forced update triggers the Vercel Preview. A separate status check waits for that deployment. Do not merge this branch back into main or auto-delete it.
- The sync reads the static public `/api/release-features` from newavely.com without credentials. It accepts only the validated commit revision and an exact set of public booleans. The mirror commit subject carries the canonical snapshot (e.g. `flags=memberExperience:1`). Keep Vercel system environment variables enabled at build and runtime, including `VERCEL_GIT_COMMIT_MESSAGE`, SHA and ref. The lab ignores stale per-branch flag values. Changing Vercel settings or releasing main alone does not trigger sync: dispatch manually after the verified main release.
- The Preview build rejects invalid snapshots, a missing lab marker, the wrong Supabase project or enabled external effects. With member experience on, the sync checks the isolated DB policy after migrations and again after deployment; it does not grant access or turn the DB policy on. A disabled policy requires separate review. The job rechecks the branch, deployment status and production snapshot. Failures surface in Actions.
- For a new app setting classify it in `test/role-lab-env.test.mjs` as platform, isolated or external. Only reviewed, non-sensitive boolean features belong in `sharedFlags` in `src/lib/release-features.mjs`; update the declaration, tests and `.env.example`, and use `releaseFeatures(process.env)` on the server. Never mirror credentials, accounts, endpoints, infrastructure settings or external integrations. An unclassified key fails validation.
- Recovery: review a failed run before retrying. For transient errors, re-run **Sync role lab** for the latest successful main push. If the branch already points to that version, the job checks deployment status without duplicating the commit. If Vercel failed, fix the Preview and redeploy that commit first. If the branch diverged, preserve and review its changes before restoring the mirror; do not force-push.

## Migration replay prevention

- 137번부터 `node scripts/migration-guard.mjs NNN_name.sql`로 생성합니다. 검사 구문은 이력의 일부이므로 수정하지 않습니다. 본문에서 트랜잭션을 시작하거나 종료하지 않습니다. PR 검사는 수동 승인 여부와 관계없이 이 규칙을 확인합니다. 역할 체험 자동 분류는 정확히 일치하는 검사 구문만 제외하고 본문을 심사하며, 승인 해시와 실제 실행은 파일 전체 기준입니다.
- 적용 전 대상 프로젝트, 최신 번호, 승인한 파일의 SHA-256과 동일 번호의 기존 기록을 확인합니다. 운영은 명시적으로 승인한 경우에만 Supabase `apply_migration`에 확장자를 뺀 파일명과 전체 SQL을 한 번 보냅니다. 번호별 잠금, 본문, 플랫폼 이력 기록이 같은 READ COMMITTED 트랜잭션에 있어야 합니다. SQL Editor, 개별 문장 실행, 자동 재시도는 사용하지 않습니다. 역할 체험은 기존 동기화 작업으로만 적용합니다.
- 타임아웃, `NEWAVELY_MIGRATION_BUSY`, `NEWAVELY_MIGRATION_ALREADY_APPLIED`는 재시도 신호가 아닙니다. 기존 실행 종료 후 `supabase_migrations.schema_migrations`의 번호·이름·버전·저장된 SQL을 확인합니다. 단일 원문이면 SHA-256을 비교하고, 분할 저장이면 전체 문장을 대조합니다. 역할 체험은 `role_lab_sync.applied`의 번호·파일명·해시도 확인합니다. 실제 함수 정의·권한·스키마까지 일치하면 완료입니다. 충돌이나 불명확한 결과는 중단하고 조사합니다. 반영되지 않았고 롤백이 확인된 경우에만 다시 적용합니다.
- 과거 136번까지는 소급 변경하지 않습니다. 과거 SQL이나 보호 구문을 우회한 실행은 차단되지 않습니다. 시스템 이력과 인덱스를 수정하지 않습니다. 이력 조회 권한이 없거나 격리 수준이 맞지 않으면 실행하지 않습니다. 빈 로컬 테스트 DB에서는 플랫폼 이력 테이블(version text, name text, statements text[])을 테스트 픽스처로 준비합니다. 신규 설치용 `db/schema.sql`에는 이 구문을 복사하지 않습니다.

## Test database migrations

The isolated psql process uses `verify-full` with [Supabase's public CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) in `scripts/supabase-prod-ca-2021.crt`. Before rotation or expiry (April 26, 2031), verify the replacement via **Database Settings > SSL configuration** on the test project, update the CA and its test together, and confirm a read-only connection from Actions. Do not disable hostname verification.

1. **One time, already initialized on xghrctxjtjnnhnpqvzav.** On a rebuilt role lab only, verify its schema through 074 and its synthetic fixtures, identity RPC and four restrictive policies first. Run `scripts/role-lab-ledger.sql` there once. It records a digest of the existing numbered files (not a replay or a claim of full schema parity). Never run it against production or reset the ledger to resolve drift.
2. Set the GitHub Actions repository secret `ROLE_LAB_DB_URL` to the **test** Session pooler URI: `postgresql://postgres.xghrctxjtjnnhnpqvzav:<encoded-password>@<pooler-host>:5432/postgres`, without query options. Not a Vercel variable. Only the 074 baseline can sync without this secret; the first new migration blocks until configured. No fallback to the backup URL.
3. Append consecutive `db/075_name.sql`, `076_...`, etc. Do not edit historical migrations. Update `db/schema.sql` for clean installs, never as an incremental script. Run `MIGRATION_PR_BASE=$(git rev-parse origin/main) node scripts/production-migration-review.mjs` on committed changes to reproduce production PR integrity checks. A schema-only edit, history edit, missing guard or transaction control fails **Validate** before merge. Role-lab-specific digest review is separate and required only for manual lab sync; inspect pending files against the lab ledger. Use backward-compatible changes: database work commits before the Preview push and is not undone by deployment failure.
4. **Separate approval:** inspect every reported file including RLS, grants and effects on test accounts. Do not approve external actions, transaction control, privileged cross-database operations or psql commands. Set the GitHub Actions repository **variable** `ROLE_LAB_SQL_APPROVALS` to whitespace-separated `075_name.sql:<lowercase SHA-256>` entries for reviewed files only. Check each key against `shasum -a 256 db/075_name.sql`. Keep approved digests through a separately requested manual **Sync role lab**; production Validate does not consume them. For a missed approval after merge (`LAB_REVIEW_REQUIRED`), rerun the most recent main sync. Check the cleanup result after success; changed bytes require new approval. Never put credentials here.
5. Each run checks the entire ledger prefix under a lock and executes the pending batch in a single PostgreSQL DO statement. Failed SQL, changed protections or missing approvals roll back the batch and block the branch. For `LAB_HISTORY_MISMATCH`, compare filenames and hashes against the ledger and restore immutable history. For `LAB_GUARD_FAILED`, review test-only fixtures and policies. Fix the cause before retrying. A committed batch is skipped on retry.

### Temporary approval cleanup

1. Install the private [Newavely Role Lab Cleanup app](https://github.com/settings/apps/newavely-role-lab-cleanup) on **only** `lkbsys0128/newavely`, with **Variables: Read and write** and mandatory read-only Metadata. No webhooks or user authorization. The token inherits app permissions, which cover all repository variables, so never expand this app's grants. The public client ID is pinned in the workflow. Store its PEM only in the repository [Actions secret](https://github.com/lkbsys0128/newavely/settings/secrets/actions) `ROLE_LAB_APP_PRIVATE_KEY`, not in Vercel, PR inputs or variables.
2. Only after the expected Preview, main revision, flags and DB policy pass, the trusted sync checks manual approvals against the complete verified checkout (075 onward), not just the latest diff. This includes earlier approvals left behind by failed syncs, even on a retry or a release with no SQL changes. Future files, changed digests and automatic approvals do not qualify. If the isolated ledger cannot confirm every candidate by version, filename and SHA-256, cleanup stops without writing. Superseded or failed syncs emit no keys.
3. Only the pinned GitHub token action receives the key. It mints a repository-limited installation token on demand, also probing authentication on changes to the sync workflow itself. The scope check must see exactly this repository before cleanup. The action revokes the token at job end. No personal token fallback. For key rotation, generate a second key, replace the secret, verify a successful mint and scope check, then revoke the old key and remove temporary local copies.
4. Cleanup reads the live repository variable, preserves unrelated entries, rechecks before writing, then verifies the result. An empty list is stored as a single space. GitHub does not guarantee conditional PATCH for this endpoint: avoid manual edits during this short step. A detected race stops cleanup; no automatic retries or stale restores.
5. Authentication failures stop cleanup without changing approvals. A failed API check or write is reported separately from deployment. Check the app installation, key and current variable. Retry **Sync role lab** for the latest validated main or dispatch manually later. Never reset the entire list.

### Automatic SQL scope

On manual sync a read-only job rechecks the validated main SHA with the pinned PostgreSQL parser, independently of PR output. Only filename/digest pairs pass to the separate DB job. That job checks out the same SHA, computes digests again and never installs parser dependencies. `ROLE_LAB_AUTO_APPROVALS` is a job output, not a repository setting.

- Automatic only if the entire file qualifies: basic public columns with literal defaults, plain btree indexes, simple new public tables enabling RLS in the same file, and limited SQL/PLpgSQL invoker helpers with a matching REVOKE from PUBLIC (example: 095).
- Review required: data writes/deletes, drops, policy edits, grants, SECURITY DEFINER (including 091–094), dynamic SQL, unknown syntax and mixed files. Routine checks are conservative, not proof of behavior of other functions they call. Keep reviewing SQL in PRs, and split unrelated risky changes into separate PRs.
- No automatic production SQL. A failed DB batch rolls back as a unit; the workflow never skips ahead or rewrites the ledger.

### Database drift

Database drift is manual-only. After a separately requested successful **Sync role lab** publish job, explicitly run **Database drift** on main and check **Compare metadata only**; a skipped job is not verification. Normal production deployment never triggers comparison. Failed checks notify via GitHub Actions; they never repair or roll back either DB.

- Trusted main only, no PR artifacts. Separate steps use existing GitHub Secrets ROLE_LAB_DB_URL and SUPABASE_DB_URL (production direct or session pooler, port 5432). Use verified TLS, read-only transactions and a short timeout. Credentials themselves are privileged, not read-only roles. No new Vercel variable.
- Compare public/app_private structures, policies including storage, application triggers including auth, routine definitions, explicit ACLs, postgres defaults, publications and the two bulletin bucket settings. No member rows, storage objects, SQL bodies, credentials or dumps in logs. This is not a comparison of data, all Supabase-managed settings, or external Auth providers.
- scripts/db-drift-exceptions.json pins exact [production, lab] fingerprints; null means absent. Categories: narrower lab writes and fixture policies, lab identity and auto-RLS, production-only 015 reporting views, redundant explicit grants with equivalent effective RPC privileges, and two formatting differences. Each side is pinned, including absence. Removing or changing an exception requires review.
- When a check fails, inspect the named object in both catalogs using scripts/db-drift.sql and the relevant migration. Check effective grants and role behavior, including public paths. Fix unintended differences with a numbered migration. Only edit individual reviewed exceptions for intentional differences; remove obsolete pairs after convergence. Never copy grants wholesale, log raw policy expressions or replace the whole baseline automatically.

## Setup (server-only except the existing public Supabase URL/key)

| Variable | Dedicated Preview | Production |
| --- | --- | --- |
| `ROLE_LAB_ENABLED` | `true` only after setup | unset / `false` |
| `ROLE_LAB_PROJECT_REF` | test project reference | unset |
| `ROLE_LAB_SIGNING_SECRET` | random secret, at least 32 characters | unset |
| `ROLE_LAB_IDENTITIES_JSON` | provisioning output | unset |
| `ROLE_LAB_URL` | optional | reviewed Preview origin, to show owner launch link |
| `ROLE_LAB_ALLOW_EXTERNAL_EFFECTS` | unset / `false` | unset |
| Supabase URL, anon key, service-role key | same isolated test project | existing production values unchanged |

Do not inherit production service credentials, Google credentials, AI keys, cron secrets, or sheet IDs into the lab. The code additionally blocks Google token acquisition, prayer generation configuration, bulletin generation, and paid song search by default. This means paid AI and external write workflows are **not** covered by ordinary role-lab testing. Enabling external effects requires a separate review and test-only integrations.

1. Use a non-production Supabase project with current schema/migrations and synthetic data only. No production member export is needed. Apply `scripts/role-lab-test-setup.sql` **only to that test project**. It adds a service-only identity projection, not raw roster grants: only role/state/group/IDs and the fixture marker are returned, and only for marked synthetic users or an active test owner. Anon/authenticated callers cannot execute it. Production does not need this function.
2. A real operator must already have approved owner access and `custom_fields.test_account = true` in that project. The provisioner never changes existing users or grants the operator access. Google OAuth and the exact Preview callback must be configured separately.
3. With the test project environment loaded securely, run:

   ```sh
   node scripts/provision-role-lab.mjs --confirm-test-project=TEST_PROJECT_REF
   ```

   Replace `TEST_PROJECT_REF` with the same value as `ROLE_LAB_PROJECT_REF`. The script rejects the known production project, a mismatched URL, missing confirmation, and production deployment context. It creates fresh synthetic users and two groups, prints only identity configuration, and records an audit entry. No email is sent and generated passwords are never printed. A failed run may leave explicitly marked partial fixtures; inspect them before retrying. Each run creates a new dataset, not an overwrite/reset.
   If direct service-role table inserts are intentionally revoked, do not widen grants. Add `--auth-only` to create only Auth fixtures and output a structured plan (`groups`, `members`, `identities`). An authorized test DB operator must insert the groups and members, assign the provided leader IDs, and record a `role_lab.provision` audit event in one transaction. Verify each Auth ID has the synthetic app-metadata marker before applying that plan. Only the plan's `identities` array goes into the environment variable.
4. Put the output in server-only `ROLE_LAB_IDENTITIES_JSON`, configure the signing secret, and redeploy only that Preview.

   For profile status creation and editing, apply `scripts/role-lab-member-status-writes.sql` only in the provisioned test project after the sync ledger and synthetic members exist. This is not a shared numbered migration. It checks the lab markers and self-only RLS before adding authenticated INSERT and UPDATE to the existing SELECT. Clearing a message (DELETE) remains outside this grant. Verify a member can save twice and another member can read but cannot overwrite it.
5. Sign in as the real test owner, open `/role-lab`, and start the one-hour switching session. Confirm both allowed actions and denied actions, own/other group scope, guest and pending restrictions, then return to production.
6. Set the production **launch URL only** after review/approval. Do not enable the lab runtime in production. The test-only setup SQL is not a production migration.

## Boundaries and audit

- The signed HTTP-only, SameSite Strict controller cookie is scoped to the Preview hostname. Every switch rechecks the originating owner's current active/care state and role. Revocation or expiry stops further switching.
- The server allowlist, Auth `app_metadata` marker, member marker, role, status, group, and email must all match before issuing a fixture session. Arbitrary account IDs are not accepted. Synthetic owners cannot create controller cookies.
- Fixture emails use `example.invalid`. Their `custom_fields.role_lab` marker is only for identification, not application authorization. In the isolated DB they intentionally participate in ordinary attendance/statistics so those views can be exercised; do not copy them to production.
- Role switches and normal writes have audit records. The switching audit identifies the original operator; subsequent normal app actions identify the synthetic actor. No capability, OTP, signing secret, or service key is returned to the UI.
- Controller expiry stops switching, not an already-issued Supabase session. Use Return to owner when finished. A separate browser tab may share the current Preview session; use only one role-lab tab at a time. Do not treat this as independent per-tab impersonation.
- This lab checks the deployed app against the **test DB** policies. It is not proof that production migrations, data, credentials, or third-party integrations match.

## Validation checklist

- Optional non-browser Auth/RPC smoke test: with test-only env and the fixture identities loaded, run `node scripts/verify-role-lab.mjs --confirm-test-project=TEST_PROJECT_REF`. It issues sessions only for marked synthetic accounts, checks their actual DB role and server-only RPC denial, and signs out locally. It does not replace browser, cookie-controller, allowed/denied write, or mobile verification.

- Config rejection, signature/expiry, real-owner checks, allowlisted fixture matching, audit failure, wrong auth identity, local sign-out, bilingual labels: `test/role-lab.test.mjs`. `test/role-lab-sql.test.mjs` verifies projection fields, owner revocation, synthetic markers, client denial, and unchanged raw roster grants in an isolated local DB.
- On Preview: start as approved owner; switch member, staff A/B, assistant, welcome, admin, pending and guest. Check navigation and actual allowed/denied writes. Confirm return and unchanged production account.
- Mobile 320/390/430px, desktop, both languages and color modes: bar wraps without covering header/forms, keyboard select works, return remains available.
- Do not claim live switching or RLS verification until the authenticated Preview workflow has actually been exercised.

## Preview verification notes (2026-12-12, Pacific)

- The approved exact branch Preview `/auth/callback` was added to the test project's allowlist. Existing entries and Site URL were preserved. Google sign-in returned to the correct Preview and the real test owner started the controller session.
- Browser switching to member A and staff A succeeded. Their dashboard aggregate counts matched (11 total, 11 active, 0 inactive, 2 groups). Member navigation omitted management-only sections. Staff A saw own-group details and redacted other-group details.
- This revealed a UI mismatch: the member modal still enabled edit controls for a staff user's out-of-group directory entry. Both member editors now use target-scoped management checks, independently of read visibility. Server actions and database permissions are unchanged.
- An allowed own-group save did **not** pass: the test database lacks the `authenticated` UPDATE privilege on `public.members`, while the current `updateMember` action uses that table directly. The visible result was `permission denied for table members`. Do not widen grants just to make the check pass; reconcile the test database's earlier audit configuration with the approved write architecture before declaring writes verified.
- After the OS lock was cleared, the editor fix was verified live: staff A's other-group controls were disabled and the delete section was absent. Assistant A, welcome A, pending, admin A, leader A and guest switches also succeeded. Pending users saw the onboarding gate even on `/members`; guests saw public content. Registered-role dashboard totals remained equal.
- Return to owner opened production Permissions with the original owner account intact. Revisiting the Preview required owner authentication again, confirming that the test session/controller had ended.
- Chrome's iPhone 16 touch emulation verified content swipes, horizontal swipes starting on calendar date buttons, consecutive reverse swipes, and date taps after swiping. Selecting December 15 displayed the synthetic event and its 19:00 time. These checks do not claim physical iOS/Android-device coverage or sub-frame gesture timing.
- Staff B switching also succeeded and its attendance group selector showed only group B. A read-only DB check confirmed the failed synthetic attendance write left no row for that member/event. Full functional verification remains blocked: `authenticated` lacks INSERT/UPDATE on `attendance_records` and SELECT on `new_family_applicants`, in addition to the missing member UPDATE grant. Assistant A's synthetic attendance save failed and rolled back its optimistic UI; welcome A's new-family page showed the permission error. No grants were widened. Successful write flows remain unverified.
- Mobile inspection also found a missing visually-hidden label style and a wrapping switch caption in the role toolbar; scoped CSS now keeps its accessible label hidden and controls wrapping as units. The corrected toolbar was checked at 320/390/430px in Korean/dark and English/light combinations without horizontal overflow. Desktop inspection found a legacy full-viewport sidebar height; the lab now retains the current horizontal header's automatic height. No production configuration, data or deployment was changed.

### Follow-up: isolated write validation

- At 1440px the deployed header measured 61px and the main content began at 132px with no horizontal overflow.
- After approval, the isolated test project received column-level privileges with four additional restrictive policies tied to the synthetic run. Member edits are limited to the two active member fixtures with their existing group, role, email and active status. Attendance writes target only fixtures, and newcomer reads are limited to a single demo entry. The real operator is excluded. These are test-only prerequisites, not a migration to apply to production.
- Staff B saved a note on member B. Assistant B checked member B into worship, and the status persisted after reloading. The test DB showed one member edit and one attendance audit with the expected actors. Welcome A saw the demo application; member B was denied that page and saw only disabled controls for personal attendance. Synthetic owner A opened Permissions and the operator returned to the original production owner account.
- This supersedes the blocked checks above. It does not establish parity for other DB privileges, event provisioning, external integrations or production writes.
