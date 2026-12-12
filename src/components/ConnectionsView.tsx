import { useRef, useState } from 'react';
import {
  Camera,
  FolderSearch,
  FolderSync,
  MapPin,
  Power,
  QrCode,
  RefreshCw,
  Sliders,
  Wifi,
} from 'lucide-react';
import {
  APPS_SCRIPT_TEMPLATE,
  isGdriveConfigured,
  testGoogleDriveConnection,
} from '../services/storageAndDrive';
import type {
  AppSettings,
  CameraProfile,
  FolderWatchState,
  FtpConfig,
  GdriveConfig,
  GpsCoords,
  NativeFtpState,
  WifiConfig,
  WifiState,
} from '../types/lensalink';
import { CompactAccordion } from './CompactAccordion';

interface ConnectionsViewProps {
  connectedCamera: CameraProfile | null;
  wifiConfig: WifiConfig;
  wifiState: WifiState;
  ftpConfig: FtpConfig;
  folderWatch: FolderWatchState;
  nativeFtp: NativeFtpState;
  gdriveConfig: GdriveConfig;
  settings: AppSettings;
  gpsCoords: GpsCoords | null;
  onDisconnect: () => void;
  onOpenPairing: (mode: 'wifi' | 'qr' | 'ble') => void;
  onUpdateWifiConfig: (patch: Partial<WifiConfig>) => void;
  onConnectWifiRemote: () => Promise<void>;
  onDisconnectWifiRemote: () => void;
  onOpenFtpModal: () => void;
  onStartFolderWatch: () => Promise<void>;
  onStopFolderWatch: () => void;
  onImportFtpFolderFiles: (files: FileList) => Promise<void>;
  onStartNativeFtp: () => Promise<void>;
  onStopNativeFtp: () => Promise<void>;
  onRefreshNativeIp: () => Promise<void>;
  onUpdateGdriveConfig: (patch: Partial<GdriveConfig>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export function ConnectionsView({
  connectedCamera,
  wifiConfig,
  wifiState,
  ftpConfig,
  folderWatch,
  nativeFtp,
  gdriveConfig,
  settings,
  gpsCoords,
  onDisconnect,
  onOpenPairing,
  onUpdateWifiConfig,
  onConnectWifiRemote,
  onDisconnectWifiRemote,
  onOpenFtpModal,
  onStartFolderWatch,
  onStopFolderWatch,
  onImportFtpFolderFiles,
  onStartNativeFtp,
  onStopNativeFtp,
  onRefreshNativeIp,
  onUpdateGdriveConfig,
  onUpdateSettings,
}: ConnectionsViewProps) {
  const ftpFolderInputRef = useRef<HTMLInputElement>(null);
  const [testingDrive, setTestingDrive] = useState(false);
  const [driveTestResult, setDriveTestResult] = useState<{ ok: boolean; msg: string } | null>(
    null
  );
  const [copiedScript, setCopiedScript] = useState(false);

  const [ftpOpen, setFtpOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);

  const handleTestDrive = async () => {
    setTestingDrive(true);
    setDriveTestResult(null);
    try {
      const msg = await testGoogleDriveConnection(gdriveConfig);
      setDriveTestResult({ ok: true, msg });
    } catch (err) {
      setDriveTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Gagal terhubung ke Google Drive.',
      });
    } finally {
      setTestingDrive(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const ftpSummary = nativeFtp.running
    ? `${nativeFtp.ip}:${nativeFtp.port}`
    : folderWatch.isWatching
      ? folderWatch.folderName || 'Memantau'
      : 'Siap';

  const driveConfigured = isGdriveConfigured(gdriveConfig);
  const driveSummary =
    gdriveConfig.enabled && driveConfigured
      ? 'Aktif'
      : driveConfigured
        ? 'Siaga'
        : 'Belum diatur';

  const prefsSummary = `${settings.wifiBand} · ${
    settings.transferQuality === 'original' ? 'Asli' : '2M'
  }`;

  return (
    <div className="px-3 pt-3 pb-20 space-y-2.5">
      <input
        ref={ftpFolderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onImportFtpFolderFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Connected Hardware Strip */}
      {connectedCamera && (
        <section className="rounded-xl bg-white border border-[#A7F3D0] p-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[10px] font-semibold text-[#059669] tracking-tight">
              TERHUBUNG
            </div>
            <p className="font-display text-[14px] font-bold text-[#111317] truncate">
              {connectedCamera.name}
            </p>
            <p className="font-mono text-[11px] text-[#5B6270] truncate">
              {connectedCamera.modelCode} · {connectedCamera.connectionMethod}
            </p>
          </div>
          <button
            type="button"
            onClick={onDisconnect}
            className="min-h-[36px] px-3 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Power className="w-3.5 h-3.5 shrink-0" />
            <span>Putus</span>
          </button>
        </section>
      )}

      {/* Primary Card: Wi-Fi Remote API & Pairing Sony (Always Open) */}
      <section className="rounded-xl bg-white border border-[#E2E5EB] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#EA580C] shrink-0" />
            <h2 className="font-display text-[14px] font-bold text-[#111317] truncate">
              Wi-Fi Remote API &amp; Pairing
            </h2>
          </div>
          <span
            className={`font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              wifiState.status === 'connected' ? 'text-[#059669]' : 'text-[#5B6270]'
            }`}
          >
            {wifiState.status === 'connected' ? 'Aktif' : 'Siap'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenPairing('qr')}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] hover:border-[#EA580C] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#111317] min-w-0"
          >
            <QrCode className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
            <span className="truncate">Scan QR</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPairing('wifi')}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] hover:border-[#EA580C] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#111317] min-w-0"
          >
            <Wifi className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
            <span className="truncate">Wi-Fi / BLE</span>
          </button>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[#5B6270] truncate">
            Endpoint Kamera Sony
          </label>
          <input
            type="url"
            value={wifiConfig.endpointUrl}
            onChange={(e) => onUpdateWifiConfig({ endpointUrl: e.target.value })}
            placeholder="http://192.168.122.1:8080/sony/camera"
            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317] min-w-0"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[#5B6270] truncate min-w-0">
            Unduh otomatis:
          </span>
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB] text-[11px] font-mono shrink-0">
            {(['Original', '2M'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onUpdateWifiConfig({ postviewSize: sz })}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
                  wifiConfig.postviewSize === sz
                    ? 'bg-white text-[#111317] font-semibold shadow-xs'
                    : 'text-[#5B6270]'
                }`}
              >
                {sz === 'Original' ? 'Asli' : '2M'}
              </button>
            ))}
          </div>
        </div>

        {wifiState.errorMessage && (
          <p className="text-[11px] text-[#E11D48] break-words">{wifiState.errorMessage}</p>
        )}

        {wifiState.status === 'connected' ? (
          <button
            type="button"
            onClick={onDisconnectWifiRemote}
            className="w-full min-h-[40px] px-3 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48] text-[12px] font-semibold truncate"
          >
            Putuskan Wi-Fi Remote API
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onConnectWifiRemote()}
            disabled={wifiState.status === 'connecting'}
            className="w-full min-h-[40px] px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] font-semibold disabled:opacity-60 truncate"
          >
            {wifiState.status === 'connecting'
              ? 'Menghubungkan...'
              : 'Sambungkan Wi-Fi Remote API'}
          </button>
        )}
      </section>

      {/* Accordion 1: Folder Inbox & Server FTP */}
      <CompactAccordion
        title="Folder Inbox & Server FTP"
        summary={ftpSummary}
        open={ftpOpen}
        onToggle={() => setFtpOpen((v) => !v)}
      >
        <div className="space-y-3">
          {nativeFtp.isAndroid && (
            <div className="p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono text-[11px] tabular-nums min-w-0 truncate">
                  <span className="text-[#111317] font-semibold">
                    {nativeFtp.ip}:{nativeFtp.port}
                  </span>
                  <span className="text-[#5B6270] ml-1.5">({nativeFtp.receivedCount})</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onRefreshNativeIp()}
                  aria-label="Segarkan IP FTP"
                  className="p-1.5 rounded-md border border-[#E2E5EB] bg-white text-[#5B6270] shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {nativeFtp.error && (
                <p className="text-[11px] text-[#E11D48] break-words">{nativeFtp.error}</p>
              )}

              <button
                type="button"
                onClick={() =>
                  void (nativeFtp.running ? onStopNativeFtp() : onStartNativeFtp())
                }
                className={`w-full min-h-[38px] px-3 rounded-lg text-[12px] font-semibold truncate ${
                  nativeFtp.running
                    ? 'bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48]'
                    : 'bg-[#059669] text-white'
                }`}
              >
                {nativeFtp.running
                  ? 'Hentikan Server FTP Android'
                  : 'Jalankan Server FTP Android'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B6270] font-mono tabular-nums">
            <span className="truncate min-w-0">
              FTP: {ftpConfig.host}:{ftpConfig.port}
            </span>
            <span className="whitespace-nowrap shrink-0">
              {folderWatch.syncedShotCount} tersinkron
            </span>
          </div>

          {folderWatch.isWatching && (
            <p className="text-[11px] text-[#059669] font-medium truncate">
              Memantau: {folderWatch.folderName}
            </p>
          )}
          {folderWatch.errorMessage && (
            <p className="text-[11px] text-[#E11D48] break-words">
              {folderWatch.errorMessage}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            {folderWatch.isWatching ? (
              <button
                type="button"
                onClick={onStopFolderWatch}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48] text-[12px] font-semibold truncate"
              >
                Hentikan Pantau
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onStartFolderWatch()}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] hover:border-[#EA580C] text-[#111317] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 min-w-0"
              >
                <FolderSync className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                <span className="truncate">Pantau Inbox</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => ftpFolderInputRef.current?.click()}
              className="min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] hover:bg-[#EEF0F4] text-[#111317] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0"
            >
              <FolderSearch className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Impor Folder</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenFtpModal}
            className="w-full min-h-[36px] px-3 rounded-lg border border-[#E2E5EB] bg-[#F7F8FA] text-[12px] font-semibold text-[#EA580C] inline-flex items-center justify-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Panduan &amp; Profil FTP Sony</span>
          </button>
        </div>
      </CompactAccordion>

      {/* Accordion 2: Auto-Upload Google Drive */}
      <CompactAccordion
        title="Auto-Upload Google Drive"
        summary={driveSummary}
        open={driveOpen}
        onToggle={() => setDriveOpen((v) => !v)}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-[#5B6270] min-w-0 truncate">
              Cadangkan otomatis foto masuk
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={gdriveConfig.enabled}
              onClick={() => onUpdateGdriveConfig({ enabled: !gdriveConfig.enabled })}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                gdriveConfig.enabled ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  gdriveConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB]">
            {[
              { id: 'apps-script' as const, label: 'Apps Script' },
              { id: 'oauth' as const, label: 'Drive Token' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateGdriveConfig({ mode: m.id })}
                className={`min-h-[32px] px-2 rounded-md text-[11px] font-semibold truncate ${
                  gdriveConfig.mode === m.id
                    ? 'bg-white text-[#111317] shadow-xs'
                    : 'text-[#5B6270]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {gdriveConfig.mode === 'apps-script' ? (
            <div className="space-y-2">
              <input
                type="url"
                value={gdriveConfig.webAppUrl}
                onChange={(e) => onUpdateGdriveConfig({ webAppUrl: e.target.value })}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={gdriveConfig.folderName}
                  onChange={(e) => onUpdateGdriveConfig({ folderName: e.target.value })}
                  placeholder="Nama Folder"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] text-[11px] text-[#111317] min-w-0"
                />
                <input
                  type="text"
                  value={gdriveConfig.folderId}
                  onChange={(e) => onUpdateGdriveConfig({ folderId: e.target.value })}
                  placeholder="Folder ID"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317] min-w-0"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="password"
                value={gdriveConfig.accessToken}
                onChange={(e) => onUpdateGdriveConfig({ accessToken: e.target.value })}
                placeholder="OAuth2 Bearer Token (ya29.a0...)"
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
              <input
                type="text"
                value={gdriveConfig.folderId}
                onChange={(e) => onUpdateGdriveConfig({ folderId: e.target.value })}
                placeholder="Folder ID Drive (Opsional)"
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingDrive}
              onClick={() => void handleTestDrive()}
              className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[12px] font-semibold disabled:opacity-60 truncate"
            >
              {testingDrive ? 'Menguji...' : 'Uji Koneksi'}
            </button>
            {gdriveConfig.mode === 'apps-script' && (
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="min-h-[38px] px-3 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] hover:bg-[#EEF0F4] text-[#111317] text-[12px] font-semibold whitespace-nowrap shrink-0"
              >
                {copiedScript ? 'Disalin' : 'Salin Script'}
              </button>
            )}
          </div>

          {driveTestResult && (
            <p
              className={`text-[11px] font-medium break-words ${
                driveTestResult.ok ? 'text-[#059669]' : 'text-[#E11D48]'
              }`}
            >
              {driveTestResult.msg}
            </p>
          )}
        </div>
      </CompactAccordion>

      {/* Accordion 3: Preferensi Transfer & GPS */}
      <CompactAccordion
        title="Preferensi Transfer & GPS"
        summary={prefsSummary}
        open={prefsOpen}
        onToggle={() => setPrefsOpen((v) => !v)}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1 min-w-0">
              <span className="block text-[11px] font-medium text-[#5B6270] truncate">
                Resolusi Default
              </span>
              <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB]">
                {[
                  { id: 'original' as const, label: 'Asli' },
                  { id: '2m' as const, label: '2M' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ transferQuality: opt.id })}
                    className={`min-h-[32px] rounded-md text-[11px] font-semibold ${
                      settings.transferQuality === opt.id
                        ? 'bg-white text-[#111317] shadow-xs'
                        : 'text-[#5B6270]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <span className="block text-[11px] font-medium text-[#5B6270] truncate">
                Pita Wi-Fi Direct
              </span>
              <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB]">
                {(['5 GHz', '2.4 GHz'] as const).map((band) => (
                  <button
                    key={band}
                    type="button"
                    onClick={() => onUpdateSettings({ wifiBand: band })}
                    className={`min-h-[32px] rounded-md font-mono text-[10px] font-semibold whitespace-nowrap ${
                      settings.wifiBand === band
                        ? 'bg-white text-[#111317] shadow-xs'
                        : 'text-[#5B6270]'
                    }`}
                  >
                    {band}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E2E5EB] space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-[#111317] inline-flex items-center gap-1 max-w-full">
                  <MapPin className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span className="truncate">Geotagging GPS</span>
                </p>
                <p className="text-[11px] text-[#5B6270] font-mono tabular-nums truncate">
                  {settings.geotagEnabled
                    ? gpsCoords
                      ? `${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)}`
                      : 'Menunggu GPS'
                    : 'Nonaktif'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.geotagEnabled}
                onClick={() =>
                  onUpdateSettings({ geotagEnabled: !settings.geotagEnabled })
                }
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                  settings.geotagEnabled ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                    settings.geotagEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-[#111317] truncate">
                  Pratinjau JPEG Saat Impor
                </p>
                <p className="text-[11px] text-[#5B6270] truncate">
                  Tampilkan preview cepat saat simpan .ARW
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoJpeg}
                onClick={() => onUpdateSettings({ autoJpeg: !settings.autoJpeg })}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                  settings.autoJpeg ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                    settings.autoJpeg ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </CompactAccordion>
    </div>
  );
}
