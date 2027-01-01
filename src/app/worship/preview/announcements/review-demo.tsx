"use client";

import { shiftWeek } from "@/lib/weekly-worship";
import { useRef } from "react";
import type { AnnouncementRow, AnnouncementTemplate, WeekAnnouncements } from "@/lib/announcements";
import { WeeklyAnnouncementsEditor } from "../../announcements/weekly-announcements-editor";
import { AnnouncementTemplateLibrary } from "../../announcements/templates/template-library";
import css from "../../announcements/announcements.module.css";

const example = (title: string, body: string, phase: AnnouncementRow["phase"] = "start", category = ""): AnnouncementRow =>
  ({ title, body, phase, url: "", category });
const sample = [
  example("예배 환영", "오늘 함께 예배드리는 모든 분을 환영합니다."),
  example("새가족 안내", "예배 후 안내 데스크에서 만나요. 처음 오신 분들께 공동체를 소개해 드립니다.", "start", "새가족"),
  example("연말 감사 모임 및 다음 달 봉사팀 일정 안내", "한 해를 돌아보며 감사한 일을 나눕니다.\n예배를 마치고 소예배실로 와 주세요.", "start", "공동체 행사"),
  example("순모임", "각 순별로 모여 주세요.", "end"),
];
const savedTemplates = sample.slice(1).map((row_data, i) => ({ id: `example-${i}`, revision: 1, archive_row: null, row_data }));
const sampleArchive = { candidates: [{ row: 2, draft: example("봄 공동체 모임 안내", "모임 시간과 장소를 확인해 주세요.", "other", "공동체 행사"), dates: ["2025-12-21"], originalLink: "" }], omitted: 0 };

export function ReviewDemo({ day, current, view, templateView, teamOnly }: {
  day: string; current: string; view: string; templateView: boolean; teamOnly: boolean;
}) {
  const editor = view !== "reader";
  const initial: WeekAnnouncements = { day, editor: editor && day >= current, approver: (view === "owner" || view === "pastor") && day === current,
    approved: false, approvedAt: null, rows: day === current ? sample : [], revision: day === current ? 1 : 0, source: day === current ? "app" : null };
  const saved = useRef(initial);
  const templates = useRef<AnnouncementTemplate[]>(savedTemplates);
  const first = current === "2027-01-03" ? { first: "1" } : undefined;
  const weeklyHref = (date: string) => `/worship/preview/announcements?${new URLSearchParams({
    role: view, date, ...first, ...(teamOnly && { teamOnly: "1" }),
  })}`;
  async function search(query = "", includeArchive = false) {
    const key = query.trim().toLowerCase();
    return { data: { editor, templates: templates.current.filter(({ row_data }) => row_data.title.toLowerCase().includes(key) || row_data.category.toLowerCase().includes(key)), ...(editor && includeArchive ? { archive: sampleArchive } : {}) } };
  }
  return <div className={css.page}>
    {templateView ? <AnnouncementTemplateLibrary templates={savedTemplates} editor={editor} archive={editor ? sampleArchive : undefined} backHref={weeklyHref(day)} preview={{
      search,
      save: async ({ id, row, revision, archiveRow }) => {
        const next = id ?? `example-${templates.current.length}`;
        const item = { id: next, row_data: row, revision: revision + 1, archive_row: archiveRow ?? null };
        templates.current = id ? templates.current.map(template => template.id === id ? item : template) : [item, ...templates.current];
        return { data: next, message: "adsSaved" };
      },
    }} /> : <WeeklyAnnouncementsEditor initial={initial} currentDay={current} maxDay={shiftWeek(current, 1)}
      back={{ href: `/worship/preview?${new URLSearchParams({ date: day, team: "service", view: teamOnly ? "team" : view === "reader" ? "read" : "editor", ...first })}`, label: "wwOps" }}
      preview={{
        href: weeklyHref,
        birthdays: async date => ({ names: date.slice(5,7)==="01" ? ["박하늘", "김봄"] : ["이새빛", "한소망", "강기쁨"] }),
        templatesHref: `${weeklyHref(day)}&view=templates`,
        search,
        run: async input => {
          const next = { ...saved.current, revision: input.revision + 1 };
          saved.current = input.action === "approve" ? { ...next, approved: true, approvedAt: new Date().toISOString() }
            : { ...next, approved: false, source: input.action === "save" ? "app" : "sheet", rows: input.action === "save" ? input.rows : sample };
          return { data: saved.current, message: input.action === "approve" ? "adsApprovalRecorded" : "adsSaved" };
        },
      }} />}
  </div>;
}
