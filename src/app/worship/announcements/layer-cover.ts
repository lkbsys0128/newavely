import type { Frame } from "./free-layout";

export const scenes = ["friends", "lake", "dove", "hands", "bloom", "city", "bow"] as const;
export type Scene = typeof scenes[number];
export const displayFaces = ["poster", "italic", "bold", "jalnan"] as const;
export type Cover = {
  scene: Scene;
  text: string;
  face: typeof displayFaces[number];
  color: string;
  sky: string;
  size: number;
  overlap: number;
  front: boolean;
};

const styles = {
  hands: { text: "Hello", face: "poster", sky: "#ff8358", color: "#2a1433", paper: "#23132b", ink: "#fff4e5" },
  bloom: { text: "Welcome", face: "italic", sky: "#fff0cc", color: "#8b1c22", paper: "#6b1d25", ink: "#fff7de" },
  city: { text: "Worship", face: "italic", sky: "#182448", color: "#ffeeae", paper: "#101a32", ink: "#fff4dc" },
  bow: { text: "Thank you", face: "italic", sky: "#ffe2df", color: "#731128", paper: "#ffe2df", ink: "#5e1224" },
  friends: { text: "Together", face: "poster", sky: "#ffe779", color: "#16161a", paper: "#ffe779", ink: "#16161a" },
  lake: { text: "GETAWAY", face: "poster", sky: "#fff6e4", color: "#074432", paper: "#063f32", ink: "#fff6e4" },
  dove: { text: "Welcome", face: "italic", sky: "#143bcb", color: "#fff9ed", paper: "#081e79", ink: "#fff9ed" },
} as const;

export function validCover(c: Cover) {
  return !!c && scenes.includes(c.scene) && displayFaces.includes(c.face) &&
    typeof c.text === "string" && c.text.length <= 32 && !/[\r\n]/.test(c.text) &&
    [c.color,c.sky].every(color => typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color)) &&
    Number.isInteger(c.size) && c.size >= 50 && c.size <= 100 &&
    Number.isInteger(c.overlap) && c.overlap >= 0 && c.overlap <= 100 && typeof c.front === "boolean";
}

export function coverFrame(scene: Scene, qr: boolean): Frame & { cover: Cover } {
  const { text, face, sky, color, ink } = styles[scene];
  return {
    cover: { scene, text, face, color, sky, size: 100, overlap: 45, front: false },
    title: { x: qr ? 18 : 24, y: 82, width: qr ? 29 : 39, size: qr ? 99 : 125,
      face: ["dove","bow","city"].includes(scene) ? "serif" : "bold", color: ink, centered: false },
    body: { x: qr ? 56 : 71, y: 82, width: qr ? 39 : 48, size: qr ? 48 : 54,
      face: "body", color: ink, centered: false },
  };
}

// Leave the bottom strip free of all photo/heading pixels, including in front mode.
export const stripTop = 680;
export function paintCoverLayers(ctx: CanvasRenderingContext2D, cover: Cover, foreground: HTMLImageElement,
  family: string, photo?: HTMLImageElement) {
  ctx.save();
  ctx.fillStyle = styles[cover.scene].paper;
  ctx.fillRect(0,0,1920,1080);
  ctx.beginPath();
  ctx.rect(0,0,1920,stripTop);
  ctx.clip();
  ctx.fillStyle = cover.sky;
  ctx.fillRect(0,0,1920,stripTop);
  if (photo) {
    ctx.globalAlpha = .48;
    ctx.drawImage(photo,0,-200,1920,1080);
    ctx.globalAlpha = 1;
  }
  function heading() {
    const word = cover.text.trim();
    if (!word) return;
    ctx.save();
    ctx.font = family + ", NWBody, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.letterSpacing = "-12px";
    const m = ctx.measureText(word);
    const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width;
    const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    if (width && height) {
      const scale = Math.min(1780 / width, 363 / height) * cover.size / 100;
      ctx.translate(960 - width * scale / 2, 36 + cover.overlap * 1.65);
      ctx.scale(scale,scale);
      ctx.fillStyle = cover.color;
      ctx.fillText(word,m.actualBoundingBoxLeft,m.actualBoundingBoxAscent);
    }
    ctx.restore();
  }
  if (!cover.front) heading();
  const y = { friends: 236, lake: 144, dove: 236, hands: 152, bloom: 223, city: 186, bow: 277 }[cover.scene];
  ctx.drawImage(foreground,0,y,1920,640);
  if (cover.front) heading();
  ctx.restore();
}
