import "server-only";
import { cachedPublicRead, publicLinksTag } from "@/lib/supabase/cached-public-read";
import { getPublicLinks } from "@/lib/public-links";

export const getAnonymousLinks = cachedPublicRead(publicLinksTag, getPublicLinks);
