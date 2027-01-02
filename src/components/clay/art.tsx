import { gifts } from "./catalog";
import css from "./room.module.css";
import { itemResolution } from "./item-resolution";

export function Figure({ id, placed = false, detail = false }: { id: number; placed?: boolean; detail?: boolean }) {
  const { extent, box: [, , w, h] } = gifts[id];
  const style = {
    width: placed ? "100%" : Math.min(100, 100 * w / h) + "%",
    height: placed ? "100%" : Math.min(100, 100 * h / w) + "%",
  };
  const [width, compact] = itemResolution[id];
  const path = `/newave/clay/items-v2/${id}`;
  const ratio = w / Math.max(w, h);
  const fraction = extent / 100 * ratio;
  // Match the existing footprint and the 92px inventory frame limit.
  // Static assets use browser selection, not the server image optimizer.
  const sizes = placed ? `(max-width: 720px) ${fraction * 100}vw, ${Math.ceil(fraction * 720)}px`
    : `${Math.ceil((detail ? 180 : 92) * ratio)}px`;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={css.art} aria-hidden="true" alt="" draggable={false}
    src={path + ".webp"} srcSet={compact ? `${path}-small.webp ${compact}w, ${path}.webp ${width}w` : undefined}
    sizes={compact ? sizes : undefined} loading={!placed && !detail ? "lazy" : undefined}
    decoding="async" width={w} height={h} style={style} />;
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
