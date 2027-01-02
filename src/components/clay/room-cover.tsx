"use client";

import type { Actor } from "@/lib/member-space";
import type { Room, Spot } from "@/lib/clay-room";
import { useLanguage } from "../language-provider";
import { PrivateBoundary, usePrivate } from "../member-space/common";
import { ClayCutout, Figure, nameOf } from "./art";
import { crossesEdge, depth, footprints, place } from "./placement";
import css from "./room.module.css";

export function zoneNames(en: boolean) {
  return en ? ["Shepherd’s hill","Field of promise","Royal garden","Sea of Galilee","Our village"] :
    ["목자의 언덕","약속의 들판","왕의 정원","갈릴리 호숫가","우리의 마을"];
}

// Reserve the lower-left corner for the overlapping portrait on narrow phones.
function nearPortrait([id, , x, y]: Spot) {
  const { width, height } = footprints[id];
  return x - width / 2 < 380 && y + height / 2 > 760;
}

export function Pieces({ shown, selected }: { shown: Spot[]; selected?: number | null }) {
  return <>
    {shown.map(([id,,x,y,flip])=><span key={id} data-piece={selected===undefined ? undefined : id}
      data-selected={selected===id} style={{
        left:x/10+"%",top:y/10+"%",width:footprints[id].width/10+"%",
        height:footprints[id].height/10+"%",transform:"translate(-50%, -50%) scaleX("+(flip?-1:1)+")",
      }}><Figure id={id} placed /></span>)}
  </>;
}

export function RoomScene({ shown, zone, en }: { shown: Spot[]; zone: number; en: boolean }) {
  return <div className={css.lawn} data-zone={zone} data-overhang={shown.some(crossesEdge)}>
    <div className={css.coverScene} role="img" data-inset={shown.some(nearPortrait)}
      aria-label={[zoneNames(en)[zone], ...shown.map(p=>nameOf(p[0],en))].join(", ")}>
      <Pieces shown={shown} />
    </div>
  </div>;
}

export function firstFurnishedZone(layout: Spot[]) {
  return layout.length ? Math.min(...layout.map(p=>p[1])) : 0;
}

export function SavedRoomCover({ layout }: { layout: Spot[] }) {
  const en = useLanguage().locale === "en";
  // Prefer the first furnished area, even if the member left area 1 empty.
  const zone = firstFurnishedZone(layout);
  const shown = layout.filter(p=>p[1]===zone).map(p=>place(...p)).sort((a,b)=>depth(a)-depth(b));
  return <div className={css.profileCover}>
    <ClayCutout />
    <RoomScene shown={shown} zone={zone} en={en} />
  </div>;
}

function ReadCover({ actor }: { actor: Actor }) {
  const en = useLanguage().locale === "en";
  const read = usePrivate<Pick<Room,"layout"> | {state: "legacy"}>(actor, "clay_room", {action: "read"});
  if (!read.data && !read.error) return <div className={css.waitCover} aria-busy="true" />;
  if (read.error || !read.data || "state" in read.data) {
    return <div className={css.waitCover} role="status">
      <button type="button" onClick={read.reload}>{en ? "Retry loading room" : "마이룸 다시 불러오기"}</button>
    </div>;
  }
  return <SavedRoomCover layout={read.data.layout} />;
}

// Mounted only on the owner's profile. Keep the layout out of member card data.
export function PrivateProfileCover({ actor }: { actor: Actor }) {
  return <PrivateBoundary key={actor.account + actor.member} actor={actor}><ReadCover actor={actor} /></PrivateBoundary>;
}
