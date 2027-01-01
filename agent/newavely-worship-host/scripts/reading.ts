// Shared by the on-page script, its fullscreen view and the server's publication check.
export const welcome = "할렐루야! 형제교회 청년부 뉴웨이브 예배에 오신 여러분을 주님의 이름으로 환영하고 축복합니다. 온라인으로 함께 예배드리시는 여러분도 환영합니다.";
export const finish = "이상으로 광고를 마치겠습니다.";
export const stand = "다 같이 일어나셔서 하나님께 영광의 박수를 올려드리며 찬양으로 예배를 시작하겠습니다.";
export const closingStart = '[목사님께서 파송 찬양 후 "이어서 광고가 있겠습니다"라고 안내하신 후]';
export const closingWelcome = "네, 광고 및 환영하는 시간이 있겠습니다.";
export const closingFinish = "광고는 이상 마치겠습니다.";
export const closingPrayerWords = "목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다.";
export const defaultGreeting = "주님 안에서 함께 예배드리게 되어 반갑습니다!";
export const prayerCue = "[목사님 기도]";

export function birthdayLines(names: string) {
  return [
    "이번 달에 생일을 맞으신 분들을 축하하겠습니다. 이름을 불러드리는 분들은 앞으로 나와 주세요.",
    names, "[생일자들이 앞으로 나온 후]",
    "생일을 진심으로 축하드립니다! 이분들을 축복하는 마음으로, 다 함께 찬양하겠습니다.",
    "[축복 찬양]",
    "다시 한번 생일을 축하드립니다. 여러분의 삶에 하나님의 은혜와 사랑이 가득하기를 축복합니다. 이제 자리로 돌아가 주시면 감사하겠습니다.",
  ];
}

export function spokenFormatting(value:string) {
  return value.split(/(https?:\/\/\S+|www\.\S+)/gi).map((part,i)=>i%2?part:part
    .replace(/(?<!\d)(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)\b/gi,(_,h,m,p)=> (p.toUpperCase()==="PM"?"오후 ":"오전 ")+Number(h)+"시 "+Number(m)+"분")
    .replace(/\bRSVP(?:\s*를)?(?=\s*부탁드립니다)/gi,"참석 여부 등록을").replace(/\bRSVP\s*를/gi,"참석 여부 등록을").replace(/\bRSVP\b/gi,"참석 여부 등록")
    .replace(/엑티비티/g,"액티비티")
    .replace(/(\d{4})년의 시작,\s*/g,"$1년을 맞아 ")
    .replace(/\bMT가 찾아옵니다[!.]*/g,"MT가 진행됩니다.")
    .replace(/추억 쌓는/g,"추억을 쌓는")
    .replace(/\p{Extended_Pictographic}|[\uFE0F\u200D]/gu,"")).join("");
}

export function spokenLine(value: string) {
  const line = spokenFormatting(value).trim().replace(/^(?:[-•●▪▶]\s*)(?=[가-힣A-Za-z0-9])/, "");
  if (!line || /^(?:\[|https?:|www\.)/.test(line)) return line;
  const plan = /^((?:이번 달|[0-9]{1,2}월)\s*)?(?:성경\s*)?통독(?:\s*범위)?\s*[:：]\s*([가-힣0-9 ~,·–-]+)$/.exec(line);
  if (plan && !/명단|완료|완독|선물|형제|자매/.test(plan[2])) {
    return (plan[1]?.trim() || "이번 달") + " 성경 통독 범위는 " + plan[2] + "입니다.";
  }
  const detail = /^(일시|시간|장소|대상|신청 방법|신청 마감|마감|회비|참가비)\s*[:：]\s*(.+)$/.exec(line);
  if (detail && !/https?:|\[|[.!?]$|니다$|세요$/.test(detail[2])) {
    const [,key,content]=detail;
    const topic = /^(시간|대상|신청 방법|신청 마감|마감)$/.test(key) ? "은" : "는";
    return key + topic + " " + content + "입니다.";
  }
  return /(?:니다|세요|해요|예요|이에요)$/.test(line) ? line + "." : line.replace(/~+$/,".").replace(/!{2,}$/,"!");
}

export function isOpeningCue(title: string, body: string) {
  const key = title.normalize().replace(/\s/g, "");
  if (key === "예배환영") return true;
  // An event about praise may include details that must still be read.
  return /^찬양(?:으로연결|전환)$/.test(key) && !/\d|https?:|\[|신청|장소|마감/.test(body);
}

export function transition(index: number, count: number) {
  return index===1 ? "먼저, " : index===count ? "마지막으로, " : index%2 ? "이어서, " : "다음으로, ";
}

export const afterGreeting = "\n[성도 간 인사]\n네, 감사합니다. 예배에 앞서 몇 가지 광고를 전달하겠습니다.";

export function introduce(title: string, body: string) {
  // The sheet alternates between speaking copy and a list of bullet points.
  if (!/^\s*[-•●▪▶]/.test(body) || !title.trim() || /[\n\[\]:]|명단|완독자/.test(title)) return "";
  if (/^(새가족 등록|새가족 안내)$/.test(title)) return "새가족 안내입니다.\n";
  if (/^새가족 환영$/.test(title)) return "새가족을 환영하겠습니다.\n";
  if (/^(?:MT|뉴웨이브 MT)$/i.test(title)) return "뉴웨이브 MT 안내입니다.\n";
  return title.trim().replace(/\s*안내$/,"") + " 안내입니다.\n";
}
