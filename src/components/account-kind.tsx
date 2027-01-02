"use client";

import { useLanguage } from "@/components/language-provider";
import { getAccountKind, type AccountKind } from "@/lib/member-filters";

export function AccountKindOptions() {
  const { t } = useLanguage();
  return <>
    <option value="member">{t("uiPersonAccount")}</option>
    <option value="ministry">{t("uiMinistryAccount")}</option>
    <option value="test">{t("uiTestAccount")}</option>
  </>;
}

export function AccountKindField({ fields = {}, disabled, onKindChange }: {
  fields?: Record<string, unknown>;
  disabled?: boolean;
  onKindChange: (kind: AccountKind) => void;
}) {
  const { t } = useLanguage();
  return (
    <label className="full-width">
      {t("uiAccountKind")}
      <select name="accountKind" defaultValue={getAccountKind(fields)} disabled={disabled}
        onChange={event => onKindChange(event.currentTarget.value as AccountKind)}>
        <AccountKindOptions />
      </select>
      <small className="meta">{t("uiAccountHint")}</small>
    </label>
  );
}
