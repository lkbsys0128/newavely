# Bulletin AI failure-boundary validation

Scope: existing synchronous bulletin candidate generation. Independent branch
from `739af91790e0c0d02320ce9cab75a4c614cda36d`. Test-only changes; no provider,
model, production flag, schema, deployment, or publication changes.

December 8 validation: 382 tests pass; typecheck, changed-test ESLint, and the
production build pass on Node 24.23.0 with the existing lockfile. The test helper's
local variable was renamed to satisfy the existing Next.js lint rule; no runtime
module was modified.

## Executed fault scenarios

- Disabled generation fails before calling the provider.
- Quota, rate limit, authentication error, upstream failure, transport timeout,
  and interrupted response body each make at most one provider request.
- Refusal, incomplete state, malformed JSON, oversized text, invalid output
  shape, and non-message tool output never become candidates.
- Invalid token usage is omitted, not replaced with an invented numeric total.
- Running/cancelled requests and rejected claims never start a second provider
  request and never attempt to finish an unclaimed run.
- A timeout after a successful claim attempts failure finalization once, without
  provider resubmission. User diagnostics contain an allowlisted category rather
  than upstream source text.
- A lost completion acknowledgement can recover the saved result through the
  same ID/fingerprint without a second provider call.
- Cancellation during provider work prevents late candidate delivery. Neither
  generation nor cancellation calls bulletin save/publication RPCs.
- The actual SQL finish function rolls back result/state/usage when its audit
  write fails. Once completed, a failed-state cleanup cannot overwrite it.
- A result arriving after the existing three-minute DB window is rejected.
  Retrying the same old ID does not create a second provider run.

Tests run actual client/action functions with injected network/RPC failures and
the actual 068 migration in disposable PGlite. Fixtures use synthetic source
material and a fake key; no paid requests, production data, or account tokens.

## Existing safeguards retained

The provider POST has a 110-second abort signal, no redirects, no response storage,
strict JSON schema, and no tools. There is no automatic POST retry. The SQL claim
uses requester serialization, a stable fingerprint, one recent active run per
requester, and the existing hourly ceiling. Candidate persistence and audit are
transactional. Applying/publishing remains a separate human action.

No durable-worker rewrite is justified by these local checks alone. That choice
needs runtime evidence of termination/lost responses, not merely the existence
of a synchronous action.

## Remaining limits

- Client cancellation marks the DB run cancelled and suppresses its result; it
  does not abort the already-running provider HTTP request. Costs may still occur.
- Usage returned after cancellation or rejected during low-level output parsing
  may not be saved. This is a coverage gap, not proof of zero provider usage.
- A process killed before finalization can leave a run in `running`; the existing
  three-minute window blocks late completion but does not rewrite its state to
  expired. Same-ID retry remains non-claimable. Do not automatically resubmit an
  uncertain paid request to hide this state.
- No actual Vercel termination, Supabase Auth, remote PostgREST race, or live
  provider timeout was exercised. PGlite does not reproduce multi-connection
  concurrency. The action race tests use an explicit synthetic state machine.
- No production success rate, latency percentile, credit balance, or dollar
  savings can be inferred from these tests.

Before any execution-model change, capture privacy-safe stage/outcome evidence
and define cancellation/accounting semantics. Production settings, schema changes,
and paid live tests remain approval-gated. Test-only rollback removes these tests
and this report; no stored data needs rollback.

## December 10 refresh

Merged main `d4f3773` and reran all checks: 391 tests (none skipped), typecheck,
targeted lint and production build pass. Fault cases still use injected provider
responses and disposable PGlite, including lost acknowledgements, cancellation,
late completion, invalid output and audit rollback. No paid API call, secret,
runtime implementation, database or production setting was changed. The live
provider/accounting limitations above remain open rather than inferred passed.
