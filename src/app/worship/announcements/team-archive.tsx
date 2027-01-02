"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { listTeamProjects, type TeamCopy } from "./project-archive";
import { archiveFinal, loadTeamFile } from "./archive-transfer";
import css from "./slide-output.module.css";
import ui from "./announcement-ui.module.css";

type Props = {
  day: string; revision: number; disabled: boolean; approved: boolean;
  onBusy: (busy: boolean) => void;
  serialize: () => string;
  onOpen: (file: File) => Promise<boolean | undefined>;
  onStatus: (message: string) => void;
  onSaved: () => void;
};

export function TeamArchive({ day, revision, disabled, approved, onBusy, serialize, onOpen, onStatus, onSaved }: Props) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [copies, setCopies] = useState<TeamCopy[]>();
  const time = new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
    timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "medium",
  });

  async function run(action: "list" | "save" | TeamCopy) {
    if (disabled) return;
    if (typeof action === "object" && !window.confirm(ko
      ? "현재 편집 내용을 팀 저장본으로 교체할까요? 다시 검수한 뒤 승인할 수 있습니다."
      : "Replace current edits with this team copy? Review it again before approval.")) return;
    onBusy(true);
    onStatus(ko ? "팀 보관함에 연결 중입니다." : "Connecting to the team archive.");
    const failure = (status: "denied" | "changed" | "unavailable") => {
      if (status !== "unavailable") setCopies(undefined);
      onStatus(status === "unavailable" ? (ko
        ? "팀 보관함을 사용할 수 없습니다. 저장소 연결을 확인하거나 기기의 파일을 이용하세요."
        : "Archive unavailable. Check storage or use a local project.")
        : t(status === "changed" ? "slideChanged" : "slideDenied"));
    };
    try {
      if (typeof action === "object") {
        const source = await loadTeamFile(day, revision, action);
        if (source.status !== "ok") return failure(source.status);
        await onOpen(source.value);
        return;
      }
      if (action === "save" && !approved) return failure("denied");
      const result = action === "save" ? await archiveFinal(day, revision, serialize()) : await listTeamProjects(day, revision);
      if (result.status !== "ok") return failure(result.status);
      setCopies(result.value);
      if (action === "save") onSaved();
      onStatus(action === "save" ? (ko ? "팀 보관함에 새 버전으로 저장했습니다." : "Saved a new team copy.") : "");
    } catch {
      if (action === "save") onStatus(ko ? "저장 여부를 확인하지 못했습니다. 목록을 새로고침하세요." : "Could not confirm the save. Refresh the list.");
      else failure("unavailable");
    } finally { onBusy(false); }
  }

  return <section className={css.handoff} aria-labelledby="archive-title">
    <strong id="archive-title">{ko ? "팀 보관함" : "Team archive"} · {day} · r{revision}</strong>
    <p>{ko ? "최종 승인 시 문구와 사진이 예배운영팀에 자동 공유됩니다. 주보에는 게시되지 않습니다."
      : "Final approval shares text and photos with the service team. This does not publish to the bulletin."}</p>
    <div className={css.actions}>
      <button type="button" disabled={disabled} className={ui.textAction} onClick={() => run("list")}>
        {copies ? (ko ? "목록 새로고침" : "Refresh") : (ko ? "저장본 보기" : "View team copies")}
      </button>
      <button type="button" disabled={disabled || !approved} className={ui.compactAction} onClick={() => run("save")}>
        {ko ? "팀 보관함에 저장" : "Save for team"}
      </button>
    </div>
    {copies && (copies.length ? <>
      <p>{ko ? "최근 저장본 10개까지 · 시애틀 시간" : "Up to 10 recent copies · Seattle time"}</p>
      {copies.map(({ file, savedAt, bytes }, index) => <div key={file} className={css.actions}>
        <span>{time.format(new Date(savedAt))} · {Math.ceil(bytes / 1024)} KB</span>
        <button type="button" className={ui.textAction} disabled={disabled}
          aria-label={(ko ? "저장본 열기 " : "Open copy ") + (index + 1) + " · " + time.format(new Date(savedAt))}
          onClick={() => run({ file, savedAt, bytes })}>{ko ? "열기" : "Open"}</button>
      </div>)}
    </> : <p>{ko ? "이 확정 버전의 팀 저장본이 없습니다." : "No team copies for this revision."}</p>)}
  </section>;
}
