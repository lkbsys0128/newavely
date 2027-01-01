import { pacificCalendarToday } from "./bulletin-calendar";
import type { GroupPrayers } from "./member-space";

// Only the existing group_prayers response is eligible. The RPC returns a
// revision on the viewer's own posts, and null for other members' posts.
export function groupPrayerReading(board: GroupPrayers) {
  const now = Date.parse(board.now ?? "");
  if (!board.scope || !Number.isFinite(now)) return null;
  const items = board.items.filter(item => item.revision === null && item.body.trim()
    && item.name.trim() && Date.parse(item.until) > now);
  const day = pacificCalendarToday(new Date(now));
  const ordinal = Date.parse(day + "T00:00:00Z") / 86_400_000;
  const first = items.length ? ((ordinal % items.length) + items.length) % items.length : 0;
  const expiresIn = items.reduce((delay, item) => Math.min(delay, Date.parse(item.until) - now), Infinity);
  return { items, first, expiresIn };
}
