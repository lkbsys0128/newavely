import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// This script creates a fresh, synthetic dataset. It never promotes an existing user.
const project = process.env.ROLE_LAB_PROJECT_REF;
if (!/^[a-z]{20}$/.test(project ?? "") || project === "pyunaujrwxyymjdqcjtx" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== `https://${project}.supabase.co` ||
    process.argv[2] !== `--confirm-test-project=${project}` || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("An explicitly confirmed, non-production Supabase project and server credentials are required.");
}
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = randomUUID().slice(0, 8);
const authOnly = process.argv.includes("--auth-only");
const identities = [];
const groups = {};
const groupRows = [];
const memberRows = [];
async function checked(query) {
  const { data, error } = await query;
  if (error) throw new Error(`Fixture setup failed (${error.code ?? "unknown"}). Run: ${run}`);
  return data;
}
for (const label of ["A", "B"]) {
  const row = { id: randomUUID(), name: `Role Lab ${run} ${label}` };
  const group = authOnly ? row : await checked(client.from("groups").insert(row).select("id").single());
  groups[label] = group.id;
  groupRows.push(row);
}
const specs = [
  ["owner", "A"], ["admin", "A"], ["leader", "A"], ["welcome", "A"], ["pending", null],
  ["staff", "A"], ["assistant", "A"], ["member", "A"],
  ["staff", "B"], ["assistant", "B"], ["member", "B"],
];
for (const [role, group] of specs) {
  const id = `${role}${group ? `-${group.toLowerCase()}` : ""}`;
  const email = `role-lab-${run}-${id}@example.invalid`;
  const { data, error } = await client.auth.admin.createUser({
    email, password: randomBytes(48).toString("base64url"), email_confirm: true,
    app_metadata: { newavely_role_lab: true }, user_metadata: { name: `Role Lab ${id}` },
  });
  if (error || !data.user) throw new Error(`Synthetic auth setup failed. Run: ${run}`);
  const row = {
    id: randomUUID(),
    auth_user_id: data.user.id, name: `Role Lab ${id}`, email,
    role: role === "pending" ? "member" : role, status: role === "pending" ? "new" : "active",
    group_id: group ? groups[group] : null,
    custom_fields: { role_lab: true, role_lab_run: run },
  };
  const member = authOnly ? row : await checked(client.from("members").insert(row).select("id").single());
  memberRows.push(row);
  if (role === "staff") {
    groupRows.find(item => item.id === groups[group]).leader_member_id = member.id;
    if (!authOnly) await checked(client.from("groups").update({ leader_member_id: member.id }).eq("id", groups[group]));
  }
  identities.push({ id, role, authUserId: data.user.id, email, groupId: group ? groups[group] : null, groupLabel: group ?? "" });
}
if (!authOnly) await checked(client.from("audit_logs").insert({
  action: "role_lab.provision", target_table: "members", metadata: { role_lab: true, run, count: identities.length },
}));
// Identity IDs are configuration, not credentials. No passwords or keys are printed.
process.stdout.write(`${JSON.stringify(authOnly ? { run, identities, groups: groupRows, members: memberRows } : identities)}\n`);
