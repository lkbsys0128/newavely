import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { getPublicLinks } = loadTsModule("../src/lib/public-links.ts");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("public links only expose display fields and accept safe web URLs", async () => {
  const urls = ["https://example.com", "http://example.org", "javascript:alert(1)", "data:text/html,test", "invalid", "https://user:password@example.com"];
  const client = { rpc: async (...args) => {
    assert.deepEqual(args, ["get_public_important_links"]);
    return { data: urls.map((url, id) => ({ id: String(id), url, title: "Link", description: null, icon_key: "website", created_by_member_id: "private", creator: { name: "private" } })), error: null };
  } };
  const links = await getPublicLinks(client);
  assert.equal(links.length, 2);
  assert.deepEqual(Array.from(links, (link) => link.url), urls.slice(0, 2));
  for (const link of links) {
    assert.deepEqual(Object.keys(link).sort(), ["description", "iconKey", "id", "title", "url"]);
    assert.equal(link.description, "");
  }
});

test("public link errors are not silently treated as an empty list", async () => {
  const error = new Error("missing RPC");
  await assert.rejects(getPublicLinks({ rpc: async () => ({ data: null, error }) }), error);
  assert.equal((await getPublicLinks({ rpc: async () => ({ data: null, error: null }) })).length, 0);
});

test("only successful anonymous projections enter the shared links cache", async () => {
  const cache = new Map();
  let calls = 0;
  const mocks = {
    "./env": { getSupabaseEnv: () => ({supabaseUrl:"https://fixture.test", supabaseAnonKey:"anon"}) },
    "@/lib/role-lab-config": { readRoleLabConfig: () => {} },
    "@supabase/supabase-js": { createClient: (url, key, options) => {
      assert.equal(url, "https://fixture.test");
      assert.equal(key, "anon");
      assert.equal(options.auth.persistSession, false);
      return { async rpc(name) {
        assert.equal(name, "get_public_important_links");
        if (++calls === 1) return {error:new Error("fixture")};
        return {data:[{title:"Public", url:"https://example.com", created_by_member_id:"private"}]};
      } };
    } },
    "next/cache": { unstable_cache: (read, keys, {tags, revalidate}) => async () => {
      assert.equal(revalidate, 60);
      assert.equal(keys[1], "https://fixture.test");
      assert.equal(keys[0], tags[0]);
      if (!cache.has(tags[0])) cache.set(tags[0], await read());
      return cache.get(tags[0]);
    } },
  };
  const load = appModuleLoader({mocks});
  const api = load("src/lib/supabase/cached-public-read.ts");
  mocks["@/lib/supabase/cached-public-read"] = api;
  const {getAnonymousLinks} = load("src/lib/anonymous-links.ts");
  await assert.rejects(getAnonymousLinks(), /fixture/);
  assert.equal(cache.size, 0);
  await getAnonymousLinks();
  assert.equal((await getAnonymousLinks())[0].title, "Public");
  assert.equal(calls, 2);
  assert.doesNotMatch(JSON.stringify(cache.get(api.publicLinksTag)), /private/);
  cache.delete(api.publicLinksTag);
  await getAnonymousLinks();
  assert.equal(calls, 3);
});

test("public links RPC grants only function execution and no member or write access", () => {
  const sql = read("../db/043_public_important_links.sql");
  assert.match(sql, /security definer\s+set search_path = ''/);
  assert.match(sql, /returns table \(id uuid, title text, description text, url text, icon_key text\)/);
  assert.match(sql, /order by l.display_order, l.created_at, l.id/);
  assert.match(sql, /revoke all on function public.get_public_important_links\(\) from public/);
  assert.match(sql, /grant execute .* to anon, authenticated/);
  assert.doesNotMatch(sql, /grant (?:select|insert|update|delete)|join public.members|select \*/i);
  assert.ok(read("../db/schema.sql").includes(sql.trim()));
});

test("anonymous link UI has no mutation controls and does not load the roster", () => {
  const page = read("../src/app/links/page.tsx");
  assert.doesNotMatch(page, /getAppPageData|AppPageGate|service-role/);
  assert.match(page, /let user: Pick<AppUser, "role"> \| null = null/);
  assert.match(page, /if \(authUser\)/);
  assert.match(page, /getRequestAuth\(\)/);
  assert.match(page, /getRenderMemberRow\(supabase, authUser.id\)/);
  assert.doesNotMatch(page, /\.auth\.getUser\(|\.from\("members"\)|member\.name|member\.id/);
  assert.match(page, /isRegisteredMember\(member\)/);
  const ui = read("../src/components/dashboard.tsx").split("export function LinksPageContent")[1].split("const newFamilyStatusLabels")[0];
  assert.match(ui, /Boolean\(user && \(delegated \|\| hasPermission\(user.role, "links:write"\)\)\)/);
  assert.match(ui, /canCreateLinks && showCreateLink \? \([\s\S]*<PageActionDialog title=\{t\("linksAdd"\)\}/);
  assert.match(ui, /className="resource-list"/);
  // The external arrow is decorative and belongs inside the existing safe link, not a mutation control.
  assert.match(ui, /<a href=\{link.url\} target="_blank" rel="noopener noreferrer"[^>]*>[\s\S]*?<ArrowUpRight className="resource-external" size=\{16\} aria-hidden \/>[\s\S]*?<\/a>/);
  assert.match(ui, /<\/a>\s*<ResourceCopy [^>]*url=\{link.url\}/);
  assert.match(ui, /window.confirm\(t\("linksDeleteConfirm"\)\)/);
  assert.match(ui, /rel="noopener noreferrer"/);
  assert.match(ui, /canCreateLinks \? \(/);
  assert.match(ui, /canDeleteLinks \? \(/);
  const actions = read("../src/app/actions.ts");
  for (const action of ["createImportantLink", "deleteImportantLink"]) {
    const body = actions.split(`export async function ${action}`)[1].split("export async function")[0];
    assert.match(body, action === "createImportantLink" ? /getAuthorizedCurrentMember\("links:write"\)/ : /getAuthorizedCurrentMember\("links:delete"\)/);
    assert.match(body, /writeAuditLog/);
    assert.match(body, /updateTag\(publicLinksTag\)/);
    assert.match(body, /revalidatePath\("\/bulletin"\)/);
  }
});
