"use client";

import { useState, useTransition } from "react";
import { Check, ExternalLink, RefreshCw, X } from "lucide-react";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";
import { announcementSourceUrl, type AnnouncementImport } from "@/lib/bulletin-announcements";
import { type BulletinRow } from "@/lib/bulletin-content";

export function BulletinAnnouncementSync({ disabled, onApply }: { disabled: boolean; onApply: (rows: BulletinRow[]) => void }) {
  const [result, setResult] = useState<AnnouncementImport | null>(null);
  const [section, setSection] = useState(0);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const selected = result?.sections[section];
  return <div className="bulletin-announcement-sync">
    <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={disabled || pending} onClick={() => {
      setResult(null); setMessage("");
      startTransition(async () => {
        try {
          const response = await loadBulletinAnnouncements();
          setMessage(response.message);
          if (response.data) { setResult(response.data); setSection(0); }
        } catch { setMessage("광고를 가져오지 못했습니다. 연결을 확인하고 다시 시도해주세요."); }
      });
    }}><RefreshCw size={16} className={pending ? "spin" : undefined} />{pending ? "불러오는 중..." : "시트에서 동기화"}</button>
      <a href={announcementSourceUrl} target="_blank" rel="noopener noreferrer" className="secondary-button"><ExternalLink size={16} />광고 원본</a></div>
    {message ? <p role="status" className="meta">{message}</p> : null}
    {result && selected ? <div className="bulletin-sync-preview">
      <label>가져올 광고 구역<select value={section} disabled={disabled || pending} onChange={e => setSection(Number(e.target.value))}>
        {result.sections.map((item, index) => <option key={`${index}-${item.name}`} value={index}>{item.name} · {item.rows.length}개</option>)}
      </select></label>
      <p className="meta">원본 시트의 현재 내용입니다. 주보 날짜에 맞는 광고인지 확인해주세요.</p>
      <ol>{selected.rows.map(row => <li key={row.id}><strong>{row.title}</strong><p>{row.body}</p>{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">첨부 링크 확인</a> : null}</li>)}</ol>
      {result.warnings.length ? <ul role="alert">{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
      <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={disabled || pending} onClick={() => setResult(null)}><X size={16} />취소</button>
        <button type="button" className="primary-button" disabled={disabled || pending || !selected.rows.length} onClick={() => {
          if (!confirm("현재 광고 항목을 선택한 시트 내용으로 교체할까요? 직접 수정한 광고 내용도 교체됩니다. 다른 주보 영역은 유지됩니다.")) return;
          onApply(structuredClone(selected.rows)); setResult(null); setMessage("광고를 적용했습니다. 초안 저장 또는 게시를 눌러 저장해주세요.");
        }}><Check size={16} />광고에 적용</button></div>
    </div> : null}
  </div>;
}
