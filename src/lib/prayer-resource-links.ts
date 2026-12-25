import { safeSourceUrl } from "./prayer-source-search";
import { naverScorePageUrl } from "./prayer-score-page";
import { isPrayerImageLink } from "./prayer-image-link";

const temporaryQuery = /(?:^|[-_])(?:expires?|signature|token|policy|credential|auth)(?:$|[-_])|^(?:x-amz-|x-goog-|ossaccesskeyid|key-pair-id)/i;

export function lyricTrackUrl(value: string): URL | null {
  if (!safeSourceUrl(value)) return null;
  const url = new URL(value);
  if (url.port || url.hash) return null;
  if (url.hostname === "music.bugs.co.kr" && /^\/track\/\d+\/?$/.test(url.pathname)
    && [...url.searchParams.keys()].every((key) => /^(utm_[a-z_]+|wl_ref)$/.test(key))) {
    url.pathname = url.pathname.replace(/\/$/, "");
    url.search = "";
    return url;
  }
  if (["www.melon.com", "www.genie.co.kr"].includes(url.hostname)) {
    const key = url.hostname === "www.melon.com" ? "songId" : "xgnm";
    const path = key === "songId" ? "/song/detail.htm" : "/detail/songInfo";
    const id = url.searchParams.get(key);
    if (url.pathname === path && [...url.searchParams.keys()].length === 1 && id && /^\d{1,18}$/.test(id)) {
      url.search = new URLSearchParams({ [key]: id }).toString();
      return url;
    }
  }
  return null;
}

export function isPrayerLyricsUrl(value: string) {
  const track = lyricTrackUrl(value);
  return Boolean(track && (track.href === value || (track.hostname === "music.bugs.co.kr" && track.href + "/" === value)));
}

function isDownloadReference(url: URL) {
  const path = decodeURIComponent(url.pathname);
  if (/(?:^|\/)(?:(?:file|web)?download(?:file)?|attachment)(?:[/.]|$)/i.test(path)) return true;
  return [...url.searchParams].some(([key, value]) =>
    (/^(?:response-content-disposition|content-disposition|disposition)$/i.test(key) && /^attachment(?:\b|;)/i.test(value.trim()))
    || (/^(?:download|dl|attachment)$/i.test(key) && /^(?:1|true|yes|attachment)$/i.test(value.trim())));
}

export function publicScoreReference(value: string) {
  if (!safeSourceUrl(value)) return null;
  const url = new URL(value);
  if (url.port || url.hostname.endsWith(".local") || lyricTrackUrl(value) || [...url.searchParams.keys()].some((key) => temporaryQuery.test(key))
    || /(^|\.)(duranno\.com|fondant\.kr|cgntv\.net)$/.test(url.hostname)) return null;
  try { if (isDownloadReference(url)) return null; }
  catch { return null; }
  const naver = naverScorePageUrl(value);
  if (naver) return { url: naver, type: "source_page" as const, label: "악보 원문 (네이버 블로그)" };
  if (/\.(?:png|jpe?g|webp|gif|avif|zip|exe|svg)$/i.test(url.pathname)) return null;
  if (/\.pdf$/i.test(url.pathname)) {
    // Browsers can open PDFs. A page fragment is only a navigation hint, not page verification.
    if (url.hash && !/^#page=[1-9][0-9]{0,4}$/.test(url.hash)) url.hash = "";
    return { url: url.href, type: "pdf" as const, label: "악보 PDF (원문)" };
  }
  const purchase = /(?:^|\/)(?:music-score|store|shop|purchase|product)(?:\/|$)/i.test(url.pathname)
    || ((url.hostname === "v2.akbotong.com" || url.hostname === "www.mapianist.com") && /^\/(?:score|sheet)\//i.test(url.pathname));
  return { url: url.href, type: purchase ? "purchase_page" as const : "source_page" as const,
    label: purchase ? "악보 구매·이용 안내" : "악보 원문" };
}

/** Signed or session-bound links cannot become durable viewer assets. */
export function scoreImageProblem(value: string) {
  if (!safeSourceUrl(value)) return "invalid_url" as const;
  const url = new URL(value);
  if (url.port || url.hash) return "invalid_url" as const;
  if ([...url.searchParams.keys()].some((key) => temporaryQuery.test(key))) return "expired_asset_url" as const;
  if (!isPrayerImageLink(value)) return "unsupported_resource_type" as const;
  return null;
}
