// Push only. Never intercept requests or store member data.
const destinations = {
  prayerTurnRequest: "/space/rotations?kind=prayer", qtTurnRequest: "/space/rotations?kind=qt",
  prayerTurnDeclined: "/space/rotations?kind=prayer", qtTurnDeclined: "/space/rotations?kind=qt",
  bulletin: "/bulletin", worshipDuty: "/bulletin", prayer: "/prayer", prayerDuty: "/prayer",
  prayerTurn: "/space/rotations?kind=prayer", prayerTurnChanged: "/space/rotations?kind=prayer",
  qtTurn: "/space/rotations?kind=qt", qtTurnChanged: "/space/rotations?kind=qt",
  group: "/community?kind=group", music: "/worship/teams/music",
  request: "/permissions#role-management", link: "/permissions#link-requests",
};

self.addEventListener("push", event => {
  const { kind, locale, tag } = event.data?.json() ?? {};
  if (!Object.hasOwn(destinations, kind)) return;
  event.waitUntil(self.registration.showNotification("Newavely", {
    body: locale === "en" ? "Open the app to see your update." : "앱에서 새 소식을 확인해 주세요.",
    icon: "/pwa/newavely-v2-192.png", tag, data: { kind },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const kind = event.notification.data?.kind;
  const url = new URL(Object.hasOwn(destinations, kind) ? destinations[kind] : "/", self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => client.url === url.href);
    if (existing) return existing.focus();
    return self.clients.openWindow(url.href);
  })());
});
