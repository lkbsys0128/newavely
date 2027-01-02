// Every non-preview page needs an explicit signed-out destination and a visible landmark.
// A successful HTTP response alone can be a streamed not-found page or a wrong redirect.
export const publicPages = {
  "/": ".mx-cover-guest #sign-in",
  "/bulletin": ".web-bulletin-reader-nav",
  "/bulletin/public": ".web-bulletin-reader-nav",
  "/bulletin/sermon/2026-12-06": "#sermon-top",
  "/bulletin/sermon/2026-12-27": "#sermon-top",
  "/bulletin/sermon/2027-01-03": "[data-sermon-notice] h1",
  "/bulletin/sermon/2027-01-03?preview=1": "[data-sermon-notice] h1",
  "/guide": "#guide-title",
  "/links": "#link-list",
  "/prayer": "#prayer-program",
  "/prayer-request": "main h1",
  "/privacy": "#privacy-title",
  "/role-lab": "main h1",
};

export function guestDocumentPath(path, locale) {
  if (path === "/bulletin" && locale === "ko") return "/bulletin/public";
  if (path === "/bulletin/public" && locale === "en") return "/bulletin";
  return path;
}

export const spacePages = [
  "/space", "/space/notes", "/space/notes?kind=sermon", "/space/notes?kind=reflection",
  "/space/attendance", "/space/prayers", "/space/rotations", "/space/rotations?kind=qt", "/space/rotations?kind=prayer", "/community", "/community?kind=group",
  "/community?kind=prayer", "/community?kind=worship",
  ...["session", "prayer", "attendance"].map(key => "/community?" + key + "=11111111-1111-4111-8111-111111111111"),
];

export const gatedPages = [
  "/attendance", "/audit", "/calendar", "/feedback", "/groups", "/members",
  "/members/11111111-1111-4111-8111-111111111111", "/new-family",
  "/operations/overview", "/permissions", "/profile",
];

export const redirects = {
  "/groups/years": "/groups",
  "/ministry/welcome": "/",
  "/pastoral": "/",
  "/pastoral/care": "/",
  "/sermons": "/",
  "/worship": "/",
  "/worship/announcements": "/",
  "/worship/announcements/templates": "/",
  "/worship/cue": "/",
  "/worship/song-archive": "/",
  "/worship/teams/music": "/",
};

export const notFoundPages = [
  "/space/missing", "/space/notes/extra", "/ministry/unknown", "/worship/teams/unknown",
  "/worship/teams/music?task=ads", "/worship/cue?date=invalid", "/bulletin/sermon/invalid",
];
