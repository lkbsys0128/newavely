import type { TextBlock } from "./free-layout";
import type { Theme } from "./slide-design";
import { validArtId } from "../../../lib/poster-art-id";

export const subjects = [
  ["환영 · 새가족", "Welcome"], ["기도 · 중보", "Prayer"], ["말씀 · 양육", "Bible study"],
  ["봉사 · 선교", "Service & missions"], ["순모임 · 수련회", "Groups & retreats"],
  ["절기 · 예배 · 헌금", "Worship & giving"], ["공동체 소식 · 일반", "Community news"],
] as const;

// The IDs match the review book. Keep the art and typography independent of
// the weekly text. x below 10 is a left edge, all other x values are centres.
function print(id: number, group: number, theme: Theme, name: string, subject: string, caption: string,
  face: TextBlock["face"], color: string, x: number, y: number, width: number, size: number,
  mark: "italic" | "rule" | "stamp", shade?: "light" | "dark") {
  return { id, group, theme, name, subject, caption, face, color, x, y, width, size, mark, shade };
}

export const coverSeries = [
  ["그래픽", "Graphic"], ["입체 오브제", "Objects"], ["옵아트", "Optical"],
  ["빛과 공간", "Light"], ["포토 콜라주", "Photo zine"],
] as const;
const accents = {
  lime:"#D4FF31", red:"#E82A1B", blue:"#1825D2", ice:"#93D9FF", wine:"#9B1537",
  ink:"#141413", pink:"#FFD3EF", orange:"#FF703C", cream:"#FFF6DF", mint:"#A5FFD0", peach:"#FFBD92",
};

function cover(id: number, group: number, theme: Theme, name: string, subject: string, caption: string,
  face: TextBlock["face"], color: string, accent: keyof typeof accents,
  anchor: "l" | "r" | "c" | "t" | "b", style: "press" | "script" | "folio" | "spine" | "index" | "label" | "split",
  width: number) {
  const mark = style === "script" || style === "folio" ? "italic" : "rule";
  const x = anchor === "l" ? 6 : anchor === "r" ? 94 - width/2 : 50;
  const y = anchor === "b" ? 72 : anchor === "t" ? 28 : 48;
  return { ...print(id,group,theme,name,subject,caption,face,color,x,y,width,94,mark),
    cover: { anchor, style, accent: accents[accent] } };
}

export type Cover = ReturnType<typeof cover>;

export const catalog = [
  // Welcome
  print(1, 0, "sky", "첫 파도", "주일예배에 오신 여러분을 환영합니다", "Welcome", "serif", "#102348", 50, 33, 75, 79, "italic"),
  print(2, 0, "sky", "열린 문", "어서 오세요", "Welcome home", "gowun", "#FFF7E5", 7, 50, 46, 92, "italic"),
  print(3, 0, "sky", "날갯짓", "평안이 있기를", "SUNDAY WORSHIP", "serif", "#FFF7E5", 50, 50, 66, 100, "rule"),
  print(4, 0, "desk", "햇살 인사", "처음 오셨나요?", "Hello!", "jalnan", "#123683", 69, 48, 54, 87, "italic"),
  print(5, 0, "flowers", "물망초", "새가족을 환영해요", "Welcome", "gowun", "#102348", 50, 52, 61, 79, "italic"),
  print(6, 0, "sky", "시애틀 산책", "우리, 함께 예배해요", "Seattle  /  Sunday", "bold", "#123E34", 6, 33, 66, 78, "rule", "light"),
  print(7, 0, "desk", "커피 한 잔", "새가족 등록 안내", "New here?", "dohy", "#851F27", 7, 49, 41, 102, "italic"),
  print(8, 0, "desk", "첫 이름표", "반가워요!", "NEW TO NEWAVE", "round", "#123E34", 74, 48, 43, 92, "stamp"),
  print(9, 0, "flowers", "한 걸음", "첫 방문을 환영해요", "Welcome", "bold", "#102348", 52, 25, 71, 75, "italic"),
  print(10, 0, "flowers", "백합", "새가족 수료식", "A new beginning", "serif", "#123683", 7, 46, 51, 86, "italic"),
  print(11, 0, "flowers", "학사모", "수료를 축하해요", "CONGRATS", "jalnan", "#FFE5A0", 50, 55, 64, 84, "stamp"),
  print(12, 0, "flowers", "첫 매듭", "뉴웨이브의 가족이 되셨어요", "Welcome home", "gowun", "#851F27", 70, 50, 51, 78, "italic"),
  // Prayer
  print(13, 1, "dawn", "불 켜진 예배당", "수요 기도회", "Wednesday", "serif", "#FFF7E5", 7, 45, 54, 102, "italic"),
  print(14, 1, "dawn", "올리브 가지", "중보기도 요청", "PRAY TOGETHER", "bold", "#FFF7E5", 67, 52, 56, 85, "rule"),
  print(15, 1, "dawn", "작은 불빛", "함께 드리는 기도", "In prayer", "gowun", "#FFF7E5", 50, 37, 73, 86, "italic"),
  print(16, 1, "dawn", "레이니어의 아침", "월간 토요 기도회", "Saturday", "serif", "#102348", 50, 25, 74, 84, "italic"),
  print(17, 1, "dawn", "벽에 비친 빛", "특별 새벽 기도회", "At dawn", "gowun", "#FFF7E5", 6, 46, 43, 101, "italic"),
  print(18, 1, "dawn", "물결의 쉼", "이번 주 수요 기도회", "WEDNESDAY", "bold", "#102348", 57, 25, 69, 75, "rule", "light"),
  print(19, 1, "dawn", "숲의 숨", "아침 기도", "Morning prayer", "gowun", "#123E34", 53, 39, 56, 91, "italic", "light"),
  print(20, 1, "dawn", "주황빛 들판", "토요일, 함께 기도해요", "SATURDAY", "dohy", "#102348", 6, 43, 49, 83, "rule"),
  print(21, 1, "dawn", "비 오는 저녁", "수요 기도회", "Wednesday", "bold", "#FFF7E5", 67, 50, 55, 97, "italic"),
  print(22, 1, "dawn", "빈 손", "중보기도", "We pray", "serif", "#102348", 6, 47, 44, 103, "italic", "light"),
  print(23, 1, "dawn", "별의 노래", "연합 기도회", "Night of prayer", "serif", "#FFE5A0", 50, 49, 59, 94, "italic"),
  print(24, 1, "dawn", "스테인드글라스", "고난주간 특별 새벽 기도회", "HOLY WEEK", "gowun", "#FFF7E5", 69, 49, 54, 77, "rule"),
  // Scripture and study
  print(25, 2, "scripture", "책의 물결", "이달의 성경 통독", "THE WORD", "bold", "#FFF7E5", 50, 31, 79, 93, "rule"),
  print(26, 2, "scripture", "책등의 색", "성경 통독 챌린지", "Read along", "jalnan", "#102348", 6, 47, 43, 101, "italic"),
  print(27, 2, "scripture", "올리브 책갈피", "오늘의 말씀", "Daily reading", "gowun", "#123E34", 77, 47, 39, 77, "italic"),
  print(28, 2, "scripture", "연필 한 자루", "말씀 퀴즈", "Bible Quiz", "halla", "#123683", 56, 42, 63, 112, "stamp"),
  print(29, 2, "scripture", "파란 리본", "이달의 완독자", "WELL READ", "dohy", "#102348", 7, 49, 40, 102, "rule"),
  print(30, 2, "scripture", "책으로 난 길", "성경 읽기 함께 시작해요", "Chapter one", "bold", "#FFF7E5", 75, 45, 42, 76, "italic"),
  print(31, 2, "course", "두 개의 의자", "일대일 제자양육", "One to one", "serif", "#851F27", 50, 28, 74, 84, "italic"),
  print(32, 2, "course", "첫 잎", "양육강좌 신청 안내", "Deep Wave", "gowun", "#123E34", 7, 49, 46, 90, "italic"),
  print(33, 2, "course", "빛의 계단", "양육자반 모집", "DISCIPLESHIP", "bold", "#FFF7E5", 70, 43, 53, 85, "rule"),
  print(34, 2, "course", "나의 한 문장", "일상 속의 부르심", "Faith & Work", "brush", "#102348", 43, 41, 66, 112, "italic"),
  print(35, 2, "course", "함께 오르는 길", "제자양육 수료식", "Together", "bold", "#123E34", 6, 38, 55, 82, "italic"),
  print(36, 2, "course", "감람나무", "말씀과 삶", "A deeper faith", "serif", "#FFF7E5", 71, 49, 49, 95, "italic"),
  // Service and missions
  print(37, 3, "recruit", "필름 카메라", "예배운영팀 모집", "JOIN THE CREW", "dohy", "#102348", 6, 51, 49, 104, "stamp"),
  print(38, 3, "recruit", "마이크 테스트", "찬양팀 모집", "Sing with us", "bold", "#FFF7E5", 67, 46, 55, 94, "italic"),
  print(39, 3, "recruit", "손을 들어", "봉사자를 찾습니다", "VOLUNTEERS", "jalnan", "#102348", 50, 23, 77, 84, "rule"),
  print(40, 3, "recruit", "청춘의 합주", "악기팀 모집", "PLAY WITH US", "dohy", "#123683", 6, 38, 37, 106, "rule"),
  print(41, 3, "recruit", "같이 듣는 소리", "영어 통역팀", "Join us", "bold", "#102348", 70, 46, 48, 89, "italic"),
  print(42, 3, "recruit", "여럿의 얼굴", "우리, 같이 섬겨요", "TEAM NEWAVE", "jalnan", "#FFE5A0", 50, 25, 70, 81, "rule"),
  print(43, 3, "mission", "보냄", "단기선교 신청", "Sent in love", "bold", "#FFF7E5", 7, 43, 54, 88, "italic"),
  print(44, 3, "mission", "지구 한 바퀴", "선교 일정", "MISSION", "dohy", "#FFF7E5", 5, 41, 31, 91, "rule"),
  print(45, 3, "mission", "짐을 꾸리며", "비전트립 참가 안내", "Outreach", "serif", "#102348", 73, 50, 44, 89, "italic"),
  print(46, 3, "mission", "노란 버스", "여름 아웃리치", "On the road", "bold", "#102348", 49, 21, 67, 83, "rule", "light"),
  print(47, 3, "recruit", "한 장의 벽돌", "함께 세우는 교회", "SERVE", "dohy", "#851F27", 6, 29, 46, 83, "rule", "light"),
  print(48, 3, "mission", "평화의 가지", "선교사를 위한 기도", "Across the world", "gowun", "#FFF7E5", 75, 51, 43, 76, "italic", "dark"),
  // Groups and retreats
  print(49, 4, "group", "다섯 자리", "새로운 순, 첫 만남", "Small Groups", "jalnan", "#123683", 50, 31, 79, 91, "italic"),
  print(50, 4, "table", "만두와 체크", "우리 순 저녁 모임", "Dinner club", "round", "#851F27", 6, 47, 41, 91, "italic"),
  print(51, 4, "group", "주고받는 말", "순모임 안내", "LET’S TALK", "bold", "#123683", 72, 50, 46, 89, "stamp"),
  print(52, 4, "group", "잔디 위의 오후", "함께하는 순모임", "Life together", "gowun", "#123E34", 50, 24, 75, 83, "italic"),
  print(53, 4, "trip", "텐트 치는 날", "뉴웨이브 여름 수련회", "Summer camp", "halla", "#102348", 6, 46, 46, 90, "italic"),
  print(54, 4, "trip", "불멍", "겨울 수련회", "Winter retreat", "serif", "#FFE5A0", 69, 50, 51, 88, "italic"),
  print(55, 4, "trip", "하늘을 걷는 날", "뉴웨이브 MT", "Up & away", "dohy", "#102348", 43, 36, 63, 93, "italic", "light"),
  print(56, 4, "trip", "산으로 가는 길", "하이킹 클럽", "HIKING", "bold", "#102348", 5, 20, 43, 76, "rule", "light"),
  print(57, 4, "trip", "노 젓는 오후", "아웃팅 안내", "Day out", "jalnan", "#FFF7E5", 71, 49, 47, 90, "italic", "dark"),
  print(58, 4, "group", "발맞춤", "클럽 멤버 모집", "NEWAVE CLUBS", "bold", "#102348", 50, 22, 72, 85, "rule"),
  print(59, 4, "group", "빛나는 모임", "연말 모임", "Year-end party", "round", "#FFF7E5", 6, 49, 43, 105, "italic"),
  print(60, 4, "group", "스트라이크", "순 대항전", "Game day", "dohy", "#123683", 71, 50, 49, 106, "stamp"),
  // Worship and giving
  print(61, 5, "night", "눈 내린 밤", "성탄 연합예배", "Christmas", "serif", "#FFF7E5", 6, 46, 53, 88, "italic"),
  print(62, 5, "night", "열매와 리본", "성탄절 세례식", "Christmas Day", "gowun", "#851F27", 50, 50, 65, 84, "italic"),
  print(63, 5, "night", "작은 합창단", "성탄 특송", "Joy to the world", "bold", "#FFF7E5", 76, 52, 40, 80, "italic", "dark"),
  print(64, 5, "night", "봄의 십자가", "부활주일 예배", "Easter Sunday", "serif", "#123E34", 6, 43, 54, 83, "italic"),
  print(65, 5, "night", "골고다", "성금요일 예배", "Good Friday", "gowun", "#FFF7E5", 50, 35, 72, 91, "italic"),
  print(66, 5, "night", "빈 무덤", "부활의 아침", "He is risen", "serif", "#FFE5A0", 73, 49, 45, 83, "italic"),
  print(67, 5, "night", "물과 비둘기", "세례 · 입교 신청", "Baptism", "gowun", "#102348", 6, 39, 55, 79, "italic"),
  print(68, 5, "night", "물빛", "세례식 안내", "BAPTISM", "serif", "#FFF7E5", 6, 36, 53, 88, "rule", "dark"),
  print(69, 5, "night", "자정의 불꽃", "송구영신예배", "New Year’s Eve", "bold", "#FFE5A0", 50, 49, 62, 84, "italic"),
  print(70, 5, "giving", "가을의 결실", "추수감사 특별헌금", "Thanksgiving", "gowun", "#851F27", 66, 38, 59, 75, "italic"),
  print(71, 5, "giving", "품 안의 마음", "사랑의 헌금", "Give with love", "bold", "#851F27", 6, 45, 43, 84, "italic"),
  print(72, 5, "giving", "손에 담은 씨앗", "선교헌금 작정", "MISSIONS", "serif", "#FFE5A0", 26, 29, 44, 75, "rule", "dark"),
  // Community news
  print(73, 6, "birthday", "딸기 한 조각", "생일을 축하해요!", "Happy Birthday", "round", "#123683", 7, 46, 44, 96, "italic", "light"),
  print(74, 6, "birthday", "체리와 풍선", "함께 축하해요", "Make a wish", "jalnan", "#851F27", 49, 47, 61, 88, "italic"),
  print(75, 6, "group", "깜짝 선물", "선물 교환", "White Elephant", "bold", "#102348", 72, 49, 45, 94, "italic"),
  print(76, 6, "table", "일요일의 빵", "오늘의 간식", "Coffee break", "gowun", "#851F27", 6, 46, 43, 79, "italic", "light"),
  print(77, 6, "table", "봄의 피크닉", "새가족 만찬", "You’re invited", "round", "#851F27", 51, 47, 51, 85, "italic"),
  print(78, 6, "table", "한식 한 상", "함께 먹는 저녁", "At the table", "serif", "#FFE5A0", 78, 50, 36, 83, "italic"),
  print(79, 6, "letter", "튤립 한 송이", "감사합니다", "Thank you", "brush", "#851F27", 6, 47, 53, 119, "italic"),
  print(80, 6, "letter", "새로운 곳으로", "새 출발을 축복해요", "Until we meet again", "gowun", "#102348", 57, 31, 72, 78, "italic", "light"),
  print(81, 6, "flowers", "두 개의 반지", "결혼을 축하해요", "With love", "serif", "#FFF7E5", 72, 49, 48, 79, "italic"),
  print(82, 6, "notice", "새 달력", "일정 변경", "SAVE THE DATE", "bold", "#102348", 6, 46, 40, 89, "stamp"),
  print(83, 6, "notice", "시곗바늘", "예배 시간 안내", "SUNDAY", "dohy", "#102348", 74, 45, 43, 95, "rule"),
  print(84, 6, "notice", "이정표", "예배 장소 변경", "THIS WAY", "bold", "#123683", 6, 50, 41, 98, "stamp"),
  // Original collection
  print(85, 0, "sky", "파도 판화", "뉴웨이브 주일예배", "Welcome", "halla", "#102348", 50, 33, 77, 97, "italic"),
  print(86, 0, "desk", "초대권", "새가족 등록 안내", "Welcome desk", "dohy", "#102348", 38, 62, 46, 70, "italic"),
  print(87, 0, "flowers", "꽃 한 송이", "새가족을 환영합니다", "Welcome", "gowun", "#123E34", 50, 22, 78, 71, "italic"),
  print(88, 5, "night", "겨울밤", "성탄 연합예배", "Christmas", "serif", "#FFE5A0", 6, 44, 52, 88, "italic"),
  print(89, 4, "trip", "여행 포스터", "뉴웨이브 MT", "WINTER RETREAT", "jalnan", "#FFF7E5", 50, 23, 73, 74, "rule", "dark"),
  print(90, 4, "group", "함께하는 식탁", "순모임 안내", "Together", "dohy", "#851F27", 49, 53, 48, 92, "italic"),
  print(91, 6, "letter", "손편지", "감사합니다", "With thanks", "brush", "#851F27", 49, 50, 60, 124, "italic"),
  print(92, 1, "dawn", "첫빛", "월간 토요 기도회", "Prayer", "serif", "#FFF7E5", 50, 38, 79, 91, "italic"),
  print(93, 2, "scripture", "펼친 책", "성경 통독 챌린지", "THE WORD", "halla", "#102348", 50, 32, 80, 98, "rule"),
  print(94, 3, "recruit", "확성기", "예배운영팀 모집", "JOIN US", "dohy", "#102348", 6, 46, 47, 82, "stamp"),
  print(95, 3, "mission", "종이비행기", "여름 단기선교", "OUTREACH", "jalnan", "#FFF7E5", 71, 49, 47, 78, "rule"),
  print(96, 2, "course", "올리브 뜰", "일대일 제자양육", "Discipleship", "gowun", "#102348", 6, 49, 48, 83, "italic"),
  print(97, 6, "birthday", "체리 케이크", "생일을 축하해요", "Happy Birthday", "round", "#851F27", 50, 33, 72, 89, "italic"),
  print(98, 6, "table", "식탁", "새가족 만찬", "At the table", "brush", "#FFF7E5", 51, 52, 55, 116, "italic"),
  print(99, 5, "giving", "두 손", "사랑의 헌금", "Giving", "serif", "#123683", 69, 48, 49, 90, "italic"),
  print(100, 6, "notice", "안내의 물결", "이번 주 안내", "NEWAVE NEWS", "bold", "#102348", 50, 44, 72, 97, "rule"),
  // Five editorial collections of ten, ordered by stable artwork number.
  cover(101, 0, "sky", "프리즘 선데이", "뉴웨이브 주일예배", "SUNDAY", "bold", "#FFF7E5", "lime", "l", "press", 39),
  cover(102, 4, "group", "조각 모임", "새로운 순, 첫 만남", "TOGETHER", "dohy", "#151516", "red", "r", "index", 49),
  cover(103, 3, "recruit", "주파수", "찬양팀 모집", "WORSHIP", "bold", "#FFF7E5", "lime", "t", "split", 83),
  cover(104, 0, "desk", "링크", "반가워요!", "Welcome home", "jalnan", "#172596", "blue", "c", "script", 52),
  cover(105, 1, "dawn", "한 줄기 빛", "수요 기도회", "Prayer night", "serif", "#FFF7E5", "ice", "l", "script", 45),
  cover(106, 1, "dawn", "잔광", "특별 새벽 기도회", "At dawn", "gowun", "#5F1428", "wine", "t", "script", 74),
  cover(107, 4, "trip", "굴절", "겨울 수련회", "RETREAT", "bold", "#FFF7E5", "ice", "r", "press", 44),
  cover(108, 2, "course", "열린 아치", "제자양육 안내", "Discipleship", "serif", "#142B81", "blue", "l", "folio", 44),
  cover(109, 3, "recruit", "별표", "예배운영팀 모집", "JOIN US", "dohy", "#141415", "ink", "r", "label", 45),
  cover(110, 2, "scripture", "인용 부호", "이달의 말씀", "The Word", "serif", "#FFD9E9", "pink", "c", "folio", 56),
  cover(111, 6, "notice", "앞으로", "예배 장소 변경", "THIS WAY", "bold", "#110F0C", "ink", "t", "split", 82),
  cover(112, 5, "night", "실버 루프", "연합예배", "UNITED", "bold", "#102348", "blue", "l", "spine", 43),
  cover(113, 4, "trip", "앰버 플래시", "겨울 수련회", "RETREAT", "bold", "#FFF7E5", "orange", "l", "press", 44),
  cover(114, 4, "group", "맞물림", "순모임 안내", "Together", "jalnan", "#381554", "red", "r", "script", 42),
  cover(115, 2, "scripture", "종이 파동", "성경 통독 챌린지", "THE WORD", "bold", "#10225D", "blue", "t", "split", 83),
  cover(116, 5, "giving", "실버 하트", "사랑의 헌금", "With love", "serif", "#5C1029", "wine", "l", "script", 43),
  cover(117, 5, "night", "블루 글라스", "세례·입교 신청", "BAPTISM", "bold", "#FFF7E5", "ice", "r", "spine", 44),
  cover(118, 4, "group", "오비트", "뉴웨이브 클럽", "CLUBS", "dohy", "#FFF7E5", "lime", "b", "split", 82),
  cover(119, 6, "birthday", "퍼지 팝", "생일을 축하해요!", "Make a wish", "round", "#2E153A", "wine", "l", "script", 42),
  cover(120, 2, "course", "균형", "일대일 제자양육", "ONE TO ONE", "bold", "#FFF7E5", "cream", "r", "index", 43),
  cover(121, 3, "mission", "글로벌 궤도", "단기선교 모집", "GO", "bold", "#18191C", "red", "l", "press", 44),
  cover(122, 1, "dawn", "공명", "연합 기도회", "In prayer", "serif", "#FFF7E5", "mint", "c", "folio", 56),
  cover(123, 4, "group", "체커보드", "순 대항전", "GAME DAY", "dohy", "#111D4C", "blue", "r", "label", 43),
  cover(124, 3, "recruit", "리듬 컷", "악기팀 모집", "PLAY", "bold", "#301626", "wine", "t", "split", 80),
  cover(125, 5, "night", "핑크 노이즈", "찬양의 밤", "PRAISE", "bold", "#FFF7E5", "pink", "l", "press", 42),
  cover(126, 3, "recruit", "위브", "함께 섬겨요", "SERVE", "dohy", "#141415", "red", "r", "spine", 42),
  cover(127, 1, "dawn", "선셋 스트라이프", "월간 토요 기도회", "MORNING", "bold", "#FFF7E5", "orange", "b", "split", 84),
  cover(128, 0, "desk", "라임 블룸", "새가족 만찬", "Come dine", "jalnan", "#FFF7E5", "lime", "l", "script", 43),
  cover(129, 2, "scripture", "괄호 안의 말", "말씀 나눔", "The Word", "serif", "#132454", "blue", "c", "script", 55),
  cover(130, 6, "notice", "노선도", "예배 시간 안내", "SUNDAY", "bold", "#FFF7E5", "lime", "r", "index", 43),
  cover(131, 5, "night", "빛의 문", "부활주일 예배", "He is risen", "serif", "#FFF7E5", "peach", "l", "script", 44),
  cover(132, 1, "dawn", "그늘의 십자가", "고난주간 기도회", "Holy Week", "gowun", "#342417", "wine", "r", "folio", 43),
  cover(133, 5, "night", "푸른 수평선", "세례식 안내", "BAPTISM", "bold", "#FFF7E5", "ice", "t", "index", 76),
  cover(134, 6, "letter", "하얀 주름", "감사합니다", "With gratitude", "serif", "#341C20", "red", "l", "script", 42),
  cover(135, 5, "night", "루비 플레어", "성탄 연합예배", "Christmas", "serif", "#FFF7E5", "peach", "r", "script", 42),
  cover(136, 1, "dawn", "블루 아워", "수요 기도회", "Wednesday", "gowun", "#FFF7E5", "ice", "c", "folio", 55),
  cover(137, 2, "course", "기둥과 간격", "양육강좌 신청", "GROW", "bold", "#381A12", "wine", "b", "split", 82),
  cover(138, 0, "flowers", "나선 계단", "새가족 수료식", "New beginnings", "serif", "#FFF7E5", "cream", "l", "folio", 41),
  cover(139, 2, "scripture", "둥근 창", "오늘의 말씀", "Daily bread", "gowun", "#1E2941", "wine", "r", "script", 42),
  cover(140, 5, "night", "새벽의 궤적", "송구영신예배", "MIDNIGHT", "bold", "#FFF7E5", "peach", "t", "split", 82),
  cover(141, 4, "group", "스피드 트랙", "러닝 모임", "RUN", "bold", "#102348", "blue", "l", "press", 42),
  cover(142, 0, "sky", "종이 비둘기", "주일예배 환영", "Welcome", "serif", "#FFF7E5", "lime", "r", "script", 42),
  cover(143, 3, "recruit", "핸즈 업", "봉사자 모집", "JOIN US", "dohy", "#141415", "blue", "t", "split", 84),
  cover(144, 5, "night", "바이닐", "찬양 집회", "LIVE", "bold", "#FFF7E5", "orange", "l", "press", 44),
  cover(145, 3, "recruit", "렌즈 클럽", "예배운영팀 모집", "CREW", "bold", "#171120", "wine", "r", "label", 43),
  cover(146, 1, "dawn", "손끝", "중보기도 요청", "Pray together", "serif", "#151515", "ink", "c", "script", 54),
  cover(147, 3, "recruit", "브라스", "찬양팀 오디션", "AUDITION", "dohy", "#FFF7E5", "orange", "b", "split", 82),
  cover(148, 6, "notice", "마이크 체크", "공동체 소식", "NEWS", "bold", "#181419", "ink", "l", "label", 41),
  cover(149, 4, "trip", "산의 기록", "뉴웨이브 MT", "GETAWAY", "bold", "#19191C", "red", "r", "spine", 43),
  cover(150, 4, "trip", "크롬 웨이브", "여름 수련회", "SUMMER", "bold", "#142451", "blue", "t", "split", 84),
] as const;

export type Artwork = (typeof catalog)[number];
export function getArt(id?: number) {
  return validArtId(id) ? catalog[id - 1] : undefined;
}

export function artKey(art: Artwork, resolution: "light" | "hd" = "light") {
  if (art.id <= 84 || art.id > 100) return (resolution === "hd" ? "hd/" : "collection/") + art.id;
  return art.theme === "notice" ? undefined : "print/" + art.theme;
}

export const artNumber = (id: number) => String(id).padStart(3, "0");
