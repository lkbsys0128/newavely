/** Labels and image-looking query parameters do not establish an image resource. */
export function isPrayerImageLink(value: string, mode?: "image" | "external"): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (mode === "external") return false;
    if (mode === "image") return true;
    if (["blog.naver.com", "m.blog.naver.com"].includes(url.hostname)
      || url.hostname.endsWith(".tistory.com")) return false;
    return /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname)
      || (url.hostname === "blog.kakaocdn.net" && /\/img$/.test(url.pathname));
  } catch { return false; }
}

const temporaryQuery = /(?:^|[-_])(?:expires?|signature|token|policy|credential|auth)(?:$|[-_])|^(?:x-amz-|x-goog-|ossaccesskeyid|key-pair-id)/i;

export function hasTemporaryQuery(url: URL) {
  return [...url.searchParams.keys()].some((key) => temporaryQuery.test(key));
}

export const temporaryScoreMessage = "만료되는 이미지 주소입니다. 악보 원문 페이지나 고정 이미지 주소를 입력해주세요.";

export function isTemporaryScoreLink(value: string, mode?: "image" | "external") {
  // Changing how an image opens does not make its signature permanent.
  return isPrayerImageLink(value, mode === "image" ? mode : undefined) && hasTemporaryQuery(new URL(value));
}
