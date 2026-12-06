import { emptyBulletinContent, newBulletinRow } from "@/lib/bulletin-content";
import { buildBibleLink } from "@/lib/bible-links";
import announcements from "./december-announcements.json";
import { announcementCalendarRows } from "@/lib/bulletin-announcements";
import { decemberDiscussionIntroduction, decemberReflectionNotes } from "./december-discussion";

export function decemberBulletin() {
  const content = emptyBulletinContent();
  content.sections[0].rows[2].person = "김도현 형제";
  content.sections[0].rows.push({ ...newBulletinRow("다음 주 기도"), person: "김도현 형제" });
  content.sections[0].rows[3].body = "이사야 9:1–7";
  content.sections[0].rows[3].url = buildBibleLink(23, 9);
  content.sections[0].rows[4].body = "어둠 속에서 시작되는 빛\n대림절 둘째 주일";
  for (const index of [1, 5, 6]) content.sections[0].rows[index].standing = true;
  content.sections[1].rows = announcements.map((row, i) => ({ ...newBulletinRow(), ...row, id: `sheet-0-row-${i}` }));
  content.sections[3].rows = announcementCalendarRows(content.sections[1].rows);
  content.sections[2].rows = [
    { ...newBulletinRow("도입"), body: decemberDiscussionIntroduction },
    { ...newBulletinRow("묵상하기"), body: decemberReflectionNotes.map(item => item.text).join("\n\n"), reflectionNotes: decemberReflectionNotes },
    { ...newBulletinRow("적용하기"), body: "1. 요즘 내 삶에서 가장 두렵고 답답하게 느껴지는 영역은 무엇인가요? 그 자리에서 하나님께 드리고 싶은 기도를 나눠봅시다.\n\n2. 힘들고 버거운 일이 있을 때, 나는 마음을 솔직하게 나누는 편인가요, 괜찮은 척 버티는 편인가요? 이번 주에 내 마음을 나누고 함께 기도할 한 사람을 떠올려 봅시다.\n\n3. 요즘 내가 거리를 두었던 사람은 누구인가요? 이번 주 먼저 건넬 작은 안부나 따뜻함 한 가지를 구체적으로 정해봅시다." },
    { ...newBulletinRow("English Sermon"), body: "The Light That Begins in Darkness · Isaiah 9:1–7", url: "https://newavely.com/bulletin/sermon/2026-12-06" },
  ];
  content.sections[4].rows.push(
    { ...newBulletinRow("청년리더 · 순장"), person: "임주환, 이진혁, 이준혁, 김도현 형제\n안은지, 강주은 자매" },
    { ...newBulletinRow("청년리더 · 예배운영팀장"), person: "문웅휘 형제" },
    { ...newBulletinRow("청년리더 · 찬양팀장"), person: "황예진 자매" },
    { ...newBulletinRow("청년리더 · 웰컴팀장"), person: "김세은 자매" },
    { ...newBulletinRow("청년리더 · 행정팀장"), person: "김재한 형제" },
  );
  return content;
}
