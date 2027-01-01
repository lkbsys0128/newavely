import type { Slide } from "./slide-design";

type Copy = Pick<Slide, "title" | "body">;
const caution = /취소|연기|중지|보류|금지|폐지|휴강|휴무|변경|제외|대신|없[습어는음]|않[습는아을]|안\s*(?:합니다|됩니다)|불가|아닙|아니라|중단|미정|정정|신청\s*(?:없이|불필요)|하지\s*마|쉬어|cancel|postpone|not required/i;
const privateNote = /교적부|내부용|구두\s*전용|https?:|@|\d{3}[- ]?\d{3,4}[- ]?\d{4}/i;
const conditions = /필수|마감|선착순|회비|비용|한정|부터|까지|[₩$]|문의|준비물|대상|자격|예외|무료|기한|할인|입금|송금|계좌|링크|QR|deadline/i;
const fact = /\d|오늘|내일|이번|다음|매주|주일|요일|예배\s*[전후]|일시|일정|시간\s*[:：]|장소|센터|예배실|교육관|친교실|강당|체육관|빌딩|교회|사무실|수령|배부|제공|위치|주소|방문|만나|모여|지참|방식|방법|봉사|내용|리더|팀장|순장|편성표|간사|목사님|승인|투표|보내|모입니다|본당|로비|식당|주차|신청|접수|예약|참여|등록|참석|제출|모집|참가|담당|연락|RSVP|sign up|register|contact/i;

// Shorten announcements in the browser. Do not infer a venue, a date or a link
// from the title, from the selected Sunday or from a previous edition.
function sentences(text: string) {
  return text.split(/\r?\n|(?<=[.!?。])\s+/u)
    .map(s => s.replace(/^\s*[-•▪*]\s*/, "").replace(/[ \t]+/g, " ").trim()).filter(Boolean);
}

// A generic closing blessing is not a second date or signup deadline.
const yearEndWish = /^\d{4}년 마지막(?:을|을?\s*밤을)\s*예배로[^\d]*(?:바랍니다|소망합니다)[.!]?$/;

function schedule(title: string, lines: string[], theme: Slide["theme"]): Copy | undefined {
  const when = lines.find(s => /\d+월\s*\d+일/.test(s));
  if (!when) return;
  const date = when.match(/(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일(?:\s*\([월화수목금토일]\))?/);
  const time = when.match(/(?:오전|오후|저녁|아침|새벽|밤)?\s*\d{1,2}(?:시(?:\s*(?:반|\d{1,2}분))?|:\d\d)(?:\s*(?:,|와|과|·)\s*(?:오전|오후|저녁)?\s*\d{1,2}(?:시(?:\s*(?:반|\d{1,2}분))?|:\d\d))*/);
  const place = when.match(/(?:빌딩\s*\d+|\d+층|\d+호)(?:\s*(?:본당|소예배실|예배실|로비|식당|\d+층|\d+호))*|본당|소예배실|예배실|로비|친교실|체육관|식당/);
  if (!date || !time || !place || /부터|까지|[~–—]|매주|이후|예배\s*후|이전|온라인|문의|준비물|대상|집합|[월화수목금토일]요일/.test(when)) return;
  const between = when.slice(0, place.index).replace(date[0], "").replace(time[0], "").trim();
  if (!/^(?:(?:오는|다가오는|이번|에|에는)\s*)*$/.test(between)) return;
  if (!/^(?:에서|에|으로|\s|[.!]|$)/.test(when.slice((place.index ?? 0) + place[0].length).trimStart())) return;
  const day = date[0].replace(/월\s*/, "월 ");
  const clock = time[0].trim().replace(/(오전|오후|저녁|아침|새벽|밤)\s*(?=\d)/g, "$1 ")
    .replace(/시\s*반/g, "시 30분").replace(/,\s*/g, " · ");
  const venue = place[0].replace(/빌딩\s*/, "빌딩 ");
  const rest = lines.filter(s => s !== when);
  // Keep a closing wish separate from the schedule. Never discard a second event.
  const notes = rest.filter(s => !yearEndWish.test(s));
  const actions = notes.filter(s => /신청|접수|RSVP/i.test(s));
  if (notes.some(s => !actions.includes(s) && (fact.test(s) || caution.test(s)))) return;
  if (actions.length > 1 || /신청|접수|RSVP/i.test(when)) return;
  if (theme === "night" && !actions.length) {
    return { title, body: day + "\n" + clock + "   ·   " + venue };
  }
  if (theme !== "trip") return;
  let action = actions[0] ?? "";
  if (/^RSVP\s*(?:아직\s*안\s*하신\s*분들은?\s*)?신청해\s*주시기\s*바랍니다[.!]?$/i.test(action)) {
    action = title === "뉴웨이브 MT" ? "미리 신청해 주세요" : "참여 신청을 부탁드려요 (RSVP)";
  }
  return {
    title: /^MT$/i.test(title) ? "NEWAVE MT" : title,
    body: [day + " " + clock, venue, action].filter(Boolean).join("\n"),
  };
}

function themed(slide: Slide, lines: string[]): Copy | undefined {
  const { title, theme } = slide;
  const text = lines.join(" ");
  if (conditions.test(text) || lines.length > 5) return;
  if (theme === "sky" && lines.every(s => /환영/.test(s)) && /나오신|현장/.test(text) &&
    /온라인|유[튜투]브/.test(text) && !/신청|등록|예배\s*후/.test(text)) {
    const channel = /유[튜투]브/.test(text) ? "유튜브" : "온라인";
    return { title, body: "현장과 " + channel + "로 함께하시는 모든 분을 환영합니다." };
  }
  if (theme === "desk" && lines.length <= 2 && /등록/.test(text) && /처음/.test(text) && /새가족/.test(text) && /예배\s*후/.test(text) &&
    /웰컴팀/.test(text) && /목사님과/.test(text) && !/팀장|순장|담당|문의|예약|신청|등록비/.test(text)) {
    const where = text.match(/(뒤쪽|앞쪽|로비|입구)\s*웰컴팀/);
    if (!where) return;
    return { title, body: "예배 후 " + where[1] + " 웰컴팀으로 와 주세요.\n처음 오셨거나 새가족으로 등록하셨다면\n목사님과 인사를 나눠 주세요." };
  }
  if (theme === "flowers" && /새가족/.test(title)) {
    const names = text.match(/^(지난\s*주|이번\s*주|오늘)\s*[^()]*등록[^()]*\(([가-힣]{2,4}(?:\s*[,·、]\s*[가-힣]{2,4})*)\)$/);
    if (names && !/신청|모집|수료|문의/.test(text)) {
      return { title: names[1].replace(/\s/g, "") + " 등록하신 새가족을 환영합니다", body: names[2] };
    }
  }
  if (theme === "group" && /순\s*(배정|편성)/.test(title) && lines.length === 2 &&
    /^(다음|이번)\s*주일.*순\s*(배정|편성).*발표/.test(lines[0]) &&
    /^오늘.*마지막.*순\s*모임/.test(lines[1]) && !/장소|예배\s*후|신청|문의|[가-힣]관|본당/.test(text)) {
    return { title: title.replace(/순(배정|편성)/, "순 $1"),
      body: lines[0].slice(0, 2) + " 주일에 발표합니다.\n오늘은 지금의 순원들과 마지막 모임을 해요." };
  }
  if (theme === "letter" && lines.length === 1 && /님\s*인사$/.test(title) && /마지막\s*인사/.test(text) &&
    /수고|섬겨/.test(text) && text.includes(title.replace(/\s*인사$/, ""))) {
    const year = text.match(/\d{4}년/)?.[0];
    const period = /한\s*해/.test(text) ? "한 해 동안 " : "";
    return { title: title.replace(/님\s*인사$/, "님의 마지막 인사"),
      body: (year ? year + " " : "") + period + "섬겨 주셔서 감사합니다." };
  }
  if (theme === "dawn") return schedule(title, lines, "night");
  if (theme === "night" || theme === "trip") return schedule(title, lines, theme);
}

// When the wording is unfamiliar, extract whole sentences. Never cut a sentence
// at a character limit or omit a deadline to make a long script appear to fit.
function extract(lines: string[]) {
  const essential = lines.filter(s => fact.test(s) || conditions.test(s));
  if (!essential.length) return;
  return [...new Set(essential)].map(s => s
    .replace(/해\s*주시기\s*바랍니다[.!]?$/, "해 주세요.")
    .replace(/(?:많은\s*관심과\s*)?참여를\s*부탁드립니다[.!]?$/, "참여해 주세요.")
    .replace(/일시\s*[:：]\s*/, "일시  ")
    .replace(/장소\s*[:：]\s*/, "장소  ")).join("\n");
}

// Only shorten known spoken introductions. Keep the complete date, address
// and invitation, and let the normal review path handle any extra conditions.
function projectionCopy(slide:Slide, lines:string[]):Copy|undefined {
  const {theme,title}=slide;
  if(theme==="trip" && !conditions.test(slide.body)) {
    const date=lines.find(s=>/^(?:📅\s*)?일시\s*[:：]/.test(s));
    const venue=lines.find(s=>/^(?:📍\s*)?장소\s*[:：]/.test(s));
    const request=lines.find(s=>/^(?:원활한 준비를 위해\s*)?RSVP\s*부탁드립니다[!.]*$/i.test(s));
    if(!date || !venue || !request)return;
    const when=date.replace(/^.*?[:：]\s*/,"");
    const where=venue.replace(/^.*?[:：]\s*/,"");
    if(!/\d+월\s*\d+일/.test(when)||!where)return;
    const rest=lines.filter(s=>s!==date && s!==venue && s!==request);
    if(!rest.every(line=>{
      const intro=line.match(/^(\d{4}년)의 시작,.*MT가 찾아옵니다[! .]*$/i);
      if(intro && when.startsWith(intro[1]))return !fact.test(line.slice(intro[1].length)) && /친해질 수 있는/.test(line);
      return /^[\p{Extended_Pictographic}\uFE0F\s]+$/u.test(line) ||
        (/^어색함은 잠시 내려두고,.*추억 쌓는 시간이에요[~!.]*$/.test(line) && !fact.test(line));
    }))return;
    return {title,body:when+"\n"+where+"\nRSVP 부탁드립니다."};
  }
  if(theme==="group" && /순\s*(?:배정|편성)/.test(title) && lines.length===4){
    const start=lines[0].match(/^오늘부터 (\d{4}년) (?:새로운 )?순 시즌이 시작됩니다[!.]*$/);
    const term=lines[2].match(/^(?:특별히 )?이번 순모임은 (\d+개월) 동안 진행되는데요[.]*$/);
    if(start && term && /^스크린에 보이는 순 편성표에서 본인의 이름을 확인하시고 해당 순장님을 찾아가 주시면 되겠습니다[.!]*$/.test(lines[1]) &&
      /교제.*소망합니다/.test(lines[3]) && !conditions.test(lines.slice(1).join(" ")) && !fact.test(lines[3]) &&
      !/예배|장소|이후|층|본당|로비/.test(lines[1])){
      return {title,body:`오늘부터 ${start[1]} 새 순모임이 ${term[1]}간 진행됩니다.\n순 편성표에서 이름을 확인하고\n해당 순장님을 찾아가 주세요.`};
    }
  }
}

export function summarizeSlide(slide: Slide): Slide {
  const { title, body } = slide;
  if (body.length < 28 || privateNote.test(body) || caution.test(body) || caution.test(title)) return slide;
  const lines = sentences(body);
  const projection=projectionCopy(slide,lines);
  if(projection && slide.theme==="trip")return {...slide,...projection,review:true,checked:false};
  let copy = projection ?? themed(slide, lines);
  const extracted = !copy;
  if (!copy && body.length > 60 && lines.length > 1 && !/개인적/.test(body) && slide.theme !== "flowers") {
    const excerpt = extract(lines);
    if (excerpt && excerpt.length < body.trim().length) copy = { title, body: excerpt };
  }
  if (!copy || !copy.body || (copy.body === body && copy.title === title)) return slide;
  // Compare in source order, including repeated times and room numbers.
  const numbers = (s: string) => s.replace(/시\s*반/g, "시 30분").match(/\d+/g)?.join("|") ?? "";
  const source = slide.theme === "night" && !extracted ? lines.filter(s => !yearEndWish.test(s)).join(" ") : body;
  if (numbers(source) !== numbers(copy.body)) return slide;
  return { ...slide, ...copy, review: slide.review || !!projection || extracted, checked: false };
}
