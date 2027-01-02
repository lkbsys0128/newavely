import "server-only";
import { bulletinEditionTag, cachedPublicRead } from "@/lib/supabase/cached-public-read";
import { validBulletinDate, type Bulletin } from "@/lib/bulletin";

export type AnonymousBulletin = Bulletin & { hasEnglishSermon?: boolean };

// Share only the anonymous RPC's published projection, never a history or draft result.
export const getAnonymousBulletin = cachedPublicRead(bulletinEditionTag, async (supabase): Promise<AnonymousBulletin | null> => {
  const { data, error } = await supabase.rpc("get_public_bulletin");
  if (error) throw new Error("Public bulletin unavailable");
  if (data == null) return null;
  const { title, event_date, image_path, version, content, published } = data;
  if (published !== true || typeof title !== "string" || typeof event_date !== "string" ||
    !validBulletinDate(event_date) || typeof image_path !== "string" || !Number.isInteger(version) ||
    (content != null && !Array.isArray(content.sections))) throw new Error("Invalid public bulletin");
  if (image_path || !content) return { title, event_date, image_path, version, content, published };
  const { englishSermon, ...readerContent } = content;
  return { title, event_date, image_path, version, content: readerContent, published, hasEnglishSermon: Boolean(englishSermon?.text) };
}, "public-bulletin-page-v2");
