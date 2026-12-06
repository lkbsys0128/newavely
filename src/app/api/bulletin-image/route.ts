import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!/^[0-9a-f-]{36}\.(jpg|png)$/.test(path)) return new Response(null, { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("bulletin-assets").createSignedUrl(path, 60);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "private, no-store" } });
}
