import { prepareBulletinCandidate } from "@/lib/bulletin-preparation";
import type { BulletinProgressEvent } from "@/lib/bulletin-progress-client";

export const maxDuration = 180;

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
  if (Number(request.headers.get("content-length")) > 260_000) return new Response(null, { status: 413 });
  let input: unknown;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body) > 260_000) return new Response(null, { status: 413 });
    input = JSON.parse(body);
  } catch { return new Response(null, { status: 400 }); }

  const encoder = new TextEncoder();
  let connected = true;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: BulletinProgressEvent) => {
        if (connected) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      void (async () => {
        try {
          const result = await prepareBulletinCandidate(input, (stage) => send({ stage }));
          send({ result });
        } catch {
          send({ result: { error: "sermonGenerateFailed" } });
        } finally {
          if (connected) controller.close();
        }
      })();
    },
    cancel() { connected = false; },
  });
  return new Response(stream, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "private, no-store", Vary: "Cookie",
  } });
}
