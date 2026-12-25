# Current architecture

Snapshot: `739af91790e0c0d02320ce9cab75a4c614cda36d`.
See `repository-inventory.json` for exhaustive tracked source/module/query paths.

## Route and ownership inventory

| Boundary | Routes | Data owner / enforcement |
|---|---|---|
| Public latest content | `/bulletin`, `/prayer` | Dedicated latest-content RPCs; role-dependent history/edit actions |
| Public resources | `/links`, `/bulletin/sermon/[date]`, dated legacy sermon route | Selective public content, no shared roster loader |
| Entry / identity | `/`, `/auth/callback`, `/profile` | Auth cookie validation; unlinked/pending onboarding before roster loading |
| Registered operations | `/members`, `/members/[id]`, `/groups`, `/attendance`, `/calendar` | Role permission plus member/group scope; server actions and database policies |
| Role-sensitive operations | `/new-family`, `/feedback`, `/permissions`, `/audit`, `/sermons` | Per-page/action permissions; never infer authorization from navigation visibility |
| Synthetic previews | `/design-preview`, `/design-preview/seasonal` | Fixture-only presentation; not an authenticated production benchmark |
| Asset delivery | `/api/bulletin-image` | User-scoped RPC/RLS authorization then short-lived signed redirect |
| Configuration | `/api/seasonal-setting` | Public setting read, privileged modification path |
| AI control | `/api/prayer-agent/mcp`, `/api/bulletin-generation/cancel` | Capability/provider-mode boundary or current-user request ownership |
| Scheduled operations | `/api/cron/ensure-sunday-attendance`, `/api/cron/sync-new-family` | Bearer cron secret, server-only database/integration credentials |
| Generated workflow endpoints | `/.well-known/workflow/*` | Build-generated Vercel Workflow runtime, not hand-written user API |

`src/app/actions.ts` is the principal mutation facade. Specialized bulletin,
sermon and prayer modules own feature validation and workflow state. Shared
`app-page-data.ts` orchestrates internal page reads; `supabase/data.ts` maps query
results. `rbac.ts`, `member-visibility.ts`, registration and role-policy modules
define app-level access, complemented by RLS and scoped RPCs.

The inventory lists every client directive and server action directive. The main
client boundary is interactive navigation/forms/dashboard/bulletin/prayer UI;
page and layout modules remain server-side entry points. Server-only service-role
clients are reserved for existing aggregates and privileged system operations.

## 1. System

```mermaid
flowchart LR
  U[Mobile / desktop browser] --> V[Vercel edge / Next.js]
  V --> M[Session middleware]
  M --> R[Server layouts and pages]
  U --> A[Server actions / API routes]
  R --> D[Page loaders and feature services]
  A --> D
  D --> S[Supabase Auth / PostgREST / RLS / RPC]
  S --> P[(PostgreSQL)]
  D --> B[Private Storage / signed assets]
  D --> G[Google Sheets]
  D --> O[OpenAI Responses / SerpApi]
  A --> W[Vercel Workflow]
  W --> D
```

## 2. Authentication

```mermaid
sequenceDiagram
  participant Browser
  participant Middleware
  participant Auth as Supabase Auth / Google
  participant RSC as Layout and page
  participant DB
  Browser->>Auth: OAuth sign-in
  Auth-->>Browser: Callback code
  Browser->>RSC: /auth/callback
  RSC->>Auth: Exchange code, set session cookies
  Browser->>Middleware: Next request with cookies
  Middleware->>Auth: getUser / session refresh
  Middleware->>RSC: Forward request
  RSC->>Auth: Request-cached getRequestAuth
  RSC->>DB: Nav role/status; page deleted-account/current-member checks
  alt Unlinked or pending
    RSC-->>Browser: Onboarding, no private roster
  else Registered
    RSC->>DB: Authorized feature reads
    RSC-->>Browser: Scoped content
  end
```

`getRequestAuth` uses React request caching, not cross-user global caching.
Middleware and RSC are different boundaries; do not remove server authorization
because middleware ran. Layout current-member and page current-member reads still
have overlapping work. `/links` also creates its own authentication read.

## 3. Dashboard

```mermaid
flowchart TD
  R[Request] --> L[Layout: auth / nav member / seasonal setting]
  R --> P[getAppPageData]
  P --> C[Auth / deleted-account / current-member checks]
  C --> Q[getDashboardData]
  Q --> M[Members with selected history and care embeds]
  Q --> G[Groups]
  Q --> E[Attendance events when required]
  C --> A[Public aggregate RPC when role/page requires it]
  E --> A
  M --> X[Auxiliary page reads]
  G --> X
  A --> X
  X --> S[Scope private members / build common stats]
  S --> UI[Server serialization and client UI]
```

Critical path: auth/member checks, primary dataset, auxiliary reads, synchronous
statistics, serialization. Existing event-promise reuse and page-specific data
flags must be retained. Base members/groups still load broadly on internal pages;
profile/detail constrain embedded history but not the root roster query.

## 4. Attendance

```mermaid
flowchart TD
  P[Attendance page] --> E[ensureAttendanceEvent on authorized read]
  E --> Q[Roster / history / events / shared aggregates]
  Q --> UI[Optimistic attendance UI]
  UI --> A[Action: session, registration, role and target scope]
  A --> RPC[Atomic attendance RPC]
  RPC --> DB[(Attendance records + audit)]
  DB --> UI
  UI --> Lock[Per-member lock until transition settles]
  Cron[Sunday cron] --> E
```

Current event provisioning includes a count and sequential existence probes.
Read-time creation, duplicate concurrent creation and assistant/event permissions
need isolated tests before changes. Existing optimistic per-member rollback and
atomic single/both attendance writes are already implemented.

## 5. Public bulletin

```mermaid
flowchart TD
  B[Browser / fixed QR] --> P[Dynamic bulletin server page]
  P --> L[Public links]
  P --> U[Optional current-member permission check]
  U --> R[Latest public bulletin RPC]
  R --> C[Published content snapshot]
  U --> H[History / draft only for authorized editor]
  C --> V[Web bulletin tabs / language / calendar]
  C --> I[Authorized image URL]
  I --> S[Private Storage signed image]
  Edit[Editor action] --> Save[Version-checked save_web_bulletin]
  Save --> Draft[Draft snapshot]
  Draft --> Publish[Explicit publish + audit]
  Publish --> C
```

Anonymous and non-admin date parameters cannot reveal archived drafts/history.
Public snapshot filtering must precede any shared caching. The current cookie-aware
root and force-dynamic pages are not a cache optimization bug by themselves.
Signed URLs have separate expirations; the image API redirects with private,
no-store semantics. Avoid caching a session-derived response across users.

## 6. AI prayer generation

```mermaid
flowchart TD
  UI[Registered member date + songs] --> A[Validated action / request reservation]
  A --> DB[(Request + capability hash)]
  A --> W[Durable Vercel Workflow]
  W --> Claim[Claim / current registration / expiry checks]
  Claim --> O[Responses web search + strict output]
  O --> V[Validate source URLs / images / domain schema]
  V --> S[Existing save_prayer_meeting RPC]
  S --> Done[Saved meeting / terminal status]
  V --> Partial[Needs input / partial research / failure]
  UI --> Poll[Bounded status polling, hidden-page pause]
  Poll --> DB
  MCP[Workspace-only callback capability] --> Claim
```

Responses mode does not expose MCP capability URLs to the model and closes the
MCP POST path. Provider completion is not equivalent to database save completion.
The server validates evidence and same-date/version behavior. Polling and claim
logic already exist; do not add blind provider POST retries.

## 7. AI bulletin generation

```mermaid
flowchart TD
  UI[Authorized editor] --> A[Action: registration + role + input validation]
  Sheet[Sheets sync source] --> A
  Sermon[Selected structured sermon] --> A
  A --> Claim[Reserve generation job / idempotency]
  Claim --> O[OpenAI Responses with deadline]
  O --> V[Schema / domain validation]
  V --> C[Persist candidate draft result]
  C --> Review[User reviews / applies candidate]
  Review --> Save[Versioned bulletin draft save]
  Save --> Publish[Separate explicit publish]
  Cancel[User cancellation] --> Claim
```

Unlike prayer generation, the current bulletin provider call runs in a synchronous
server action (approximately 110-second provider deadline, page duration allowance
180 seconds). Reservation and cancellation exist, but a durable recovery worker
is not established. Client disappearance/provider uncertainty and late results
need fault-injection tests, not a speculative framework rewrite.

## 8. Database and authorization

```mermaid
flowchart LR
  Auth[auth.users] --> Members[(members)]
  Members --> Groups[(groups)]
  Groups --> Leader[leader member reference]
  Events[(attendance_events)] --> Records[(attendance_records)]
  Members --> Records
  Members --> Care[(care_followups)]
  Members --> Requests[(member_link_requests)]
  Intake[(new_family_applicants)] --> Converted[Optional converted member]
  Content[Bulletin / prayer / sermon tables] --> RPC[Scoped save / public read RPCs]
  Roles[App role and registration checks] --> Actions[Server actions]
  Actions --> Policies[RLS / grants / definer helpers]
  Policies --> Members
  Policies --> Records
  Policies --> Care
  RPC --> Audit[(audit_logs)]
  Actions --> Audit
```

This is a conceptual ownership diagram; the private catalog snapshot contains all
29 observed foreign keys, 61 indexes, 75 public/storage policies and metadata for
62 public functions. Multiple member relationships require explicit PostgREST FK
names. Server actions and RLS are independent security boundaries; test both.

## 9. Deployment topology

```mermaid
flowchart LR
  PR[Feature branch / PR] --> Preview[Vercel Preview]
  Preview --> TestDB[Separate Supabase us-west-2]
  Main[Main after approved merge] --> Prod[Vercel production iad1]
  Prod --> DB[Supabase production us-east-2]
  Users[Seattle mobile users] --> Edge[CDN / custom domain]
  Edge --> Prod
  Cron[Vercel production cron] --> Prod
  Backup[GitHub scheduled encrypted backup] --> DB
  Backup --> Artifact[Access-controlled encrypted artifact]
```

An environment name is not proof that its URL/key pair is correctly configured.
This audit identified two distinct projects but did not retrieve environment
values or perform a complete deployment-to-database identity assertion.

## Cross-cutting boundaries

- Errors: `formatSupabaseError` can forward database details/hints to error UI;
  propose safe user codes plus server correlation, never private data in logs.
- Observability: `measureServerWork` currently covers page load and member query
  duration when enabled, not full auth/network/query-count spans.
- Background: two cron handlers, one durable prayer workflow; AI bulletin remains
  an action. Google service credentials and API keys are server-only.
- Storage: database backups are not binary object backups.
- Aggregates: existing service-role common counts intentionally avoid exposing raw
  private member records. Do not replace scoped reads with privileged reads for speed.
- Frontend: preserve seasonal reduced-motion/visibility behavior, typography,
  Korean/English controls and current mobile workflows during later profiling.
