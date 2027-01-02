import type { Spot } from "@/lib/clay-room";
import { gifts } from "./catalog";

// Coordinates are thousandths of the 3:2 field. Use the visible rectangle,
// not the square around a tall tree or a wide mat, for placement and depth.
export const footprints = gifts.map(({ extent, box: [, , w, h] }) => {
  const scale = extent * 10 / Math.max(w, h);
  return { width: w * scale, height: h * scale * 1.5 };
});

// The apron is 8% of the lawn width on each side (12% of its height).
// Keep the center on the grass, and the whole silhouette inside the apron.
function bound(value: number, span: number, allowance: number) {
  const inset = Math.max(0, Math.ceil(span / 2 - allowance));
  return Math.max(inset, Math.min(1000 - inset, Math.round(value)));
}

export function place(id: number, zone: number, x: number, y: number, flip: boolean): Spot {
  const { width, height } = footprints[id];
  return [id, zone, bound(x, width, 80), bound(y, height, 120), flip];
}

export function crossesEdge([id, , x, y]: Spot) {
  const { width, height } = footprints[id];
  return Math.min(x, 1000 - x) < width / 2 || Math.min(y, 1000 - y) < height / 2;
}

const ground = new Set([4, 11, 105]); // Mats and the pond stay under standing figures.
export function depth([id, , , y]: Spot) {
  return ground.has(id) ? -1 : y + footprints[id].height / 2;
}

// Only resolve near misses on bare ground. Direct hits and deliberate
// tap-to-place gestures must still work in a tightly decorated area.
export function nearby(pieces: Spot[], x: number, y: number, field: {width: number; height: number}) {
  let closest: Spot | undefined;
  let best = Infinity;
  for (const piece of pieces) {
    const [id, , cx, cy] = piece;
    const { width, height } = footprints[id];
    const dx = Math.abs(x - cx) * field.width / 1000;
    const dy = Math.abs(y - cy) * field.height / 1000;
    if (dx > Math.max(22, width * field.width / 2000) ||
        dy > Math.max(22, height * field.height / 2000)) continue;
    const distance = dx * dx + dy * dy;
    if (distance <= best) {
      closest = piece;
      best = distance;
    }
  }
  return closest;
}
