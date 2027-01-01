import { restoreScoreSource } from "@/lib/prayer-score-source";
import { PrayerMeetingPage } from "@/components/prayer-meeting-page";
import { canManagePrayer } from "@/lib/prayer-access";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { seattleDate, type PrayerMeeting, type PrayerSummary } from "@/lib/prayer-meetings";
import { getPrayerAgentConfig } from "@/lib/prayer-agent-server";
import { PrayerApiUsage } from "@/components/prayer-api-usage";
import { prayerLeaderDirectory, visiblePrayerLeaders, type PrayerLeader } from "@/lib/prayer-leaders";

import { spaceEnabled } from "@/lib/supabase/member-space";
import type { Viewer } from "@/lib/member-space";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "오늘의 기도회 | Newavely" };

export default async function PrayerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const today = seattleDate();
  let canEdit = false;
  let viewer: Viewer = "guest";
  let isAdmin = false;
  let meeting: PrayerMeeting | null = null;
  let history: PrayerSummary[] = [];
  let count = 0;
  let error = "";
  const page = Math.max(1, Math.min(10000, Number.parseInt(String(params.page ?? "1"), 10) || 1));
  let creating = false;
  const generationEnabled = Boolean(getPrayerAgentConfig());
  let leaders: PrayerLeader[] = [];
  try {
    if (!hasSupabaseEnv()) throw new Error("setup");
    const { supabase, user } = await getRequestAuth();
    if (user) {
      const { data: member, error: memberError } = await getRenderMemberRow(supabase, user.id);
      if (memberError) throw memberError;
      canEdit = canManagePrayer(member);
      viewer = canEdit && member ? { account: user.id, member: member.id } : "pending";
      isAdmin = canEdit && ["owner", "admin"].includes(member?.role ?? "");
    }
    if (canEdit) {
      creating = params.new === "1";
      const historyQuery = creating ? Promise.resolve({ data: [], count: 0, error: null }) :
        supabase.from("prayer_meetings").select("id, event_date, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * 20, page * 20 - 1);
      const meetingQuery = creating ? null : supabase.from("prayer_meetings").select("id, event_date, entries, version, created_at, updated_at");
      const [result, selected, directory] = await Promise.all([
        historyQuery,
        meetingQuery
          ? typeof params.id === "string"
            ? meetingQuery.eq("id", params.id).maybeSingle()
            : meetingQuery.order("event_date", { ascending: false }).limit(1).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        // A partial directory cannot reliably distinguish people with identical names.
        Promise.resolve(supabase.rpc("get_member_profile_directory", {}, { count: "exact" })
          .select("name,profile_avatar")).catch(() => null),
      ]);
      if (result.error) throw result.error;
      history = result.data as PrayerSummary[];
      count = result.count ?? 0;
      if (!creating) {
        if (selected.error) throw selected.error;
        meeting = selected.data as PrayerMeeting | null;
        if (params.id && !meeting) error = "선택한 기도회를 찾을 수 없습니다.";
      }
      if (!error && directory && !directory.error && Array.isArray(directory.data) && directory.count === directory.data.length) {
        const profiles = prayerLeaderDirectory(directory.data);
        leaders = creating || params.edit === "1" || params.regenerate === "1" ? profiles : visiblePrayerLeaders(meeting?.entries ?? [], profiles);
      }
    } else {
      // Ignore all event/history query parameters for public viewers.
      const latest = await supabase.rpc("get_latest_prayer_meeting");
      if (latest.error) throw latest.error;
      meeting = latest.data as PrayerMeeting | null;
    }
  } catch {
    error = "기도회 순서를 불러오지 못했습니다. 잠시 후 다시 확인해주세요.";
  }
  if (meeting) {
    const original = meeting.entries;
    const entries = original.map(restoreScoreSource);
    if (entries.some((entry, i) => entry !== original[i])) meeting = { ...meeting, entries };
  }
  const editingRequested = canEdit && params.edit === "1";
  const regenerating = canEdit && generationEnabled && !error && !creating && !editingRequested && Boolean(meeting) && params.regenerate === "1";
  return <main className="main-content prayer-page">
    <PrayerMeetingPage key={`${meeting?.id ?? (creating ? "new" : "empty")}:${meeting?.version ?? 0}:${editingRequested}:${regenerating}:${params.mode}`}
    initialCreationMode={params.mode === "manual" ? "manual" : params.mode === "ai" && generationEnabled ? "ai" : undefined}
    meeting={meeting} shareLatest={!canEdit || typeof params.id !== "string"} viewer={spaceEnabled && !error ? viewer : undefined} isAdmin={isAdmin} leaders={leaders} history={history} canEdit={canEdit && !error} creating={creating} today={today}
    page={page} count={count} error={error} generationEnabled={generationEnabled} editingRequested={editingRequested} regenerating={regenerating} />
    {isAdmin && !creating && !editingRequested && !regenerating ? <PrayerApiUsage /> : null}</main>;
}
