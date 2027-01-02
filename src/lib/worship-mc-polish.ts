import { introduce, spokenLine } from "../../agent/newavely-worship-host/scripts/reading";
import { divider, incomplete, isItem, normalizeRoster, sameFacts, type Host } from "./worship-mc";
import type { Notice } from "./worship-materials";

type Candidate = { id: string; title: string; phase: "start" | "end" };
export type PolishItem = Candidate & { body: string };
type Suggestion = { id: string; text: string; warnings: string[] };

const transition = /^(먼저|마지막으로|다음으로|이어서), /;
const reserved = /예배환영|강사|교수|전출|결혼|생일|새\s*가족|명단|등록자|신청자|통독|완독|수료|선교사|일대일|(?:^|\D)1:1(?!\d)|형제(?!교회)|자매|님|목사|전도사|집사|성함|이름|담당|연락|문의|전화|카톡|카카오|휴대폰|핸드폰|개인기도|기도요청|장로|권사|간사|사모|순장|팀장|이메일|기도제목|진단명|개인정보|birthday|roster|contact|pastor|missionary|volunteerlist|cellphone|phone:|e-?mail|@|[<[\]>]|(?:\d[\s().+-]*){9}/i;

export function privacyCheck(host: Host) {
  const compact = (s: string) => s.normalize("NFKC").replace(/\s/g, "").toLowerCase();
  const names = [host.birthdays, host.guests, host.graduates, host.readers]
    .flatMap(value => normalizeRoster(value).split(/[,;]/))
    .map(value => compact(value).replace(/(?:형제|자매)님?$|님$/, ""))
    .filter(Boolean);
  return (s: string) => {
    const value = compact(s);
    return reserved.test(value) || incomplete.test(s) ||
      /(?:^|[\s:：])[가-힣]{2,4}(?:[,，·ㆍ•、]\s*[가-힣]{2,4})+(?:\s|$)/.test(s) ||
      names.some(name => value.includes(name));
  };
}

// Absolute paragraph indices let us patch only approved bodies, even when a
// script contains custom lines or the same title appears in both sections.
function eligible(text: string, host: Host) {
  const privateText = privacyCheck(host);
  if (privateText(host.instructions)) return [];
  let phase: Candidate["phase"] = "start";
  const items: PolishItem[] = [];
  const seen = new Set<string>(), repeated = new Set<string>();
  for (const [index, block] of text.split("\n\n").entries()) {
    if (block === divider) { phase = "end"; continue; }
    if (!isItem(block) || (phase === "end" && !host.closing)) continue;
    const newline = block.indexOf("\n");
    const title = block.slice(0, newline).replace(/^\d+\. /, "");
    const key = phase + ":" + title;
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
    const line = block.slice(newline + 1);
    if (!transition.test(line)) continue;
    const body = line.replace(transition, "");
    if (!body.trim() || body.length > 1200 || title.length > 120 || privateText(title + "\n" + body)) continue;
    items.push({ id: String(index), phase, title, body });
  }
  return items.filter(item => !repeated.has(item.phase + ":" + item.title));
}

export function polishCandidates(text: string, host: Host): Candidate[] {
  return eligible(text, host).map(({ id, title, phase }) => ({ id, title, phase }));
}

// Build a minimal provider payload from the server's current source only.
// Never send edited paragraphs, the draft, or any host roster to the provider.
export function polishSources(text: string, host: Host, rows: Notice[], ids: string[]): PolishItem[] {
  const selected = new Set(ids);
  const items: PolishItem[] = [];
  for (const { id, phase, title, body } of eligible(text, host)) {
    if (!selected.has(id)) continue;
    const matches = rows.filter(row => row.phase === phase && row.title === title);
    if (matches.length !== 1) continue;
    const source = introduce(title,matches[0].body) + matches[0].body.trim().split(/\r?\n/).map(spokenLine).filter(Boolean).join("\n");
    if (body === source) items.push({ id, phase, title, body: source });
  }
  return items;
}

export function scheduleAndLinks(body: string) {
  return (body.match(/(?:[월화수목금토일]요일|주일|이번\s*주|다음\s*주|다다음\s*주|\([월화수목금토일]\)|(?:https?:\/\/|www\.)\S+)/gi) ?? []).join("|");
}

export function applyPolish(text: string, host: Host, items: PolishItem[], suggestions: Suggestion[]) {
  const pending = new Map(items.map(item => [item.id, item]));
  const blocks = text.split("\n\n");
  const privateText = privacyCheck(host);
  let accepted = 0;
  for (const suggestion of suggestions) {
    const item = pending.get(suggestion.id);
    if (!item) return null;
    pending.delete(item.id);
    const body = suggestion.text.trim();
    if (suggestion.warnings.length || !body || body.length > 1500 || privateText(body) ||
        /\r|\n\s*\n|^\d+\. /m.test(body) || transition.test(body) ||
        !sameFacts(item.body, body) || scheduleAndLinks(item.body) !== scheduleAndLinks(body)) continue;
    const index = Number(item.id);
    blocks[index] = blocks[index].slice(0, -item.body.length) + body;
    accepted++;
  }
  if (!accepted || pending.size) return null;
  const proposed = blocks.join("\n\n");
  return proposed.length <= 30000 ? proposed : null;
}
