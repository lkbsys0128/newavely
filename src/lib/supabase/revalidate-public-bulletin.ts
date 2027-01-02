import "server-only";
import { revalidatePath, updateTag } from "next/cache";
import { publicBulletinPath } from "@/lib/public-bulletin-route";
import { bulletinEditionTag } from "@/lib/supabase/cached-public-read";

export function revalidatePublicBulletin() {
  updateTag(bulletinEditionTag);
  revalidatePath(publicBulletinPath);
}
