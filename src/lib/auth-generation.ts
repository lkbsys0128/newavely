// A non-secret namespace, never evidence of authentication. A response that
// started before logout can only write to its old Supabase storage key.
export const generationCookie = "newavely-auth-generation";

export function browserGeneration() {
  if (typeof document === "undefined") return undefined;
  const prefix = generationCookie + "=";
  return document.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length);
}

// Presence is only a hint to revalidate, not a login or authorization check.
export function browserSessionHint() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return false;
  const key = sessionCookieName(url, browserGeneration());
  return document.cookie.split(";").some(part => {
    const name = part.trim().split("=", 1)[0];
    return name === key || name === key + ".0";
  });
}

function projectPrefix(url: string) {
  return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
}

export function sessionCookieName(url: string, generation?: string) {
  return sessionCookieOptions(url, generation).cookieOptions?.name ?? projectPrefix(url);
}

export function sessionCookieOptions(url: string, generation?: string) {
  // Keep the SDK default for existing sessions until an explicit logout.
  if (!generation || !/^[0-9a-f]{32}$/.test(generation)) return {};
  return { cookieOptions: { name: `${projectPrefix(url)}-${generation}` } };
}

export function isProjectSessionCookie(url: string, name: string) {
  const prefix = projectPrefix(url);
  return name.startsWith(prefix) && /^(?:-[0-9a-f]{32})?(?:-code-verifier|-user)?(?:\.\d+)?$/.test(name.slice(prefix.length));
}
