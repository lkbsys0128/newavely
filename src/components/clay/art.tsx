import { gifts } from "./catalog";
import css from "./room.module.css";

// The first atlas has a faint matte (alpha 13/255, locally 26/255).
// Remove just the low end before the parent casts its selection shadow.
// Above 3/8 opacity the transfer is the identity. Leave the other atlases alone.
export function ClayCutout() {
  return <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
    <defs>
      <filter id="clay-cutout" colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncA type="table" tableValues="0 0 0.22 0.375 0.5 0.625 0.75 0.875 1" />
        </feComponentTransfer>
      </filter>
    </defs>
  </svg>;
}

export function Figure({ id, placed = false }: { id: number; placed?: boolean }) {
  const [x, y, w, h] = gifts[id].box;
  return <span className={css.art} aria-hidden="true" style={{
    backgroundImage: "url(/newave/clay/" + Math.floor(id / 30) + ".webp)",
    backgroundPosition: (100 * x / (1374 - w)) + "% " + (100 * y / (1145 - h)) + "%",
    backgroundSize: 137400 / w + "% " + 114500 / h + "%",
    filter: id < 30 ? "url(#clay-cutout)" : undefined,
    width: placed ? "100%" : Math.min(100, 100 * w / h) + "%",
    height: placed ? "100%" : Math.min(100, 100 * h / w) + "%",
  }} />;
}

export function GiftFrame({ id }: { id: number }) {
  const { kind, box: [, , width, height] } = gifts[id];
  const frame = kind === 1 ? "arch" : kind === 2 ? "oval" : kind === 3 ? "leaf"
    : width > height * 1.18 ? "wide" : kind === 5 ? "gable"
    : height > width * 1.15 ? "tall" : "medallion";
  return <span className={css.frame} data-frame={frame} aria-hidden="true"><Figure id={id} /></span>;
}

export function nameOf(id: number, en: boolean) {
  return en ? gifts[id].en : gifts[id].name;
}
