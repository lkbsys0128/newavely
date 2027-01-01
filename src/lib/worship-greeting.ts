import { greeting, hasSermon, sermonGreetingPlaceholder, type Host } from "./worship-mc";
import { adsConfirmed, scriptAdsSource, scriptSource } from "./worship-materials";
import type { Week } from "./weekly-worship";

// Only a single, identifiable line before the opening advertisements may be
// replaced. Never split/recombine the entire script or normalize manual edits.
export function greetingTarget(text:string) {
  if (!text.startsWith("할렐루야!")) return undefined;
  const lines=text.split("\n");
  let offset=0;
  const targets:{start:number;end:number;line:string}[]=[];
  for (const raw of lines) {
    const line=raw.replace(/\r$/,"");
    if (/^\s*\d+\. |^\[예배 후 광고\]$/.test(line)) break;
    if (line===sermonGreetingPlaceholder ||
        /^우리 양옆과 앞뒤에 계신 성도님들과 ['‘“].+['’”]라고 인사 나누시겠습니다\.$/.test(line)) {
      targets.push({start:offset,end:offset+line.length,line});
    }
    offset+=raw.length+1;
  }
  return targets.length===1 ? targets[0] : undefined;
}

// Source identity is separate from sermon identity. Old pending editions
// already recorded the exact source revision in their composite basis.
export function sameGreetingAds(week:Week,host:Host) {
  const source=scriptSource(week), ads=scriptAdsSource(week);
  return !!source && (host.source===source || (!!ads && host.adsSource===ads) ||
    (!adsConfirmed(week) && host.source.startsWith("draft:"+(week.sourceRevision ?? 0)+":")));
}

export function applyScriptGreeting(week:Week,text:string,host:Host,topic:string,verifiedAds:boolean) {
  const target=greetingTarget(text);
  const sermon=week.sermonInfo;
  if (!target || !hasSermon(sermon) || !sermon || !topic.trim()) return null;
  const currentSource=scriptSource(week);
  if (!currentSource) return null;
  const fields={...host,title:sermon.title,passage:sermon.passage,greeting:topic.trim(),
    ...(verifiedAds ? {source:currentSource,adsSource:scriptAdsSource(week)} : {})};
  const next=greeting(fields);
  const updated=text.slice(0,target.start)+next+text.slice(target.end);
  if (!next || updated.length>30000) return null;
  return {text:updated,host:fields,before:target.line,after:next,needsAdsReview:!verifiedAds,week};
}

type GreetingProposal = NonNullable<ReturnType<typeof applyScriptGreeting>>;
function greetingBasis(week: Week) {
  return JSON.stringify([week.day, week.tasks.script?.revision ?? 0, scriptSource(week),
    scriptAdsSource(week), week.sermonInfo?.title, week.sermonInfo?.passage, adsConfirmed(week)]);
}

// The AI response contains the original text for verification only. Rebase
// its one-line patch onto the current text, leaving every other byte intact.
export function rebaseScriptGreeting(proposal: GreetingProposal, request: {week: Week; host: Host},
  current: {week: Week; host: Host; text: string}): GreetingProposal | null {
  const {week, host, text} = current;
  if (greetingBasis(week) !== greetingBasis(request.week) ||
      proposal.week.day !== week.day || (proposal.week.tasks.script?.revision ?? 0) !== (week.tasks.script?.revision ?? 0) ||
      (["source", "adsSource", "title", "passage", "greeting"] as const).some(key => host[key] !== request.host[key])) return null;
  const target = greetingTarget(text);
  if (!target || target.line !== proposal.before) return null;
  const next = applyScriptGreeting(proposal.week, text, host, proposal.host.greeting, !proposal.needsAdsReview);
  return next?.after === proposal.after ? next : null;
}
