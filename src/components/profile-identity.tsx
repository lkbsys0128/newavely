"use client";

import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "./language-provider";

export function ProfileIdentity({ avatar, cover, name, affiliation, onSampleEdit }: {
  avatar: ReactNode;
  cover?: ReactNode;
  name: ReactNode;
  affiliation: string;
  onSampleEdit?: () => void;
}) {
  const { locale } = useLanguage();
  const edit = <><Pencil size={16} aria-hidden />{locale === "ko" ? "마이룸 꾸미기" : "Edit my room"}</>;
  return <header className="self-profile-identity" data-room={cover ? "true" : undefined}>
    {cover ? <div className="self-profile-banner">
      {cover}
      {avatar}
      {onSampleEdit ? <button type="button" className="self-room-edit" onClick={onSampleEdit}>{edit}</button> :
        <Link className="self-room-edit" prefetch={false} href="/profile?room=garden">{edit}</Link>}
    </div> : avatar}
    <h1>{name}</h1>
    <p>{affiliation}</p>
  </header>;
}
