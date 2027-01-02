// Input limits protect the browser, independently of the saved FHD PNG limit.
export const finishedPngMaxBytes = 10 * 1024 * 1024;
export const finishedPngMaxPixels = 3840 * 2160;
const maxSavedDataLength = 11_500_000;
const outputWidth = 1920;
const outputHeight = 1080;

type PngErrorCode = "file-size" | "format" | "pixel-count" | "decode" | "output";
export class FinishedPngError extends Error {
  constructor(readonly code: PngErrorCode) { super(code); }
}

export async function inspectFinishedPng(file: File) {
  if (file.size > finishedPngMaxBytes) throw new FinishedPngError("file-size");
  // Some mobile file pickers omit the MIME type. Trust the PNG signature, not the extension.
  if ((file.type && file.type !== "image/png" && file.type !== "application/octet-stream") ||
      file.size < 33) throw new FinishedPngError("format");
  const header = new DataView(await file.slice(0, 33).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452) throw new FinishedPngError("format");
  const width = header.getUint32(16), height = header.getUint32(20);
  if (!width || !height || width > finishedPngMaxPixels / height) throw new FinishedPngError("pixel-count");
  return {width, height};
}

export function finishedPngErrorMessage(error: unknown, ko: boolean) {
  const code = error instanceof FinishedPngError ? error.code : "decode";
  switch (code) {
    case "file-size": return ko ? "PNG 파일이 10 MiB를 초과해요. 파일 용량을 줄여 주세요." : "The PNG exceeds 10 MiB. Reduce the file size.";
    case "format": return ko ? "올바른 PNG 파일을 선택해 주세요." : "Choose a valid PNG file.";
    case "pixel-count": return ko ? "해상도가 너무 높아요. 총 8,294,400픽셀(4K 수준) 이하로 줄여 주세요." : "Reduce the image to at most 8,294,400 pixels (4K equivalent).";
    case "output": return ko ? "변환한 PNG를 저장할 수 없어요. 다른 PNG를 선택해 주세요." : "Could not save the optimized PNG. Choose another PNG.";
    default: return ko ? "PNG를 불러오지 못했어요. 파일을 확인한 후 다시 시도해 주세요." : "Could not read the PNG. Check the file and try again.";
  }
}

function encodePng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob && blob.type === "image/png" && blob.size && Math.ceil(blob.size / 3) * 4 + 22 <= maxSavedDataLength) resolve(blob);
    else reject(new FinishedPngError("output"));
  }, "image/png"));
}

function readPng(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" &&
      reader.result.startsWith("data:image/png;base64,") && reader.result.length <= maxSavedDataLength
      ? resolve(reader.result) : reject(new FinishedPngError("output"));
    reader.onerror = reader.onabort = () => reject(new FinishedPngError("output"));
    reader.readAsDataURL(blob);
  });
}

// A complete slide: never crop, distort, or add another QR. Decode once, then
// use a single FHD canvas; keep only the lossless, metadata-free PNG for storage.
export async function importFinished(file: File) {
  const {width, height} = await inspectFinishedPng(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  const url = URL.createObjectURL(file);
  let originalReleased = false;
  let encoded: Blob;
  function releaseOriginal() {
    if (originalReleased) return;
    originalReleased = true;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
  try {
    image.src = url;
    try { await image.decode(); } catch { throw new FinishedPngError("decode"); }
    if (image.naturalWidth !== width || image.naturalHeight !== height) throw new FinishedPngError("decode");
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const ctx = canvas.getContext("2d", {alpha:false});
    if (!ctx) throw new FinishedPngError("output");
    const scale = Math.min(outputWidth / width, outputHeight / height);
    const w = width * scale, h = height * scale;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, outputWidth, outputHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (outputWidth - w) / 2, (outputHeight - h) / 2, w, h);
    // Release the decoded original before starting PNG encoding.
    releaseOriginal();
    encoded = await encodePng(canvas);
  } finally {
    releaseOriginal();
    canvas.width = canvas.height = 0;
  }
  // The image and canvas are no longer needed while the Blob becomes a data URL.
  return readPng(encoded);
}
