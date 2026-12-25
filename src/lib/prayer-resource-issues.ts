import type { MessageKey } from "./i18n";

const messages = {
  no_search_results: "prayerResearchNoResults",
  ambiguous_song: "prayerResearchAmbiguous",
  artist_mismatch: "prayerResearchArtistMismatch",
  lyrics_not_found: "prayerResearchLyricsMissing",
  source_access_denied: "prayerResearchAccessDenied",
  source_timeout: "prayerResearchTimeout",
  invalid_url: "prayerResearchInvalidUrl",
  image_extraction_failed: "prayerResearchImageMissing",
  expired_asset_url: "prayerResearchTemporaryLink",
  unsupported_resource_type: "prayerResearchExternalScore",
  budget_exhausted: "prayerResearchBudget",
} as const satisfies Record<string, MessageKey>;

export type ResourceFailureReason = keyof typeof messages;
export const resourceFailures = Object.keys(messages) as ResourceFailureReason[];
type Translate = (key: MessageKey) => string;

/** The draft RPC retains legacy free text. New issues use stable codes translated at display time. */
export function prayerResourceIssue(index: number, kind: "lyrics" | "score", reason: ResourceFailureReason) {
  return `research:${index + 1}:${kind}:${reason}`;
}

export function prayerDraftIssueText(value: string, t: Translate) {
  if (value === "research:devotional") return t("prayerResearchDevotional");
  if (value === "research:save") return t("prayerResearchSaveReview");
  const issue = value.match(/^research:([1-8]):(lyrics|score):([a-z_]+)$/);
  if (!issue || !Object.hasOwn(messages, issue[3])) return value;
  const [, index, kind, reason] = issue;
  return t("prayerResearchIssue").replace("{number}", index)
    .replace("{resource}", t(kind === "lyrics" ? "prayerLyrics" : "prayerScore"))
    .replace("{reason}", t(messages[reason as ResourceFailureReason]));
}
