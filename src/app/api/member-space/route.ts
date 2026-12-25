import { getRequestAuth } from "@/lib/supabase/request-auth";
import { spaceEnabled, readViewer } from "@/lib/supabase/member-space";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { NextResponse } from "next/server";
import { noteActions, meetingActions, prayerAttendanceActions, prayerHistoryKinds, spaceUuid, worshipActions } from "@/lib/member-space";

function reply(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

export async function POST(request: Request) {
  const denied = () => reply({ error: "unavailable" }, 403);
  if (
    !spaceEnabled ||
    !hasSupabaseEnv() ||
    request.headers.get("content-type") !== "application/json" ||
    request.headers.get("x-newavely") !== "member" ||
    (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")
  )
    return denied();
  try {
    if (Number(request.headers.get("content-length")) > 64000) return denied();
    const { op, account, member, args } = await request.json();
    const notes = noteActions.includes(op);
    const worship = worshipActions.includes(op);
    const reopen = op === "reopen_group";
    const prayerAttendance = prayerAttendanceActions.includes(op);
    const dates = op === "prayer_attendance_dates";
    const prayerHistory = op === "my_shared_prayer_history";
    if (!notes && !worship && !reopen && !prayerAttendance && !dates && !prayerHistory && !meetingActions.includes(op)) return denied();
    if (prayerHistory && (!prayerHistoryKinds.includes(args?.kind) ||
      !Number.isInteger(args?.offset) || args.offset < 0 || args.offset > 2147483647)) return denied();
    if (dates && args?.target !== null && (typeof args?.target !== "string" || !spaceUuid.test(args.target))) return denied();
    if (reopen && (typeof args?.session !== "string" || !spaceUuid.test(args.session))) return denied();
    if (prayerAttendance) {
      if (typeof args?.prayer !== "string" || !spaceUuid.test(args.prayer)) return denied();
      if (op === "prayer_attendance_find") {
        if (typeof args.query !== "string" || args.query.length > 100 || !["attendance", "delegate"].includes(args.purpose)) return denied();
      } else if (op === "prayer_attendance_self") {
        if (Object.hasOwn(args, "member")) return denied();
      } else if (op !== "prayer_attendance_view" && (typeof args.member !== "string" || !spaceUuid.test(args.member))) {
        return denied();
      }
    }
    const auth = await getRequestAuth();
    const viewer = await readViewer(auth);
    if (typeof viewer !== "object" || account !== viewer.account || member !== viewer.member) return denied();
    const { supabase } = auth;
    const identity = { expected_account: viewer.account, expected_member: viewer.member };
    const { data, error } = prayerHistory
      ? await supabase.rpc("my_shared_prayer_history", { ...identity, p_kind: args.kind, p_offset: args.offset })
      : dates
      ? await supabase.rpc("prayer_attendance_dates", { ...identity, target_member: args.target })
      : reopen
      ? await supabase.rpc("reopen_group_checkin", { ...identity, session_id: args.session })
      : worship
        ? await supabase.rpc("my_sunday_worship", { ...identity, op })
        : await supabase.rpc(notes ? "my_sermon_notes" : prayerAttendance ? "my_prayer_attendance" : "my_gatherings", { ...identity, op, args });
    if (op === "worship_status" && error?.code === "PGRST202") return reply({ state: "legacy" });
    if (prayerHistory && error?.code === "PGRST202") return reply({ state: "legacy" });
    if (error && error.code !== "42501") return reply({ error: "retry" }, 503);
    if (error || data == null) return denied();
    return reply(data);
  } catch {
    return reply({ error: "retry" }, 503);
  }
}
