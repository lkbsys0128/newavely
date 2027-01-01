import { validCover, stripTop, type Cover } from "./layer-cover";
import { getArt } from "./art-catalog";
import { artFrame } from "./art-layout";
import type { Region, Slide } from "./slide-design";

export const typefaces = {
  bold: "Pretendard Bold", body: "Pretendard", serif: "나눔명조", gowun: "고운바탕",
  dohy: "도현", jalnan: "잘난체", halla: "제주한라산", round: "베이글 팻 원", brush: "나눔손글씨 붓",
};
export type TextBlock = {
  x: number; y: number; width: number; size: number; face: keyof typeof typefaces;
  color: string; centered: boolean;
};
export type Layer = "title" | "body";
export type Frame = Record<Layer, TextBlock> & { light?: number; cover?: Cover };
export const layers = ["title","body"] as const;

export function validFrame(value: Frame) {
  return !!value && (value.cover === undefined || validCover(value.cover)) && (value.light === undefined || (Number.isInteger(value.light) && Math.abs(value.light) <= 90)) && layers.every(key => {
    const block = value[key];
    return block && typeof block.centered === "boolean" && typeof block.face === "string" &&
      Object.hasOwn(typefaces,block.face) && typeof block.color === "string" && /^#[0-9a-f]{6}$/i.test(block.color) &&
      [block.size,block.width].every(Number.isInteger) &&
      [block.x,block.y].every(v => Number.isFinite(v) && Number.isInteger(v*10)) &&
      block.x >= 2 && block.x <= 98 && block.y >= 2 && block.y <= 98 &&
      block.size >= 20 && block.size <= 210 && block.width >= 10 && block.width <= 98;
  });
}

export function initialFrame(slide: Slide, large = false): Frame {
  const art = getArt(slide.artId);
  if (art && (!slide.composition || slide.composition === "print")) return artFrame(slide, art, large);
  const arch = slide.composition === "arch";
  const dark = arch || (slide.composition !== "paper" && ["night","trip","dawn","mission","table"].includes(slide.theme));
  const base = { x: arch ? 31 : slide.url ? 39 : 50, width: arch ? 48 : slide.url ? 66 : 82,
    centered: !arch, color: dark ? "#fffaf0" : "#12253e" };
  return {
    light: arch || slide.composition === "paper" ? 0 : dark ? -58 : 58,
    title: { ...base, y: 29, size: large ? 118 : 98, face: "bold" },
    body: { ...base, y: 62, size: large ? 70 : 54, face: "body" },
  };
}

export function frameWidth(block: TextBlock, qr: boolean) {
  return Math.min(block.width, 2 * Math.min(block.x, (qr ? 77 : 100) - block.x));
}

// Placement is expressed as the centre of each text box in frame percentages.
// Constrain line wrapping to the actual canvas and reserve the QR strip.
export function freeRegions(slide: Slide) {
  const frame = slide.frame!;
  const boxes: Region[] = [];
  for (const key of layers) {
    if (!slide[key].trim()) continue;
    const b = frame[key], other = key === "title" ? "body" : "title";
    const peer = frame[other], width = frameWidth(b, !!slide.url);
    let half = Math.min(b.y,100-b.y);
    if (frame.cover && b.y >= 65) half = Math.min(half, b.y - stripTop / 10.8 - 1, 97 - b.y);
    if (slide[other].trim() && Math.abs(b.x-peer.x)*2 < width+frameWidth(peer, !!slide.url)) {
      half = Math.min(half, Math.abs(peer.y-b.y)/2);
    }
    boxes.push({ text:slide[key], x:(b.centered ? b.x : b.x-width/2)*19.2, y:b.y*10.8,
      width:width*19.2, height:half*21.6, max:b.size, min:frame.cover ? Math.min(b.size, key === "title" ? 54 : 38) : b.size, face:b.face, color:b.color,
      tracking:-.02, centered:b.centered });
  }
  return { boxes, qr:slide.url ? [1512,678,336] : [] };
}
