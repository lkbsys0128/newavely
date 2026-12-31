"use client";

import Link from "next/link";
import { BookOpen, ChevronRight, Church, HandHeart, Music2, NotebookPen } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Recommendation } from "@/lib/home-recommendation";
import styles from "./community-home.module.css";

const actions = {
  worship: [Church, "homeRecommendationWorship"],
  word: [BookOpen, "homeRecommendationWord"],
  songs: [Music2, "homeRecommendationSongs"],
  prayer: [HandHeart, "homeRecommendationPrayer"],
  apply: [NotebookPen, "homeRecommendationApply"],
  reflect: [BookOpen, "homeRecommendationReflect"],
} as const;

export function HomeRecommendation({ item, onActivate }: {
  item: Recommendation;
  onActivate?: () => void;
}) {
  const { locale, t } = useLanguage();
  const [Icon, label] = actions[item.kind];
  const content = <>
    <Icon size={21} strokeWidth={1.7} aria-hidden />
    <span>
      <small>{t("homeRecommendation")}</small>
      <strong>{t(label)}</strong>
    </span>
    <ChevronRight size={18} aria-hidden />
  </>;
  return onActivate
    ? <button className={styles.recommendation} lang={locale} type="button" onClick={onActivate}>{content}</button>
    : <Link className={styles.recommendation} lang={locale} href={item.href} prefetch={false}>{content}</Link>;
}
