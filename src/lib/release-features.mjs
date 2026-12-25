// Public booleans only. Never serialize process.env or accept arbitrary flag names.
export const labBranch = "feature/role-lab-and-touch-consistency";
const labProject = "xghrctxjtjnnhnpqvzav";
const shaPattern = /^[a-f0-9]{40}$/;
export const sharedFlags = { memberExperience: "MEMBER_EXPERIENCE_ENABLED" };

export function checkedFeatures(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== Object.keys(sharedFlags).length ||
      Object.keys(sharedFlags).some(key => typeof input[key] !== "boolean")) {
    throw new Error("Unexpected public feature configuration");
  }
  return Object.fromEntries(Object.keys(sharedFlags).map(key => [key, input[key]]));
}

// The lab's file tree must stay byte-for-byte identical to the reviewed main tree.
// Use the Vercel Git commit metadata for the snapshot, not a second settings store.
export function mirrorMessage(sha, features) {
  if (!shaPattern.test(sha)) throw new Error("Invalid source revision");
  const snapshot = Object.entries(checkedFeatures(features)).map(([key, on]) => key + ":" + Number(on));
  const message = "Sync role lab from main " + sha + " flags=" + snapshot.join(",");
  if (message.length > 1024) throw new Error("Role lab feature snapshot too large");
  return message;
}

export function releaseFeatures(env) {
  if (env.VERCEL_GIT_COMMIT_REF !== labBranch && env.ROLE_LAB_ENABLED !== "true") {
    return checkedFeatures(Object.fromEntries(Object.entries(sharedFlags).map(([key, name]) => {
      const value = env[name];
      if (value !== undefined && value !== "true" && value !== "false") {
        throw new Error("Expected a boolean for " + name);
      }
      return [key, value === "true"];
    })));
  }
  if (env.VERCEL_ENV !== "preview" || env.VERCEL_GIT_COMMIT_REF !== labBranch ||
      env.ROLE_LAB_ENABLED !== "true" || env.ROLE_LAB_PROJECT_REF !== labProject ||
      env.NEXT_PUBLIC_SUPABASE_URL !== "https://" + labProject + ".supabase.co" ||
      env.ROLE_LAB_ALLOW_EXTERNAL_EFFECTS === "true") {
    throw new Error("Role lab requires an isolated Preview with external effects disabled");
  }
  const message = env.VERCEL_GIT_COMMIT_MESSAGE?.trim();
  const match = /^Sync role lab from main ([a-f0-9]{40}) flags=([a-zA-Z0-9:,]+)$/.exec(message ?? "");
  if (match) {
    const flags = checkedFeatures(Object.fromEntries(match[2].split(",").map(pair => {
      const [key, value] = pair.split(":");
      return [key, value === "1"];
    })));
    if (mirrorMessage(match[1], flags) === message) return flags;
  }
  throw new Error("Missing or invalid role lab feature snapshot");
}
