"use client";

import { bulletinShareText } from "@/lib/content-share-text";
import type { BulletinContent } from "@/lib/bulletin-content";
import type { PublicLink } from "@/lib/public-links";
import { useLanguage } from "./language-provider";
import { BulletinShare } from "./prayer-share";
import { WebBulletinDocument } from "./web-bulletin";

export function PublicBulletinReader({ title, date, content, englishSermon, memberSpace, links, linksError }: {
  title: string; date: string; content: BulletinContent; englishSermon: boolean;
  memberSpace: boolean; links: PublicLink[]; linksError: string;
}) {
  const { locale } = useLanguage();
  return <WebBulletinDocument initialPanelOnly mainTitle sharePublished viewer={memberSpace ? "guest" : undefined}
    title={title} date={date} content={content} publishedEnglishSermon={englishSermon}
    links={links} linksError={linksError}
    shareAction={<BulletinShare getText={() => bulletinShareText(title, date, content, locale)} />} />;
}
