import type { HistogramData, MediaFormat } from '../types/lensalink';

export interface ParsedExif {
  cameraModel?: string;
  lensModel?: string;
  capturedAt?: string;
  iso?: string;
  aperture?: string;
  shutter?: string;
  focalLength?: string;
  width?: number;
  height?: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const max = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < max; i += 1) {
    const ch = view.getUint8(i);
    if (ch === 0) break;
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset < 0 || offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  return den === 0 ? null : num / den;
}

function formatShutter(val: number): string {
  if (val <= 0) return '—';
  if (val >= 1) return `${Number(val.toFixed(1))}s`;
  const denom = Math.round(1 / val);
  return denom > 0 ? `1/${denom}s` : `${val.toFixed(3)}s`;
}

function formatExifTime(raw: string): string | undefined {
  const parts = raw.split(' ');
  if (parts.length < 2) return undefined;
  const timeParts = parts[1].split(':');
  if (timeParts.length < 2) return undefined;
  return `${timeParts[0]}:${timeParts[1]} WIB`;
}

function readIfd(
  view: DataView,
  tiffBase: number,
  ifdOffset: number,
  littleEndian: boolean,
  out: ParsedExif
): number | null {
  const start = tiffBase + ifdOffset;
  if (start < 0 || start + 2 > view.byteLength) return null;
  const count = view.getUint16(start, littleEndian);
  let exifIfdPtr: number | null = null;

  for (let i = 0; i < count; i += 1) {
    const entry = start + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, littleEndian);
    const type = view.getUint16(entry + 2, littleEndian);
    const numValues = view.getUint32(entry + 4, littleEndian);
    const valueOffsetField = entry + 8;
    const getPointer = () => tiffBase + view.getUint32(valueOffsetField, littleEndian);

    if (tag === 0x8769) {
      exifIfdPtr = view.getUint32(valueOffsetField, littleEndian);
    } else if (tag === 0x0110 && type === 2) {
      const model = readAscii(view, numValues <= 4 ? valueOffsetField : getPointer(), numValues);
      if (model) out.cameraModel = model;
    } else if (tag === 0xa434 && type === 2) {
      const lens = readAscii(view, numValues <= 4 ? valueOffsetField : getPointer(), numValues);
      if (lens) out.lensModel = lens;
    } else if (tag === 0x9003 && type === 2) {
      const dt = formatExifTime(readAscii(view, numValues <= 4 ? valueOffsetField : getPointer(), numValues));
      if (dt) out.capturedAt = dt;
    } else if (tag === 0x8827 && (type === 3 || type === 4)) {
      const isoVal =
        type === 3
          ? view.getUint16(valueOffsetField, littleEndian)
          : view.getUint32(valueOffsetField, littleEndian);
      if (isoVal > 0) out.iso = `ISO ${isoVal}`;
    } else if (tag === 0x829d && type === 5) {
      const f = readRational(view, getPointer(), littleEndian);
      if (f && f > 0) out.aperture = `f/${f % 1 === 0 ? f.toFixed(0) : f.toFixed(1)}`;
    } else if (tag === 0x829a && type === 5) {
      const exp = readRational(view, getPointer(), littleEndian);
      if (exp && exp > 0) out.shutter = formatShutter(exp);
    } else if (tag === 0x920a && type === 5) {
      const fl = readRational(view, getPointer(), littleEndian);
      if (fl && fl > 0) out.focalLength = `${Math.round(fl)}mm`;
    } else if (tag === 0xa002 && (type === 3 || type === 4)) {
      const w =
        type === 3
          ? view.getUint16(valueOffsetField, littleEndian)
          : view.getUint32(valueOffsetField, littleEndian);
      if (w > 0 && !out.width) out.width = w;
    } else if (tag === 0xa003 && (type === 3 || type === 4)) {
      const h =
        type === 3
          ? view.getUint16(valueOffsetField, littleEndian)
          : view.getUint32(valueOffsetField, littleEndian);
      if (h > 0 && !out.height) out.height = h;
    }
  }

  return exifIfdPtr;
}

function parseTiffHeader(view: DataView, base: number, out: ParsedExif): void {
  if (base + 8 > view.byteLength) return;
  const endian = view.getUint16(base, false);
  if (endian !== 0x4949 && endian !== 0x4d4d) return;
  const littleEndian = endian === 0x4949;
  if (view.getUint16(base + 2, littleEndian) !== 42) return;
  const firstIfd = view.getUint32(base + 4, littleEndian);
  const exifIfd = readIfd(view, base, firstIfd, littleEndian, out);
  if (exifIfd !== null) {
    readIfd(view, base, exifIfd, littleEndian, out);
  }
}

export function parseBinaryExif(buffer: ArrayBuffer): ParsedExif {
  const out: ParsedExif = {};
  const view = new DataView(buffer);
  if (view.byteLength < 12) return out;

  const magic = view.getUint16(0, false);
  if (magic === 0x4949 || magic === 0x4d4d) {
    parseTiffHeader(view, 0, out);
    return out;
  }
  if (magic !== 0xffd8) return out;

  let offset = 2;
  while (offset + 4 < view.byteLength && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2) break;
    if (marker === 0xe1 && offset + 10 <= view.byteLength && readAscii(view, offset + 4, 4) === 'Exif') {
      parseTiffHeader(view, offset + 10, out);
      break;
    }
    offset += 2 + segLen;
  }

  return out;
}

async function getImageDimensions(blob: Blob): Promise<{ width: number; height: number } | null> {
  if (!blob.type.startsWith('image/')) return null;
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      const dims = { width: bmp.width, height: bmp.height };
      bmp.close();
      return dims;
    } catch {
      // Fallback to HTMLImageElement
    }
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function extractMediaExif(blob: Blob): Promise<ParsedExif> {
  const result: ParsedExif = {};
  try {
    const slice = await blob.slice(0, 262144).arrayBuffer();
    Object.assign(result, parseBinaryExif(slice));
  } catch {
    // Ignore malformed EXIF header
  }
  try {
    const dims = await getImageDimensions(blob);
    if (dims && dims.width > 0 && dims.height > 0) {
      result.width = dims.width;
      result.height = dims.height;
    }
  } catch {
    // Ignore non-decodable RAW/video dimensions
  }
  return result;
}

export async function createFastThumbUrl(blob: Blob): Promise<string> {
  try {
    if (!blob || !blob.type || !blob.type.startsWith('image/')) return '';
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob, { resizeWidth: 420, resizeQuality: 'medium' });
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        const thumbBlob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, 'image/jpeg', 0.72)
        );
        if (thumbBlob) return URL.createObjectURL(thumbBlob);
      } else {
        bmp.close();
      }
    }
  } catch {
    // Ignore thumb errors
  }
  return '';
}

export function classifyMediaFormat(filename: string): { format: MediaFormat; badgeLabel: string } {
  const lower = String(filename || '').toLowerCase();
  const rawExts = [
    '.arw', '.srf', '.sr2', '.dng', '.raw', '.cr2', '.cr3', '.crw',
    '.nef', '.nrw', '.raf', '.orf', '.rw2', '.pef', '.srw', '.x3f', '.rwl', '.3fr',
  ];
  const rawHit = rawExts.find((ext) => lower.endsWith(ext));
  if (rawHit) return { format: 'RAW', badgeLabel: rawHit.slice(1).toUpperCase() };
  if (lower.endsWith('.mp4') || lower.endsWith('.mov')) return { format: 'VIDEO', badgeLabel: 'VIDEO' };
  if (lower.endsWith('.png')) return { format: 'JPEG', badgeLabel: 'PNG' };
  if (lower.endsWith('.webp')) return { format: 'JPEG', badgeLabel: 'WEBP' };
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return { format: 'JPEG', badgeLabel: 'HEIC' };
  if (lower.endsWith('.avif')) return { format: 'JPEG', badgeLabel: 'AVIF' };
  if (lower.endsWith('.gif')) return { format: 'JPEG', badgeLabel: 'GIF' };
  if (lower.endsWith('.bmp')) return { format: 'JPEG', badgeLabel: 'BMP' };
  if (lower.endsWith('.tif') || lower.endsWith('.tiff')) return { format: 'JPEG', badgeLabel: 'TIFF' };
  return { format: 'JPEG', badgeLabel: 'JPEG' };
}

export function computeHistogramFromPixels(
  data: Uint8ClampedArray,
  bins = 64
): HistogramData {
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const luma = new Array<number>(bins).fill(0);
  const scale = bins / 256;

  let pixelCount = 0;
  let lumaSum = 0;
  let highlights = 0;
  let shadows = 0;

  for (let i = 0; i < data.length; i += 4) {
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    const lv = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);

    r[Math.min(bins - 1, Math.floor(rv * scale))] += 1;
    g[Math.min(bins - 1, Math.floor(gv * scale))] += 1;
    b[Math.min(bins - 1, Math.floor(bv * scale))] += 1;
    luma[Math.min(bins - 1, Math.floor(lv * scale))] += 1;

    lumaSum += lv;
    if (lv >= 248) highlights += 1;
    if (lv <= 8) shadows += 1;
    pixelCount += 1;
  }

  const maxVal = Math.max(
    1,
    ...r,
    ...g,
    ...b,
    ...luma
  );

  return {
    bins,
    r: r.map((v) => v / maxVal),
    g: g.map((v) => v / maxVal),
    b: b.map((v) => v / maxVal),
    luma: luma.map((v) => v / maxVal),
    meanLuma: pixelCount > 0 ? Math.round((lumaSum / pixelCount / 255) * 100) : 0,
    clippedHighlightsPct: pixelCount > 0 ? Number(((highlights / pixelCount) * 100).toFixed(1)) : 0,
    clippedShadowsPct: pixelCount > 0 ? Number(((shadows / pixelCount) * 100).toFixed(1)) : 0,
  };
}

export async function computeImageHistogram(imageUrl: string, bins = 64): Promise<HistogramData | null> {
  if (!imageUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = 160;
        const h = Math.max(1, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        resolve(computeHistogramFromPixels(frame.data, bins));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}

/**
 * Applies hardware monitor overlays (Focus Peaking & Zebra 95%) directly onto the ImageData of a canvas frame.
 */
export function applyMonitorAssistToImageData(
  imageData: ImageData,
  options: { peaking: boolean; zebra: boolean }
): void {
  const { data, width, height } = imageData;
  if (!options.peaking && !options.zebra) return;

  // Precompute luminance for peaking edge detection if enabled
  let lumaBuf: Uint8Array | null = null;
  if (options.peaking) {
    lumaBuf = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      lumaBuf[p] = (data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19) >> 8;
    }
  }

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const p = y * width + x;
      const idx = p * 4;

      if (options.zebra) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = (r * 54 + g * 183 + b * 19) >> 8;
        if (lum >= 242 && ((x + y) & 7) < 3) {
          data[idx] = 255;
          data[idx + 1] = 107;
          data[idx + 2] = 0;
          continue;
        }
      }

      if (options.peaking && lumaBuf) {
        const gx = Math.abs(lumaBuf[p + 1] - lumaBuf[p - 1]);
        const gy = Math.abs(lumaBuf[p + width] - lumaBuf[p - width]);
        if (gx + gy > 46) {
          data[idx] = 255;
          data[idx + 1] = 92;
          data[idx + 2] = 0;
        }
      }
    }
  }
}
