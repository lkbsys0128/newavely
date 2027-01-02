import "server-only";

// Preview authentication can point at the normal site. Never use its storage
// credentials or derive the archive endpoint from a user, URL or request header.
export const archiveOrigin = "https://xghrctxjtjnnhnpqvzav.supabase.co";

export function productionArchive() {
  return process.env.VERCEL_ENV === "production" &&
    process.env.ROLE_LAB_ENABLED !== "true" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") === "https://pyunaujrwxyymjdqcjtx.supabase.co" &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
}

export function archiveEnabled() {
  if (productionArchive()) return true;
  return process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "feature/native-announcement-slides" &&
    process.env.ROLE_LAB_ENABLED !== "true" &&
    !!process.env.POSTER_PREVIEW_STORAGE_KEY;
}
