import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
const require=createRequire(import.meta.url);
const id="11111111-1111-4111-8111-111111111111";
function load(path,mocks) {
 const source=readFileSync(new URL(path,import.meta.url),"utf8");
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const compiledModule={exports:{}};
 vm.runInNewContext(compiled,{module:compiledModule,exports:compiledModule.exports,require:name=>mocks[name]??require(name),FormData});
 return compiledModule.exports;
}
const avatar=load("../src/lib/member-avatar.ts",{});
function fixture(options={}) {
 const calls=[];
 const client={auth:{getUser:async()=>({data:{user:options.anon?null:{id}}})},from:()=>({select:()=>({eq:(column,value)=>{assert.equal(column,"auth_user_id");assert.equal(value,id);return {single:async()=>({data:{id,status:options.status??"active"},error:null})};}})}),rpc:async(name,args)=>{calls.push({kind:"rpc",name,args});return {error:options.rpcError??null};}};
 const mocks={"@/lib/supabase/server":{createClient:async()=>client},"@/lib/member-avatar":avatar,"next/cache":{revalidatePath:path=>calls.push({kind:"refresh",path})}};
 return {calls,...load("../src/app/profile/avatar-actions.ts",mocks)};
}
function form(preset="cross") {const data=new FormData();data.set("expected","null");data.set("preset",preset);return data;}
test("Newave and Bible avatars, legacy avatars and silhouette save through the self-service RPC",async()=>{
 assert.equal(avatar.avatarPresets.length,61);
 for(const preset of avatar.avatarPresets){const f=fixture();assert.equal((await f.saveMyAvatar(form(preset))).ok,true);const rpc=f.calls[0];assert.equal(rpc.name,"save_my_member_avatar");assert.equal(rpc.args.p_avatar.preset,preset);assert.equal(rpc.args.p_expected,null);}
});
test("Bible catalog has twenty unique local WebP assets with Korean and English names", () => {
 const entries = avatar.bibleAvatars;
 assert.equal(entries.length, 20);
 assert.equal(entries.filter(entry => entry.category === "person").length, 10);
 assert.equal(entries.filter(entry => entry.category === "symbol").length, 10);
 assert.equal(new Set(entries.map(entry => entry.src)).size, 20);
 for (const locale of ["ko", "en"]) {
  assert.equal(new Set(entries.map(entry => entry.label[locale])).size, 20);
  assert.ok(entries.every(entry => entry.label[locale] && entry.scripture[locale]));
 }
 assert.equal(new Set(avatar.avatarPresets).size, 61);
 for (const entry of entries) {
  assert.match(entry.src, /^\/avatars\/bible\/\d{2}-[a-z]+\.webp$/);
  const bytes = readFileSync(new URL(`../public${entry.src}`, import.meta.url));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  assert.equal(avatar.parseMemberAvatar({ kind: "preset", preset: entry.preset }).preset, entry.preset);
 }
});
test("Newave adds two groups without replacing any of the 20 original illustrations", () => {
 const entries = avatar.newaveAvatars;
 assert.equal(entries.length, 20);
 for (const category of ["worship", "community"]) assert.equal(entries.filter(a => a.category === category).length, 10);
 for (const locale of ["ko", "en"]) assert.equal(new Set(entries.map(a => a.label[locale])).size, 20);
 assert.equal(new Set(avatar.illustratedAvatars.map(a => a.src)).size, 40);
 for (const entry of avatar.illustratedAvatars) {
  assert.equal(avatar.getAvatarIllustration(entry.preset), entry);
  assert.equal(avatar.parseMemberAvatar({kind:"preset",preset:entry.preset}).preset, entry.preset);
 }
 for (const entry of entries) {
  assert.match(entry.src, /^\/avatars\/newave\/\d{2}-[a-z]+\.webp$/);
  const bytes = readFileSync(new URL(`../public${entry.src}`, import.meta.url));
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
 }
});
test("avatar rejects pending, inactive, anonymous, unknown and photo requests",async()=>{
 for(const options of [{anon:true},{status:"new"},{status:"inactive"}]) {const f=fixture(options);assert.equal((await f.saveMyAvatar(form())).ok,false);assert.equal(f.calls.length,0);}
 const f=fixture();assert.equal((await f.saveMyAvatar(form("unknown"))).ok,false);
 const data=form();data.set("photo","file");assert.equal((await f.saveMyAvatar(data)).ok,false);assert.equal(f.calls.length,0);
 assert.equal(existsSync(new URL("../src/app/api/member-avatar/route.ts",import.meta.url)),false);
});
test("the frame is allowlisted and omitted when the user clears it", async () => {
 for (const frame of avatar.avatarFrames) {
  const request = form("newave-prayer");
  request.set("frame", frame);
  const f = fixture();
  assert.equal((await f.saveMyAvatar(request)).avatar.preset, `newave-prayer:${frame}`);
  assert.equal(f.calls[0].args.p_avatar.preset, `newave-prayer:${frame}`);
  assert.equal(avatar.getAvatarAppearance(f.calls[0].args.p_avatar).frame, frame);
 }
 const current = { kind: "preset", preset: "cross:thin" };
 const clear = form();
 clear.set("expected", JSON.stringify(current));
 const f = fixture();
 assert.equal((await f.saveMyAvatar(clear)).ok, true);
 assert.equal(f.calls[0].args.p_expected.preset, "cross:thin");
 assert.equal(f.calls[0].args.p_avatar.preset, "cross");

 const invalid = form();
 invalid.set("frame", "url(https://example.com)");
 const rejected = fixture();
 assert.equal((await rejected.saveMyAvatar(invalid)).message, "profileAvatarInvalid");
 assert.equal(rejected.calls.length, 0);
 for (const preset of ["cross:unknown", "cross:", "cross:thin:", "unknown:thin"]) {
  assert.equal(avatar.parseMemberAvatar({ kind: "preset", preset }).preset, "default");
 }
});
test("color tones can be saved with a frame and reset independently", async () => {
 for (const tone of avatar.avatarTones) {
  const request = form("newave-prayer");
  request.set("frame", "thin");
  request.set("tone", tone);
  const result = await fixture().saveMyAvatar(request);
  assert.equal(result.avatar.preset, `newave-prayer:thin:${tone}`);
  assert.equal(avatar.getAvatarAppearance(result.avatar).frame, "thin");
  assert.equal(avatar.getAvatarAppearance(result.avatar).tone, tone);
 }
 const clear = form("newave-prayer");
 clear.set("frame", "thin");
 clear.set("expected", JSON.stringify({ kind: "preset", preset: "newave-prayer:thin:cool" }));
 const f = fixture();
 assert.equal((await f.saveMyAvatar(clear)).avatar.preset, "newave-prayer:thin");
 assert.equal(f.calls[0].args.p_expected.preset, "newave-prayer:thin:cool");

 const invalid = form();
 invalid.set("tone", "hue-rotate(180deg)");
 const rejected = fixture();
 assert.equal((await rejected.saveMyAvatar(invalid)).message, "profileAvatarInvalid");
 assert.equal(rejected.calls.length, 0);
 for (const preset of ["cross:warm:thin", "cross:warm:mono", "cross:thin:cool:"]) {
  assert.equal(avatar.parseMemberAvatar({ kind: "preset", preset }).preset, "default");
 }
});
test("avatar conflict preserves the current value and does not refresh",async()=>{
 const f=fixture({rpcError:{code:"40001"}});assert.equal((await f.saveMyAvatar(form())).message,"profileAvatarConflict");assert.equal(f.calls.some(c=>c.kind==="refresh"),false);
 const bad=form();bad.set("expected","{");assert.equal((await fixture().saveMyAvatar(bad)).ok,false);
});
