"use client";

import { useId, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { UserRound, Cross, Church, BookOpen, Fish, Wheat, Grape, Heart, HandHeart, Flame, Sunrise, Rainbow, Anchor, Crown, Star, Gift, Music, ShieldCheck, Footprints, Lamp, Sprout, Check, Pencil, X, type LucideIcon } from "lucide-react";
import { useLanguage } from "./language-provider";
import { IconAction } from "./action-tools";
import { avatarFrames, createMemberAvatar, getAvatarAppearance, getAvatarIllustration, illustratedAvatars, type AvatarFrame, type MemberAvatar as Avatar, type AvatarPreset, type LegacyAvatarPreset } from "@/lib/member-avatar";
import { saveMyAvatar } from "@/app/profile/avatar-actions";
import type { Member } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n";

const legacyPresets: Record<LegacyAvatarPreset, { icon: LucideIcon; label: MessageKey; tone: string }> = {
  default: { icon: UserRound, label: "profileAvatarDefault", tone: "neutral" },
  cross: { icon: Cross, label: "avatarCross", tone: "rose" }, church: { icon: Church, label: "avatarChurch", tone: "sky" },
  bible: { icon: BookOpen, label: "avatarBible", tone: "mint" }, fish: { icon: Fish, label: "avatarFish", tone: "sky" },
  wheat: { icon: Wheat, label: "avatarWheat", tone: "gold" }, grapes: { icon: Grape, label: "avatarGrapes", tone: "lilac" },
  heart: { icon: Heart, label: "avatarHeart", tone: "rose" }, prayer: { icon: HandHeart, label: "avatarPrayer", tone: "rose" },
  flame: { icon: Flame, label: "avatarFlame", tone: "gold" }, sunrise: { icon: Sunrise, label: "avatarSunrise", tone: "gold" },
  rainbow: { icon: Rainbow, label: "avatarRainbow", tone: "lilac" }, anchor: { icon: Anchor, label: "avatarAnchor", tone: "sky" },
  crown: { icon: Crown, label: "avatarCrown", tone: "gold" }, star: { icon: Star, label: "avatarStar", tone: "gold" },
  gift: { icon: Gift, label: "avatarGift", tone: "rose" }, praise: { icon: Music, label: "avatarPraise", tone: "lilac" },
  shield: { icon: ShieldCheck, label: "avatarShield", tone: "sky" }, footsteps: { icon: Footprints, label: "avatarFootsteps", tone: "mint" },
  lamp: { icon: Lamp, label: "avatarLamp", tone: "gold" }, sprout: { icon: Sprout, label: "avatarSprout", tone: "mint" },
};

const collections = {
  bible: { label: "profileAvatarBible", groups: [
    { category: "person", label: "profileAvatarBiblePeople" },
    { category: "scene", label: "profileAvatarBibleScenes" },
    { category: "symbol", label: "profileAvatarBibleSymbols" },
  ] },
  newave: { label: "profileAvatarNewave", groups: [
    { category: "worship", label: "profileAvatarWorship" },
    { category: "community", label: "profileAvatarCommunity" },
  ] },
  creation: { label: "profileAvatarCreation", groups: [
    { category: "animal", label: "profileAvatarAnimals" }, { category: "nature", label: "profileAvatarNature" },
  ] },
  everyday: { label: "profileAvatarEveryday", groups: [
    { category: "hobby", label: "profileAvatarHobbies" }, { category: "daily", label: "profileAvatarDailyLife" },
  ] },
} as const;

function collectionFor(preset: AvatarPreset) {
  const [prefix] = preset.split("-", 1);
  return Object.hasOwn(collections, prefix) ? collections[prefix as keyof typeof collections] : collections.bible;
}

export function MemberAvatar({ value, size = "small" }: { value?: unknown; size?: "small" | "large" }) {
  const { preset, frame } = getAvatarAppearance(value);
  const illustration = getAvatarIllustration(preset);
  const [failedSrc, setFailedSrc] = useState<string>();
  if (illustration && failedSrc !== illustration.src) {
    return <span className={`member-avatar member-avatar-art ${size}`} data-avatar-frame={frame} aria-hidden="true">
      <Image src={illustration.src} width={256} height={256} alt="" unoptimized onError={() => setFailedSrc(illustration.src)} />
    </span>;
  }

  const { icon: Icon, tone } = legacyPresets[preset as LegacyAvatarPreset] ?? legacyPresets.default;
  return <span className={`member-avatar faith-avatar ${size} avatar-${tone}`} data-avatar-frame={frame} aria-hidden="true"><Icon strokeWidth={1.7} />{!illustration && preset !== "default" ? <span className="avatar-sparkle">+</span> : null}</span>;
}

const frameLabels: Record<AvatarFrame, MessageKey> = {
  thin: "profileAvatarFrameThin",
  bold: "profileAvatarFrameBold",
  double: "profileAvatarFrameDouble",
};

export function MemberProfilePeek({ member, onOpen }: { member: Member; onOpen: () => void }) {
  const { t } = useLanguage(); const id = useId(); const [peek, setPeek] = useState(false);
  return <span className="member-profile-peek" onMouseEnter={() => setPeek(true)} onMouseLeave={() => setPeek(false)} onFocus={() => setPeek(true)} onBlur={() => setPeek(false)} onKeyDown={(event) => { if (event.key === "Escape") setPeek(false); }}>
    <button type="button" className="member-avatar-trigger" aria-label={`${member.displayName} · ${t("profileView")}`} aria-describedby={peek ? id : undefined} onClick={(event) => { event.stopPropagation(); setPeek(false); onOpen(); }}><MemberAvatar value={member.customFields.profile_avatar} /></button>
    {peek ? <span className="member-profile-peek-label" id={id} role="tooltip"><MemberAvatar value={member.customFields.profile_avatar} size="large" /><strong>{member.displayName}</strong><span>{member.groupName}</span></span> : null}
  </span>;
}

export function ProfileAvatarEditor({ value }: { value: unknown }) {
  const { t, locale } = useLanguage(); const router = useRouter(); const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<Avatar | null>(null);
  const current = getAvatarAppearance(saved ?? value);
  const [preset, setPreset] = useState<AvatarPreset>(current.preset);
  const [frame, setFrame] = useState(current.frame);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [pending, startTransition] = useTransition(); const titleId = useId();
  const [collection, setCollection] = useState(() => collectionFor(current.preset));
  const selection = getAvatarIllustration(preset);
  const category = selection && collectionFor(preset).groups.find(group => group.category === selection.category);
  const subtitle = selection && ("scripture" in selection ? selection.scripture[locale] : category && t(category.label));
  const selectionName = selection?.label[locale] ?? t((legacyPresets[preset as LegacyAvatarPreset] ?? legacyPresets.default).label);
  const changed = preset !== current.preset || frame !== current.frame;
  function close() { if (!pending) dialog.current?.close(); }
  return <div className="profile-avatar-editor">
    <button type="button" className="member-avatar-trigger" aria-label={t("profileAvatarEdit")} title={t("profileAvatarEdit")} onClick={() => {
      setMessage(null);
      setPreset(current.preset);
      setFrame(current.frame);
      setCollection(collectionFor(current.preset));
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    }}><MemberAvatar value={saved ?? value} size="large" /><Pencil size={14} className="avatar-edit-badge" aria-hidden="true" /></button>
    <dialog ref={dialog} className="avatar-dialog" lang={locale} aria-labelledby={titleId} onCancel={(event) => { if (pending) event.preventDefault(); }} onClick={(event) => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close(); } }}>
      <div className="avatar-dialog-heading"><h2 id={titleId}>{t("profileAvatar")}</h2><IconAction label={t("profileAvatarCancel")} onClick={close} disabled={pending}><X size={20} /></IconAction></div>
      <form onSubmit={(event) => { event.preventDefault(); if (pending || !changed) return; startTransition(async () => {
        try {
          const form = new FormData(); form.set("expected", JSON.stringify(saved ?? value ?? null)); form.set("preset", preset);
          if (frame) form.set("frame", frame);
          const result = await saveMyAvatar(form); setMessage(result.message);
          if (result.ok && result.avatar) { setSaved(result.avatar); dialog.current?.close(); router.refresh(); }
        } catch { setMessage("profileAvatarFailed"); }
      }); }}>
        <div className="avatar-editor-preview" aria-live="polite">
          <MemberAvatar value={createMemberAvatar(preset, frame)} size="large" />
          <div><strong>{selectionName}</strong>{subtitle && <small>{subtitle}</small>}</div>
        </div>
        <section className="avatar-picker-group" aria-labelledby={`${titleId}-frames`}>
          <h3 id={`${titleId}-frames`}>{t("profileAvatarFrame")}</h3>
          <div className="avatar-frame-options" role="group" aria-labelledby={`${titleId}-frames`}>
            {[undefined, ...avatarFrames].map(option => (
              <button key={option ?? "none"} type="button" aria-pressed={option === frame} disabled={pending}
                onClick={() => setFrame(option)}>
                <span className="avatar-frame-sample" data-avatar-frame={option} aria-hidden="true" />
                {t(option ? frameLabels[option] : "profileAvatarFrameNone")}
              </button>
            ))}
          </div>
        </section>
        <div className="avatar-collections" role="group" aria-label={t("profileAvatarCollection")}>
          {Object.values(collections).map(option => <button type="button" key={option.label} aria-pressed={option === collection}
            disabled={pending} onClick={() => setCollection(option)}>{t(option.label)}</button>)}
        </div>
        {collection.groups.map(({ category, label }) => (
          <section className="avatar-picker-group" aria-labelledby={`${titleId}-${category}`} key={category}>
            <h3 id={`${titleId}-${category}`}>{t(label)}</h3>
            <div className="avatar-presets">
              {illustratedAvatars.filter(avatar => avatar.category === category).map(avatar => (
                <button type="button" key={avatar.preset} aria-label={avatar.label[locale]} title={avatar.label[locale]}
                  aria-pressed={preset === avatar.preset} disabled={pending} onClick={() => setPreset(avatar.preset)}>
                  <MemberAvatar value={{ kind: "preset", preset: avatar.preset }} />
                  {preset === avatar.preset && <Check className="avatar-selection-check" size={12} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </section>
        ))}
        <button type="button" className="avatar-reset" disabled={pending} aria-pressed={preset === "default"} onClick={() => setPreset("default")}><UserRound size={16} aria-hidden="true" />{t("profileAvatarDefault")}</button>
        <p className="meta">{t("profileAvatarPrivacy")}</p>
        {message ? <p role="status">{t(message)}</p> : null}
        <div className="avatar-dialog-actions"><button type="button" className="secondary-button" onClick={close} disabled={pending}>{t("profileAvatarCancel")}</button><button className="primary-button" type="submit" disabled={pending || !changed}>{t(pending ? "profileAvatarSaving" : "profileAvatarSave")}</button></div>
      </form>
    </dialog>
    {message === "profileAvatarSaved" ? <span className="sr-only" role="status">{t(message)}</span> : null}
  </div>;
}
