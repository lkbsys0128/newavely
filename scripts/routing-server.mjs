import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";

const host = "127.0.0.1";
const port = "3478";
export const base = "http://" + host + ":" + port;
const date = "2026-12-27";
const row = (title, body) => ({ id: title, title, body, person: "", url: "", image: "", standing: false });
const section = (title, ...rows) => ({ title, visible: true, rows });

// Public snapshots by default. The preview fixture below is local to this mock server.
const expiredScore = "https://blog.kakaocdn.net/dna/mock/btsKVRKQrno/mock/img.png?expires=123&signature=fixture";
const replies = {
  get_seasonal_setting: { preference: "off", version: 1 },
  get_public_important_links: [{ id: "test-link", title: "Fixture", url: "https://example.org/", icon_key: "website" }],
  get_public_bulletin: {
    event_date: date, title: "Routing bulletin", version: 1, published: true, image_path: "",
    content: {
      time: "14:00", englishSermon: { title: "Routing sermon", text: "Introduction\n\nA test message." },
      sections: [
        section("예배 순서", row("말씀", "Routing sermon")),
        section("광고", row("소식", "Test news"),
          { ...row("사진", "Photo"), image: "https://example.org/poster.jpg" }),
        section("말씀노트", row("적용하기", "1. Test question?")),
        section("캘린더"), section("섬기는 사람들"),
      ],
    },
  },
  get_latest_prayer_meeting: {
    id: "11111111-1111-4111-8111-111111111111", event_date: date, version: 1,
    created_at: date + "T18:00:00Z", updated_at: date + "T18:00:00Z",
    entries: [{ title: "묵상/나눔", detail: "Routing reflection" }, {
      title: "찬양", detail: "정직한 예배", sourceUrl: "https://music.bugs.co.kr/track/32985502",
      additionalSourceUrls: [expiredScore], sourceModes: { [expiredScore]: "image" },
    }],
  },
};

// A separate browser context opts in to a synthetic saved draft. No live sessions.
const editor = { id: "eeeeeeee-1111-4111-8111-111111111111", role: "authenticated", aud: "authenticated" };
const previewToken = "local-sermon-preview";
const recordsToken = "local-records";
export function recordsCookie() {
  return fixtureCookie(recordsToken);
}

export function sermonPreviewCookie() {
  return fixtureCookie(previewToken);
}

function fixtureCookie(token) {
  const session = { user: editor, access_token: token, refresh_token: "fixture", token_type: "bearer",
    expires_at: Math.floor(Date.now() / 1000) + 3600 };
  return { url: base, name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url") };
}

export async function withRoutingServer(check) {
  const unexpected = new Set();
  const api = createServer((req, res) => {
    const path = new URL(req.url, base).pathname;
    const name = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    req.resume();
    const records = req.headers.authorization === "Bearer " + recordsToken;
    if (records || req.headers.authorization === "Bearer " + previewToken) {
      const reply = data => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
      if (path === "/auth/v1/user") return reply(editor);
      if (records) {
        if (path === "/rest/v1/prayer_templates" && req.method === "GET") return reply([]);
        if (name === "get_dashboard_birthdays") return reply({ month: 1, members: [] });
        if (path === "/rest/v1/calendar_events" || name === "get_community_notes" || name === "my_postcard_challenge") return reply([]);
        if (path === "/rest/v1/members" || name === "get_public_dashboard_members") {
          return reply([{ id: editor.id, auth_user_id: editor.id, role: "member", status: "active",
            display_name: "Test member", name: "Test member", group_id: null }]);
        }
        if (["my_worship_access", "account_withdrawal", "get_public_dashboard_groups"].includes(name) ||
            /^\/rest\/v1\/(deleted_auth_users|groups|member_participation_history|member_custom_field_definitions|member_status_messages|member_link_requests)$/.test(path)) return reply([]);
      }
      if (path === "/rest/v1/members") return reply([{ id: editor.id, role: "admin", status: "active", group_id: null }]);
      if (name === "my_individual_permissions" || name === "member_inbox_v2") return reply([]);
      if (name === "get_bulletin_history") return reply([{ event_date: "2027-01-03", draft_content: {
        sections: [], englishSermon: { title: "A New Beginning in the Light of Grace", text: "Preview sample." },
      } }]);
    }
    if (!Object.hasOwn(replies, name)) {
      unexpected.add(path);
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(replies[name]));
  });
  api.listen(0, host);
  await once(api, "listening");
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [next, "dev", "--hostname", host, "--port", port], {
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env, NEXT_TELEMETRY_DISABLED: "1", MEMBER_EXPERIENCE_ENABLED: "true",
      NEXT_PUBLIC_SUPABASE_URL: "http://" + host + ":" + api.address().port,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "routing-fixture", SUPABASE_SERVICE_ROLE_KEY: "",
      ROLE_LAB_ENABLED: "false", VERCEL_GIT_COMMIT_REF: "", NEXT_PUBLIC_GOOGLE_CLIENT_ID: "", PASTORAL_PRAYER_EMAIL: "",
    },
  });
  try {
    await new Promise((resolve, reject) => {
      const lines = createInterface({ input: server.stdout });
      const timer = setTimeout(() => reject(new Error("Routing server startup timed out")), 60000);
      server.once("error", error => {
        clearTimeout(timer);
        reject(error);
      });
      server.once("exit", code => {
        clearTimeout(timer);
        reject(new Error("Routing server exited: " + code));
      });
      lines.on("line", line => {
        if (line.includes("Ready in")) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    await check();
    if (unexpected.size) throw new Error("Unexpected fixture requests: " + [...unexpected].join(", "));
  } finally {
    server.kill("SIGTERM");
    api.close();
    api.closeAllConnections();
  }
}
