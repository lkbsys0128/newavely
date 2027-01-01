import type { Cover } from "./art-catalog";
import type { Region, Slide } from "./slide-design";

// Anchors describe the quiet part of each image, not the position of its subject.
function geometry(art: Cover) {
  const { anchor, style } = art.cover;
  const centered = anchor === "c" || (anchor === "t" && style !== "split");
  const spread = style === "split";
  const band = anchor === "b" || anchor === "t";
  const width = Math.floor(art.width * 19.2);
  const left = spread ? 114 : centered ? 960 - width/2 : anchor === "r" ? 1806 - width : 114;
  const inset = style === "spine" ? 90 : 0;
  // Keep the italic headline below the upper ribbon on the lavender cover.
  const start = anchor === "b" ? 504 : band ? 78 : art.id === 104 ? 220 : 166;
  return { left, width, centered, spread, band, start, inset };
}

export function magazineRegions(slide: Slide, art: Cover, large: boolean) {
  const { anchor, style, accent } = art.cover;
  const { left, width, centered, spread, start, band, inset } = geometry(art);
  const { color } = art;
  const italic = art.mark === "italic";
  const label = style === "label";
  const qr = slide.url ? [anchor === "r" ? 116 : 1468, anchor === "b" ? 96 : 654, 336] : [];
  const boxes: Region[] = [];
  const x = centered ? 960 : left + inset;
  const span = width - inset;
  // A borrowed layout cannot label a different announcement with the sample subject.
  const same = (s: string) => s.replace(/\s/g,"").toLowerCase();
  const caption = same(slide.title) === same(art.subject) ? art.caption : italic ? "Newave" : "NEWAVE";
  if (!large) {
    const compact = style === "index" || style === "spine" || spread;
    const size = label ? 80 : compact ? 61 : style === "folio" ? 113 : band ? 102 : 170;
    boxes.push({text:caption, x:x + (label ? 28 : 0), y:start + (label ? 62 : compact ? 36 : band ? 60 : 84),
      width:label ? span-56 : compact ? 560 : span-16, height:label ? 106 : compact ? 76 : band ? 122 : 182,
      max:size, min:32, face:italic ? "italic" : "poster", centered,
      tracking:italic ? -.018 : compact ? .055 : -.032,
      color:label ? (color === "#FFF7E5" ? "#12121B" : "#FFF9EC") : accent});
  }

  // Keep full copy and QR separate even with a manually entered second line.
  const titleTop = large ? (band ? start : 164) : start + (band ? 140 : 216);
  const titleHeight = spread ? 292 : band ? (large ? 240 : 178) : large ? 297 : 268;
  const titleWidth = spread ? 889 : span;
  const titleY = titleTop + titleHeight/2;
  boxes.push({text:slide.title,x,y:titleY,width:titleWidth,height:titleHeight,centered,
    max:large ? 177 : style === "folio" ? 138 : spread ? 153 : 158,
    min:large ? 84 : 58,face:art.face,color,tracking:art.face === "bold" ? -.055 : -.036});

  const top = spread ? titleTop : titleTop + titleHeight + (large ? 26 : 16);
  const available = (band && !spread ? 625 : 990) - top;
  const short = !/[\r\n]/.test(slide.body) && slide.body.length * 54 <= span;
  const height = spread ? 292 : Math.min(available, large ? 420 : short ? 98 : 272);
  boxes.push({text:slide.body, x:spread ? 1080 : x, y:top+height/2, width:spread ? 726 : span,
    height, centered, max:large ? 93 : 55, min:large ? 84 : 38,face:"body",color,tracking:-.02});
  return {boxes,qr};
}

// Draw only the print furniture. All copy still goes through the common font
// measurement and overflow checks. Free layout and large type omit these marks.
export function paintCover(ctx: CanvasRenderingContext2D, art: Cover) {
  const { style, accent } = art.cover;
  const { left, width, start, band } = geometry(art);
  const line = (x:number,y:number,w:number,h:number) => ctx.fillRect(x,y,w,h);
  ctx.save();
  ctx.fillStyle = accent;
  if (style === "split") {
    line(left,start+94,1692,5);
    line(1040,start+140,4,292);
    for(let n=0;n<3;n++) line(1696+n*40,start+17,28,53);
  } else if (style === "spine") {
    line(left,start,52,520);
    line(left,start+535,52,52);
    line(left+90,start+111,width-90,5);
  } else if (style === "index") {
    line(left,start+93,width,6);
    const end = left+width-39;
    line(end-31,start+30,62,11);
    line(end-6,start+5,11,61);
  } else if (style === "label") {
    ctx.fillStyle=art.color;
    line(left,start,width,124);
    line(left,start+134,width,7);
  } else if (style === "press") {
    line(left,start+188,width,8);
  } else if (style === "folio") {
    line(left,start-16,width,3);
    line(left,start+179,width,3);
    line(left,start+190,width,2);
  } else if (!band) {
    line(left+width/2-29,start+194,58,4);
    if (art.cover.anchor !== "c") line(left,start+194,width/2,4);
  }
  ctx.restore();
}
