import type { PublicLink } from "./public-links";

export function bulletinLinks(links: PublicLink[]): PublicLink[] {
  const safe = links.filter(link => {
    try {
      const url = new URL(link.url);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
    } catch { return false; }
  });
  const isLinktree = (link: PublicLink) => {
    const host = new URL(link.url).hostname.toLowerCase();
    return host === "linktr.ee" || host.endsWith(".linktr.ee");
  };
  return safe.sort((a, b) => Number(isLinktree(b)) - Number(isLinktree(a)));
}
