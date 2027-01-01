import type { Region, Slide } from "./slide-design";
import type { Artwork } from "./art-catalog";
import { magazineRegions, paintCover } from "./magazine";
import type { Frame } from "./free-layout";

export function artRegions(slide: Slide, art: Artwork, large: boolean) {
  if ("cover" in art) return magazineRegions(slide, art, large);
  const centered = art.x >= 10;
  const x = art.x * 19.2;
  const width = Math.min(art.width, centered ? 2 * Math.min(art.x - 5, 95 - art.x) : 95 - art.x) * 19.2;
  const color = art.color;
  const side = !centered || art.x >= 63;
  const high = art.y < 36;
  const y = Math.max(large ? .32 : .26, Math.min(.59, art.y / 100)) * 1080;
  const two = side && (slide.title.replace(/\s/g,"").length >= 7 || slide.title.includes("\n"));
  const tall = two || large;
  const titleH = tall ? 270 : 175;
  const titleY = y - (large ? 55 : 12);
  const bodyTop = titleY + titleH / 2 + 22;
  // Keep short copy close to the heading, especially above the hands and
  // walking figures in 039 and 058. Longer copy retains its wrapping room.
  const short = !/[\r\n]/.test(slide.body) && slide.body.length * 54 <= width;
  const compact = art.y <= 25 ? 90 : high ? 120 : 158;
  const bodyH = Math.min(large ? 364 : short ? compact : high ? 190 : 264, 995 - bodyTop);
  // The ticket has two preprinted fields. Neither text nor the decoration
  // can cross the perforation or the rules at 45% and 82% of the image.
  if (art.id === 86) {
    const boxes: Region[] = [
      {text:slide.title,x:700,y:333,width:1030,height:229,max:large?132:107,min:large?84:58,
        centered:true,face:art.face,color,tracking:-.03},
      {text:slide.body,x:700,y:680,width:1030,height:344,max:large?89:58,min:large?84:38,
        centered:true,face:"body",color,tracking:-.02},
    ];
    return {boxes,qr:slide.url ? [1468,533,336] : []};
  }
  if (art.id === 87 && !large) {
    const boxes: Region[] = [
      {text:slide.title,x:960,y:188,width:1460,height:165,max:112,min:60,
        centered:true,face:art.face,color,tracking:-.03},
      {text:slide.body,x:960,y:346,width:1490,height:132,max:54,min:38,
        centered:true,face:"body",color,tracking:-.02},
    ];
    return {boxes,qr:slide.url ? [1468,654,336] : []};
  }
  const boxes: Region[] = [];
  // Never apply a date, event or instruction from a sample to unrelated copy.
  if (!large && titleY - titleH / 2 >= 153) {
    const italic = art.mark === "italic";
    const same = (s:string) => s.replace(/\s/g,"").toLowerCase();
    const text = same(slide.title) === same(art.subject) ? art.caption : italic ? "Newave" : "NEWAVE";
    boxes.push({text, x, centered, width:width-60, y:titleY-titleH/2-60, height:76,
      max:italic ? 71 : 44, min:28, color, face:italic ? "italic" : "poster", tracking:italic ? 0 : .045,
      ornament:art.mark});
  }
  boxes.push({text:slide.title, x, y:titleY, width, height:titleH, centered, color, face:art.face,
    max:Math.round(art.size * (large ? 1.68 : 1.5)), min:large ? 84 : 58, tracking:-.036});
  boxes.push({text:slide.body, x, y:bodyTop+bodyH/2, width, height:bodyH, centered, color, face:"body",
    max:large ? 92 : 54, min:large ? 84 : 38, tracking:-.02});
  // Reserve the opposite corner, moving the code below the text on top-heavy prints.
  const qr = slide.url ? [art.x >= 60 ? 116 : 1468, 654, 336] : [];
  if (qr.length && bodyTop + bodyH > qr[1] - 18) {
    const left = centered ? x - width / 2 : x;
    const right = left + width;
    if (right > qr[0] - 24 && left < qr[0] + 360) {
      const end = qr[0] === 116 ? right : qr[0] - 24;
      const start = qr[0] === 116 ? qr[0] + 360 : left;
      for (const box of boxes) {
        box.width = Math.min(box.width,end-start);
        box.x = centered ? (end+start)/2 : start;
      }
    }
  }
  return {boxes,qr};
}

export function artFrame(slide: Slide, art: Artwork, large: boolean): Frame {
  const { boxes } = artRegions(slide,art,large);
  const [title,body] = boxes.slice(-2);
  function block(box: Region, face: Frame["title"]["face"]) {
    const width = Math.floor(Math.min(box.width / 19.2,slide.url ? 73 : 96));
    const center = (box.x + (box.centered ? 0 : box.width / 2)) / 19.2;
    const x = Math.min(center,(slide.url ? 77 : 100) - width/2);
    return {x:Math.round(x*10)/10,y:Math.round(box.y/10.8),width,color:box.color,
      face,size:Math.min(box.max,box === title ? 104 : 52),centered:box.centered};
  }
  return {title:block(title,art.face),body:block(body,"body")};
}

export function artContrast(ctx: CanvasRenderingContext2D, art: Artwork, large: boolean) {
  if ("cover" in art) {
    if (!large) paintCover(ctx, art);
    return;
  }
  const lightText = ["#FFF7E5","#FFE5A0","#FFD9E9"].includes(art.color);
  const color = lightText ? "5,18,44" : "255,247,224";
  const gradient = art.x < 10 ? ctx.createLinearGradient(0,0,1340,0)
    : art.x >= 63 ? ctx.createLinearGradient(1920,0,580,0) : ctx.createLinearGradient(0,0,0,975);
  const amount = large ? .68 : art.shade ? .58 : .17;
  gradient.addColorStop(0,"rgba("+color+","+amount+")");
  gradient.addColorStop(.6,"rgba("+color+","+amount*.65+")");
  gradient.addColorStop(1,"rgba("+color+",0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1920,1080);
}
