// A deployment owns exactly one channel. No default route or user-selected address.
const preview = "xghrctxjtjnnhnpqvzav";
const mail = /^[a-z0-9._+-]{1,64}@gmail\.com$/;
const job = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type ReadEnv = (key: string) => string | undefined;

export function channel(env: ReadEnv) {
  const lane = env("NW_SLIDES_LANE");
  if (lane !== "production" && lane !== "preview") throw Error("LANE");
  const transport = env("NW_SLIDES_TRANSPORT") ?? "http";
  if (transport !== "http" && transport !== "queue") throw Error("TRANSPORT");
  if (transport === "queue" && !/^[a-f0-9]{64}$/.test(env("NW_SLIDES_QUEUE_WORKER_SECRET") ?? "")) throw Error("SETUP");
  const live = lane === "production";
  const ref = live ? env("NW_SLIDES_PRODUCTION_REF") : preview;
  if (!ref || !/^[a-z]{20}$/.test(ref) || live === (ref === preview)) throw Error("PROJECT");
  const endpoint = "https://" + ref + ".supabase.co";
  if (env("SUPABASE_URL") !== endpoint || env("NW_SLIDES_ENABLED") !== lane ||
      env("ROLE_LAB_ENABLED") === "true") throw Error("DISABLED");
  const prefix = live ? "NW_SLIDES_PROD_" : "NW_SLIDES_PV_";
  const sender = env(prefix + "FROM"), recipient = env(prefix + "TO");
  if (!sender || !recipient || sender === recipient || !mail.test(sender) || !mail.test(recipient))
    throw Error("MAIL");
  return {lane, transport, endpoint, sender, recipient, passwordKey: prefix + "GMAIL_APP_PASSWORD",
    bucket: live ? "nw-slides-prod-v2" : "nw-slides-preview-v2",
    title: "Newavely Slides " + (live ? "PRODUCTION" : "PREVIEW") + " Approved v2 ",
    marker: "NEWAVELY-SLIDES-" + (live ? "PROD" : "PV") + "-APPROVED-V2 "};
}
export type Channel = ReturnType<typeof channel>;
export function envelope(c: Channel, id: string) {
  if (!job.test(id)) throw Error("ID");
  return {subject:c.title + id, text:c.marker + id};
}

// This is a matcher for normalized, trusted Gmail receipt attributes, never a raw MIME parser.
// A worker must derive authentication from Google's receiving headers, not the message body.
export function match(c: Channel, event: {message:string; inbox:boolean; from:string; to:string;
  googleSpf:boolean; googleDkim:boolean; plain:string; subject:string}) {
  if (!/^[a-f0-9]{12,32}$/.test(event.message) || event.inbox !== true ||
    event.from !== c.sender || event.to !== c.recipient || event.googleSpf !== true ||
    event.googleDkim !== true || !event.subject.startsWith(c.title)) return null;
  const id = event.subject.slice(c.title.length);
  return job.test(id) && event.plain.trim() === c.marker + id ? id : null;
}
