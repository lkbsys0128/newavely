import { pacificCalendarToday } from "./bulletin-calendar";
import type { GroupPrayers } from "./member-space";

// Only the existing group_prayers response is eligible. The RPC returns a
// revision on the viewer's own posts, and null for other members' posts.
export function groupPrayerReading(board: GroupPrayers, elapsedMs = 0) {
  const serverTime = Date.parse(board.now ?? "");
  // Bound the lifetime conservatively by the full round trip, independent of device clock skew.
  const now = serverTime + Math.max(0, elapsedMs);
  if (!board.scope || !Number.isFinite(now)) return null;
  const items = board.items.filter(item => item.revision === null && item.body.trim()
    && item.name.trim() && Date.parse(item.until) > now);
  const day = pacificCalendarToday(new Date(serverTime));
  const ordinal = Date.parse(day + "T00:00:00Z") / 86_400_000;
  const first = items.length ? ((ordinal % items.length) + items.length) % items.length : 0;
  const expiresIn = items.reduce((delay, item) => Math.min(delay, Date.parse(item.until) - now), Infinity);
  return { items, first, expiresIn };
}
