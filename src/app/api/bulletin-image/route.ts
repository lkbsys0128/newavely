import { createClient } from "@/lib/supabase/server";

const noStoreHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!/^[0-9a-f-]{36}\.(jpg|png)$/.test(path)) return new Response(null, { status: 404, headers: noStoreHeaders });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("bulletin-assets").createSignedUrl(path, 60);
  if (error || !data) return new Response(null, { status: 404, headers: noStoreHeaders });
  return new Response(null, { status: 302, headers: { ...noStoreHeaders, Location: data.signedUrl } });
}
