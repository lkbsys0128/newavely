"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useLanguage } from "@/components/language-provider";
import type { AnnouncementRow } from "@/lib/announcements";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

const Studio = dynamic(() => import("./slide-studio"), { ssr: false });

export type SlideProps = { day: string; revision: number; rows: AnnouncementRow[]; teamArchive?: boolean };

export function ApprovedSlides({ initiallyOpen = false, ...props }: SlideProps & { initiallyOpen?: boolean }) {
  const { t, locale } = useLanguage();
  const [opened, setOpened] = useState(initiallyOpen);
  return <section id="approved-slides" className={css.section} aria-labelledby="slide-heading">
    <div className={ui.sectionTitle}>
      <h2 id="slide-heading">{t("slideHead")} <small>1920 × 1080</small></h2>
      {!opened && <button className={ui.action} type="button" onClick={() => setOpened(true)}>{t("slideStart")}</button>}
    </div>
    {opened ? <Studio {...props} /> : <p>{locale === "ko"
      ? "확정된 예배 시작·예배 후 광고마다 시안 3개를 만듭니다. 기타 광고는 제외됩니다."
      : "Create three designs per approved opening and closing announcement. Other items are excluded."}</p>}
  </section>;
}
