export const generationErrorMessages = {
  announcements_changed: "bulletinAdsChanged", announcements_empty: "bulletinAdsEmpty", input_too_large: "bulletinAiTooLarge",
  rate_limit: "bulletinAiRateLimit", quota: "bulletinAiQuota", running: "bulletinAiRunning",
  timeout: "bulletinAiTimeout", provider_error: "bulletinAiProvider", not_configured: "sermonAiUnavailable",
  invalid_output: "bulletinAiInvalid", incomplete_output: "bulletinAiIncomplete",
  invalid_source: "bulletinAiInvalid", incomplete_sources: "bulletinAiInvalid",
  distinct_source_links: "bulletinAiInvalid", invalid_event: "bulletinAiInvalid",
  invalid_answer: "bulletinAiBlankInvalid", invalid_sharing: "bulletinAiSharingInvalid",
  source_changed: "sermonConflict",
  finish_failed: "bulletinAiSaveFailed", forbidden: "bulletinAiForbidden",
  unknown: "sermonGenerateFailed",
} as const;
export type GenerationErrorCode = keyof typeof generationErrorMessages;
export function generationErrorCode(error: unknown): GenerationErrorCode {
  if (typeof error !== "object" || !error) return "unknown";
  const value = error as { name?: string; message?: string };
  if (value.name === "TimeoutError" || value.name === "AbortError") return "timeout";
  if (value.name === "ZodError" || value.name === "SyntaxError") return "invalid_output";
  return value.message && Object.hasOwn(generationErrorMessages, value.message) ? value.message as GenerationErrorCode : "unknown";
}
