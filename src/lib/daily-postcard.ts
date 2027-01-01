import { validAnnouncementDate } from "./bulletin-announcement-priority";
import type { Locale } from "./i18n";

export const seeds = ["apple", "cherry", "star"] as const;
export type Seed = typeof seeds[number];
export function isSeed(value: unknown): value is Seed {
  return seeds.some(seed => seed === value);
}
export const giftWeeks = [5, 10, 15, 20, 25] as const;
export type GiftWeek = typeof giftWeeks[number];
export const giftBit = (week: GiftWeek) => 1 << (week / 5 - 1);
export type PostcardProgress = { opened: number; marks: number; garden: number; stage: number; seed: Seed | null };
export type PostcardStarter = { label: string; text: string };

type Copy = {
  topic: string;
  question: string;
  action: string;
  moment: [invitation: string, response: string, encouragement: string];
  extra?: [label: string, placeholder: string];
  note: [label: string, placeholder: string];
  starters?: PostcardStarter[];
  ideas?: PostcardStarter[];
  minute?: [string, string, string];
};

// The stamp filename, paper palette and both translations travel together.
export const postcards: ({ id: string } & Record<Locale, Copy>)[] = [
  {
    id: "greeting",
    ko: {
      topic: "안부", question: "오늘은 누구에게 먼저 \n안부를 묻고 싶나요?", action: "첫마디 적기",
      moment: ["“잘 지내고 있지?” 생각나는 한 사람에게 마음속으로 인사를 건네 보세요.", "첫마디를 떠올렸어요", "한 사람을 위해 잠시 시간을 내셨네요. 오늘은 이 한 걸음이면 충분해요."],
      extra: ["생각나는 사람", "이름이나 별명"], note: ["건네고 싶은 첫마디", "문득 생각나서 연락드려요."],
      starters: [
        { label: "안부", text: "오늘 문득 생각나서 연락드려요. 요즘 어떻게 지내세요?" },
        { label: "응원", text: "이번 주도 응원해요! 바쁜 중에도 잠깐씩 쉬어 가세요." },
        { label: "기도", text: "오늘 하루 마음에 평안이 가득하길 기도해요." },
        { label: "오랜만에", text: "우리 마지막으로 본 지 꽤 됐네요. 요즘 어떻게 지내는지 궁금해요. 편할 때 소식 들려주세요!" },
        { label: "첫 만남", text: "오늘 교회에서 만나서 반가웠어요. 다음 주에도 뵈면 같이 앉아요!" },
        { label: "식사 약속", text: "이번 주일 예배 끝나고 시간 괜찮으세요? 같이 점심 먹으며 이야기 나눠요." },
      ],
    },
    en: {
      topic: "Connection", question: "Who could you reach out to today?", action: "Write a greeting",
      moment: ["Think of someone you miss. Quietly say the words you’d greet them with.", "I thought of a greeting", "You made a little time for someone today. That’s a good place to start."],
      extra: ["Who comes to mind?", "Name or nickname"], note: ["Your first words", "I was thinking of you today."],
      starters: [
        { label: "Hello", text: "You came to mind today. How have you been?" },
        { label: "Support", text: "I’m cheering you on this week! I hope you find a moment to rest, too." },
        { label: "Prayer", text: "I’m praying for you to feel God’s peace today." },
        { label: "Catch up", text: "It’s been a while! I’d love to hear how you’re doing whenever you have a moment." },
        { label: "Just met", text: "It was great meeting you at church today. Want to sit together next Sunday?" },
        { label: "Lunch", text: "Are you free after church this Sunday? I’d love to catch up over lunch." },
      ],
    },
  },
  {
    id: "thanks",
    ko: {
      topic: "감사", question: "오늘 가장 고마웠던 \n순간은 언제였나요?", action: "감사 한 줄 쓰기",
      moment: ["오늘 누군가 건넨 작은 친절 하나를 떠올리고, 마음속으로 “고마워요”라고 말해 보세요.", "마음으로 감사했어요", "마음에 담아 둔 그 친절이 오늘 하루를 따뜻하게 해 주길 바라요."],
      note: ["오늘의 감사", "고마웠던 순간을 한 줄로 적어 보세요."],
      starters: [
        { label: "환영", text: "먼저 반갑게 인사해 주셔서 고마워요. 덕분에 마음이 편해졌어요." },
        { label: "대화", text: "제 이야기를 끝까지 들어 주셔서 고마워요. 큰 힘이 됐어요." },
        { label: "섬김", text: "옆에서 도와주셔서 감사해요. 함께 섬길 수 있어서 참 좋았어요." },
        { label: "차량", text: "일부러 돌아서 데려다주셔서 감사해요. 덕분에 편하게 잘 도착했어요." },
        { label: "식사", text: "오늘 함께 밥 먹으며 나눈 이야기가 참 좋았어요. 시간 내 주셔서 감사해요." },
        { label: "기도", text: "지난번에 나눈 기도제목을 기억하고 물어봐 주셔서 고마워요. 큰 위로가 됐어요." },
      ],
    },
    en: {
      topic: "Gratitude", question: "What moment made you most grateful today?", action: "Give thanks",
      moment: ["Think of one small kindness you received today. Say a quiet thank-you in your heart.", "I gave thanks", "May the kindness you remembered bring warmth to the rest of your day."],
      note: ["Today’s gratitude", "Write a line about that moment."],
      starters: [
        { label: "Welcome", text: "Thanks for saying hi first. You helped me feel at ease." },
        { label: "Listening", text: "Thank you for taking the time to hear me out. It meant a lot." },
        { label: "Service", text: "Thanks for lending a hand. I loved serving alongside you." },
        { label: "Ride", text: "Thanks for going out of your way to give me a ride. I made it home safely." },
        { label: "Meal", text: "I really enjoyed our conversation over a meal today. Thanks for making time for me." },
        { label: "Prayer", text: "Thank you for remembering my prayer request and checking in. That meant a lot to me." },
      ],
    },
  },
  {
    id: "prayer",
    ko: {
      topic: "중보기도", question: "오늘은 누구를 위해 \n기도하고 싶나요?", action: "1분 기도하기",
      moment: ["한 사람의 이름을 떠올리며 짧게 기도해 보세요. “주님, 오늘 이 사람과 함께해 주세요.”", "한 사람을 위해 기도했어요", "짧은 기도에도 한 사람을 아끼는 마음이 담겨 있어요."],
      extra: ["기도해 주고 싶은 사람", "이름이나 이니셜"], note: ["기도 제목", "그 사람을 위해 드릴 기도를 적어 보세요."],
      minute: [
        "마음에 떠오르는 한 사람의 이름을 조용히 불러 보세요.",
        "그 사람이 요즘 겪고 있는 일을 떠올리며 필요한 힘과 위로를 구해 보세요.",
        "기도를 마치며 그 사람에게 건넬 따뜻한 한마디를 생각해 보세요.",
      ],
    },
    en: {
      topic: "Prayer", question: "Who would you like to pray for today?", action: "Pray for a minute",
      moment: ["Think of someone and say a short prayer. “Lord, please stay close to them today.”", "I prayed for someone", "Even a short prayer can hold a lot of care for someone."],
      extra: ["Person to pray for", "Name or initials"], note: ["Prayer", "Write a prayer for this person."],
      minute: [
        "Bring one person to mind and quietly say their name.",
        "Think of what they are going through. Ask God to give them strength and comfort.",
        "As you finish praying, think of a kind word you could offer them.",
      ],
    },
  },
  {
    id: "rest",
    ko: {
      topic: "쉼", question: "오늘 어떤 걱정을 \n주님께 맡겨 볼까요?", action: "1분 쉬어 가기",
      moment: ["어깨에 힘을 풀고 천천히 숨을 내쉬며 “주님, 이 걱정을 맡겨요”라고 해 보세요.", "잠시 쉬어 갔어요", "잠깐 쉬어 가는 이 시간도 소중해요. 천천히 하루를 이어 가세요."],
      note: ["주님께 맡기고 싶은 마음", "마음에 걸리는 걱정을 적어 보세요."],
      minute: [
        "잠시 하던 일을 멈추고 어깨에 힘을 빼세요. 편안하게 숨을 쉬어 보세요.",
        "마음에 걸리는 일 하나를 있는 그대로 주님께 말씀드려 보세요.",
        "“주님, 이 일을 주님께 맡깁니다.” 천천히 기도하며 잠시 쉬어 가세요.",
      ],
    },
    en: {
      topic: "Rest", question: "What worry can you entrust to God today?", action: "Take a minute",
      moment: ["Relax your shoulders. As you breathe out, quietly say, “Lord, I leave this worry with you.”", "I took a quiet moment", "That quiet moment was yours. Take the rest of the day at your own pace."],
      note: ["What you want to entrust to God", "Write what’s weighing on your mind."],
      minute: [
        "Pause for a moment. Let your shoulders relax and breathe at your own pace.",
        "Tell God about one thing weighing on you, just as it is.",
        "Pray slowly, “Lord, I leave this in your hands.” Rest in the quiet.",
      ],
    },
  },
  {
    id: "word",
    ko: {
      topic: "말씀", question: "오늘 어떤 말씀이 \n마음에 남았나요?", action: "1분 묵상하기",
      moment: ["“서로 사랑하라”는 말씀을 천천히 되뇌며 사랑을 건네고 싶은 사람을 떠올려 보세요.", "말씀을 묵상했어요", "잠시 머물렀던 말씀이 오늘 만나는 이들에게도 전해지길 바라요."],
      extra: ["성경 본문", "예) 고린도후서 5장 18절"], note: ["마음에 남은 말씀", "기억하고 싶은 한 구절을 적어 보세요."],
      minute: [
        "기억나는 말씀 한 구절을 천천히 되뇌어 보세요.",
        "그중 마음에 남는 단어 하나에 잠시 머물러 보세요.",
        "오늘 만날 사람에게 그 말씀을 어떻게 실천할 수 있을까요? 한 가지를 정해 보세요.",
      ],
    },
    en: {
      topic: "Scripture", question: "Which verse stayed with you today?", action: "Reflect for a minute",
      moment: ["Slowly repeat “Love one another.” Think of someone you could show that love to today.", "I reflected on these words", "May those words stay with you as you meet others today."],
      extra: ["Passage", "e.g. 2 Corinthians 5:18"], note: ["Your verse", "Write a verse you want to remember."],
      minute: [
        "Slowly repeat a verse you remember.",
        "Pause on one word or phrase that stands out to you.",
        "Think of someone you’ll see today. Choose one way to put this verse into practice with them.",
      ],
    },
  },
  {
    id: "care",
    ko: {
      topic: "섬김", question: "오늘 누구에게 \n어떤 도움을 줄까요?", action: "작은 실천 정하기",
      moment: ["혼자 앉아 있는 분에게 “같이 앉아도 될까요?” 하고 다가가는 모습을 그려 보세요.", "인사하는 모습을 그려 봤어요", "먼저 건네는 한마디가 누군가에게는 따뜻한 초대가 될 수 있어요."],
      extra: ["도와주고 싶은 사람", "떠오르는 한 사람"], note: ["오늘 할 수 있는 작은 실천", "예) 늦게까지 남은 친구와 함께 뒷정리하기"],
      ideas: [
        { label: "환영", text: "예배 전에 혼자 앉은 분께 인사하고 옆에 앉아도 괜찮을지 여쭤보기" },
        { label: "뒷정리", text: "모임이 끝나면 남아서 의자를 정리하고 쓰레기 비우기" },
        { label: "일손 돕기", text: "오늘 저녁 바쁜 친구에게 이번 주 대신 해 줄 수 있는 일이 있는지 묻기" },
      ],
    },
    en: {
      topic: "Service", question: "Who could you help today, and how?", action: "Choose a small step",
      moment: ["Imagine seeing someone sitting alone. Choose one thing you could say to help them feel welcome.", "I chose what to say", "A simple hello can help someone feel they belong."],
      extra: ["Person to help", "Someone who comes to mind"], note: ["One thing you can do", "Help a friend clean up after the service."],
      ideas: [
        { label: "Welcome", text: "Before the service, greet someone sitting alone and ask if I can join them." },
        { label: "Tidy up", text: "Stay after the gathering to put away chairs and take out the trash." },
        { label: "Lend a hand", text: "This evening, ask a busy friend if I can take a task off their plate this week." },
      ],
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

// Pick once per tap. Three extra stamps on either side fill the widest dialog.
// The strip starts on the open topic and travels at least one full turn.
export function drawPostcard(current: (typeof postcards)[number]) {
  const size = postcards.length;
  const first = 3;
  const start = postcards.indexOf(current);
  const last = first + size + 1 + Math.floor(Math.random() * (size - 1));
  const strip = Array.from({ length: last + first + 1 }, (_, index) =>
    postcards[(start + size + index - first) % size]);
  return { strip, target: strip[last], first, last };
}

// Seattle calendar dates, Sunday first. Work with UTC labels to avoid DST shifts.
export function postcardWeek(today: string) {
  if (!validAnnouncementDate(today)) return [];
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return Array.from({ length: 7 }, (_, i) =>
    new Date(date.getTime() + i * 86_400_000).toISOString().slice(0, 10));
}
