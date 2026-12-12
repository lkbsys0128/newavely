import type { MessageKey } from "./i18n";

export type DataLoadErrorCode = "account_deleted" | "account_inactive" | "forbidden" | "timeout" | "unavailable";

export class AccountAccessError extends Error {
  constructor(readonly accessCode: "account_deleted" | "account_inactive", message: string) {
    super(message);
    this.name = "AccountAccessError";
  }
}

export function classifyDataLoadError(error: unknown): DataLoadErrorCode {
  if (error instanceof AccountAccessError) return error.accessCode;
  if (!error || typeof error !== "object") return "unavailable";
  const value = error as { code?: unknown; name?: unknown };
  if (value.code === "42501") return "forbidden";
  if (value.code === "57014" || value.name === "TimeoutError" || value.name === "AbortError") return "timeout";
  return "unavailable";
}

export function dataLoadMessageKey(code: DataLoadErrorCode): MessageKey {
  const keys = {
    account_deleted: "dataLoadDeleted", account_inactive: "dataLoadInactive",
    forbidden: "dataLoadForbidden", timeout: "dataLoadTimeout", unavailable: "dataLoadUnavailable",
  } as const;
  return keys[code];
}
