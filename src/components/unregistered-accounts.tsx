"use client";

import { useActionState, useState } from "react";
import { UserRoundPlus } from "lucide-react";
import { prepareUnregisteredAccount, type ActionState } from "@/app/actions";

export type UnregisteredAccount = {
  auth_user_id: string;
  name: string;
  email: string | null;
  created_at: string;
  legacy_member_id: string | null;
};

export function UnregisteredAccounts({ accounts }: { accounts: UnregisteredAccount[] }) {
  const [query, setQuery] = useState("");
  const matches = accounts.filter((account) => `${account.name} ${account.email ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="panel form-panel unregistered-accounts" id="unregistered-accounts">
      <div className="panel-heading"><h2>요청 전 미승인 계정</h2><span className="status-pill">{accounts.length}명</span></div>
      <div className="management-form">
        <label><span>계정 검색</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="이름 또는 이메일" /></label>
      </div>
      <div className="role-management-list">
        {matches.map((account) => <AccountRow key={account.auth_user_id} account={account} />)}
        {matches.length === 0 ? <p className="meta">표시할 계정이 없습니다.</p> : null}
      </div>
    </section>
  );
}

function AccountRow({ account }: { account: UnregisteredAccount }) {
  const [state, action, pending] = useActionState(prepareUnregisteredAccount, { ok: false, message: "" } as ActionState);
  return (
    <article className="link-request-card unregistered-account-row">
      <div className="person-block"><strong>{account.name}</strong><span>{account.email || "이메일 없음"}</span></div>
      <form action={action} className="management-form" onSubmit={(event) => {
        if (!window.confirm(`${account.name} 계정의 교적 연결 검토를 시작할까요? 아직 승인되지는 않습니다.`)) event.preventDefault();
      }}>
        <input type="hidden" name="authUserId" value={account.auth_user_id} />
        <button className="secondary-button" type="submit" disabled={pending}><UserRoundPlus size={16} aria-hidden="true" />{pending ? "처리 중" : "교적 연결 검토"}</button>
      </form>
      {state.message ? <p role="status" className={`action-message ${state.ok ? "success" : "error"}`}>{state.message}</p> : null}
    </article>
  );
}
