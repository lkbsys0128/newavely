"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { buildYearAttendance, validYearAttendanceRange, type History, type YearState, type YearAttendance, type YearAttendanceRange } from "@/lib/group-years";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const expected = z.object({ year: z.number().int(), revision: z.uuid(), basis: z.string().length(32) });
const rows = z.array(z.object({ id: z.uuid(), group: z.string().max(60), duty: z.enum(["member","staff","assistant","hold"]) }).strict()).max(1500);
const operation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restore"), archive: z.uuid(), revision: z.uuid(), confirm: z.string().regex(/^\d{4}$/) }).strict(),
  expected.extend({ action: z.literal("save"), names: z.array(z.string().min(1).max(60)).max(100), rows }).strict(),
  expected.extend({ action: z.literal("revise"), confirm: z.string().regex(/^\d{4}$/), rows,
    groups: z.array(z.object({ id: z.uuid().nullable(), name: z.string().min(1).max(60) }).strict()).min(1).max(100) }).strict(),
  expected.extend({ action: z.literal("activate"), confirm: z.string().length(4) }).strict(),
]);

export async function manageYear(input: z.input<typeof operation>): Promise<YearState | "stale" | "denied" | "blocked" | "error"> {
  if (process.env.ROLE_LAB_ENABLED === "true") return "denied";
  const request = operation.safeParse(input);
  if (!request.success) return "error";
  const args = request.data;
  const { supabase, user } = await getRequestAuth();
  if (!user) return "denied";
  const { data, error } = args.action === "restore"
    ? await supabase.rpc("restore_group_year", { p_archive: args.archive, p_revision: args.revision, p_confirm: args.confirm })
    : args.action === "revise" ? await supabase.rpc("revise_group_year", {
      p_year: args.year, p_revision: args.revision, p_basis: args.basis, p_confirm: args.confirm,
      p_groups: args.groups, p_rows: args.rows,
    }) : await supabase.rpc("manage_group_year", {
      p_year: args.year, p_revision: args.revision, p_basis: args.basis, p_operation: args.action,
      ...(args.action === "save" ? { p_rows: args.rows, p_names: args.names } : { p_confirm: args.confirm }),
    });
  if (error?.code === "40001") return "stale";
  if (error?.code === "42501") return "denied";
  if (error?.code === "21000" && error.message === "UPDATE requires a WHERE clause") return "blocked";
  if (error || !data) return "error";
  if (args.action !== "save") revalidatePath("/", "layout");
  return data;
}

export async function loadHistory(id: string): Promise<History | null> {
  if (process.env.ROLE_LAB_ENABLED === "true") return null;
  if (!z.uuid().safeParse(id).success) return null;
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("read_group_year", { p_archive: id });
  return error ? null : data;
}

export async function loadYearAttendance(input: YearAttendanceRange): Promise<YearAttendance | null> {
  if (process.env.ROLE_LAB_ENABLED === "true") return null;
  const request = z.object({ start: z.string().length(10), end: z.string().length(10) }).strict().safeParse(input);
  if (!request.success || !validYearAttendanceRange(request.data, pacificCalendarToday())) return null;
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  // Keep whole-roster attendance summaries manager-only; staff may save drafts, not read other groups’ rates.
  const { data, error } = await supabase.rpc("read_group_year");
  if (error || !data || (data as YearState).draftOnly) return null;
  const ids = (data as YearState).members.map(member => member.id);
  if (!ids.length) return buildYearAttendance(ids, [], request.data);
  const records: { memberId: string; date: string; title: string; status: string }[] = [];
  type Event = { event_date: string; title: string };
  type RecordRow = { member_id: string; status: string; attendance_events: Event | Event[] | null };
  const { start, end } = request.data;
  // Authenticated RLS, no service-role escalation, no event creation; bounded pages avoid silent truncation.
  const pageSize = 1000;
  for (let offset = 0; offset < 20000; offset += pageSize) {
    const result = await supabase.from("attendance_records")
      .select("member_id, status, attendance_events!inner(event_date, title)")
      .in("attendance_events.title", ["주일 예배", "순모임"])
      .gte("attendance_events.event_date", start).lte("attendance_events.event_date", end)
      .order("event_id").order("member_id").range(offset, offset + pageSize - 1);
    if (result.error || !result.data) return null;
    for (const row of result.data as unknown as RecordRow[]) {
      const event = Array.isArray(row.attendance_events) ? row.attendance_events[0] : row.attendance_events;
      if (event) records.push({ memberId: row.member_id, date: event.event_date, title: event.title, status: row.status });
    }
    if (result.data.length < pageSize) return buildYearAttendance(ids, records, request.data);
  }
  // Do not show a percentage from an incomplete result.
  return null;
}
