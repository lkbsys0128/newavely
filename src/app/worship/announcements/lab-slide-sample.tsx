"use client";

import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import type { AnnouncementRow } from "@/lib/announcements";
import { ApprovedSlides } from "./approved-slides";
import type { Slide } from "./slide-design";

export function LabSlideSampleLabel() {
  return useLanguage().locale === "ko" ? "역할 체험 샘플" : "Role Lab sample";
}

export function LabSlideSample({ day }: { day: string }) {
  const ko = useLanguage().locale === "ko";
  const rows: AnnouncementRow[] = [
    { phase: "start", title: ko ? "예배 환영" : "Worship welcome",
      body: ko ? "함께 예배하는 모든 분을 환영합니다." : "Welcome to Sunday worship.", url: "", category: "" },
    { phase: "end", title: ko ? "커뮤니티 모임" : "Community gathering",
      body: ko ? "예배 후 로비에서 만나요." : "Meet in the lobby after worship.", url: "", category: "" },
  ];
  const design: Slide = { title: "", body: "", phase: "start", url: "", theme: "sky",
    composition: "print", review: true, checked: false };
  const sampleArchive = {
    mine: [
      { ...design, artId: 54, title: ko ? "겨울 환영 포스터" : "Winter welcome poster" },
      { ...design, artId: 37, title: ko ? "공동체 모임 포스터" : "Community gathering poster" },
    ],
    team: [{ ...design, artId: 49, title: ko ? "지난주 팀 시안" : "Last week's team design" }],
  };
  return <>
    <Link href={`/worship/announcements?date=${day}`}>{ko ? "주간 광고로 돌아가기" : "Back to weekly announcements"}</Link>
    <h1><LabSlideSampleLabel /></h1>
    <p>{ko ? "예시 광고와 디자인입니다. 변경 사항은 이 화면에서만 유지됩니다."
      : "Sample announcements and designs. Changes stay on this screen."}</p>
    <ApprovedSlides key={day + String(ko)} initiallyOpen demo="weekly" day={day} revision={1}
      rows={rows} sampleArchive={sampleArchive} confirmed={false} refresh={() => {}} refreshing={false} />
  </>;
}
