import { releaseFeatures } from "@/lib/release-features.mjs";

// Evaluate the same configuration as the app during the build, including protected
// Previews. A malformed snapshot must fail the deployment, not hide a feature.
export const dynamic = "force-static";

export function GET() {
  const features = releaseFeatures(process.env);
  return Response.json({ revision: process.env.VERCEL_GIT_COMMIT_SHA ?? null, features });
}
