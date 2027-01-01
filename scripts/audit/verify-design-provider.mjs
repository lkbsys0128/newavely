// Manual, finite integration check. No HTTP route or deployment hook.
// Input tuples represent only theme, title/body lengths, time, signup and phase.
// Never read an announcement source or persist a model response on the server.
import assert from "node:assert/strict";
import { appModuleLoader } from "../../test/helpers/load-app-module.mjs";

const [mode, expires, ...args] = process.argv.slice(2);
const weekly = mode === "--preview-week";
const live = weekly || mode === "--preview";
assert(live || mode === "--dry-run");
assert(args.length > 0 && args.length <= 7);
if (live) {
  assert(process.env.VERCEL_ENV === "preview" && process.env.ROLE_LAB_ENABLED !== "true");
  assert(process.env.BULLETIN_AI_ENABLED === "true" && process.env.BULLETIN_AI_MODEL === "gpt-5.4");
  assert(Boolean(process.env.OPENAI_API_KEY));
  assert(Number(expires) > Date.now() && Number(expires) <= Date.now()+30*60000);
}
const load = appModuleLoader({ globals: { fetch } });
const { brief, accepts } = load("src/app/worship/announcements/design-ideas.ts");
const { proposeStudioDesign, proposeStudioWeek } = load("src/lib/bulletin-generation-server.ts");
const allowed = new Set(["sky","desk","scripture","flowers","night","group","trip","letter"]);
const inputs = args.map(item => {
  const match = /^([a-z]+)-(\d{1,3})-(\d{1,4})-([01])([01])([01])$/.exec(item);
  assert(match);
  const [,theme,title,body,time,signup,closing] = match;
  assert(allowed.has(theme) && allowed.delete(theme));
  assert(+title > 0 && +title <= 120 && +body > 0);
  const seed = brief({theme,phase:closing==="1"?"end":"start",url:"",title:"",body:""},"auto");
  return {...seed,titleLength:+title,bodyLength:+body,hasTime:time==="1",signUp:signup==="1"};
});
if (!live) {
  console.log(JSON.stringify(inputs));
} else if (weekly) {
  try {
    assert(Date.now() < Number(expires));
    const plans = await proposeStudioWeek(inputs);
    assert(plans.length === inputs.length && plans.every((plan,i)=>accepts(inputs[i],plan)));
    console.log("WEEK_RESULT", JSON.stringify(plans));
  } catch (err) {
    const known = ["quota","provider_error","rate_limit","incomplete_output","not_configured","TimeoutError"];
    console.log("WEEK_STOP", known.find(e=>e===err?.message || e===err?.name) ?? "invalid_result");
    process.exitCode=1;
  }
} else {
  for (const [i,input] of inputs.entries()) {
    if (Date.now()>=Number(expires)) break;
    try {
      const plan = await proposeStudioDesign(input);
      assert(accepts(input,plan));
      console.log("DESIGN_RESULT",i+1,JSON.stringify(plan));
    } catch (err) {
      const errors = ["quota","provider_error","rate_limit","incomplete_output","not_configured","TimeoutError"];
      const failure = errors.find(e=>e===err?.message || e===err?.name);
      console.log("DESIGN_STOP",i+1,failure ?? "invalid_result");
      process.exitCode=1;
      break;
    }
  }
}
