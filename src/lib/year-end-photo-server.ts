import "server-only";

// The public GitHub repository must never contain the community photograph.
// Only this isolated branch receives the server-side preview capability.
export const yearEndPreviewBranch = "codex/k2-yearend-member-banner-preview";
export const yearEndPhotoEndpoint = "https://xghrctxjtjnnhnpqvzav.supabase.co/functions/v1/newavely-yearend-photo-k2-2027";
export const yearEndPhotoBytes = 349536;

export function yearEndPhotoToken(env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL_ENV !== "preview" ||
      env.VERCEL_GIT_COMMIT_REF !== yearEndPreviewBranch ||
      env.ROLE_LAB_ENABLED === "true") return null;
  const token = env.YEAR_END_PHOTO_PREVIEW_TOKEN ?? "";
  return /^[0-9a-f]{64}$/.test(token) ? token : null;
}
