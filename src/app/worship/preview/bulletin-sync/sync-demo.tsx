"use client";

import { PreviewContext } from "@/components/preview-context";
import { TitleHelp } from "@/components/page-help-button";
import { useRef } from "react";
import { BulletinWorshipSyncPanel } from "@/components/bulletin-worship-sync-panel";
import { emptyBulletinContent, isScriptureRow, isWorshipPraiseRow, newBulletinRow } from "@/lib/bulletin-content";
import { reconcileBulletinWorship, type BulletinSyncHistory } from "@/lib/bulletin-worship-sync";
import { useLanguage } from "@/components/language-provider";

const date = "2026-12-27";
const key = "worship-ad-demo";
const row = { ...newBulletinRow("새가족 모임"), id: key };
const sermon = { title: "세상의 빛", passage: "마태복음 5:14–16", url: "https://www.biblegateway.com/passage/?search=Matthew%205%3A14-16" };

function sample() {
  const draft = emptyBulletinContent();
  const reading = draft.sections[0].rows.find(isScriptureRow)!;
  const sermonRow = draft.sections[0].rows.find(item => item.title === "말씀")!;
  const praise = draft.sections[0].rows.find(isWorshipPraiseRow)!;
  reading.body = "마태복음 5:13–16";
  reading.url = "https://www.biblegateway.com/passage/?search=Matthew%205%3A13-16";
  sermonRow.body = "소금과 빛";
  praise.body = "주보에서 직접 편집한 곡";
  const prior = "예배 후 웰컴 데스크로 모여 주세요.";
  draft.sections[1].rows.push({ ...row, body: "예배 후 10분 동안 웰컴 데스크에서 만나요." });
  const entries: BulletinSyncHistory = {
    sermon: { rowId: sermonRow.id, base: { body: sermonRow.body } },
    scripture: { rowId: reading.id, base: { body: reading.body, url: reading.url } },
    [key]: { rowId: key, base: { title: row.title, body: prior } },
  };
  return { draft, entries };
}

export function BulletinSyncDemo() {
  const state = useRef<ReturnType<typeof sample> | null>(null);
  const { t } = useLanguage();
  return <div style={{ maxWidth: "48rem", marginInline: "auto" }}>
    <PreviewContext worship />
    <header className="bulletin-heading"><h1>{t("bulletin")}<TitleHelp /></h1></header>
    <p className="preview-source-description">{t("wwPreviewSyncSource")}</p>
    <BulletinWorshipSyncPanel date={date} previewRun={async ({ review }) => {
      const { draft, entries } = state.current ?? sample();
      const next = reconcileBulletinWorship(draft, entries, {
        sermon,
        musicTitles: ["예시 곡 A", "예시 곡 B"],
        announcements: [{ key, row: { ...row, body: "예배 후 2층 로비에서 새가족 모임을 시작합니다." } }],
      }, new Map(review?.choices));
      state.current = { draft: next.content, entries: next.entries };
      return { view: { token: "preview", conflicts: next.conflicts, updated: next.updated,
        atCapacity: next.atCapacity, adsUnavailable: false } };
    }} />
  </div>;
}
