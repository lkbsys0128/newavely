# Dependency reproducibility

## Policy

- Use `npm ci` for an existing checkout. Commit `package.json` and
  `package-lock.json` together when intentionally changing dependencies.
- Keep direct dependencies on exact versions, not `latest`, caret, or tilde
  ranges. `.npmrc` sets `save-exact=true` for future additions.
- Add or update a package explicitly with `npm install package@version
  --save-exact` (and `--save-dev` for development tooling). Read upstream release
  notes and review the lockfile diff before running the application.
- Keep React/React DOM and Next.js/eslint-config-next release pairs aligned.
- Do not delete the lockfile or use `npm audit fix --force` as routine maintenance.
  An audit recommendation may include incompatible major changes or downgrades.
- Security updates remain necessary. Exact pins are not a security endorsement
  of a release and must not become a reason to defer reviewed updates.

`npm ci` already respects the committed lockfile and fails on an incompatible
manifest. Exact direct pins reduce accidental version drift when that lockfile
is deliberately updated; they do not make a missing lockfile reproducible.
Transitive dependencies remain locked by `package-lock.json`.
See the official [npm ci documentation](https://docs.npmjs.com/cli/v11/commands/npm-ci/)
and [save-exact configuration](https://docs.npmjs.com/cli/v11/using-npm/config/#save-exact).

## December 8, 2026 change

Base: `739af91790e0c0d02320ce9cab75a4c614cda36d`.
There were 22 direct dependencies: 12 `latest`, eight caret ranges, and two
already exact versions. All 22 now declare their existing lockfile versions.
No dependency was upgraded, downgraded, added, or removed. Comparing parsed
lockfiles excluding only the root manifest confirms all 789 resolved package
records are unchanged, including integrity hashes, URLs and nested dependencies.

Validation uses Node 24.23.0 and the existing lockfile:

```sh
npm ci --ignore-scripts --no-audit
npm run typecheck
npm test
npx eslint --config eslint.seasonal.config.mjs test/dependency-pins.test.mjs
npm run build
```

The clean install succeeds without changing the lockfile. The new regression
tests reject floating direct versions and manifest/lockfile mismatches, and
check the paired package versions and install documentation. `--ignore-scripts`
is a verification choice here, not a new global npm setting. Existing runtime,
deployment environment, install command, and lifecycle-script policy are not
changed by this PR. The independent validation-CI PR owns runtime pinning.

Results: 377 tests, typecheck, changed-file ESLint and production build passed.
`npm ls --depth=0` confirms the 22 direct versions. It also reports an extraneous
`@emnapi/runtime@1.10.0` in the local macOS installation; the same diagnostic is
present in the unchanged baseline worktree. No package was added to hide it.

## Update workflow

1. Create a dedicated feature branch; never combine a framework upgrade with
   unrelated database or authorization changes.
2. Check official advisories, release notes, Node support and peer requirements.
3. Update the smallest justified set, preserving package-pair compatibility.
4. Inspect `npm ls` and the lockfile diff. A successful `npm audit` query is not
   proof that every flagged path is reachable, nor is a clean scan proof of safety.
5. Run typecheck, the full tests and production build. Exercise login, public
   content, Server Actions and Workflow integration when updating Next.js.
6. Keep security-specific applicability evidence private until disclosure and
   rollout are approved. Avoid including production data or credentials in reports.
7. Open a reviewable PR. Production merge/deployment still needs explicit approval.

This change has no SQL or environment requirements and no claimed runtime speedup.
Reverting the manifest, root lockfile declarations, `.npmrc`, and policy tests
restores the previous dependency declaration policy without changing stored data.

## December 10, 2026 validation

After syncing with `d4f3773`, PR #268 passed `npm ci --ignore-scripts --no-audit`,
typecheck, all 386 tests, targeted lint and the production build. All 789
non-root lockfile records matched that revision. These counts describe the
December 10 baseline, not the current dependency tree.

PR #285 subsequently incorporated exact pins alongside the
[framework update](framework-maintenance-validation.md). The final reconciliation
of #268 preserves the newer manifest and lockfile, including Next.js and
eslint-config-next 16.5.1.
