import type { CameraContentItem, LiveCameraParams } from '../types/lensalink';
import { classifyMediaFormat } from './exifAndImage';

let rpcId = 1;

export const INITIAL_CAMERA_PARAMS: LiveCameraParams = {
  shootMode: { current: null, candidates: [] },
  shutterSpeed: { current: null, candidates: [] },
  fNumber: { current: null, candidates: [] },
  iso: { current: null, candidates: [] },
  exposureCompensation: { current: null, candidates: [] },
  whiteBalance: { current: null, candidates: [] },
  focusMode: { current: null, candidates: [] },
  selfTimer: { current: null, candidates: [] },
  liveviewStatus: false,
  touchAfSupported: false,
  movieRecording: false,
  cameraFunction: 'Remote Shooting',
};

export function normalizeSonyEndpoint(rawUrl: string, servicePath = '/sony/camera'): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Alamat endpoint kamera Sony tidak boleh kosong.');
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error('Format alamat endpoint tidak valid. Contoh: http://192.168.122.1:8080/sony/camera');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya protokol http:// atau https:// yang diizinkan untuk koneksi kamera Sony.');
  }
  if (servicePath === '/sony/avContent') {
    parsed.pathname = parsed.pathname.replace(/\/sony\/camera\/?$/i, '/sony/avContent');
    if (!parsed.pathname.endsWith('/sony/avContent')) {
      parsed.pathname = '/sony/avContent';
    }
  } else if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/sony/camera';
  }
  return parsed.toString();
}

export function isMixedContentBlocked(endpointUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'https:' && endpointUrl.trim().toLowerCase().startsWith('http://');
}

export async function callSonyRpc<T = unknown>(
  endpointUrl: string,
  method: string,
  params: unknown[] = [],
  version = '1.0',
  timeoutMs = 8000,
  servicePath = '/sony/camera'
): Promise<{ result?: T; error?: [number, string] }> {
  const url = normalizeSonyEndpoint(endpointUrl, servicePath);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params, id: rpcId++, version }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Kamera Sony merespons status HTTP ${res.status}.`);
    }
    return (await res.json()) as { result?: T; error?: [number, string] };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Koneksi ke kamera Sony habis waktu. Pastikan perangkat terhubung ke Wi-Fi kamera Sony yang sama.'
      );
    }
    if (isMixedContentBlocked(url)) {
      throw new Error(
        'Browser memblokir permintaan HTTPS → HTTP lokal (Mixed Content/CORS). Jalankan via jembatan lokal atau gunakan mode Android/FTP.'
      );
    }
    throw new Error(
      err instanceof Error
        ? `Gagal terhubung ke endpoint Sony (${err.message}). Pastikan Smart Remote Control / Wi-Fi kamera aktif.`
        : 'Gagal menghubungi Sony Camera Remote API.'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ParsedSonyEvents {
  cameraStatus: string | null;
  takePictureUrls: string[];
  postviewImageSize: string | null;
  liveviewStatus: boolean | null;
  shootMode?: { current: string; candidates: string[] };
  shutterSpeed?: { current: string; candidates: string[] };
  fNumber?: { current: string; candidates: string[] };
  iso?: { current: string; candidates: string[] };
  exposureCompensation?: { current: number; candidates: number[] };
  whiteBalance?: { current: string; candidates: string[] };
  focusMode?: { current: string; candidates: string[] };
  selfTimer?: { current: number; candidates: number[] };
  touchAfSupported?: boolean;
}

export function parseSonyGetEventResult(result: unknown): ParsedSonyEvents {
  const parsed: ParsedSonyEvents = {
    cameraStatus: null,
    takePictureUrls: [],
    postviewImageSize: null,
    liveviewStatus: null,
  };
  if (!Array.isArray(result)) return parsed;

  const inspectEntry = (entry: Record<string, unknown>) => {
    const type = entry.type;
    if (type === 'cameraStatus' && typeof entry.cameraStatus === 'string') {
      parsed.cameraStatus = entry.cameraStatus;
    } else if (type === 'liveviewStatus' && typeof entry.liveviewStatus === 'boolean') {
      parsed.liveviewStatus = entry.liveviewStatus;
    } else if (type === 'postviewImageSize' && typeof entry.currentPostviewImageSize === 'string') {
      parsed.postviewImageSize = entry.currentPostviewImageSize;
    } else if (type === 'takePicture' && Array.isArray(entry.takePictureUrl)) {
      for (const u of entry.takePictureUrl) {
        if (typeof u === 'string' && /^https?:\/\//i.test(u)) parsed.takePictureUrls.push(u);
      }
    } else if (type === 'shootMode' && typeof entry.currentShootMode === 'string') {
      parsed.shootMode = {
        current: entry.currentShootMode,
        candidates: Array.isArray(entry.shootModeCandidates)
          ? (entry.shootModeCandidates as string[])
          : [],
      };
    } else if (type === 'shutterSpeed' && typeof entry.currentShutterSpeed === 'string') {
      parsed.shutterSpeed = {
        current: entry.currentShutterSpeed,
        candidates: Array.isArray(entry.shutterSpeedCandidates)
          ? (entry.shutterSpeedCandidates as string[])
          : [],
      };
    } else if (type === 'fNumber' && typeof entry.currentFNumber === 'string') {
      parsed.fNumber = {
        current: entry.currentFNumber,
        candidates: Array.isArray(entry.fNumberCandidates)
          ? (entry.fNumberCandidates as string[])
          : [],
      };
    } else if (type === 'isoSpeedRate' && typeof entry.currentIsoSpeedRate === 'string') {
      parsed.iso = {
        current: entry.currentIsoSpeedRate,
        candidates: Array.isArray(entry.isoSpeedRateCandidates)
          ? (entry.isoSpeedRateCandidates as string[])
          : [],
      };
    } else if (
      type === 'exposureCompensation' &&
      typeof entry.currentExposureCompensation === 'number'
    ) {
      const min = typeof entry.minExposureCompensation === 'number' ? entry.minExposureCompensation : -9;
      const max = typeof entry.maxExposureCompensation === 'number' ? entry.maxExposureCompensation : 9;
      const step = typeof entry.stepIndexOfExposureCompensation === 'number' ? entry.stepIndexOfExposureCompensation : 1;
      const candidates: number[] = [];
      for (let i = min; i <= max; i += Math.max(1, step)) candidates.push(i);
      parsed.exposureCompensation = {
        current: entry.currentExposureCompensation,
        candidates,
      };
    } else if (type === 'whiteBalance' && typeof entry.currentWhiteBalanceMode === 'string') {
      parsed.whiteBalance = {
        current: entry.currentWhiteBalanceMode,
        candidates: Array.isArray(entry.whiteBalanceModeCandidates)
          ? (entry.whiteBalanceModeCandidates as string[])
          : [],
      };
    } else if (type === 'focusMode' && typeof entry.currentFocusMode === 'string') {
      parsed.focusMode = {
        current: entry.currentFocusMode,
        candidates: Array.isArray(entry.focusModeCandidates)
          ? (entry.focusModeCandidates as string[])
          : [],
      };
    } else if (type === 'selfTimer' && typeof entry.currentSelfTimer === 'number') {
      parsed.selfTimer = {
        current: entry.currentSelfTimer,
        candidates: Array.isArray(entry.selfTimerCandidates)
          ? (entry.selfTimerCandidates as number[])
          : [],
      };
    } else if (type === 'touchAFPosition' && typeof entry.currentSet === 'boolean') {
      parsed.touchAfSupported = true;
    }
  };

  for (const item of result) {
    if (!item) continue;
    if (Array.isArray(item)) {
      for (const nested of item) {
        if (nested && typeof nested === 'object') inspectEntry(nested as Record<string, unknown>);
      }
    } else if (typeof item === 'object') {
      inspectEntry(item as Record<string, unknown>);
    }
  }

  return parsed;
}

export function mergeSonyEventsIntoParams(
  prev: LiveCameraParams,
  ev: ParsedSonyEvents
): LiveCameraParams {
  return {
    ...prev,
    liveviewStatus: ev.liveviewStatus ?? prev.liveviewStatus,
    touchAfSupported: ev.touchAfSupported ?? prev.touchAfSupported,
    movieRecording: ev.cameraStatus === 'MovieRecording',
    shootMode: ev.shootMode
      ? {
          current: ev.shootMode.current,
          candidates: ev.shootMode.candidates.length ? ev.shootMode.candidates : prev.shootMode.candidates,
        }
      : prev.shootMode,
    shutterSpeed: ev.shutterSpeed
      ? {
          current: ev.shutterSpeed.current,
          candidates: ev.shutterSpeed.candidates.length
            ? ev.shutterSpeed.candidates
            : prev.shutterSpeed.candidates,
        }
      : prev.shutterSpeed,
    fNumber: ev.fNumber
      ? {
          current: ev.fNumber.current,
          candidates: ev.fNumber.candidates.length ? ev.fNumber.candidates : prev.fNumber.candidates,
        }
      : prev.fNumber,
    iso: ev.iso
      ? {
          current: ev.iso.current,
          candidates: ev.iso.candidates.length ? ev.iso.candidates : prev.iso.candidates,
        }
      : prev.iso,
    exposureCompensation: ev.exposureCompensation
      ? {
          current: ev.exposureCompensation.current,
          candidates: ev.exposureCompensation.candidates.length
            ? ev.exposureCompensation.candidates
            : prev.exposureCompensation.candidates,
        }
      : prev.exposureCompensation,
    whiteBalance: ev.whiteBalance
      ? {
          current: ev.whiteBalance.current,
          candidates: ev.whiteBalance.candidates.length
            ? ev.whiteBalance.candidates
            : prev.whiteBalance.candidates,
        }
      : prev.whiteBalance,
    focusMode: ev.focusMode
      ? {
          current: ev.focusMode.current,
          candidates: ev.focusMode.candidates.length
            ? ev.focusMode.candidates
            : prev.focusMode.candidates,
        }
      : prev.focusMode,
    selfTimer: ev.selfTimer
      ? {
          current: ev.selfTimer.current,
          candidates: ev.selfTimer.candidates.length
            ? ev.selfTimer.candidates
            : prev.selfTimer.candidates,
        }
      : prev.selfTimer,
  };
}

async function queryAvailableParam(
  endpointUrl: string,
  method: string
): Promise<{ current: string | null; candidates: string[] } | null> {
  try {
    const res = await callSonyRpc<[string, string[]]>(endpointUrl, method, [], '1.0', 3000);
    if (res.result && Array.isArray(res.result)) {
      return {
        current: typeof res.result[0] === 'string' ? res.result[0] : null,
        candidates: Array.isArray(res.result[1]) ? res.result[1] : [],
      };
    }
  } catch {
    // Camera model may not support this method
  }
  return null;
}

export async function connectSonyWifiCamera(
  endpointUrl: string,
  postviewSize: 'Original' | '2M'
): Promise<{ events: ParsedSonyEvents; params: LiveCameraParams }> {
  try {
    await callSonyRpc(endpointUrl, 'startRecMode', [], '1.0', 4000);
  } catch {
    // Some Alpha models are already in RecMode
  }
  try {
    await callSonyRpc(endpointUrl, 'setPostviewImageSize', [postviewSize], '1.0', 4000);
  } catch {
    // Ignore if fixed by camera
  }

  const evRes = await callSonyRpc(endpointUrl, 'getEvent', [false], '1.0', 7000);
  if (evRes.error) {
    throw new Error(`Sony API error ${evRes.error[0]}: ${evRes.error[1]}`);
  }
  const events = parseSonyGetEventResult(evRes.result);
  let params = mergeSonyEventsIntoParams(INITIAL_CAMERA_PARAMS, events);

  // Query available candidates in parallel for responsive exposure dials
  const [shoot, shutter, fnum, iso, wb, focus] = await Promise.all([
    queryAvailableParam(endpointUrl, 'getAvailableShootMode'),
    queryAvailableParam(endpointUrl, 'getAvailableShutterSpeed'),
    queryAvailableParam(endpointUrl, 'getAvailableFNumber'),
    queryAvailableParam(endpointUrl, 'getAvailableIsoSpeedRate'),
    queryAvailableParam(endpointUrl, 'getAvailableWhiteBalance'),
    queryAvailableParam(endpointUrl, 'getAvailableFocusMode'),
  ]);

  params = {
    ...params,
    shootMode: shoot ?? params.shootMode,
    shutterSpeed: shutter ?? params.shutterSpeed,
    fNumber: fnum ?? params.fNumber,
    iso: iso ?? params.iso,
    whiteBalance: wb ?? params.whiteBalance,
    focusMode: focus ?? params.focusMode,
  };

  return { events, params };
}

export async function pollSonyEvents(
  endpointUrl: string,
  longPolling = false
): Promise<ParsedSonyEvents> {
  const res = await callSonyRpc(
    endpointUrl,
    'getEvent',
    [longPolling],
    '1.0',
    longPolling ? 15000 : 6000
  );
  if (res.error) {
    throw new Error(`Sony getEvent error ${res.error[0]}: ${res.error[1]}`);
  }
  return parseSonyGetEventResult(res.result);
}

export async function triggerSonyShutter(endpointUrl: string): Promise<string[]> {
  const res = await callSonyRpc<unknown[]>(endpointUrl, 'actTakePicture', [], '1.0', 15000);
  if (res.error) {
    if (res.error[0] === 40403) {
      const waitRes = await callSonyRpc<unknown[]>(endpointUrl, 'awaitTakePicture', [], '1.0', 20000);
      if (waitRes.error) {
        throw new Error(`Sony shutter error ${waitRes.error[0]}: ${waitRes.error[1]}`);
      }
      const urls = waitRes.result?.[0];
      return Array.isArray(urls)
        ? urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
        : [];
    }
    throw new Error(`Sony shutter error ${res.error[0]}: ${res.error[1]}`);
  }
  const urls = res.result?.[0];
  return Array.isArray(urls)
    ? urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u))
    : [];
}

export async function setSonyExposureParam(
  endpointUrl: string,
  method: string,
  params: unknown[]
): Promise<void> {
  const res = await callSonyRpc(endpointUrl, method, params, '1.0', 5000);
  if (res.error) {
    throw new Error(`Sony ${method} error ${res.error[0]}: ${res.error[1]}`);
  }
}

export async function setSonyTouchAf(
  endpointUrl: string,
  xPercent: number,
  yPercent: number
): Promise<void> {
  const x = Math.max(0, Math.min(100, Number(xPercent.toFixed(1))));
  const y = Math.max(0, Math.min(100, Number(yPercent.toFixed(1))));
  const res = await callSonyRpc(endpointUrl, 'setTouchAFPosition', [x, y], '1.0', 5000);
  if (res.error) {
    throw new Error(`Touch AF error ${res.error[0]}: ${res.error[1]}`);
  }
}

export async function toggleSonyMovieRec(
  endpointUrl: string,
  currentlyRecording: boolean
): Promise<void> {
  const method = currentlyRecording ? 'stopMovieRec' : 'startMovieRec';
  const res = await callSonyRpc(endpointUrl, method, [], '1.0', 6000);
  if (res.error) {
    throw new Error(`Movie rec error ${res.error[0]}: ${res.error[1]}`);
  }
}

export async function downloadSonyPostviewBlob(
  url: string
): Promise<{ blob: Blob; filename: string }> {
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('URL foto dari kamera Sony tidak valid.');
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gagal mengunduh foto ukuran asli dari kamera (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const tail = new URL(url).pathname.split('/').filter(Boolean).pop();
  const filename =
    tail && /\.(jpe?g|arw|png|heic)$/i.test(tail)
      ? tail
      : `DSC0${Date.now().toString().slice(-4)}.JPG`;
  return { blob, filename };
}

/**
 * Starts Sony Camera Remote API Liveview stream (`startLiveview`) and continuously parses
 * binary payload packets (`0xFF 0x01` + JPEG SOI/EOI `0xFF 0xD8..0xFF 0xD9`).
 */
export async function startSonyLiveviewStream(
  endpointUrl: string,
  onJpegFrame: (jpegBlob: Blob) => void,
  onError: (err: Error) => void,
  signal: AbortSignal
): Promise<void> {
  const startRes = await callSonyRpc<[string]>(endpointUrl, 'startLiveview', [], '1.0', 6000);
  if (startRes.error) {
    throw new Error(`Sony startLiveview error ${startRes.error[0]}: ${startRes.error[1]}`);
  }
  const streamUrl = startRes.result?.[0];
  if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
    throw new Error('Kamera Sony tidak mengembalikan URL Liveview stream yang valid.');
  }

  try {
    const res = await fetch(streamUrl, { signal });
    if (!res.ok || !res.body) {
      throw new Error(`Stream Liveview gagal dibuka (HTTP ${res.status}).`);
    }
    const reader = res.body.getReader();
    let buffer: Uint8Array = new Uint8Array(0);

    const concatUint8 = (a: Uint8Array, b: Uint8Array): Uint8Array => {
      const merged = new Uint8Array(a.length + b.length);
      merged.set(a, 0);
      merged.set(b, a.length);
      return merged;
    };

    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;

      buffer = concatUint8(buffer, value);

      // Extract complete JPEG frames bounded by SOI (0xFF 0xD8) and EOI (0xFF 0xD9)
      while (buffer.length >= 4) {
        let soi = -1;
        for (let i = 0; i < buffer.length - 1; i += 1) {
          if (buffer[i] === 0xff && buffer[i + 1] === 0xd8) {
            soi = i;
            break;
          }
        }
        if (soi === -1) {
          // Keep last byte in case 0xFF splits across chunk boundary
          buffer = buffer.slice(Math.max(0, buffer.length - 1));
          break;
        }
        let eoi = -1;
        for (let i = soi + 2; i < buffer.length - 1; i += 1) {
          if (buffer[i] === 0xff && buffer[i + 1] === 0xd9) {
            eoi = i + 2;
            break;
          }
        }
        if (eoi === -1) {
          if (soi > 0) buffer = buffer.slice(soi);
          break;
        }

        const frameBytes = new Uint8Array(buffer.slice(soi, eoi));
        buffer = buffer.slice(eoi);
        onJpegFrame(new Blob([frameBytes], { type: 'image/jpeg' }));
      }

      // Guard against runaway buffer on corrupted stream
      if (buffer.length > 2 * 1024 * 1024) {
        buffer = new Uint8Array(0);
      }
    }
  } catch (err) {
    if (!signal.aborted) {
      onError(err instanceof Error ? err : new Error('Koneksi Liveview terputus.'));
    }
  } finally {
    try {
      await callSonyRpc(endpointUrl, 'stopLiveview', [], '1.0', 3000);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function switchCameraFunction(
  endpointUrl: string,
  fnName: 'Remote Shooting' | 'Contents Transfer'
): Promise<void> {
  const res = await callSonyRpc(endpointUrl, 'setCameraFunction', [fnName], '1.0', 6000);
  if (res.error) {
    throw new Error(`setCameraFunction error ${res.error[0]}: ${res.error[1]}`);
  }
}

export async function fetchCameraSources(endpointUrl: string): Promise<string[]> {
  const res = await callSonyRpc<Array<{ source: string }>>(
    endpointUrl,
    'getSourceList',
    [{ scheme: 'storage' }],
    '1.0',
    6000,
    '/sony/avContent'
  );
  if (res.error) {
    throw new Error(`getSourceList error ${res.error[0]}: ${res.error[1]}`);
  }
  const sources = (res.result ?? []).map((s) => s.source).filter(Boolean);
  return sources.length > 0 ? sources : ['storage:memoryCard1'];
}

interface SonyAvContentEntry {
  uri?: string;
  title?: string;
  contentKind?: string;
  createdTime?: string;
  content?: {
    thumbnailUrl?: string;
    smallUrl?: string;
    largeUrl?: string;
    original?: Array<{ url?: string; fileName?: string; stillObject?: string }>;
  };
}

export async function fetchCameraContentList(
  endpointUrl: string,
  sourceUri = 'storage:memoryCard1',
  stIdx = 0,
  cnt = 40
): Promise<CameraContentItem[]> {
  const res = await callSonyRpc<SonyAvContentEntry[]>(
    endpointUrl,
    'getContentList',
    [
      {
        uri: sourceUri,
        stIdx,
        cnt,
        view: 'flat',
        sort: 'descending',
      },
    ],
    '1.3',
    10000,
    '/sony/avContent'
  );
  if (res.error) {
    throw new Error(`getContentList error ${res.error[0]}: ${res.error[1]}`);
  }

  const list = Array.isArray(res.result) ? res.result : [];
  return list
    .filter((entry) => Boolean(entry.uri))
    .map((entry, idx) => {
      const origItem = entry.content?.original?.[0];
      const title =
        origItem?.fileName || entry.title || `DSC0${String(stIdx + idx + 1).padStart(4, '0')}.JPG`;
      const { format, badgeLabel } = classifyMediaFormat(title);
      const originalUrl = origItem?.url || entry.content?.largeUrl || entry.content?.smallUrl || '';
      const smallUrl = entry.content?.smallUrl || entry.content?.largeUrl || originalUrl;
      const thumbnailUrl = entry.content?.thumbnailUrl || smallUrl;
      return {
        uri: entry.uri ?? `${sourceUri}:${idx}`,
        title,
        contentKind: entry.contentKind || 'still',
        createdTime: entry.createdTime || '',
        thumbnailUrl,
        smallUrl,
        originalUrl,
        format,
        badgeLabel,
        transferState: 'idle' as const,
      };
    });
}
