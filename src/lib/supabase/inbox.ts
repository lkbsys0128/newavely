import { timeoutSignal } from "../browser-compat";
import type { Inbox, InboxTopic } from "../inbox";
import { createClient } from "./browser";

export type InboxChange = { p_read: string[] } | { p_muted: InboxTopic[] };

export async function loadInbox(change?: InboxChange): Promise<Inbox> {
  const {data, error} = await createClient().rpc("member_inbox_v2", change ?? {}).abortSignal(timeoutSignal(12000));
  if (error || !Array.isArray(data?.items) || !Array.isArray(data?.muted)) throw new Error("inbox unavailable");
  return data;
}

export async function announceChange(kind: "bulletin" | "prayer", date: string, version: number) {
  const {data, error} = await createClient().rpc("announce_important_change", {
    p_kind: kind, p_date: date, p_version: version,
  }).abortSignal(timeoutSignal(12000));
  if (error) throw new Error("announcement unavailable");
  return data === true;
}
