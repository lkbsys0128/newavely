// Offline only. Write to a private terminal, never to CI logs or the repo.
import {readFileSync} from "node:fs";
import {channel} from "../supabase/functions/nw-ads-v2/channel.ts";
const c=channel(key=>process.env[key]);
const vars={LANE:c.lane,NAME:c.lane==="preview"?"Preview":"Production",
  REF:new URL(c.endpoint).hostname.split(".")[0],FROM:c.sender,TO:c.recipient,TITLE:c.title,MARKER:c.marker};
const input=readFileSync(new URL("../docs/approved-slides-worker.template.md",import.meta.url),"utf8");
const rendered=input.replace(/\{\{([A-Z]+)\}\}/g,(_,key)=>{
  if(!Object.hasOwn(vars,key))throw Error("Unexpected placeholder");
  return vars[key];
});
if(rendered.includes("{{")||rendered.includes("nw_approved_pv")||rendered.includes("Approved v1"))throw Error("Template mismatch");
process.stdout.write(rendered);
