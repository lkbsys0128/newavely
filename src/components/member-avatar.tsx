"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { UserRound, Smile, Sprout, Sun, Flower2, Star, Camera, X } from "lucide-react";
import { useLanguage } from "./language-provider";
import { IconAction } from "./action-tools";
import { avatarPresets, parseMemberAvatar, type MemberAvatar as Avatar, type AvatarPreset } from "@/lib/member-avatar";
import { saveMyAvatar } from "@/app/profile/avatar-actions";
import type { Member } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n";

const presets = { default: { icon: UserRound, label: "profileAvatarDefault" }, smile: { icon: Smile, label: "profileAvatarSmile" }, sprout: { icon: Sprout, label: "profileAvatarSprout" }, sun: { icon: Sun, label: "profileAvatarSun" }, flower: { icon: Flower2, label: "profileAvatarFlower" }, star: { icon: Star, label: "profileAvatarStar" } } as const;

export function MemberAvatar({ value, size = "small" }: { value?: unknown; size?: "small" | "large" }) {
  const avatar = parseMemberAvatar(value);
  const [failedPath, setFailedPath] = useState("");
  if (avatar.kind === "photo" && failedPath !== avatar.path) return <span className={`member-avatar ${size}`}><Image unoptimized src={`/api/member-avatar?path=${encodeURIComponent(avatar.path)}`} width={size === "large" ? 72 : 36} height={size === "large" ? 72 : 36} alt="" loading="lazy" onError={() => setFailedPath(avatar.path)} /></span>;
  const preset = avatar.kind === "preset" ? avatar.preset : "default";
  const Icon = presets[preset].icon;
  return <span className={`member-avatar ${size} avatar-${preset}`} aria-hidden="true"><Icon strokeWidth={1.7} /></span>;
}

export function MemberProfilePeek({ member, onOpen }: { member: Member; onOpen: () => void }) {
  const { t } = useLanguage();
  const id = useId();
  const [peek, setPeek] = useState(false);
  return <span className="member-profile-peek" onMouseEnter={() => setPeek(true)} onMouseLeave={() => setPeek(false)} onFocus={() => setPeek(true)} onBlur={() => setPeek(false)} onKeyDown={(event) => { if (event.key === "Escape") setPeek(false); }}>
    <button type="button" className="member-avatar-trigger" aria-label={`${member.displayName} · ${t("profileView")}`} aria-describedby={peek ? id : undefined} onClick={(event) => { event.stopPropagation(); setPeek(false); onOpen(); }}><MemberAvatar value={member.customFields.profile_avatar} /></button>
    {peek ? <span className="member-profile-peek-label" id={id} role="tooltip"><MemberAvatar value={member.customFields.profile_avatar} size="large" /><strong>{member.displayName}</strong><span>{member.groupName}</span></span> : null}
  </span>;
}

async function preparePhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("image")), "image/jpeg", .85));
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } finally { bitmap.close(); }
}

export function ProfileAvatarEditor({ value }: { value: unknown }) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Avatar | null>(null);
  const current = saved ?? parseMemberAvatar(value);
  const [preset, setPreset] = useState<AvatarPreset>(current.kind === "preset" ? current.preset : "default");
  const [photo, setPhoto] = useState<File | null>(null);
  const [changed, setChanged] = useState(false);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [pending, startTransition] = useTransition();
  const titleId = useId();
  function close() { if (!pending) { dialog.current?.close(); setPhoto(null); setPreview(""); } }
  return <div className="profile-avatar-editor">
    <button type="button" className="member-avatar-trigger" aria-label={t("profileAvatarEdit")} title={t("profileAvatarEdit")} onClick={() => { setMessage(null); setChanged(false); setPreset(current.kind === "preset" ? current.preset : "default"); dialog.current?.showModal(); }}><MemberAvatar value={current} size="large" /><Camera size={16} className="avatar-edit-badge" aria-hidden="true" /></button>
    <dialog ref={dialog} className="avatar-dialog" aria-labelledby={titleId} onCancel={(event) => { if (pending) event.preventDefault(); else close(); }} onClick={(event) => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close(); } }}>
      <div className="avatar-dialog-heading"><h2 id={titleId}>{t("profileAvatar")}</h2><IconAction label={t("profileAvatarCancel")} onClick={close} disabled={pending}><X size={20} /></IconAction></div>
      <form onSubmit={(event) => { event.preventDefault(); startTransition(async () => {
        if (!changed || pending) return;
        const form = new FormData(); form.set("expected", JSON.stringify(saved ?? value ?? null)); form.set("preset", preset);
        try {
          if (photo) form.set("photo", await preparePhoto(photo));
          const result = await saveMyAvatar(form); setMessage(result.message);
          if (result.ok && result.avatar) { setSaved(result.avatar); dialog.current?.close(); setPhoto(null); setPreview(""); router.refresh(); }
        } catch { setMessage("profileAvatarFailed"); }
      }); }}>
        <div className="avatar-editor-preview">{preview ? <Image unoptimized src={preview} width={96} height={96} alt={t("profileAvatar")} /> : <MemberAvatar value={changed ? { kind: "preset", preset } : current} size="large" />}</div>
        <div className="avatar-presets" role="group" aria-label={t("profileAvatar")}>{avatarPresets.map((item) => <button type="button" key={item} aria-label={t(presets[item].label)} title={t(presets[item].label)} aria-pressed={!photo && (changed || current.kind === "preset") && preset === item} disabled={pending} onClick={() => { setChanged(true); setPreset(item); setPhoto(null); setPreview(""); }}><MemberAvatar value={{ kind: "preset", preset: item }} /></button>)}</div>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png" hidden disabled={pending} onChange={(event) => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (!file) return;
          if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png"].includes(file.type)) { setMessage("profileAvatarInvalid"); return; }
          setPhoto(file); setChanged(true); setMessage(null);
          const reader = new FileReader(); reader.onload = () => setPreview(String(reader.result)); reader.readAsDataURL(file);
        }} />
        <button className="secondary-button" type="button" disabled={pending} onClick={() => fileInput.current?.click()}><Camera size={18} aria-hidden="true" />{t("profileAvatarUpload")}</button>
        <p className="meta">{t("profileAvatarHelp")}</p><p className="meta">{t("profileAvatarPrivacy")}</p>
        {message ? <p role="status">{t(message)}</p> : null}
        <div className="avatar-dialog-actions"><button type="button" className="secondary-button" onClick={close} disabled={pending}>{t("profileAvatarCancel")}</button><button className="primary-button" type="submit" disabled={pending || !changed}>{t(pending ? "profileAvatarSaving" : "profileAvatarSave")}</button></div>
      </form>
    </dialog>
    {message === "profileAvatarSaved" ? <span className="sr-only" role="status">{t(message)}</span> : null}
  </div>;
}
