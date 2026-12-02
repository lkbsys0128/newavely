import type { PublicLink } from "./public-links";

export function bulletinLinkKind(url: string): "linktree" | "youtube" | "instagram" | "website" {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const matches = (domain: string) => host === domain || host.endsWith(`.${domain}`);
    if (matches("linktr.ee")) return "linktree";
    if (matches("youtube.com") || matches("youtu.be")) return "youtube";
    if (matches("instagram.com")) return "instagram";
  } catch { /* Unknown URLs use the generic website icon. */ }
  return "website";
}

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
