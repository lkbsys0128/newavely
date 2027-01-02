import { clayCommand } from "@/lib/clay-room";
import { giftWeeks, isSeed } from "@/lib/daily-postcard";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { spaceEnabled, readViewer } from "@/lib/supabase/member-space";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { NextResponse } from "next/server";
import { groupPrayerActions, isHistoryMonth, noteActions, noteHistoryKinds, meetingActions, prayerAttendanceActions, prayerHistoryKinds, spaceUuid, worshipActions } from "@/lib/member-space";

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
    const size = Number(request.headers.get("content-length"));
    if (size > 192000) return denied();
    const { op, account, member, args } = await request.json();
    if (size > 64000 && !(op === "save" && Array.isArray(args?.applications))) return denied();
    const clay = op === "clay_room";
    if (clay && ((process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") ||
      process.env.ROLE_LAB_ENABLED === "true" || !clayCommand.safeParse(args).success)) return denied();
    const gift = op === "postcard_gift";
    const challenge = gift || op === "postcard_challenge";
    const postcard = op === "postcard_save" || op === "postcard_delete" || op === "postcard_list";
    if ((challenge || postcard) && (!args || typeof args !== "object" || Array.isArray(args) ||
      typeof args.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(args.day) ||
      (challenge && (gift ? !giftWeeks.includes(args.gift) : !(args.done === null || typeof args.done === "boolean"))))) return denied();
    if (challenge || postcard) {
      if (challenge && "seed" in args && (args.done !== true || !isSeed(args.seed))) return denied();
      const fields = gift ? ["day","gift"] : challenge ? ["day","done","seed"] : op === "postcard_save" ? ["day","topic","body"] :
        op === "postcard_delete" ? ["day","id"] : ["day"];
      if (Object.keys(args).some(key => !fields.includes(key))) return denied();
      if (op === "postcard_delete" && (typeof args.id !== "string" || !spaceUuid.test(args.id))) return denied();
      if (op === "postcard_save" && (typeof args.body !== "string" || !args.body.trim() || args.body.length > 1500 ||
        !["greeting","thanks","prayer","rest","word","care"].includes(args.topic))) return denied();
    }
    const notes = noteActions.includes(op);
    const worship = worshipActions.includes(op);
    const reopen = op === "reopen_group";
    const prayerAttendance = prayerAttendanceActions.includes(op);
    const dates = op === "prayer_attendance_dates";
    const prayerHistory = op === "my_shared_prayer_history";
    const noteHistory = op === "filtered_archive";
    const groupPrayer = groupPrayerActions.includes(op);
    if (!clay && !challenge && !postcard && !notes && !worship && !reopen && !prayerAttendance && !dates && !prayerHistory && !groupPrayer && !meetingActions.includes(op)) return denied();
    if (groupPrayer) {
      if (!args || typeof args !== "object" || Array.isArray(args)) return denied();
      const allowed = op === "group_prayers" ? [] : op === "group_prayer_delete"
        ? ["id", "revision"] : ["id", "revision", "body", "scope", "consent"];
      if (Object.keys(args).some(key => !allowed.includes(key))) return denied();
      if (op === "group_prayer_delete" || "id" in args || "revision" in args) {
        if (typeof args.id !== "string" || !spaceUuid.test(args.id) ||
          typeof args.revision !== "string" || !spaceUuid.test(args.revision)) return denied();
      }
      if (op === "group_prayer_share" && (args.consent !== true || typeof args.scope !== "string" ||
        !spaceUuid.test(args.scope) || typeof args.body !== "string" || !args.body.trim() || args.body.length > 1500)) return denied();
    }
    if ((prayerHistory || noteHistory) && (!isHistoryMonth(args?.month) ||
      !Number.isInteger(args?.offset) || args.offset < 0 || args.offset > 2147483647)) return denied();
    if (prayerHistory && !prayerHistoryKinds.includes(args.kind)) return denied();
    if (noteHistory && (!noteHistoryKinds.includes(args.kind) || typeof args.query !== "string" || args.query.length > 150)) return denied();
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
    const input = noteHistory ? { kind: args.kind, month: args.month, query: args.query, offset: args.offset } : args;
    const { data, error } = clay
      ? await supabase.rpc("my_clay_room", { ...identity, args })
      : challenge
      ? await supabase.rpc("my_postcard_challenge", { ...identity, p_day: args.day, p_done: gift ? null : args.done, p_seed: args.seed ?? null, p_gift: gift ? args.gift : null })
      : postcard
      ? await supabase.rpc("my_postcard_notes", { ...identity, op, args })
      : groupPrayer
      ? await supabase.rpc("my_group_prayers", { ...identity, op, args })
      : prayerHistory
      ? await supabase.rpc("my_shared_prayer_history", { ...identity, p_kind: args.kind, p_offset: args.offset, p_month: args.month ?? null })
      : dates
      ? await supabase.rpc("prayer_attendance_dates", { ...identity, target_member: args.target })
      : reopen
      ? await supabase.rpc("reopen_group_checkin", { ...identity, session_id: args.session })
      : worship
        ? await supabase.rpc("my_sunday_worship", { ...identity, op })
        : await supabase.rpc(notes ? "my_sermon_notes" : prayerAttendance ? "my_prayer_attendance" : "my_gatherings", { ...identity, op, args: input });
    if (clay && error?.code === "PGRST202") return reply({ state: "legacy" });
    if (op === "worship_status" && error?.code === "PGRST202") return reply({ state: "legacy" });
    if (prayerHistory && error?.code === "PGRST202") return reply({ state: "legacy" });
    if (noteHistory && !error && data == null) {
      const legacy = await supabase.rpc("my_sermon_notes", {
        ...identity, op: "archive", args: { query: args.query, offset: args.offset },
      });
      if (legacy.error?.code === "42501" || (!legacy.error && legacy.data == null)) return denied();
      return legacy.error ? reply({ error: "retry" }, 503) : reply({ state: "legacy", items: legacy.data });
    }
    if (error && error.code !== "42501") return reply({ error: "retry" }, 503);
    if (error || data == null) return denied();
    return reply(data);
  } catch {
    return reply({ error: "retry" }, 503);
  }
}
