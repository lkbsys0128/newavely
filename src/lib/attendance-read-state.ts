type ReadEvent = { id: string; eventDate: string };

export function getReadAttendanceIds(raw: string | null, events: ReadEvent[], selectedId: string | null) {
  let stored: unknown;
  try { stored = raw === null ? null : JSON.parse(raw); } catch { stored = null; }
  const ids = new Set<string>(Array.isArray(stored)
    ? stored.filter((id): id is string => typeof id === "string")
    : events.map(event => event.id));
  if (selectedId) {
    const selected = events.find(event => event.id === selectedId);
    if (selected) {
      for (const event of events) if (event.eventDate === selected.eventDate) ids.add(event.id);
    } else ids.add(selectedId);
  }
  return ids;
}
