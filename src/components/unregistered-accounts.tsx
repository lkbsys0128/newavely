"use client";

import { useActionState, useState } from "react";
import { UserRoundPlus } from "lucide-react";
import { prepareUnregisteredAccount, type ActionState } from "@/app/actions";
import { useLanguage } from "@/components/language-provider";

export type UnregisteredAccount = {
  auth_user_id: string;
  name: string;
  email: string | null;
  created_at: string;
  legacy_member_id: string | null;
};

export function UnregisteredAccounts({ accounts, error = false }: { accounts: UnregisteredAccount[]; error?: boolean }) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState("");
  const matches = accounts.filter((account) => `${account.name} ${account.email ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="panel form-panel unregistered-accounts" id="unregistered-accounts" lang={locale}>
      <div className="panel-heading"><h2>{t("unregisteredTitle")}</h2><span className="status-pill">{accounts.length}</span></div>
      {error ? <p role="alert">{t("unregisteredLoadError")}</p> : <>
      <div className="management-form">
        <label><span>{t("unregisteredSearch")}</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("unregisteredPlaceholder")} /></label>
      </div>
      <div className="role-management-list">
        {matches.map((account) => <AccountRow key={account.auth_user_id} account={account} />)}
        {matches.length === 0 ? <p className="meta">{t("unregisteredEmpty")}</p> : null}
      </div>
      </>}
    </section>
  );
}

function AccountRow({ account }: { account: UnregisteredAccount }) {
  const { t } = useLanguage();
  const [state, action, pending] = useActionState(prepareUnregisteredAccount, { ok: false, message: "" } as ActionState);
  return (
    <article className="link-request-card unregistered-account-row">
      <div className="person-block"><strong>{account.name}</strong><span>{account.email || t("unregisteredNoEmail")}</span></div>
      <form action={action} className="management-form" onSubmit={(event) => {
        if (!window.confirm(`${account.name}: ${t("unregisteredConfirm")}`)) event.preventDefault();
      }}>
        <input type="hidden" name="authUserId" value={account.auth_user_id} />
        <button className="secondary-button" type="submit" disabled={pending}><UserRoundPlus size={16} aria-hidden="true" />{t(pending ? "unregisteredPending" : "unregisteredReview")}</button>
      </form>
      {state.message ? <p role="status" className={`action-message ${state.ok ? "success" : "error"}`}>{t(state.ok ? "unregisteredSuccess" : "unregisteredFailed")}</p> : null}
    </article>
  );
}
