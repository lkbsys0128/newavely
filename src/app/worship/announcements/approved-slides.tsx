"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useLanguage } from "@/components/language-provider";
import type { AnnouncementRow } from "@/lib/announcements";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

const Studio = dynamic(() => import("./slide-studio"), { ssr: false });

export type SlideProps = { demo?: boolean | "abstract" | "layers" | "ideas" | "weekly"; replay?: import("./idea-proof").Idea[]; idea?: {slide:import("./slide-design").Slide;theme:import("./slide-design").Theme;plan:import("./design-ideas").Plan}; day: string; revision: number; rows: AnnouncementRow[]; confirmed: boolean; teamArchive?: string; sampleArchive?: import("./slide-library").SampleArchive; refresh: () => void; refreshing: boolean };

export function ApprovedSlides({ initiallyOpen = false, ...props }: SlideProps & { initiallyOpen?: boolean }) {
  const { t, locale } = useLanguage();
  const [opened, setOpened] = useState(initiallyOpen);
  return <section id="approved-slides" className={css.section} aria-labelledby="slide-heading">
    <div className={ui.sectionTitle}>
      <h2 id="slide-heading">{t("slideHead")} <small>1920 × 1080</small></h2>
      {!props.demo && <button type="button" className={ui.textAction} disabled={props.refreshing} onClick={props.refresh}>
        {locale === "ko" ? "최신 광고 반영" : "Refresh announcements"}
      </button>}
      {!opened && <button className={ui.action} type="button" onClick={() => setOpened(true)}>{t("slideStart")}</button>}
    </div>
    <p>{props.confirmed ? (locale === "ko" ? "확정 광고" : "Approved") : (locale === "ko" ? "광고 초안" : "Draft")} · v{props.revision}</p>
    {opened ? <Studio {...props} /> : <p>{locale === "ko"
      ? "예배 시작·예배 후 광고를 저장하면 바로 작업할 수 있어요. 최종 출력은 광고 확정 후 열립니다."
      : "Start with saved opening and closing announcements. Export after approval."}</p>}
  </section>;
}
