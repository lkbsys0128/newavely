import { createClient } from "@/lib/supabase/server";
import { avatarPathPattern } from "@/lib/member-avatar";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!avatarPathPattern.test(path)) return new Response(null, { status: 404, headers });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 404, headers });
  // Storage RLS checks current registration and the existing member-detail boundary.
  const { data, error } = await supabase.storage.from("member-avatars").download(path);
  if (error || !data) return new Response(null, { status: 404, headers });
  return new Response(data, { headers: { ...headers, "Content-Type": "image/jpeg", "Content-Disposition": "inline" } });
}
