import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Bluetooth,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Laptop,
  Lock,
  QrCode,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import {
  connectNativeWifi,
  isAndroidNative,
  openNativeWifiSettings,
  pairNativeBleDevice,
  parseSonyQrPayload,
  startNativeBleScan,
} from '../services/capacitorBridge';
import {
  buildCustomCameraProfile,
  savePhotoToDevice,
} from '../services/storageAndDrive';
import type {
  CameraProfile,
  FtpConfig,
  MediaItem,
} from '../types/lensalink';

/* ---------------- PAIRING MODAL (QR / MANUAL WIFI / BLE) ---------------- */

interface PairingModalProps {
  initialMode: 'wifi' | 'qr' | 'ble';
  onClose: () => void;
  onPairCamera: (cam: CameraProfile) => void;
}

export function PairingModal({ initialMode, onClose, onPairCamera }: PairingModalProps) {
  const [tab, setTab] = useState<'wifi' | 'qr' | 'ble'>(initialMode);
  const [ssid, setSsid] = useState(() => {
    try {
      return (
        (JSON.parse(localStorage.getItem('lensalink_manual_wifi_v1') || '{}') as { ssid?: string })
          .ssid || ''
      );
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState(() => {
    try {
      return (
        (
          JSON.parse(localStorage.getItem('lensalink_manual_wifi_v1') || '{}') as {
            password?: string;
          }
        ).password || ''
      );
    } catch {
      return '';
    }
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [bleDevices, setBleDevices] = useState<Array<{ name: string; address: string }>>([]);
  const [bleScanning, setBleScanning] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (tab !== 'qr') return;
    let alive = true;
    let stream: MediaStream | null = null;
    let raf = 0;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!alive) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (!alive) return;
          const vid = videoRef.current;
          const cv = canvasRef.current;
          if (vid && cv && vid.readyState >= 2 && vid.videoWidth > 0) {
            cv.width = vid.videoWidth;
            cv.height = vid.videoHeight;
            const ctx = cv.getContext('2d');
            if (ctx) {
              ctx.drawImage(vid, 0, 0, cv.width, cv.height);
              const imgData = ctx.getImageData(0, 0, cv.width, cv.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                const parsed = parseSonyQrPayload(decoded.data);
                if (parsed) {
                  setSsid(parsed.ssid);
                  setPassword(parsed.password);
                  setInfoMsg(`QR Sony terbaca: ${parsed.ssid}`);
                  setTab('wifi');
                  return;
                }
              }
            }
          }
          raf = window.requestAnimationFrame(tick);
        };
        raf = window.requestAnimationFrame(tick);
      } catch {
        if (alive) {
          setErrorMsg(
            'Kamera perangkat tidak dapat diakses untuk memindai QR. Gunakan tab Wi-Fi Manual.'
          );
        }
      }
    })();

    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [tab]);

  const handleManualConnect = async () => {
    const cleanSsid = ssid.trim();
    const cleanPass = password.trim();
    if (!cleanSsid) {
      setErrorMsg('Masukkan nama SSID Wi-Fi kamera terlebih dahulu.');
      return;
    }
    try {
      localStorage.setItem(
        'lensalink_manual_wifi_v1',
        JSON.stringify({ ssid: cleanSsid, password: cleanPass })
      );
    } catch {
      // Ignore
    }

    if (!isAndroidNative()) {
      setInfoMsg(
        `Profil SSID "${cleanSsid}" disimpan. Hubungkan Wi-Fi ke hotspot kamera Sony tersebut, lalu klik Sambungkan Wi-Fi Remote API.`
      );
      onPairCamera(
        buildCustomCameraProfile({
          id: `wifi-manual-${cleanSsid}`,
          name: cleanSsid,
          modelCode: cleanSsid,
          connectionMethod: `Wi-Fi ${cleanSsid}`,
          specSummary: 'Profil Wi-Fi Kamera Sony',
        })
      );
      return;
    }

    setErrorMsg(null);
    try {
      await connectNativeWifi(cleanSsid, cleanPass);
      onPairCamera(
        buildCustomCameraProfile({
          id: `wifi-native-${cleanSsid}`,
          name: cleanSsid,
          modelCode: cleanSsid,
          connectionMethod: `Wi-Fi ${cleanSsid}`,
          specSummary: 'Terhubung via Wi-Fi Direct Android',
        })
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyambungkan Wi-Fi kamera.');
    }
  };

  const handleStartBle = async () => {
    setErrorMsg(null);
    setBleDevices([]);
    setBleScanning(true);
    try {
      await startNativeBleScan(
        (dev) => {
          setBleDevices((prev) =>
            prev.some((d) => d.address === dev.address) ? prev : [...prev, dev]
          );
        },
        (msg) => {
          setErrorMsg(msg);
          setBleScanning(false);
        }
      );
    } catch (err) {
      setBleScanning(false);
      setErrorMsg(err instanceof Error ? err.message : 'BLE tidak tersedia di browser.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pasangkan Kamera Sony"
      className="fixed inset-0 z-50 bg-[#111317]/35 backdrop-blur-xs flex items-end justify-center"
    >
      <div className="w-full max-w-[430px] rounded-t-2xl bg-white border border-[#E2E5EB] shadow-xl overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[#E2E5EB] flex items-center justify-between gap-2">
          <h2 className="font-display text-[14px] font-bold text-[#111317] truncate">
            Pasangkan Kamera Sony
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6270] hover:bg-[#F1F3F5] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-3 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB]">
            {[
              { id: 'qr' as const, label: 'Scan QR', icon: QrCode },
              { id: 'wifi' as const, label: 'Wi-Fi', icon: Wifi },
              { id: 'ble' as const, label: 'Bluetooth', icon: Bluetooth },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setTab(item.id);
                  }}
                  className={`min-h-[34px] px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 min-w-0 ${
                    tab === item.id
                      ? 'bg-white text-[#111317] shadow-xs'
                      : 'text-[#5B6270]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {tab === 'qr' && (
            <div className="space-y-2">
              <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#EEF0F4] border border-[#E2E5EB]">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute inset-8 border-2 border-[#EA580C] rounded-lg pointer-events-none" />
              </div>
              <p className="text-[11px] text-[#5B6270] text-center">
                Arahkan kamera ke kode QR Wi-Fi di layar kamera Sony (MENU → Network → Ctrl w/ Smartphone).
              </p>
            </div>
          )}

          {tab === 'wifi' && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5B6270] mb-1 truncate">
                  SSID Wi-Fi Kamera (mis. DIRECT-xxxx:ILCE-7M4)
                </label>
                <input
                  type="text"
                  value={ssid}
                  onChange={(e) => setSsid(e.target.value)}
                  placeholder="DIRECT-..."
                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[12px] text-[#111317]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                  Kata Sandi Wi-Fi Kamera
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[12px] text-[#111317]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleManualConnect()}
                  className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] font-semibold truncate"
                >
                  Simpan &amp; Sambungkan
                </button>
                {isAndroidNative() && (
                  <button
                    type="button"
                    onClick={() => void openNativeWifiSettings()}
                    className="min-h-[40px] px-2.5 rounded-lg border border-[#E2E5EB] text-[11px] font-medium text-[#111317] whitespace-nowrap shrink-0"
                  >
                    Setelan Wi-Fi
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'ble' && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-[#5B6270]">
                Pairing Bluetooth Low Energy untuk sinkronisasi lokasi &amp; pemicu koneksi cepat pada aplikasi Android.
              </p>
              <button
                type="button"
                disabled={bleScanning}
                onClick={() => void handleStartBle()}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] font-semibold disabled:opacity-60 truncate"
              >
                {bleScanning ? 'Memindai Kamera Sony...' : 'Pindai Bluetooth Sony'}
              </button>
              {bleDevices.length > 0 && (
                <div className="divide-y divide-[#E2E5EB] border border-[#E2E5EB] rounded-lg">
                  {bleDevices.map((dev) => (
                    <button
                      key={dev.address}
                      type="button"
                      onClick={() => void pairNativeBleDevice(dev.address)}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA]"
                    >
                      <span className="text-[12px] font-medium text-[#111317] truncate min-w-0">
                        {dev.name}
                      </span>
                      <span className="font-mono text-[11px] text-[#EA580C] font-semibold whitespace-nowrap shrink-0">
                        Pasangkan
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {infoMsg && <p className="text-[11px] text-[#059669] break-words">{infoMsg}</p>}
          {errorMsg && <p className="text-[11px] text-[#E11D48] break-words">{errorMsg}</p>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- FTP SETTINGS & GUIDE MODAL ---------------- */

interface FtpSettingsModalProps {
  config: FtpConfig;
  cameraName: string;
  onUpdateConfig: (patch: Partial<FtpConfig>) => void;
  onClose: () => void;
}

export function FtpSettingsModal({
  config,
  cameraName,
  onUpdateConfig,
  onClose,
}: FtpSettingsModalProps) {
  const [guideTab, setGuideTab] = useState<'android' | 'laptop'>('android');
  const [copied, setCopied] = useState(false);

  const port = config.port || '2121';
  const pyCmd = `python3 -m pyftpdlib -p ${port} -u ${config.username || 'sonyftp'} -P ${
    config.password || '1234'
  } -w -d ./SonyInbox`;

  const copyCmd = async () => {
    try {
      await navigator.clipboard.writeText(pyCmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Profil FTP Sony"
      className="fixed inset-0 z-50 bg-[#111317]/35 backdrop-blur-xs flex items-end justify-center"
    >
      <div className="w-full max-w-[430px] max-h-[88vh] rounded-t-2xl bg-white border border-[#E2E5EB] shadow-xl flex flex-col overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[#E2E5EB] flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[14px] font-bold text-[#111317] truncate">
              Profil &amp; Panduan FTP Sony
            </h2>
            <p className="text-[11px] text-[#5B6270] truncate">{cameraName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6270] hover:bg-[#F1F3F5] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 min-w-0">
              <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                Host / IP FTP
              </label>
              <input
                type="text"
                value={config.host}
                onChange={(e) => onUpdateConfig({ host: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[#5B6270] mb-1">Port</label>
              <input
                type="text"
                value={config.port}
                onChange={(e) => onUpdateConfig({ port: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                Username
              </label>
              <input
                type="text"
                value={config.username}
                onChange={(e) => onUpdateConfig({ username: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                Password
              </label>
              <input
                type="password"
                value={config.password}
                onChange={(e) => onUpdateConfig({ password: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] font-mono text-[11px] text-[#111317]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
              Format Berkas Dikirim Kamera
            </label>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB]">
              {(['JPEG', 'RAW+J', 'RAW'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onUpdateConfig({ transferTarget: fmt })}
                  className={`min-h-[32px] rounded-md text-[11px] font-semibold ${
                    config.transferTarget === fmt
                      ? 'bg-[#EA580C] text-white'
                      : 'text-[#5B6270]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5 py-0.5">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-[#111317] truncate">
                Auto FTP Transfer Saat Jepret
              </p>
              <p className="text-[11px] text-[#5B6270] truncate">
                Kirim otomatis tiap rana ditekan
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.autoFtpOnShoot}
              onClick={() => onUpdateConfig({ autoFtpOnShoot: !config.autoFtpOnShoot })}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                config.autoFtpOnShoot ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  config.autoFtpOnShoot ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2.5 py-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Lock className="w-3.5 h-3.5 text-[#5B6270] shrink-0" />
              <p className="text-[12px] font-semibold text-[#111317] truncate">
                Enkripsi FTPS (TLS)
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.secureFtps}
              onClick={() => onUpdateConfig({ secureFtps: !config.secureFtps })}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                config.secureFtps ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  config.secureFtps ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="rounded-xl bg-[#F7F8FA] border border-[#E2E5EB] p-2.5 space-y-2">
            <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#E2E5EB]">
              <button
                type="button"
                onClick={() => setGuideTab('android')}
                className={`min-h-[32px] rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 ${
                  guideTab === 'android'
                    ? 'bg-white text-[#111317] shadow-xs'
                    : 'text-[#5B6270]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">HP Android</span>
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('laptop')}
                className={`min-h-[32px] rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 ${
                  guideTab === 'laptop'
                    ? 'bg-white text-[#111317] shadow-xs'
                    : 'text-[#5B6270]'
                }`}
              >
                <Laptop className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Win / Mac</span>
              </button>
            </div>

            {guideTab === 'android' ? (
              <ol className="text-[11px] leading-[16px] text-[#4B5260] list-decimal pl-4 space-y-1">
                <li>Aktifkan Hotspot HP dan sambungkan Wi-Fi kamera Sony ke hotspot tersebut.</li>
                <li>Jalankan Server FTP Android di LensaLink (arah ke /SonyInbox).</li>
                <li>Di kamera: MENU → Network → FTP Transfer Func → atur Auto FTP: On &amp; isi IP/Port.</li>
              </ol>
            ) : (
              <div className="space-y-2">
                <ol className="text-[11px] leading-[16px] text-[#4B5260] list-decimal pl-4 space-y-1">
                  <li>Hubungkan perangkat &amp; kamera ke Wi-Fi yang sama, lalu jalankan perintah FTP di bawah.</li>
                  <li>Klik Pantau Inbox pada tab Koneksi ke folder SonyInbox.</li>
                </ol>
                <div className="p-2 rounded-lg bg-white border border-[#E2E5EB] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-[#5B6270] truncate">
                      Perintah Python FTP
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyCmd()}
                      className="text-[11px] font-semibold text-[#EA580C] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Disalin' : 'Salin'}</span>
                    </button>
                  </div>
                  <code className="block font-mono text-[10px] break-all text-[#111317]">
                    {pyCmd}
                  </code>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-3.5 border-t border-[#E2E5EB]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[40px] rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] font-semibold"
          >
            Simpan Pengaturan FTP
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- BATCH DOWNLOAD PROGRESS MODAL ---------------- */

interface DownloadProgressModalProps {
  cameraName: string;
  selectedItems: MediaItem[];
  onClose: () => void;
  onComplete: (savedIds: string[], totalMb: number) => void;
}

export function DownloadProgressModal({
  cameraName,
  selectedItems,
  onClose,
  onComplete,
}: DownloadProgressModalProps) {
  const [processed, setProcessed] = useState(0);
  const [failed, setFailed] = useState(0);
  const [currentName, setCurrentName] = useState(selectedItems[0]?.filename || '');
  const [done, setDone] = useState(false);
  const startedRef = useRef(false);

  const totalMb = selectedItems.reduce((sum, it) => sum + it.sizeMb, 0);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;

    (async () => {
      const savedIds: string[] = [];
      let failCount = 0;
      for (let i = 0; i < selectedItems.length; i += 1) {
        if (cancelled) return;
        const it = selectedItems[i];
        setCurrentName(it.filename);
        try {
          const res = await savePhotoToDevice(it);
          if (res.ok) savedIds.push(it.id);
          else failCount += 1;
        } catch {
          failCount += 1;
        }
        await new Promise((r) => window.setTimeout(r, 140));
        if (!cancelled) {
          setProcessed(i + 1);
          setFailed(failCount);
        }
      }
      if (!cancelled) {
        setDone(true);
        if (savedIds.length > 0) onComplete(savedIds, totalMb);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedItems, totalMb, onComplete]);

  const pct =
    selectedItems.length > 0
      ? Math.min(100, Math.round((processed / selectedItems.length) * 100))
      : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Proses penyimpanan berkas"
      className="fixed inset-0 z-50 bg-[#111317]/35 backdrop-blur-xs flex items-center justify-center p-3"
    >
      <div className="w-full max-w-[390px] rounded-2xl bg-white border border-[#E2E5EB] shadow-xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {done ? (
              <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
            ) : (
              <Download className="w-5 h-5 text-[#EA580C] shrink-0" />
            )}
            <h2 className="font-display text-[14px] font-bold text-[#111317] truncate">
              {done ? 'Unduh Ukuran Asli Selesai' : 'Mengunduh Berkas Asli'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6270] hover:bg-[#F1F3F5] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <span className="text-[#5B6270] truncate min-w-0">
              {done ? `${processed - failed} berhasil` : currentName}
            </span>
            <span className="font-semibold text-[#111317] whitespace-nowrap shrink-0">
              {processed}/{selectedItems.length} ({pct}%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
            <div
              className="h-full bg-[#EA580C] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-[11px] text-[#5B6270] tabular-nums truncate">
            {cameraName} · {totalMb.toFixed(1)} MB
          </p>
          {failed > 0 && (
            <p className="text-[11px] text-[#E11D48]">{failed} berkas gagal disimpan.</p>
          )}
        </div>

        {done && (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[40px] rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[12px] font-semibold"
          >
            Selesai
          </button>
        )}
      </div>
    </div>
  );
}
