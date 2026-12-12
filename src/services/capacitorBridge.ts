type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  convertFileSrc?: (path: string) => string;
  registerPlugin?: <T = Record<string, unknown>>(name: string) => T;
};

function getCapacitor(): CapacitorGlobal | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function isAndroidNative(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
}

export interface SonyPairingPlugin {
  requestCameraPermission(): Promise<{ granted: boolean }>;
  startBluetoothScan(): Promise<void>;
  stopBluetoothScan(): Promise<void>;
  pairBluetoothDevice(opts: { address: string }): Promise<{ bonded?: boolean }>;
  connectWifiFromQr(opts: { ssid: string; password: string }): Promise<{ connected?: boolean }>;
  openWifiSettings(): Promise<void>;
  addListener(
    event: string,
    cb: (data: Record<string, unknown>) => void
  ): Promise<{ remove: () => void }>;
}

export interface SonyFtpServerPlugin {
  getLocalIp(): Promise<{ ip: string; allIps: string[] }>;
  startServer(opts: { port: number; username: string; password: string }): Promise<{
    running: boolean;
    ip: string;
    port: number;
    receivedCount: number;
  }>;
  stopServer(): Promise<{ running: boolean }>;
  addListener(
    event: 'ftpPhotoReceived',
    cb: (data: {
      savedPath: string;
      filename: string;
      mimeType: string;
      receivedCount: number;
    }) => void
  ): Promise<{ remove: () => void }>;
}

function getPlugin<T>(name: string): T | null {
  const cap = getCapacitor();
  if (!cap?.registerPlugin) return null;
  try {
    return cap.registerPlugin<T>(name);
  } catch {
    return null;
  }
}

export interface ParsedQrWifi {
  raw: string;
  ssid: string;
  password: string;
  modelCode: string | null;
  macAddress: string | null;
}

export function parseSonyQrPayload(raw: string): ParsedQrWifi | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let ssid = '';
  let password = '';
  let modelCode: string | null = null;
  let macAddress: string | null = null;

  if (/^(W01:|WIFI:)/i.test(trimmed)) {
    const tokens = trimmed.replace(/^(W01:|WIFI:)/i, '').split(';').filter(Boolean);
    for (const token of tokens) {
      const idx = token.indexOf(':');
      if (idx === -1) continue;
      const key = token.slice(0, idx).toUpperCase();
      const val = token.slice(idx + 1).trim();
      if (key === 'S' && val) ssid = val;
      if (key === 'P' && val) password = val;
      if (key === 'C' && val) modelCode = val;
      if (key === 'M' && val) macAddress = val;
    }
  }
  if (!ssid) return null;
  if (!modelCode && ssid.includes(':')) {
    const parts = ssid.split(':');
    const tail = parts[parts.length - 1]?.trim();
    if (tail) modelCode = tail;
  }
  return { raw: trimmed, ssid, password, modelCode, macAddress };
}

export async function connectNativeWifi(ssid: string, password: string): Promise<void> {
  const plugin = getPlugin<SonyPairingPlugin>('SonyPairing');
  if (!isAndroidNative() || !plugin) {
    throw new Error('Koneksi Wi-Fi langsung hanya tersedia di aplikasi Android (.apk).');
  }
  await plugin.connectWifiFromQr({ ssid, password });
}

export async function openNativeWifiSettings(): Promise<void> {
  const plugin = getPlugin<SonyPairingPlugin>('SonyPairing');
  if (isAndroidNative() && plugin) {
    await plugin.openWifiSettings();
  }
}

export async function startNativeBleScan(
  onDevice: (dev: { name: string; address: string }) => void,
  onError: (msg: string) => void
): Promise<() => void> {
  const plugin = getPlugin<SonyPairingPlugin>('SonyPairing');
  if (!isAndroidNative() || !plugin) {
    throw new Error('Pemindaian Bluetooth kamera Sony hanya tersedia di aplikasi Android (.apk).');
  }
  const h1 = await plugin.addListener('bleDeviceFound', (data) => {
    onDevice({
      name: String(data.name || 'Sony Camera'),
      address: String(data.address || ''),
    });
  });
  const h2 = await plugin.addListener('bleScanError', (data) => {
    onError(String(data.message || 'Pemindaian Bluetooth gagal.'));
  });
  await plugin.startBluetoothScan();
  return () => {
    void plugin.stopBluetoothScan();
    h1.remove();
    h2.remove();
  };
}

export async function pairNativeBleDevice(address: string): Promise<void> {
  const plugin = getPlugin<SonyPairingPlugin>('SonyPairing');
  if (!isAndroidNative() || !plugin) {
    throw new Error('Pairing Bluetooth hanya tersedia di aplikasi Android (.apk).');
  }
  await plugin.pairBluetoothDevice({ address });
}

export async function getNativeFtpIp(): Promise<{ ip: string; allIps: string[] }> {
  const plugin = getPlugin<SonyFtpServerPlugin>('SonyFtpServer');
  if (!isAndroidNative() || !plugin) {
    return { ip: '192.168.43.1', allIps: [] };
  }
  return plugin.getLocalIp();
}

export async function startNativeFtpServer(opts: {
  port: number;
  username: string;
  password: string;
}) {
  const plugin = getPlugin<SonyFtpServerPlugin>('SonyFtpServer');
  if (!isAndroidNative() || !plugin) {
    throw new Error('Server FTP bawaan hanya tersedia di aplikasi Android (.apk).');
  }
  return plugin.startServer(opts);
}

export async function stopNativeFtpServer() {
  const plugin = getPlugin<SonyFtpServerPlugin>('SonyFtpServer');
  if (!isAndroidNative() || !plugin) {
    return { running: false };
  }
  return plugin.stopServer();
}

export async function listenNativeFtpPhotos(
  cb: (data: {
    savedPath: string;
    filename: string;
    mimeType: string;
    receivedCount: number;
  }) => void
) {
  const plugin = getPlugin<SonyFtpServerPlugin>('SonyFtpServer');
  if (!isAndroidNative() || !plugin) return null;
  return plugin.addListener('ftpPhotoReceived', cb);
}

export async function readNativeFtpFileBlob(savedPath: string, mimeType: string): Promise<Blob> {
  const cap = getCapacitor();
  const fileUrl = cap?.convertFileSrc ? cap.convertFileSrc(savedPath) : savedPath;
  const mime = mimeType || 'image/jpeg';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(fileUrl, { cache: 'no-store' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) return blob.type ? blob : new Blob([blob], { type: mime });
      }
    } catch {
      // Retry shortly
    }
    if (attempt < 2) await new Promise((r) => window.setTimeout(r, 35));
  }
  throw new Error('Gagal membaca file foto dari inbox Android.');
}
