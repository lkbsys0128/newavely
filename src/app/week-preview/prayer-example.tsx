"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { PrayerReading, PrayerWindow } from "@/components/member-space/group-prayer-reader";
import { groupPrayerReading } from "@/lib/group-prayer-reading";
import styles from "./week-preview.module.css";

const examples = {
  ko: [
    ["하람", "이번 주부터 새 팀에서 일해요. 모르는 게 많아도 조급해하지 않고 먼저 물어볼 용기가 생기도록 기도해 주세요."],
    ["이솔", "오랜만에 동생과 저녁을 먹기로 했어요. 제 얘기부터 꺼내기보다 동생의 마음을 잘 들어 줄 수 있으면 좋겠어요."],
    ["다온", "이사 온 지 한 달이 됐는데 아직 주말이 조금 낯설어요. 이번 주에는 제가 먼저 한 분께 차 한잔하자고 말해 보려고 해요."],
  ],
  en: [
    ["Haram", "I’m joining a new team this week. Please pray that I’ll be patient with myself and have the courage to ask for help."],
    ["Isol", "My brother and I are having dinner together for the first time in a while. Please pray that I’ll listen well and give him room to share."],
    ["Daon", "I moved here a month ago and weekends still feel a little lonely. I’d like to invite someone for coffee this week."],
  ],
};
const options = ["mxPrayShared", "mxPrayNoPosts", "mxPrayNoGroup"] as const;

// Shared only by the two Preview examples. Never imports the private reader.
export function SamplePrayerReading({ date, option = "mxPrayShared" }: {
  date: string; option?: typeof options[number];
}) {
  const { locale } = useLanguage();
  const reading = groupPrayerReading({
    scope: option === "mxPrayNoGroup" ? undefined : "example",
    now: date + "T18:00:00Z",
    items: option === "mxPrayShared" ? examples[locale].map(([name, body], index) => ({
      id: String(index), name, body, avatar: null, revision: null, until: "2027-01-10T16:00:00Z",
    })) : [],
  });
  return <PrayerReading reading={reading} />;
}

export function PrayerExample({ date }: { date: string }) {
  const { t } = useLanguage();
  const [option, setOption] = useState<typeof options[number]>("mxPrayShared");
  return <div>
    <div className={styles.scenarios} role="group" aria-label={t("mxPrayScenario")}>
      {options.map(key => <button type="button" key={key}
        aria-pressed={option === key} onClick={() => setOption(key)}>{t(key)}</button>)}
    </div>
    <PrayerWindow sample key={date + option}>
      <SamplePrayerReading date={date} option={option} />
    </PrayerWindow>
  </div>;
}
