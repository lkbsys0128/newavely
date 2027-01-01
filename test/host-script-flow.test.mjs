import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const {
  createScript, greeting, greetingTopic, hostFields, normalizeRoster, scriptIssue, splitScript, updateGreeting,
} = loadTsModule("../src/lib/worship-mc.ts");

const host = hostFields("2027-01-03", { title: "새로운 시작", passage: "고후 5:11–21" });
const rows = [
  { phase: "start", title: "기도회", body: "이번 주 수요일 오후 7시입니다." },
  { phase: "end", title: "순모임", body: "각 순별로 모입니다." },
];
const stand = "다 같이 일어나셔서 하나님께 영광의 박수를 올려드리며 찬양으로 예배를 시작하겠습니다.";
const previousStand = "이제 다 함께 자리에서 일어나셔서 하나님을 찬양하며 나아가겠습니다.";

test("MC: an actual verse in the range, a sermon theme or the speaker's own wording shapes the invitation", () => {
  assert.match(greetingTopic(host), /화해/);
  assert.equal(greetingTopic(host), greetingTopic({ ...host, passage: "고린도후서 5장 18절" }));
  assert.doesNotMatch(greetingTopic({ ...host, passage: "고후 5:1-10" }), /화해/);
  assert.match(greetingTopic({ ...host, passage: "빌립보서 4:4~7" }), /기도/);
  assert.match(greetingTopic({ ...host, title: "기도의 자리", passage: "시편 20편" }), /기도/);
  assert.equal(greetingTopic({ ...host, passage: "" }), "주님 안에서 함께 예배드리게 되어 반갑습니다!");
  assert.equal(greeting({ ...host, greeting: " 오늘 먼저 인사할게요 " }),
    "우리 양옆과 앞뒤에 계신 성도님들과 '오늘 먼저 인사할게요'라고 인사 나누시겠습니다.");
});

test("MC: pasted names preserve order, repeated names and compound names, without changing the birthday cue", () => {
  const birthdays = normalizeRoster(" 가온 형제님， 소리\r\n봄\tAlex Kim · 가온 • 가람, ,");
  assert.equal(birthdays, "가온 형제님, 소리, 봄, Alex Kim, 가온, 가람");
  assert.equal(normalizeRoster(birthdays), birthdays);
  const input = { ...host, birthdays, prayer: true };
  const script = createScript(rows, input);
  const { start, end } = splitScript(script);
  assert.ok(start.at(-1).endsWith(stand));
  assert.match(end[1], /가온, 소리, 봄, Alex Kim, 가온, 가람 형제자매님들입니다/);
  assert.match(end[1], /\[축복 찬양\]/);
  assert.doesNotMatch(end[1], /박수/);
  assert.ok(script.endsWith("[목사님 기도]"));
  assert.equal(scriptIssue(input, script, rows), undefined);
  assert.ok(scriptIssue(input, script.replace(stand, "함께 일어나요."), rows));
});

test("MC: only the templated invitation changes, including when clearing an override", () => {
  const before = { ...host, guests: "새봄", prayer: true };
  const next = { ...before, greeting: "주님의 평안을 나눠요" };
  const text = createScript(rows, before).replace("7시입니다.", "7시에 만나요.");
  const patch = updateGreeting(text, before, next);
  assert.equal(patch, text.replace(greeting(before), greeting(next)));
  assert.equal(scriptIssue(next, patch, rows), undefined);
  assert.equal(updateGreeting(patch, next, before), text);
  const custom = text.replace(greeting(before), "직접 작성한 인사말입니다.");
  assert.equal(updateGreeting(custom, before, next), custom);
  assert.equal(updateGreeting("", before, next), "");
  const empty = { ...before, title: "" };
  const deferred = createScript(rows, empty);
  assert.equal(updateGreeting(deferred, empty, next), createScript(rows, next));
  const welcomeOnly = [{ phase: "start", title: "예배 환영", body: "" }];
  assert.equal(updateGreeting(createScript(welcomeOnly, empty), empty, before), createScript(welcomeOnly, before));
});

test("MC: saved legacy openings remain valid without allowing unrelated greeting or fact changes", () => {
  const legacy = createScript(rows, host).replace(stand, previousStand)
    .replace(greeting(host), "우리 양옆과 앞뒤에 계신 성도님들과 '오늘 ‘새로운 시작’의 은혜를 함께 나눠요'라고 인사 나누시겠습니다.");
  assert.equal(scriptIssue(host, legacy, rows), undefined);
  assert.equal(scriptIssue(host, legacy.replace("새로운 시작", "다른 제목"), rows), "mcGreeting");
  assert.equal(scriptIssue(host, legacy.replace("7시", "8시"), rows), "mcFacts");
  const updated = { ...host, passage: "빌 4:6-7" };
  assert.equal(updateGreeting(legacy, host, updated), createScript(rows, updated).replace(stand, previousStand));
});

test("labelled names are never copied to a script unless selected, including in a mixed notice", () => {
  const sheet = [...rows,
    { phase: "end", title: "1월 생일 축하", body: "명단: 가온, 새봄\n장소: 본당" },
    { phase: "end", title: "새가족 안내", body: "등록 새가족: 다온, 여름\n예배 후 웰컴팀을 찾아주세요." },
  ];
  const pending = createScript(sheet, host);
  assert.doesNotMatch(pending, /가온|새봄|다온|여름/);
  assert.match(pending, /확인 필요/);
  const verified = { ...host, birthdays: "새봄", guests: "다온" };
  const script = createScript(sheet, verified);
  assert.doesNotMatch(script, /가온|여름/);
  assert.match(script, /새봄 형제자매님들입니다/);
  assert.match(script, /다온 형제자매님들입니다/);
  assert.match(script, /장소는 본당입니다/);
  assert.match(script, /예배 후 웰컴팀을 찾아주세요/);
  assert.equal(scriptIssue(verified, script, sheet), undefined);
});
