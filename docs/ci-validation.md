# CI validation and rollout

## Verified gap

At baseline `739af91790e0c0d02320ce9cab75a4c614cda36d`, the only GitHub Actions
workflow was `database-backup.yml`. Vercel built deployments but did not execute
the repository's full test suite. A successful Preview build therefore did not
establish that role, SQL, concurrency and other regression tests passed.

## Validation workflow

`.github/workflows/validate.yml` runs for PRs targeting main, pushes to main and
manual dispatch. It checks GitHub's proposed merge commit for a PR, rather than
testing an unrelated default-branch checkout. It uses Node 24.23.0 from
`.node-version` and the committed package lock:

1. `npm ci --ignore-scripts --no-audit`
2. `npm run lint:changed`
3. `npm run typecheck`
4. `npm test`
5. `npm run build`

The job has a 20-minute timeout and cancels superseded runs for the same PR/ref.
Actions are official checkout/setup-node releases pinned to full commit SHAs.
Checkout does not persist credentials; the token is contents-read only. No
repository secrets, deployment environments, application credentials, artifacts,
shared dependency cache, production data, deployment or migration command is used.
Install scripts are disabled; the local build was verified with that setting.
Dependency vulnerability review is a separate task, not covered by `--no-audit`.

The workflow intentionally does not use `pull_request_target`, does not restore
untrusted build artifacts into privileged jobs, and does not run the backup job.
Fork PRs remain subject to GitHub's usual workflow-approval policy. Review workflow
and package-lock changes as executable code. Recheck pinned action SHAs and Node
patch versions as maintenance, rather than switching to mutable action tags.

## Changed-file lint

`scripts/lint-changed.mjs` uses the existing `eslint.seasonal.config.mjs`. For PRs it
compares the exact base SHA to the checked-out merge commit; on main pushes it
compares the push's previous SHA to HEAD. Manual runs default to HEAD's parent.
An all-zero initial-push base checks tracked code files. Deleted files are omitted;
new, modified, copied and renamed JS/TS files are included. Existing ESLint ignore
rules apply. Filenames are NUL-delimited and commands use argument arrays, not a
shell. Invalid/short refs and missing commits fail closed.

Local commands after committing the changes to inspect:

```sh
npm ci --ignore-scripts --no-audit
npm run lint:changed -- --base <full-base-commit-sha> --dry-run
npm run lint:changed -- --base <full-base-commit-sha>
npm run typecheck
npm test
npm run build
```

Only committed differences are selected. This is not a working-tree lint command.
For uncommitted code, pass the paths directly to
`npx eslint --config eslint.seasonal.config.mjs`.

Whole-repository lint is NOT clean: the 2026-12-10 refresh against main
`d4f3773` found 18 errors and 30 warnings across `src`, `scripts` and `test`.
None were in this PR's new code. Changed-file lint
does not hide those findings with suppressions, and errors in a touched legacy
file will still block that PR. Warnings remain visible but do not fail the job.
Changes to lint rules/dependencies do not automatically lint every unchanged file;
reviewers should run the full command in that case. Removing this transitional
scope requires a separate cleanup and full-lint baseline.

## Verification

The initial isolated branch passed clean installation, typecheck, all 378
test-runner cases, lint for new code and the production build. On December 10,
2026 (Seattle), main `d4f3773` was merged into this feature branch, retaining
the editor and mobile-modal changes from PRs #280, #282, #283 and #284.
The refreshed tree passed typecheck, all **387 tests** (none skipped),
changed-file lint (two code files, zero warnings/errors), and the production
build on Node 24.23.0. Application dependencies and the lockfile were unchanged.
The original GitHub-hosted validation also passed; a fresh push must pass the
same hosted workflow against the updated proposed merge before this PR is ready.
Tests cover file selection, exact commit comparison, deleted-file exclusion,
initial pushes, unsafe refs and the workflow's credential/deployment boundaries.
This is not a hosted authentication or browser E2E test. The current test suite
uses synthetic fixtures and temporary PGlite databases; no live DB is required.

## Approval and enforcement

This workflow reports failures but does not itself prevent merging or Vercel's
parallel Git build. After the Draft PR is reviewed and the check succeeds, an
administrator can separately approve adding `Typecheck, tests and build` as a
required status check in the main branch ruleset, with PR review and no unintended
bypass. Branch protection and Vercel deployment-check settings have NOT been
changed by this work. Do not describe the workflow alone as a release gate.

Production merge/deployment requires separate approval. No DB migration or new
secret is needed. Roll back by reverting the workflow/script/package-script/docs
commit; update any separately enabled required check before removing it so future
PRs do not wait for a missing check. Existing backups remain unchanged.

References: [GitHub secure use](https://docs.github.com/en/actions/reference/security/secure-use),
[checkout](https://github.com/actions/checkout),
[setup-node](https://github.com/actions/setup-node).
