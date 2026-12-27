import assert from "node:assert/strict";
import test from "node:test";
import { approvalKey, migrationPlan, migrationsFromDisk } from "../scripts/role-lab-migrations.mjs";
import { verificationOutputs, verifiedApprovals } from "../scripts/sync-role-lab.mjs";
import { retireApprovals } from "../scripts/cleanup-role-lab-approvals.mjs";

const [older, target] = migrationPlan(migrationsFromDisk()).slice(-2);
const used = approvalKey(target);
const stale = target.filename + ":" + "0".repeat(64);
const pending = "999_pending.sql:" + "1".repeat(64);
const added = [{ status: "added", filename: "db/" + target.filename }];

test("workflow changes probe the app without granting approval or triggering writes", () => {
  const workflow = { status: "modified", filename: ".github/workflows/sync-role-lab.yml" };
  const skip = () => assert.fail("unexpected ledger check");
  const env = { ROLE_LAB_SQL_APPROVALS: used };
  assert.deepEqual(verificationOutputs(added, {}, skip), []);
  assert.deepEqual(verificationOutputs([workflow], { ROLE_LAB_SQL_APPROVALS: " " }, skip), ["check_app=true"]);
  assert.deepEqual(verificationOutputs(added, env, () => []), []);
  assert.deepEqual(verificationOutputs(added, env, () => [used]), ["cleanup=" + used]);
  assert.deepEqual(verificationOutputs([workflow, ...added], env, () => [used]), ["check_app=true", "cleanup=" + used]);
  assert.throws(() => verificationOutputs([workflow, ...added], env, () => { throw new Error("missing ledger"); }), /ledger/);
});

test("a later verified sync catches up applied manual approvals even with no SQL changes", async () => {
  const env = {
    ROLE_LAB_DB_URL: "postgresql://postgres.xghrctxjtjnnhnpqvzav:dummy@aws-1-us-east-2.pooler.supabase.com:5432/postgres",
    ROLE_LAB_SQL_APPROVALS: [used, stale, approvalKey(older), pending].join(" "),
    ROLE_LAB_APP_TOKEN: "never pass to psql",
    ROLE_LAB_APP_PRIVATE_KEY: "never pass to psql",
  };
  const unexpected = () => assert.fail("unexpected ledger call");
  assert.deepEqual(verifiedApprovals({ ROLE_LAB_SQL_APPROVALS: stale + " " + pending, ROLE_LAB_AUTO_APPROVALS: used }, unexpected), []);
  const previous = approvalKey(older);
  const row = target.version + ":" + used;
  const oldRow = older.version + ":" + previous;
  const verify = snapshot => verifiedApprovals(snapshot, (cmd, args, opts) => {
    assert.equal(cmd, "psql");
    assert.match(args.at(-1), /^select .*from role_lab_sync\.applied /);
    assert.equal(opts.env.ROLE_LAB_APP_TOKEN, undefined);
    assert.equal(opts.env.ROLE_LAB_APP_PRIVATE_KEY, undefined);
    return { status: 0, stdout: row + "\n" + oldRow + "\n" };
  });
  const [output] = verificationOutputs([], env, verify);
  assert.equal(output, "cleanup=" + previous + " " + used);
  assert.deepEqual(verificationOutputs(added, env, verify), [output]);
  const live = variable(env.ROLE_LAB_SQL_APPROVALS);
  assert.equal(await retireApprovals(output.slice("cleanup=".length), "fixture", live.request), 2);
  assert.deepEqual(live.writes, [stale + " " + pending]);
  for (const result of [
    { status: 0, stdout: row },
    { status: 0, stdout: oldRow + "\n" + target.version + ":" + stale },
    { status: 0, stdout: oldRow + "\n" + (target.version + 1) + ":" + used },
    { status: 1, stdout: row + "\n" + oldRow },
  ]) {
    assert.throws(() => verifiedApprovals(env, () => result), /Cannot confirm/);
  }
});

function variable(initial, options = {}) {
  let value = initial, reads = 0;
  const writes = [];
  const request = async (url, init) => {
    assert.equal(url, "https://api.github.com/repos/lkbsys0128/newavely/actions/variables/ROLE_LAB_SQL_APPROVALS");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer fixture");
    if (init.method === "PATCH") {
      const body = JSON.parse(init.body);
      assert.equal(body.name, "ROLE_LAB_SQL_APPROVALS");
      writes.push(body.value);
      if (!options.ignore) value = body.value;
      return new Response(null, { status: options.status ?? 204 });
    }
    assert.equal(init.method, "GET");
    reads++;
    if (reads === 2 && options.race) value += " " + pending;
    return Response.json({ name: "ROLE_LAB_SQL_APPROVALS", value, updated_at: "test" });
  };
  return { request, writes };
}

test("retire only matching entries, preserve concurrent additions and changed hashes, retry safely", async () => {
  const { request, writes } = variable([used, pending, stale, used].join("\n"));
  assert.equal(await retireApprovals(used, "fixture", request), 2);
  assert.deepEqual(writes, [pending + " " + stale]);
  assert.equal(await retireApprovals(used, "fixture", request), 0);
  assert.equal(writes.length, 1);
  const last = variable(used + " " + approvalKey(older));
  assert.equal(await retireApprovals(used + " " + approvalKey(older), "fixture", last.request), 2);
  assert.deepEqual(last.writes, [" "]);
});

test("no writes for missing credentials, observed races, or malformed keys; no blind retries", async () => {
  const unexpected = () => assert.fail("unexpected API call");
  assert.equal(await retireApprovals("", "fixture", unexpected), 0);
  for (const token of [undefined, "", " "])
    await assert.rejects(retireApprovals(used, token, unexpected), /Missing role lab installation token/);
  await assert.rejects(retireApprovals("invalid", "fixture", unexpected), /Invalid/);
  const race = variable(used, { race: true });
  await assert.rejects(retireApprovals(used, "fixture", race.request), /changed/);
  assert.deepEqual(race.writes, []);
  for (const options of [{ ignore: true }, { status: 403 }]) {
    const failed = variable(used, options);
    await assert.rejects(retireApprovals(used, "fixture", failed.request), /verification failed|PATCH failed/);
    assert.equal(failed.writes.length, 1);
  }
});
