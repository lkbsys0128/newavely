export type ReleaseFeatures = Readonly<{ memberExperience: boolean }>;
export const sharedFlags: Readonly<Record<keyof ReleaseFeatures, string>>;
export const labBranch: string;
export function checkedFeatures(input: unknown): ReleaseFeatures;
export function mirrorMessage(sha: string, features: ReleaseFeatures): string;
export function releaseFeatures(env: NodeJS.ProcessEnv): ReleaseFeatures;
