import { appModuleLoader } from "./load-app-module.mjs";

export const publishedBulletin = { event_date: "2026-12-06", title: "Synthetic public bulletin", image_path: "", version: 1, published: true, content: { sections: [] } };
export const draftBulletin = { ...publishedBulletin, draft_content: { sections: [{ title: "Private draft" }] } };
export const olderBulletin = { ...draftBulletin, event_date: "2026-11-29" };
export const latestMeeting = { id: "latest", event_date: "2026-12-06", version: 1, entries: [] };
export const olderMeeting = { ...latestMeeting, id: "older", event_date: "2026-11-29" };
export const meetingHistory = [latestMeeting, olderMeeting].map(({ id, event_date }) => ({ id, event_date, created_at: event_date }));

export function publicPageFixture({ role = "member", status = "active", user = true, member = true, access = [], overrides = {}, read } = {}) {
  const calls = [];
  const defaults = {
    auth: { user: user ? { id: "synthetic-auth" } : null },
    member: { data: member ? { id: "synthetic-member", role, status } : null, error: null },
    get_public_important_links: { data: [{ id: "link", title: "Synthetic", url: "https://example.com", icon_key: "link" }], error: null },
    get_public_bulletin: { data: publishedBulletin, error: null },
    get_bulletin_history: { data: [draftBulletin, olderBulletin], error: null },
    get_latest_prayer_meeting: { data: latestMeeting, error: null },
    get_member_profile_directory: { data: [], count: 0, error: null },
    history: { data: meetingHistory, error: null, count: 2 },
    selected: { data: latestMeeting, error: null },
    signed: { data: { signedUrl: "https://example.com/synthetic-signed-image" }, error: null },
  };
  async function invoke(name, details = {}) {
    calls.push({ name, ...details });
    return Object.hasOwn(overrides, name) ? await overrides[name](details) : defaults[name];
  }
  const supabase = {
    from(table) {
      const details = { table, filters: [], orders: [] };
      const query = {
        select(columns, options) { Object.assign(details, { columns, options }); return query; },
        eq(...args) { details.filters.push(args); return query; },
        order(...args) { details.orders.push(args); return query; },
        range(...args) { details.range = args; return query; },
        limit(value) { details.limit = value; return query; },
        maybeSingle() { details.single = true; return query; },
        then(resolve, reject) { return invoke(table === "members" ? "member" : details.options?.count ? "history" : "selected", details).then(resolve, reject); },
      };
      return query;
    },
    rpc(name, args, options) {
      if (name === "get_member_profile_directory") return { select: columns => invoke(name, { args, options, columns }) };
      return invoke(name, { args });
    },
    storage: { from: bucket => ({ createSignedUrl: (path, ttl) => invoke("signed", { bucket, path, ttl }) }) },
  };
  const load = appModuleLoader({ read, mocks: {
    "@/lib/supabase/cached-public-read": {
      cachedPublicRead: (_, project) => () => project({ rpc: supabase.rpc }),
    },
    "@/lib/supabase/public-bulletin": {
      getAnonymousBulletin: () => load("src/lib/supabase/public-bulletin.ts").getAnonymousBulletin(),
    },
    "@/lib/supabase/individual-access": { renderAccess: async () => access },
    "@/lib/supabase/env": { hasSupabaseEnv: () => true },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ ...await invoke("auth"), supabase }) },
    "@/lib/supabase/request-session": { hasRequestSessionCookie: async () => user },
    "@/lib/supabase/server": { createClient: async () => supabase },
    "@/lib/prayer-agent-server": { getPrayerAgentConfig: () => null },
    "@/components/bulletin-page": { BulletinPage: "bulletin-view" },
    "@/components/public-bulletin-reader": { PublicBulletinReader: "public-bulletin-reader" },
    "@/components/prayer-meeting-page": { PrayerMeetingPage: "prayer-view" },
    "@/components/prayer-api-usage": { PrayerApiUsage: "usage-view" },
  } });
  return { calls, async render(route, params = {}) {
    const tree = await load(`src/app/${route}/page.tsx`).default({ searchParams: Promise.resolve(params) });
    const children = Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children];
    const child = children.find(child => child?.type === `${route}-view` || child?.type === "public-bulletin-reader");
    return child.type === "public-bulletin-reader" ? { publicReader: child.props } : child.props;
  } };
}
