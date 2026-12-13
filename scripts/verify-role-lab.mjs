import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const project = process.env.ROLE_LAB_PROJECT_REF;
assert.match(project ?? "", /^[a-z]{20}$/);
assert.notEqual(project, "pyunaujrwxyymjdqcjtx");
assert.notEqual(process.env.VERCEL_ENV, "production");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, `https://${project}.supabase.co`);
assert.equal(process.argv[2], `--confirm-test-project=${project}`);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const identities = JSON.parse(process.env.ROLE_LAB_IDENTITIES_JSON);
for (const identity of identities) {
  const { data: member, error } = await admin.rpc("role_lab_read_identity", { p_auth_user_id: identity.authUserId }).single();
  assert.equal(error, null, "Server identity projection must succeed");
  assert.equal(member.custom_fields.role_lab, true);
  assert.equal(member.role, identity.role === "pending" ? "member" : identity.role);
  assert.equal(member.group_id, identity.groupId);
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(identity.authUserId);
  assert.equal(userError, null);
  assert.equal(userData.user.email, identity.email);
  assert.equal(userData.user.app_metadata.newavely_role_lab, true);
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: identity.email });
  assert.equal(linkError, null);
  assert.equal(link.user.id, identity.authUserId);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
  try {
    const login = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
    assert.equal(login.error, null, "Synthetic sign-in must succeed");
    assert.equal(login.data.user.id, identity.authUserId);
    const role = await client.rpc("current_member_role");
    assert.equal(role.error, null);
    assert.equal(role.data, identity.role === "pending" ? null : member.role, `${identity.id}: effective DB role`);
    const denied = await client.rpc("role_lab_read_identity", { p_auth_user_id: identity.authUserId });
    assert.ok(denied.error, "Ordinary fixture sessions must not call the server-only projection");
    process.stdout.write(`${identity.id}: session and role verified; server-only projection denied\n`);
  } finally { await client.auth.signOut({ scope: "local" }); }
}
