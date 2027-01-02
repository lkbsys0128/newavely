// Minimal ISO BMFF writer for a single, silent, constant-frame-rate AVC track.
// WebCodecs supplies length-prefixed AVC samples and the avcC decoder config.
// No B frames, audio, edit lists, fragmentation, or network dependencies.
export type AvcSample = { data: Uint8Array<ArrayBuffer>; key: boolean };
type Bytes = Uint8Array<ArrayBuffer>;

const bytes = (...v: number[]): Bytes => new Uint8Array(v);
const ascii = (s: string): Bytes => bytes(...Array.from(s, c => c.charCodeAt(0)));
const zero = (n: number): Bytes => new Uint8Array(n);
const u16 = (n: number): Bytes => bytes(n >>> 8, n);
const u32 = (n: number): Bytes => bytes(n >>> 24, n >>> 16, n >>> 8, n);
function join(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
function box(name: string, ...parts: Bytes[]): Bytes {
  return join(u32(8 + parts.reduce((n, p) => n + p.length, 0)), ascii(name), ...parts);
}
function full(name: string, flags: number, ...parts: Bytes[]): Bytes {
  return box(name, u32(flags), ...parts);
}
const matrix = join(u32(0x10000), zero(12), u32(0x10000), zero(12), u32(0x40000000));

export function avcMp4Parts(samples: AvcSample[], avcC: Bytes, width: number, height: number, fps: number): Bytes[] {
  if (!samples.length || !samples[0].key || avcC.length < 7 || avcC[0] !== 1 ||
      samples.some(s => !s.data.length) || !Number.isInteger(fps) || fps < 1 ||
      !Number.isInteger(width) || width < 2 || width > 65535 ||
      !Number.isInteger(height) || height < 2 || height > 65535) throw Error("invalid AVC track");
  const timescale = fps * 1000, duration = samples.length * 1000;
  const dataSize = samples.reduce((n, s) => n + s.data.length, 0);
  if (duration > 0xffffffff || dataSize > 250 * 1024 * 1024) throw Error("video size limit");
  const ftyp = box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
  const mvhd = full("mvhd", 0, zero(8), u32(timescale), u32(duration), u32(0x10000),
    u16(0x100), zero(10), matrix, zero(24), u32(2));
  const tkhd = full("tkhd", 7, zero(8), u32(1), zero(4), u32(duration), zero(16),
    matrix, u32(width * 65536), u32(height * 65536));
  const mdhd = full("mdhd", 0, zero(8), u32(timescale), u32(duration), u16(0x55c4), zero(2));
  const hdlr = full("hdlr", 0, zero(4), ascii("vide"), zero(12), ascii("VideoHandler\0"));
  const avc1 = box("avc1", zero(6), u16(1), zero(16), u16(width), u16(height),
    u32(0x480000), u32(0x480000), zero(4), u16(1), zero(32), u16(24), u16(65535), box("avcC", avcC));
  const stsd = full("stsd", 0, u32(1), avc1);
  const stts = full("stts", 0, u32(1), u32(samples.length), u32(1000));
  const stsc = full("stsc", 0, u32(1), u32(1), u32(samples.length), u32(1));
  const stsz = full("stsz", 0, u32(0), u32(samples.length), join(...samples.map(s => u32(s.data.length))));
  const keys = samples.flatMap((s, i) => s.key ? [u32(i + 1)] : []);
  const stss = full("stss", 0, u32(keys.length), join(...keys));
  const vmhd = full("vmhd", 1, zero(8));
  const dinf = box("dinf", full("dref", 0, u32(1), full("url ", 1)));
  function movie(offset: number) {
    const stco = full("stco", 0, u32(1), u32(offset));
    const stbl = box("stbl", stsd, stts, stsc, stsz, stss, stco);
    return box("moov", mvhd, box("trak", tkhd, box("mdia", mdhd, hdlr, box("minf", vmhd, dinf, stbl))));
  }
  // Fast start: the single chunk follows ftyp + moov + the mdat header.
  const moov = movie(ftyp.length + movie(0).length + 8);
  return [ftyp, moov, join(u32(8 + dataSize), ascii("mdat")), ...samples.map(s => s.data)];
}
