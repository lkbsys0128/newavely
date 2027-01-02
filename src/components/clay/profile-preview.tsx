import { useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useLanguage } from "../language-provider";
import { MemberCardContent, useMemberCard } from "../member-card";
import css from "./room.module.css";

const sideBySide = "(min-width: 960px)";
function watchWidth(notify: () => void) {
  const query = window.matchMedia(sideBySide);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

// Render the same card as a name tap without publishing the layout or
// attaching it to the shared profile response. Only the owner can preview it.
export function ProfilePreview({ memberId, dismiss, children }: {
  memberId?: string; dismiss: () => void; children: ReactNode;
}) {
  const { locale, t } = useLanguage();
  const en = locale === "en";
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const sheet = useSyncExternalStore(watchWidth, () => !window.matchMedia(sideBySide).matches, () => false);
  const { profile, failed } = useMemberCard(memberId);
  const label = en ? "Profile card preview" : "프로필 카드 미리보기";

  useLayoutEffect(() => {
    if (!sheet) return;
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, [sheet]);

  const content = <MemberCardContent id={id} name={t("uiProfile")} failed={failed} dismiss={dismiss} cover={children}
    subtitle={memberId ? (en ? "Only you can see this preview" : "나만 보는 미리보기") : (en ? "Sample profile" : "프로필 카드 예시")}
    profile={memberId ? profile : {
      name: en ? "Haneul Kim" : "김하늘", avatar: {kind: "preset", preset: "bible-david"},
      ministries: [en ? "Worship team" : "찬양팀"], group: en ? "Olive group" : "올리브순",
      message: en ? "I’m thankful for the friends who sang with me today." : "오늘도 함께 찬양할 수 있어서 감사해요.",
    }} />;

  const className = `profile-card ${css.coverCard}`;
  if (sheet) return <dialog ref={dialog} className={className} aria-label={label} lang={locale}
    onCancel={e=>{e.preventDefault(); dismiss();}}
    onClick={e=>{
      if (e.target !== e.currentTarget) return;
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dismiss();
    }}>
    {content}
  </dialog>;

  return <aside className={css.preview} aria-label={label} onKeyDown={e=>{if(e.key==="Escape") dismiss();}}>
    <div className={className}>{content}</div>
  </aside>;
}
