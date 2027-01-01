export const miriStart = "https://www.miricanvas.com/ko/features/presentations";

export function miriLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        /^(www\.)?miricanvas\.com$/.test(url.hostname) && url.href.length <= 2000) return url.href;
  } catch { /* Only explicit MiriCanvas HTTPS addresses are links. */ }
}
