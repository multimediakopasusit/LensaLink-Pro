import cameraAlphaHero from '../assets/images/sony_alpha_studio_light_1797099155690.jpg';
import type {
  AppSettings,
  CameraProfile,
  FtpConfig,
  GdriveConfig,
  MediaItem,
  WifiConfig,
} from '../types/lensalink';

export const MEDIA_IDB_NAME = 'lensalink_media_db_v1';
export const MEDIA_IDB_STORE = 'photos';
export const FOLDERS_STORAGE_KEY = 'lensalink_gallery_folders_v1';
export const ACTIVE_FOLDER_KEY = 'lensalink_active_folder_v1';
export const SETTINGS_STORAGE_KEY = 'lensalink_settings_v1';
export const SESSION_STORAGE_KEY = 'lensalink_recent_session_v1';
export const WIFI_STORAGE_KEY = 'lensalink_sony_wifi_v1';
export const FTP_STORAGE_KEY = 'lensalink_sony_ftp_v1';
export const CUSTOM_CAMS_STORAGE_KEY = 'lensalink_custom_sony_cams_v1';
export const ACTIVE_CAM_ID_KEY = 'lensalink_active_cam_id_v1';
export const MANUAL_WIFI_KEY = 'lensalink_manual_wifi_v1';
export const GDRIVE_STORAGE_KEY = 'lensalink_gdrive_v1';

export const DEFAULT_CAMERA_HERO_URL = cameraAlphaHero;

export const CAMERA_CATALOG: CameraProfile[] = [
  {
    id: 'cam-a7m4',
    brand: 'Sony',
    series: 'Alpha',
    name: 'Sony Alpha 7 IV',
    modelCode: 'ILCE-7M4',
    lens: 'E-Mount Full-Frame',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'Alpha Full-Frame · 33 MP · 5 GHz',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-a7m3',
    brand: 'Sony',
    series: 'Alpha',
    name: 'Sony Alpha 7 III',
    modelCode: 'ILCE-7M3',
    lens: 'E-Mount Full-Frame',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '2.4 GHz',
    connectionMethod: 'Wi-Fi API · FTP · SD/USB',
    specSummary: 'Alpha Full-Frame · 24.2 MP · FTP',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: false },
  },
  {
    id: 'cam-a7rv',
    brand: 'Sony',
    series: 'Alpha',
    name: 'Sony Alpha 7R V',
    modelCode: 'ILCE-7RM5',
    lens: 'E-Mount Full-Frame',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'Alpha Full-Frame · 61 MP · 5 GHz',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-a7cii',
    brand: 'Sony',
    series: 'Alpha',
    name: 'Sony Alpha 7C II',
    modelCode: 'ILCE-7CM2',
    lens: 'E-Mount Compact Full-Frame',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'Alpha Compact Full-Frame · 33 MP',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-a6700',
    brand: 'Sony',
    series: 'APS-C',
    name: 'Sony Alpha 6700',
    modelCode: 'ILCE-6700',
    lens: 'E-Mount APS-C',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'Alpha APS-C · 26 MP · 5 GHz',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-fx3',
    brand: 'Sony',
    series: 'FX',
    name: 'Sony FX3 Cinema Line',
    modelCode: 'ILME-FX3',
    lens: 'E-Mount Full-Frame Cinema',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'Cinema Line Full-Frame · 5 GHz',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-zve1',
    brand: 'Sony',
    series: 'ZV',
    name: 'Sony ZV-E1',
    modelCode: 'ZV-E1',
    lens: 'E-Mount Full-Frame Vlog',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: 'Wi-Fi API · FTP · USB-C UVC',
    specSummary: 'ZV Vlog Full-Frame · USB Streaming',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  },
  {
    id: 'cam-rx100m7',
    brand: 'Sony',
    series: 'RX',
    name: 'Sony Cyber-shot RX100 VII',
    modelCode: 'DSC-RX100M7',
    lens: 'ZEISS 24-200mm F2.8-4.5',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '2.4 GHz',
    connectionMethod: 'Wi-Fi Remote API · SD',
    specSummary: 'Cyber-shot RX · 20.1 MP · Wi-Fi Direct',
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: false, usbStreaming: false },
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  autoJpeg: true,
  transferQuality: 'original',
  geotagEnabled: true,
  wifiBand: '5 GHz',
};

export const DEFAULT_WIFI_CONFIG: WifiConfig = {
  endpointUrl: 'http://192.168.122.1:8080/sony/camera',
  postviewSize: 'Original',
  pollShutterEvents: true,
};

export const DEFAULT_FTP_CONFIG: FtpConfig = {
  host: '192.168.43.1',
  port: '2121',
  username: 'sonyftp',
  password: '',
  remoteDirectory: '/LensaLink/Sony',
  transferTarget: 'JPEG',
  autoFtpOnShoot: true,
  secureFtps: false,
};

export const DEFAULT_GDRIVE_CONFIG: GdriveConfig = {
  enabled: true,
  mode: 'apps-script',
  webAppUrl: '',
  accessToken: '',
  folderName: 'LensaLink Pro',
  folderId: '',
};

export const APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (data.action === "ping") {
      return ContentService.createTextOutput(JSON.stringify({ ok: true, message: "LensaLink Pro Drive Ready" })).setMimeType(ContentService.MimeType.JSON);
    }
    var folder;
    if (data.folderId) {
      folder = DriveApp.getFolderById(data.folderId);
    } else {
      var fname = data.folderName || "LensaLink Pro";
      var folders = DriveApp.getFoldersByName(fname);
      folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(fname);
    }
    var bytes = Utilities.base64Decode(data.base64);
    var blob = Utilities.newBlob(bytes, data.mimeType || "image/jpeg", data.filename || ("IMG_" + Date.now() + ".jpg"));
    var file = folder.createFile(blob);
    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      fileId: file.getId(),
      webViewLink: file.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

const SONY_BODY_NAMES: Record<string, string> = {
  'ILCE-7M3': 'Sony Alpha 7 III (ILCE-7M3)',
  'ILCE-7M4': 'Sony Alpha 7 IV (ILCE-7M4)',
  'ILCE-7RM4': 'Sony Alpha 7R IV (ILCE-7RM4)',
  'ILCE-7RM5': 'Sony Alpha 7R V (ILCE-7RM5)',
  'ILCE-7SM3': 'Sony Alpha 7S III (ILCE-7SM3)',
  'ILCE-7C': 'Sony Alpha 7C (ILCE-7C)',
  'ILCE-7CM2': 'Sony Alpha 7C II (ILCE-7CM2)',
  'ILCE-6000': 'Sony Alpha 6000 (ILCE-6000)',
  'ILCE-6400': 'Sony Alpha 6400 (ILCE-6400)',
  'ILCE-6600': 'Sony Alpha 6600 (ILCE-6600)',
  'ILCE-6700': 'Sony Alpha 6700 (ILCE-6700)',
  'ILCE-9M2': 'Sony Alpha 9 II (ILCE-9M2)',
  'ILCE-1': 'Sony Alpha 1 (ILCE-1)',
  'ZV-E10': 'Sony ZV-E10',
  'ZV-E10M2': 'Sony ZV-E10 II',
  'ZV-E1': 'Sony ZV-E1',
  'ILME-FX3': 'Sony FX3 (ILME-FX3)',
  'ILME-FX30': 'Sony FX30 (ILME-FX30)',
  'DSC-RX100M7': 'Sony RX100 VII (DSC-RX100M7)',
};

export function formatSonyBodyName(rawModel: string): string {
  const clean = String(rawModel || '').trim();
  if (!clean || clean.toUpperCase() === 'SONY') return 'Sony Camera';
  const upper = clean.toUpperCase();
  if (SONY_BODY_NAMES[upper]) return SONY_BODY_NAMES[upper];
  return upper.startsWith('SONY') ? clean : `Sony ${clean}`;
}

export function formatWibNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} WIB`;
}

export function loadStoredJson<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<T>) } : fallback;
  } catch {
    return fallback;
  }
}

export function loadCameraList(): CameraProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMS_STORAGE_KEY);
    if (!raw) return CAMERA_CATALOG;
    const custom = JSON.parse(raw) as CameraProfile[];
    if (!Array.isArray(custom)) return CAMERA_CATALOG;
    const known = new Set(CAMERA_CATALOG.map((c) => c.id));
    return [...custom.filter((c) => c && c.brand === 'Sony' && !known.has(c.id)), ...CAMERA_CATALOG];
  } catch {
    return CAMERA_CATALOG;
  }
}

export function buildCustomCameraProfile(opts: {
  id: string;
  name: string;
  modelCode: string;
  connectionMethod: string;
  specSummary: string;
}): CameraProfile {
  return {
    id: opts.id,
    brand: 'Sony',
    series: 'Alpha',
    name: opts.name,
    modelCode: opts.modelCode,
    lens: 'E-Mount',
    formatMode: 'RAW+J',
    rawExtension: '.ARW',
    filePrefix: 'DSC0',
    band: '5 GHz',
    connectionMethod: opts.connectionMethod,
    specSummary: opts.specSummary,
    imageUrl: cameraAlphaHero,
    capabilities: { wifiRemoteApi: true, ftpTransfer: true, usbStreaming: true },
  };
}

function openMediaIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(MEDIA_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_IDB_STORE)) {
        db.createObjectStore(MEDIA_IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveMediaListToIdb(
  items: MediaItem[],
  syncMap: Map<string, string>
): Promise<void> {
  try {
    const db = await openMediaIdb();
    const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
    const store = tx.objectStore(MEDIA_IDB_STORE);
    const keepIds = new Set(items.map((it) => it.id));

    const existingKeys = await new Promise<IDBValidKey[]>((res, rej) => {
      const req = store.getAllKeys();
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => rej(req.error);
    });

    for (const k of existingKeys) {
      const strKey = String(k);
      if (!keepIds.has(strKey)) {
        store.delete(k);
        syncMap.delete(strKey);
      }
    }

    for (let idx = 0; idx < items.length; idx += 1) {
      const it = items[idx];
      const sig = `${it.driveStatus || ''}|${it.driveUrl || ''}|${it.transferred ? 1 : 0}|${
        it.folderId || 'umum'
      }|${it.rating ?? 0}|${it.cullFlag || ''}|${idx}`;
      if (syncMap.get(it.id) === sig) continue;
      store.put({
        id: it.id,
        sortOrder: idx,
        filename: it.filename,
        format: it.format,
        badgeLabel: it.badgeLabel,
        sizeMb: it.sizeMb,
        width: it.width,
        height: it.height,
        exifSummary: it.exifSummary,
        iso: it.iso,
        aperture: it.aperture,
        shutter: it.shutter,
        focalLength: it.focalLength,
        lensModel: it.lensModel,
        capturedAt: it.capturedAt,
        cameraModel: it.cameraModel,
        alt: it.alt,
        selected: false,
        transferred: Boolean(it.transferred),
        mimeType: it.mimeType,
        source: it.source,
        folderId: it.folderId || 'umum',
        rating: it.rating ?? 0,
        cullFlag: it.cullFlag ?? null,
        gpsCoords: it.gpsCoords ?? null,
        driveStatus: it.driveStatus || null,
        driveUrl: it.driveUrl || '',
        driveError: it.driveError || null,
        fileBlob: it.fileBlob || null,
      });
      syncMap.set(it.id, sig);
    }

    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB write failures in restricted modes
  }
}

export async function loadMediaListFromIdb(): Promise<MediaItem[]> {
  try {
    const db = await openMediaIdb();
    const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
    const store = tx.objectStore(MEDIA_IDB_STORE);
    const rows = await new Promise<Array<MediaItem & { sortOrder?: number }>>((res, rej) => {
      const req = store.getAll();
      req.onsuccess = () => res((req.result as Array<MediaItem & { sortOrder?: number }>) || []);
      req.onerror = () => rej(req.error);
    });
    db.close();
    rows.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    return rows.map((r) => {
      let imageUrl = '';
      if (r.fileBlob) {
        try {
          imageUrl = URL.createObjectURL(r.fileBlob);
        } catch {
          imageUrl = '';
        }
      }
      return {
        ...r,
        imageUrl,
        rating: r.rating ?? 0,
        cullFlag: r.cullFlag ?? null,
        gpsCoords: r.gpsCoords ?? null,
      };
    });
  } catch {
    return [];
  }
}

export async function getItemBlob(item: MediaItem): Promise<Blob> {
  if (item.fileBlob) return item.fileBlob;
  if (item.imageUrl) {
    const res = await fetch(item.imageUrl);
    if (!res.ok) throw new Error(`Gagal memuat file foto (HTTP ${res.status}).`);
    return res.blob();
  }
  throw new Error('Blob foto tidak tersedia.');
}

export async function savePhotoToDevice(item: MediaItem): Promise<{ ok: boolean; cancelled?: boolean }> {
  const blob = await getItemBlob(item);
  const filename = item.filename || `LensaLink_${Date.now()}.jpg`;
  const mime = blob.type || 'image/jpeg';

  try {
    if (typeof navigator.share === 'function') {
      const file = new File([blob], filename, { type: mime });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return { ok: true };
      }
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, cancelled: true };
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true };
}

export function isGdriveConfigured(cfg: GdriveConfig): boolean {
  if (!cfg) return false;
  if (cfg.mode === 'oauth') return Boolean(cfg.accessToken?.trim());
  return Boolean(cfg.webAppUrl?.trim());
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadToGoogleDrive(
  item: MediaItem,
  cfg: GdriveConfig
): Promise<{ fileId: string; webViewLink: string }> {
  const fileBlob = await getItemBlob(item);
  const mimeType = item.mimeType || fileBlob.type || 'image/jpeg';
  const filename = item.filename || `LensaLink_${Date.now()}.jpg`;

  if (cfg.mode === 'oauth') {
    const token = cfg.accessToken.trim();
    if (!token) throw new Error('Access Token Google Drive belum diisi.');
    const metadata: { name: string; mimeType: string; parents?: string[] } = { name: filename, mimeType };
    if (cfg.folderId.trim()) {
      metadata.parents = [cfg.folderId.trim()];
    }
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(fileBlob.size),
        },
        body: JSON.stringify(metadata),
      }
    );
    if (!initRes.ok) {
      const errData = (await initRes.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(errData?.error?.message || `Google Drive API HTTP ${initRes.status}`);
    }
    const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location');
    if (!uploadUrl) throw new Error('Server Google Drive tidak mengembalikan URL unggahan.');

    const buf = await fileBlob.arrayBuffer();
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: buf,
    });
    const data = (await putRes.json().catch(() => ({}))) as {
      id?: string;
      webViewLink?: string;
      error?: { message?: string };
    };
    if (!putRes.ok) {
      throw new Error(data?.error?.message || `Gagal mengunggah file (HTTP ${putRes.status})`);
    }
    return { fileId: data.id || '', webViewLink: data.webViewLink || '' };
  }

  const url = cfg.webAppUrl.trim();
  if (!url) throw new Error('URL Web App Apps Script belum diisi.');
  const base64 = await blobToBase64(fileBlob);
  const payload = {
    action: 'upload_photo',
    filename,
    mimeType,
    base64,
    folderName: (cfg.folderName || 'LensaLink Pro').trim(),
    folderId: cfg.folderId.trim(),
    cameraModel: item.cameraModel || 'SONY',
    capturedAt: item.capturedAt || '',
    exifSummary: item.exifSummary || '',
  };

  let res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get('location') || res.headers.get('Location');
    if (loc) res = await fetch(loc, { method: 'GET', redirect: 'follow' });
  }
  const text = await res.text();
  if (text && (text.includes('accounts.google.com') || (text.trim().startsWith('<') && text.includes('<html')))) {
    throw new Error(
      "Apps Script meminta login Google. Pastikan saat Deploy Web App, 'Who has access' diatur ke 'Anyone'."
    );
  }
  interface AppsScriptUploadResp {
    ok?: boolean;
    error?: string;
    fileId?: string;
    webViewLink?: string;
    url?: string;
  }
  const data: AppsScriptUploadResp | null = (() => {
    try {
      return JSON.parse(text) as AppsScriptUploadResp;
    } catch {
      return null;
    }
  })();
  if (!res.ok && res.status !== 302) {
    throw new Error(data?.error || `HTTP ${res.status} saat upload ke Apps Script.`);
  }
  if (data?.ok === false) {
    throw new Error(data.error || 'Apps Script menolak unggahan.');
  }
  return {
    fileId: data?.fileId || '',
    webViewLink: data?.webViewLink || data?.url || '',
  };
}

export async function testGoogleDriveConnection(cfg: GdriveConfig): Promise<string> {
  if (cfg.mode === 'oauth') {
    const token = cfg.accessToken.trim();
    if (!token) throw new Error('Masukkan Access Token OAuth2 terlebih dahulu.');
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      user?: { displayName?: string; emailAddress?: string };
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(data?.error?.message || `Token tidak valid (HTTP ${res.status})`);
    return `Terhubung: ${data.user?.emailAddress || data.user?.displayName || 'Google Drive'}`;
  }

  const url = cfg.webAppUrl.trim();
  if (!url) throw new Error('Masukkan URL Web App Apps Script terlebih dahulu.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'ping' }),
  });
  if (!res.ok) throw new Error(`Apps Script merespons HTTP ${res.status}`);
  const text = await res.text();
  try {
    const data = JSON.parse(text) as { ok?: boolean; error?: string; message?: string };
    if (data?.ok === false) throw new Error(data.error || 'Ping gagal.');
    return data?.message || 'Apps Script terhubung & siap menerima foto.';
  } catch {
    return 'Endpoint Apps Script merespons (HTTP 200).';
  }
}

export const SUPPORTED_MEDIA_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.avif',
  '.gif', '.bmp', '.tif', '.tiff', '.arw', '.srf', '.sr2', '.dng', '.raw',
  '.cr2', '.cr3', '.crw', '.nef', '.nrw', '.raf', '.orf', '.rw2', '.pef',
  '.srw', '.x3f', '.rwl', '.3fr', '.mp4', '.mov',
];

export function isSupportedMediaFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return SUPPORTED_MEDIA_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export async function pickInboxDirectory(): Promise<FileSystemDirectoryHandle> {
  if (typeof window !== 'undefined' && window.self !== window.top) {
    throw new Error(
      'Pemantauan otomatis diblokir di frame pratinjau. Gunakan tombol Pilih Folder Inbox FTP atau buka aplikasi di tab baru.'
    );
  }
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  if (!picker) {
    throw new Error('Browser ini belum mendukung pemantauan folder otomatis. Gunakan tombol Pilih Folder Inbox FTP.');
  }
  return picker({ id: 'lensalink-sony-ftp-inbox', mode: 'read' });
}

async function scanDirRecursive(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  depth: number,
  out: Array<{ key: string; file: File }>
): Promise<void> {
  const iter = (dir as unknown as {
    values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  }).values();
  for await (const handle of iter) {
    if (handle.kind === 'file') {
      if (!isSupportedMediaFilename(handle.name)) continue;
      const file = await handle.getFile();
      out.push({ key: `${prefix}/${handle.name}:${file.size}:${file.lastModified}`, file });
    } else if (handle.kind === 'directory' && depth < 1) {
      await scanDirRecursive(handle, `${prefix}/${handle.name}`, depth + 1, out);
    }
  }
}

export async function listInboxFiles(
  dir: FileSystemDirectoryHandle
): Promise<Array<{ key: string; file: File }>> {
  const out: Array<{ key: string; file: File }> = [];
  await scanDirRecursive(dir, dir.name, 0, out);
  out.sort((a, b) => b.file.lastModified - a.file.lastModified);
  return out;
}
