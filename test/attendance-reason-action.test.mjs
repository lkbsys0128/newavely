import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { z } from "zod";
import { loadTsModule } from "./load-ts-module.mjs";

const { attendanceReasonInputCategories, formatAttendanceNote } = loadTsModule("../src/lib/attendance-followup.ts");
const actions = readFileSync(new URL("../src/app/actions.ts", import.meta.url), "utf8");
const between = (start, end) => actions.slice(actions.indexOf(start), actions.indexOf(end));
const source = [
  between("const nullableText =", "const memberSchema"),
  between("const optionalAttendanceDate", "function normalizeCustomFieldKey"),
  between("export async function updateAttendanceReason(", "export async function createCareFollowup("),
].join("\n");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const date = "2026-12-06";
const events = [
  { id: id(1), title: "주일 예배", event_date: date },
  { id: id(2), title: "순모임", event_date: date },
  { id: id(3), title: "순모임", event_date: "2026-12-13" },
  { id: id(4), title: "주일 예배", event_date: "2026-12-13" },
];
const memberId = id(5);

function setup({ delegated = false, denied = false } = {}) {
  const writes = [];
  const audits = [];
  const supabase = {
    from(table) {
      if (table === "attendance_events") {
        let rows = [...events];
        const query = {
          select() { return query; },
          eq(key, value) { rows = rows.filter((row) => row[key] === value); return query; },
          gte(key, value) { rows = rows.filter((row) => row[key] >= value); return query; },
          lte(key, value) { rows = rows.filter((row) => row[key] <= value); return query; },
          async single() { return { data: rows[0], error: null }; },
          then(resolve) { resolve({ data: rows, error: null }); },
        };
        return query;
      }
      assert.equal(table, "attendance_records");
      const query = {
        select() { return query; }, eq() { return query; }, in() { return query; },
        upsert(rows) { writes.push(...Array.from(rows, ({ event_id }) => event_id)); return query; },
        then(resolve) { resolve({ data: [], error: null }); },
      };
      return query;
    },
    async rpc(name, args) {
      assert.equal(name, "set_delegated_attendance");
      assert.match(args.p_note, /\[출석 사유: 직장·학업\]/);
      writes.push(...args.p_event_ids);
      return { error: null };
    },
  };
  const context = vm.createContext({
    exports: {}, z, attendanceReasonInputCategories, formatAttendanceNote,
    runAction: (fn) => fn(),
    getAuthorizedCurrentMember: async (permission) => {
      assert.equal(permission, "attendance:write");
      return { supabase, delegated, currentMember: { id: id(6) } };
    },
    assertCanManageAttendanceForMember: async ({ targetMemberId }) => {
      assert.equal(targetMemberId, memberId);
      if (denied) throw new Error("member out of scope");
    },
    writeAuditLog: async (entry) => audits.push(...entry.metadata.eventIds),
    revalidateAttendanceData() {},
    revalidateAppData() {},
  });
  vm.runInContext(code, context);
  const run = (start = date, end = date, reasonCategory = "work") => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ memberId, eventId: id(2), reasonCategory,
      note: "예시", excuseStartDate: start, excuseEndDate: end })) form.set(key, value);
    return context.exports.updateAttendanceReason({}, form);
  };
  return { run, writes, audits };
}

test("a same-day reason changes only the selected event for scoped and delegated editors", async () => {
  for (const delegated of [false, true]) {
    const app = setup({ delegated });
    await app.run();
    assert.deepEqual(app.writes, [id(2)]);
    assert.deepEqual(app.audits, delegated ? [] : [id(2)]);
  }
});

test("a range applies to the selected event type only", async () => {
  const app = setup();
  await app.run(date, "2026-12-13");
  assert.deepEqual(app.writes, [id(2), id(3)]);
  assert.deepEqual(app.audits, app.writes);
});

test("no date range still updates only the chosen event", async () => {
  const app = setup();
  await app.run("", "");
  assert.deepEqual(app.writes, [id(2)]);
});

test("an empty, incomplete, invalid, reversed or unauthorized range does not write another date", async () => {
  const app = setup();
  for (const [start, end] of [["2026-12-21", "2026-12-22"], [date, ""], ["2026-02-30", date], ["2026-12-13", date]]) {
    await assert.rejects(app.run(start, end));
  }
  assert.deepEqual(app.writes, []);
  const denied = setup({ denied: true });
  await assert.rejects(denied.run(), /out of scope/);
  assert.deepEqual(denied.writes, []);
});

test("a new health category is rejected and a reason without a category still works", async () => {
  for (const delegated of [false, true]) {
    const app = setup({ delegated });
    await assert.rejects(app.run(date, date, "health"));
    assert.deepEqual(app.writes, []);
  }
  const app = setup();
  await app.run(date, date, "none");
  assert.deepEqual(app.writes, [id(2)]);
});
