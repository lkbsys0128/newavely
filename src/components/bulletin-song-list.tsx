"use client";

import { ExternalLink, Search } from "lucide-react";
import type { BulletinRow } from "@/lib/bulletin-content";
import { bulletinSongs } from "@/lib/bulletin-week";
import { useLanguage } from "./language-provider";
import styles from "./bulletin-week.module.css";

export function BulletinSongList({ row, songs = bulletinSongs(row) }: {
  row: BulletinRow;
  songs?: ReturnType<typeof bulletinSongs>;
}) {
  const { t, locale } = useLanguage();
  if (!songs.length) return null;
  return (
    <ul className={styles.songs} lang={locale}>
      {songs.map(({ title, en, href, search }, i) => {
        const Icon = search ? Search : ExternalLink;
        return (
          <li key={i}>
            <a href={href} target="_blank" rel="noopener noreferrer">
              <span dir="auto">{locale === "en" && en || title}</span>
              <span className={styles.action}>
                <Icon size={16} aria-hidden />
                {search ? t("bulletinSongSearch") : row.linkLabel?.trim() || t("bulletinSongOpen")}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
