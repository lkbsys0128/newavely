import { validAnnouncementDate } from "./bulletin-announcement-priority";
import type { Locale } from "./i18n";

export type PostcardStarter = { label: string; text: string };

type Copy = {
  topic: string;
  question: string;
  action: string;
  extra?: [label: string, placeholder: string];
  note: [label: string, placeholder: string];
  starters?: PostcardStarter[];
};

// The stamp filename, paper palette and both translations travel together.
const postcards: ({ id: string } & Record<Locale, Copy>)[] = [
  {
    id: "greeting",
    ko: {
      topic: "안부", question: "오늘은 누구에게 먼저 \n안부를 묻고 싶나요?", action: "첫마디 적기",
      extra: ["생각나는 사람", "이름이나 별명"], note: ["건네고 싶은 첫마디", "문득 생각나서 연락드려요."],
      starters: [
        { label: "안부", text: "오늘 문득 생각나서 연락드려요. 요즘 어떻게 지내세요?" },
        { label: "응원", text: "이번 주도 응원해요! 바쁜 중에도 잠깐씩 쉬어 가세요." },
        { label: "기도", text: "오늘 하루 마음에 평안이 가득하길 기도해요." },
      ],
    },
    en: {
      topic: "Connection", question: "Who could you reach out to today?", action: "Write a greeting",
      extra: ["Who comes to mind?", "Name or nickname"], note: ["Your first words", "I was thinking of you today."],
      starters: [
        { label: "Hello", text: "You came to mind today. How have you been?" },
        { label: "Support", text: "I’m cheering you on this week! I hope you find a moment to rest, too." },
        { label: "Prayer", text: "I’m praying for you to feel God’s peace today." },
      ],
    },
  },
  {
    id: "thanks",
    ko: {
      topic: "감사", question: "오늘 가장 고마웠던 \n순간은 언제였나요?", action: "감사 한 줄 쓰기",
      note: ["오늘의 감사", "고마웠던 순간을 한 줄로 적어 보세요."],
      starters: [
        { label: "환영", text: "먼저 반갑게 인사해 주셔서 고마워요. 덕분에 마음이 편해졌어요." },
        { label: "대화", text: "제 이야기를 끝까지 들어 주셔서 고마워요. 큰 힘이 됐어요." },
        { label: "섬김", text: "옆에서 도와주셔서 감사해요. 함께 섬길 수 있어서 참 좋았어요." },
      ],
    },
    en: {
      topic: "Gratitude", question: "What moment made you most grateful today?", action: "Give thanks",
      note: ["Today’s gratitude", "Write a line about that moment."],
      starters: [
        { label: "Welcome", text: "Thanks for saying hi first. You helped me feel at ease." },
        { label: "Listening", text: "Thank you for taking the time to hear me out. It meant a lot." },
        { label: "Service", text: "Thanks for lending a hand. I loved serving alongside you." },
      ],
    },
  },
  {
    id: "prayer",
    ko: {
      topic: "중보기도", question: "오늘은 누구를 위해 \n기도하고 싶나요?", action: "기도 제목 적기",
      extra: ["기도해 주고 싶은 사람", "이름이나 이니셜"], note: ["기도 제목", "그 사람을 위해 드릴 기도를 적어 보세요."],
    },
    en: {
      topic: "Prayer", question: "Who would you like to pray for today?", action: "Write a prayer",
      extra: ["Person to pray for", "Name or initials"], note: ["Prayer", "Write a prayer for this person."],
    },
  },
  {
    id: "rest",
    ko: {
      topic: "쉼", question: "오늘 어떤 걱정을 \n주님께 맡겨 볼까요?", action: "내려놓을 걱정 적기",
      note: ["주님께 맡기고 싶은 마음", "마음에 걸리는 걱정을 적어 보세요."],
    },
    en: {
      topic: "Rest", question: "What worry can you entrust to God today?", action: "Name a worry",
      note: ["What you want to entrust to God", "Write what’s weighing on your mind."],
    },
  },
  {
    id: "word",
    ko: {
      topic: "말씀", question: "오늘 어떤 말씀이 \n마음에 남았나요?", action: "말씀 한 구절 적기",
      extra: ["성경 본문", "예) 고린도후서 5장 18절"], note: ["마음에 남은 말씀", "기억하고 싶은 한 구절을 적어 보세요."],
    },
    en: {
      topic: "Scripture", question: "Which verse stayed with you today?", action: "Write a verse",
      extra: ["Passage", "e.g. 2 Corinthians 5:18"], note: ["Your verse", "Write a verse you want to remember."],
    },
  },
  {
    id: "care",
    ko: {
      topic: "섬김", question: "오늘 누구에게 \n어떤 도움을 줄까요?", action: "작은 실천 정하기",
      extra: ["도와주고 싶은 사람", "떠오르는 한 사람"], note: ["오늘 할 수 있는 작은 실천", "예) 늦게까지 남은 친구와 함께 뒷정리하기"],
    },
    en: {
      topic: "Service", question: "Who could you help today, and how?", action: "Choose a small step",
      extra: ["Person to help", "Someone who comes to mind"], note: ["One thing you can do", "Help a friend clean up after the service."],
    },
  },
];

export function dailyPostcard(seattleDate: string) {
  if (!validAnnouncementDate(seattleDate)) return null;
  // Count calendar dates from Jan 1, not elapsed hours between Pacific midnights.
  const days = (Date.parse(seattleDate + "T00:00:00Z") - Date.UTC(2027, 0, 1)) / 86_400_000;
  const size = postcards.length;
  return postcards[((days % size) + size) % size];
}
