import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  Crosshair,
  Frame,
  Grid3x3,
  MapPin,
  RefreshCw,
  Square,
  Usb,
  Video,
  Wifi,
  X,
} from 'lucide-react';
import {
  applyMonitorAssistToImageData,
  computeHistogramFromPixels,
} from '../services/exifAndImage';
import {
  setSonyExposureParam,
  setSonyTouchAf,
  startSonyLiveviewStream,
  toggleSonyMovieRec,
} from '../services/sonyCameraApi';
import type {
  AppSettings,
  CameraProfile,
  GpsCoords,
  HistogramData,
  TabId,
  WifiConfig,
  WifiState,
} from '../types/lensalink';
import { CompactAccordion } from './CompactAccordion';
import { HistogramChart } from './HistogramChart';

interface RemoteViewProps {
  camera: CameraProfile | null;
  wifiConfig: WifiConfig;
  wifiState: WifiState;
  settings: AppSettings;
  gpsCoords: GpsCoords | null;
  onConnectWifiRemote: () => Promise<void>;
  onTriggerWifiShutter: () => Promise<void>;
  onCaptureUsbBlob: (
    blob: Blob,
    fallbackMeta: { iso?: string; aperture?: string; shutter?: string; focalLength?: string }
  ) => void;
  onUpdateWifiParamsLocal: (patch: Partial<WifiState['params']>) => void;
  onNavigate: (tab: TabId) => void;
}

type ViewfinderSource = 'wifi' | 'usb';
type GridMode = 'off' | 'thirds' | 'square' | 'diag';
type AspectGuide = 'none' | '3:2' | '16:9' | '1:1' | '4:5';
type ActiveDialKey =
  | 'shootMode'
  | 'shutterSpeed'
  | 'fNumber'
  | 'iso'
  | 'exposureCompensation'
  | 'whiteBalance'
  | 'focusMode'
  | 'selfTimer'
  | null;

export function RemoteView({
  camera,
  wifiConfig,
  wifiState,
  settings,
  gpsCoords,
  onConnectWifiRemote,
  onTriggerWifiShutter,
  onCaptureUsbBlob,
  onUpdateWifiParamsLocal,
  onNavigate,
}: RemoteViewProps) {
  const [source, setSource] = useState<ViewfinderSource>('wifi');

  const [gridMode, setGridMode] = useState<GridMode>('thirds');
  const [aspectGuide, setAspectGuide] = useState<AspectGuide>('none');
  const [showHistogram, setShowHistogram] = useState(true);
  const [peakingEnabled, setPeakingEnabled] = useState(false);
  const [zebraEnabled, setZebraEnabled] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const usbVideoRef = useRef<HTMLVideoElement>(null);
  const usbStreamRef = useRef<MediaStream | null>(null);
  const [liveHistogram, setLiveHistogram] = useState<HistogramData | null>(null);

  const [wifiStreamActive, setWifiStreamActive] = useState(false);
  const [wifiStreamError, setWifiStreamError] = useState<string | null>(null);
  const [touchAfReticle, setTouchAfReticle] = useState<{ x: number; y: number } | null>(null);
  const [paramBusy, setParamBusy] = useState(false);
  const [paramError, setParamError] = useState<string | null>(null);
  const [dialsOpen, setDialsOpen] = useState(false);
  const [activeDial, setActiveDial] = useState<ActiveDialKey>(null);

  const [usbDevices, setUsbDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedUsbId, setSelectedUsbId] = useState('');
  const [usbActive, setUsbActive] = useState(false);
  const [usbResolution, setUsbResolution] = useState<string | null>(null);
  const [usbError, setUsbError] = useState<string | null>(null);

  const assistRef = useRef({ peaking: false, zebra: false, showHistogram: true });
  assistRef.current = { peaking: peakingEnabled, zebra: zebraEnabled, showHistogram };

  useEffect(() => {
    if (wifiState.status === 'connected') setSource('wifi');
  }, [wifiState.status]);

  const renderFrameToCanvas = useCallback(
    (frame: ImageBitmap | HTMLVideoElement, srcWidth: number, srcHeight: number) => {
      const canvas = canvasRef.current;
      if (!canvas || srcWidth <= 0 || srcHeight <= 0) return;

      const maxW = 720;
      const scale = srcWidth > maxW ? maxW / srcWidth : 1;
      const w = Math.round(srcWidth * scale);
      const h = Math.round(srcHeight * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(frame, 0, 0, w, h);

      const { peaking, zebra, showHistogram: wantHist } = assistRef.current;
      if (peaking || zebra || wantHist) {
        try {
          const imgData = ctx.getImageData(0, 0, w, h);
          if (wantHist) {
            setLiveHistogram(computeHistogramFromPixels(imgData.data, 48));
          }
          if (peaking || zebra) {
            applyMonitorAssistToImageData(imgData, { peaking, zebra });
            ctx.putImageData(imgData, 0, 0);
          }
        } catch {
          // Ignore canvas errors
        }
      }
    },
    []
  );

  useEffect(() => {
    if (source !== 'wifi' || wifiState.status !== 'connected') {
      setWifiStreamActive(false);
      return;
    }
    const controller = new AbortController();
    let frameBusy = false;
    setWifiStreamError(null);
    setWifiStreamActive(true);

    void startSonyLiveviewStream(
      wifiConfig.endpointUrl,
      async (jpegBlob) => {
        if (frameBusy || controller.signal.aborted) return;
        frameBusy = true;
        try {
          const bmp = await createImageBitmap(jpegBlob);
          renderFrameToCanvas(bmp, bmp.width, bmp.height);
          bmp.close();
        } catch {
          // Ignore corrupted frame
        } finally {
          frameBusy = false;
        }
      },
      (err) => {
        if (!controller.signal.aborted) {
          setWifiStreamActive(false);
          setWifiStreamError(err.message);
        }
      },
      controller.signal
    );

    return () => {
      controller.abort();
      setWifiStreamActive(false);
    };
  }, [source, wifiState.status, wifiConfig.endpointUrl, renderFrameToCanvas]);

  const stopUsbStream = useCallback(() => {
    if (usbStreamRef.current) {
      usbStreamRef.current.getTracks().forEach((t) => t.stop());
      usbStreamRef.current = null;
    }
    setUsbActive(false);
    setUsbResolution(null);
  }, []);

  const startUsbCamera = useCallback(
    async (deviceId?: string) => {
      stopUsbStream();
      setUsbError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setUsbError('Browser tidak mendukung USB-C UVC.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        usbStreamRef.current = stream;
        if (usbVideoRef.current) {
          usbVideoRef.current.srcObject = stream;
          await usbVideoRef.current.play();
        }
        const track = stream.getVideoTracks()[0];
        const st = track?.getSettings();
        if (st?.width && st?.height) setUsbResolution(`${st.width}×${st.height}`);
        setUsbActive(true);
        const devs = await navigator.mediaDevices.enumerateDevices();
        setUsbDevices(devs.filter((d) => d.kind === 'videoinput'));
      } catch (err) {
        setUsbError(
          err instanceof Error
            ? `USB-C belum terdeteksi (${err.message}).`
            : 'Gagal membuka umpan USB-C UVC.'
        );
      }
    },
    [stopUsbStream]
  );

  useEffect(() => {
    if (source !== 'usb') {
      stopUsbStream();
      return;
    }
    void startUsbCamera(selectedUsbId || undefined);
    return () => stopUsbStream();
  }, [source, selectedUsbId, startUsbCamera, stopUsbStream]);

  useEffect(() => {
    if (source !== 'usb' || !usbActive) return;
    let raf = 0;
    let lastTick = 0;
    const loop = (ts: number) => {
      if (ts - lastTick >= 66) {
        lastTick = ts;
        const vid = usbVideoRef.current;
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
          renderFrameToCanvas(vid, vid.videoWidth, vid.videoHeight);
        }
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [source, usbActive, renderFrameToCanvas]);

  const handleViewfinderTap = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (source !== 'wifi' || wifiState.status !== 'connected') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setTouchAfReticle({ x: xPct, y: yPct });
    setParamError(null);
    try {
      await setSonyTouchAf(wifiConfig.endpointUrl, xPct, yPct);
    } catch (err) {
      setParamError(err instanceof Error ? err.message : 'Touch AF tidak didukung mode saat ini.');
    }
    window.setTimeout(() => setTouchAfReticle(null), 1600);
  };

  const handleCaptureUsbFrame = () => {
    const vid = usbVideoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const capCanvas = document.createElement('canvas');
    capCanvas.width = vid.videoWidth;
    capCanvas.height = vid.videoHeight;
    const ctx = capCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0);
    capCanvas.toBlob(
      (blob) => {
        if (blob) {
          onCaptureUsbBlob(blob, {
            iso: wifiState.params.iso.current || 'Auto',
            aperture: wifiState.params.fNumber.current ? `f/${wifiState.params.fNumber.current}` : 'UVC',
            shutter: wifiState.params.shutterSpeed.current || 'Live',
          });
        }
      },
      'image/jpeg',
      0.95
    );
  };

  const applySonyParam = async (
    key: Exclude<ActiveDialKey, null>,
    val: string | number
  ) => {
    setParamBusy(true);
    setParamError(null);
    try {
      const methodMap: Record<Exclude<ActiveDialKey, null>, string> = {
        shootMode: 'setShootMode',
        shutterSpeed: 'setShutterSpeed',
        fNumber: 'setFNumber',
        iso: 'setIsoSpeedRate',
        exposureCompensation: 'setExposureCompensation',
        whiteBalance: 'setWhiteBalance',
        focusMode: 'setFocusMode',
        selfTimer: 'setSelfTimer',
      };
      const paramsArg = key === 'whiteBalance' ? [val, false, 0] : [val];
      await setSonyExposureParam(wifiConfig.endpointUrl, methodMap[key], paramsArg);
      onUpdateWifiParamsLocal({
        [key]: {
          ...wifiState.params[key],
          current: val,
        },
      });
      setActiveDial(null);
    } catch (err) {
      setParamError(err instanceof Error ? err.message : 'Gagal mengubah parameter.');
    } finally {
      setParamBusy(false);
    }
  };

  const handleMovieToggle = async () => {
    setParamBusy(true);
    setParamError(null);
    try {
      await toggleSonyMovieRec(wifiConfig.endpointUrl, wifiState.params.movieRecording);
      onUpdateWifiParamsLocal({ movieRecording: !wifiState.params.movieRecording });
    } catch (err) {
      setParamError(err instanceof Error ? err.message : 'Gagal kontrol rekam video.');
    } finally {
      setParamBusy(false);
    }
  };

  const isLiveRendering =
    (source === 'wifi' && wifiState.status === 'connected' && wifiStreamActive) ||
    (source === 'usb' && usbActive);

  const p = wifiState.params;
  const evDisplay =
    p.exposureCompensation.current !== null
      ? `${p.exposureCompensation.current > 0 ? '+' : ''}${(p.exposureCompensation.current / 3).toFixed(1)}`
      : '—';

  const dialDefinitions: Array<{
    key: Exclude<ActiveDialKey, null>;
    label: string;
    value: string;
    candidates: Array<string | number>;
    formatCandidate?: (v: string | number) => string;
  }> = [
    { key: 'shootMode', label: 'Mode', value: p.shootMode.current || '—', candidates: p.shootMode.candidates },
    { key: 'shutterSpeed', label: 'Shutter', value: p.shutterSpeed.current || '—', candidates: p.shutterSpeed.candidates },
    {
      key: 'fNumber',
      label: 'Aperture',
      value: p.fNumber.current ? `f/${p.fNumber.current}` : '—',
      candidates: p.fNumber.candidates,
      formatCandidate: (v) => `f/${v}`,
    },
    { key: 'iso', label: 'ISO', value: p.iso.current || '—', candidates: p.iso.candidates },
    {
      key: 'exposureCompensation',
      label: 'EV',
      value: evDisplay,
      candidates: p.exposureCompensation.candidates,
      formatCandidate: (v) => {
        const num = Number(v);
        return `${num > 0 ? '+' : ''}${(num / 3).toFixed(1)} EV`;
      },
    },
    { key: 'whiteBalance', label: 'WB', value: p.whiteBalance.current || '—', candidates: p.whiteBalance.candidates },
    { key: 'focusMode', label: 'Fokus', value: p.focusMode.current || '—', candidates: p.focusMode.candidates },
    {
      key: 'selfTimer',
      label: 'Timer',
      value: p.selfTimer.current !== null ? `${p.selfTimer.current}s` : '—',
      candidates: p.selfTimer.candidates,
      formatCandidate: (v) => (Number(v) === 0 ? 'Off' : `${v}s`),
    },
  ];

  const activeDialMeta = dialDefinitions.find((d) => d.key === activeDial) ?? null;
  const exposureSummary =
    wifiState.status === 'connected'
      ? `${p.shootMode.current || 'M'} · ${p.shutterSpeed.current || '—'} · ${
          p.fNumber.current ? `f/${p.fNumber.current}` : 'f/—'
        } · ${p.iso.current || 'ISO'}`
      : 'Menunggu Wi-Fi API';

  return (
    <div className="px-3 pt-3 pb-20 space-y-2.5">
      <video ref={usbVideoRef} playsInline muted className="hidden" />

      {/* Compact Source + Scrollable Assist Strip */}
      <div className="flex items-center gap-2">
        <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#E2E5EB] shrink-0">
          <button
            type="button"
            onClick={() => setSource('wifi')}
            className={`min-h-[30px] px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
              source === 'wifi' ? 'bg-white text-[#111317] shadow-xs' : 'text-[#5B6270]'
            }`}
          >
            <Wifi className="w-3 h-3" />
            <span>Wi-Fi</span>
          </button>
          <button
            type="button"
            onClick={() => setSource('usb')}
            className={`min-h-[30px] px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
              source === 'usb' ? 'bg-white text-[#111317] shadow-xs' : 'text-[#5B6270]'
            }`}
          >
            <Usb className="w-3 h-3" />
            <span>USB-C</span>
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
          <button
            type="button"
            onClick={() =>
              setGridMode((m) =>
                m === 'off' ? 'thirds' : m === 'thirds' ? 'square' : m === 'square' ? 'diag' : 'off'
              )
            }
            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              gridMode !== 'off'
                ? 'border-[#EA580C] text-[#EA580C] bg-[#FFF7ED]'
                : 'border-[#E2E5EB] text-[#5B6270] bg-white'
            }`}
          >
            <Grid3x3 className="w-3 h-3" />
            <span>{gridMode === 'off' ? 'Grid' : gridMode}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setAspectGuide((a) =>
                a === 'none' ? '3:2' : a === '3:2' ? '16:9' : a === '16:9' ? '1:1' : a === '1:1' ? '4:5' : 'none'
              )
            }
            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              aspectGuide !== 'none'
                ? 'border-[#EA580C] text-[#EA580C] bg-[#FFF7ED]'
                : 'border-[#E2E5EB] text-[#5B6270] bg-white'
            }`}
          >
            <Frame className="w-3 h-3" />
            <span>{aspectGuide === 'none' ? 'Rasio' : aspectGuide}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHistogram((v) => !v)}
            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              showHistogram
                ? 'border-[#EA580C] text-[#EA580C] bg-[#FFF7ED]'
                : 'border-[#E2E5EB] text-[#5B6270] bg-white'
            }`}
          >
            <Activity className="w-3 h-3" />
            <span>Hist</span>
          </button>

          <button
            type="button"
            onClick={() => setPeakingEnabled((v) => !v)}
            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono border whitespace-nowrap shrink-0 ${
              peakingEnabled
                ? 'border-[#EA580C] text-[#EA580C] bg-[#FFF7ED]'
                : 'border-[#E2E5EB] text-[#5B6270] bg-white'
            }`}
          >
            Peak
          </button>

          <button
            type="button"
            onClick={() => setZebraEnabled((v) => !v)}
            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono border whitespace-nowrap shrink-0 ${
              zebraEnabled
                ? 'border-[#EA580C] text-[#EA580C] bg-[#FFF7ED]'
                : 'border-[#E2E5EB] text-[#5B6270] bg-white'
            }`}
          >
            Zebra
          </button>
        </div>
      </div>

      {/* Live Viewfinder 3:2 Stage */}
      <div
        onClick={handleViewfinderTap}
        className="relative w-full aspect-[3/2] rounded-xl overflow-hidden bg-[#EEF0F4] border border-[#E2E5EB] select-none"
      >
        <canvas
          ref={canvasRef}
          className={`w-full h-full object-contain ${isLiveRendering ? 'block' : 'hidden'}`}
        />

        {isLiveRendering && gridMode !== 'off' && (
          <svg
            viewBox="0 0 300 200"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {gridMode === 'thirds' && (
              <>
                <line x1="100" y1="0" x2="100" y2="200" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
                <line x1="200" y1="0" x2="200" y2="200" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
                <line x1="0" y1="66.7" x2="300" y2="66.7" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
                <line x1="0" y1="133.3" x2="300" y2="133.3" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
              </>
            )}
            {gridMode === 'square' && (
              <>
                <line x1="75" y1="0" x2="75" y2="200" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
                <line x1="150" y1="0" x2="150" y2="200" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
                <line x1="225" y1="0" x2="225" y2="200" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
                <line x1="0" y1="50" x2="300" y2="50" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
                <line x1="0" y1="100" x2="300" y2="100" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
                <line x1="0" y1="150" x2="300" y2="150" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
              </>
            )}
            {gridMode === 'diag' && (
              <>
                <line x1="0" y1="0" x2="300" y2="200" stroke="rgba(255,255,255,0.4)" strokeWidth="0.7" />
                <line x1="300" y1="0" x2="0" y2="200" stroke="rgba(255,255,255,0.4)" strokeWidth="0.7" />
              </>
            )}
          </svg>
        )}

        {isLiveRendering && aspectGuide !== 'none' && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div
              className="border-2 border-[#EA580C]"
              style={{
                height: '90%',
                aspectRatio: aspectGuide.replace(':', '/'),
              }}
            />
          </div>
        )}

        {touchAfReticle && (
          <div
            style={{ left: `${touchAfReticle.x}%`, top: `${touchAfReticle.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 border-2 border-[#059669] rounded-sm pointer-events-none flex items-center justify-center"
          >
            <Crosshair className="w-4 h-4 text-[#059669]" />
          </div>
        )}

        <div className="absolute top-2 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
          <span className="px-2 py-0.5 rounded bg-white/95 border border-[#E2E5EB] font-mono text-[10px] font-semibold text-[#111317] truncate max-w-[72%]">
            {source === 'wifi'
              ? wifiState.status === 'connected'
                ? `${camera?.modelCode || 'SONY'} · ${wifiState.cameraStatus || 'IDLE'}`
                : 'WI-FI STANDBY'
              : usbActive
                ? `USB-C ${usbResolution || 'LIVE'}`
                : 'USB-C STANDBY'}
          </span>

          {p.movieRecording && (
            <span className="px-2 py-0.5 rounded bg-[#E11D48] text-white font-mono text-[10px] font-semibold shrink-0">
              REC
            </span>
          )}
        </div>

        {isLiveRendering && showHistogram && liveHistogram && (
          <div className="absolute bottom-2 right-2 w-28 pointer-events-none">
            <HistogramChart data={liveHistogram} compact />
          </div>
        )}

        {!isLiveRendering && (
          <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center space-y-2.5 bg-[#F7F8FA]">
            {source === 'wifi' ? (
              wifiState.status === 'connected' ? (
                <>
                  <Camera className="w-6 h-6 text-[#EA580C]" />
                  <p className="text-[12px] font-semibold text-[#111317] max-w-[280px]">
                    {wifiStreamError || 'Kamera terhubung ke API. Siap memotret.'}
                  </p>
                </>
              ) : (
                <>
                  <Wifi className="w-6 h-6 text-[#5B6270]" />
                  <div className="space-y-0.5 max-w-[290px]">
                    <p className="text-[13px] font-bold text-[#111317]">
                      Wi-Fi Kamera Belum Terhubung
                    </p>
                    <p className="text-[11px] text-[#5B6270]">
                      Sambungkan ke Wi-Fi Smart Remote Sony tanpa mode simulasi.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void onConnectWifiRemote()}
                      disabled={wifiState.status === 'connecting'}
                      className="min-h-[36px] px-3 rounded-lg bg-[#EA580C] text-white text-[12px] font-semibold disabled:opacity-60 whitespace-nowrap"
                    >
                      {wifiState.status === 'connecting' ? 'Menyambung...' : 'Sambung Wi-Fi'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('koneksi')}
                      className="min-h-[36px] px-3 rounded-lg bg-white border border-[#E2E5EB] text-[#111317] text-[12px] font-medium whitespace-nowrap"
                    >
                      Koneksi
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <Usb className="w-6 h-6 text-[#5B6270]" />
                <div className="space-y-0.5 max-w-[290px]">
                  <p className="text-[13px] font-bold text-[#111317]">
                    USB-C UVC Belum Terdeteksi
                  </p>
                  <p className="text-[11px] text-[#5B6270] line-clamp-2">
                    {usbError || 'Colokkan kabel USB-C dan aktifkan USB Streaming kamera.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void startUsbCamera(selectedUsbId || undefined)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#EA580C] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Deteksi USB-C</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {source === 'usb' && usbDevices.length > 0 && (
        <div className="flex items-center gap-1.5">
          <select
            value={selectedUsbId}
            onChange={(e) => setSelectedUsbId(e.target.value)}
            aria-label="Sumber USB-C"
            className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-white border border-[#E2E5EB] text-[12px] text-[#111317]"
          >
            {usbDevices.map((dev, idx) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.label || `Kamera USB ${idx + 1}`}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void startUsbCamera(selectedUsbId || undefined)}
            aria-label="Segarkan USB"
            className="w-9 h-9 rounded-lg bg-white border border-[#E2E5EB] flex items-center justify-center text-[#111317] shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Single-Row Shutter & Rec Deck */}
      <section className="rounded-xl bg-white border border-[#E2E5EB] p-3 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-mono text-[12px] font-semibold tabular-nums text-[#111317] truncate">
            {wifiState.capturedCount} jepretan sesi
          </div>
          <div className="text-[11px] text-[#5B6270] truncate flex items-center gap-1">
            {settings.geotagEnabled && gpsCoords ? (
              <>
                <MapPin className="w-3 h-3 text-[#059669] shrink-0" />
                <span className="font-mono tabular-nums truncate">
                  {gpsCoords.lat.toFixed(4)}, {gpsCoords.lng.toFixed(4)}
                </span>
              </>
            ) : (
              <span className="truncate">
                {wifiState.lastShotFilename || `Unduh: ${wifiConfig.postviewSize}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {source === 'wifi' && (
            <button
              type="button"
              disabled={wifiState.status !== 'connected' || paramBusy}
              onClick={() => void handleMovieToggle()}
              aria-label={p.movieRecording ? 'Stop video' : 'Rekam video'}
              className={`min-h-[42px] px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-45 whitespace-nowrap ${
                p.movieRecording
                  ? 'bg-[#E11D48] border-[#E11D48] text-white'
                  : 'bg-[#FFF1F2] border-[#FECDD3] text-[#E11D48]'
              }`}
            >
              {p.movieRecording ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Video className="w-4 h-4" />
              )}
              <span>{p.movieRecording ? 'Stop' : 'Rec'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={
              source === 'wifi'
                ? wifiState.status !== 'connected' || wifiState.isTriggeringShutter
                : !usbActive
            }
            onClick={() => {
              if (source === 'wifi') void onTriggerWifiShutter();
              else handleCaptureUsbFrame();
            }}
            className="min-h-[42px] px-3.5 rounded-lg bg-[#EA580C] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>{wifiState.isTriggeringShutter ? 'Potret...' : 'Jepret'}</span>
          </button>
        </div>
      </section>

      {/* Accordion: 8 Sony Exposure Dials */}
      <CompactAccordion
        title="Parameter Eksposur Sony"
        summary={exposureSummary}
        open={dialsOpen}
        onToggle={() => setDialsOpen((v) => !v)}
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {dialDefinitions.map((dial) => {
              const isSelected = activeDial === dial.key;
              const disabled = wifiState.status !== 'connected' || dial.candidates.length === 0;
              return (
                <button
                  key={dial.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => setActiveDial(isSelected ? null : dial.key)}
                  className={`min-h-[46px] px-2 py-1.5 rounded-lg border text-left min-w-0 ${
                    isSelected
                      ? 'bg-[#FFF7ED] border-[#EA580C]'
                      : 'bg-[#F7F8FA] border-[#E2E5EB] disabled:opacity-55'
                  }`}
                >
                  <div className="text-[10px] text-[#5B6270] truncate">{dial.label}</div>
                  <div className="font-mono text-[11px] font-semibold tabular-nums text-[#111317] truncate">
                    {dial.value}
                  </div>
                </button>
              );
            })}
          </div>

          {activeDialMeta && (
            <div className="rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#111317] truncate">
                  Pilih {activeDialMeta.label}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveDial(null)}
                  aria-label="Tutup pilihan"
                  className="w-6 h-6 rounded flex items-center justify-center text-[#5B6270]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {activeDialMeta.candidates.map((cand) => {
                  const currentRaw = wifiState.params[activeDialMeta.key].current;
                  const isCurrent = String(currentRaw) === String(cand);
                  const label = activeDialMeta.formatCandidate
                    ? activeDialMeta.formatCandidate(cand)
                    : String(cand);
                  return (
                    <button
                      key={String(cand)}
                      type="button"
                      disabled={paramBusy}
                      onClick={() => void applySonyParam(activeDialMeta.key, cand)}
                      className={`min-h-[32px] px-2.5 rounded-md font-mono text-[11px] border inline-flex items-center gap-1 ${
                        isCurrent
                          ? 'bg-[#EA580C] border-[#EA580C] text-white font-semibold'
                          : 'bg-white border-[#E2E5EB] text-[#111317]'
                      }`}
                    >
                      {isCurrent && <Check className="w-3 h-3" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(paramError || wifiState.errorMessage) && (
            <p className="text-[11px] text-[#E11D48] break-words">
              {paramError || wifiState.errorMessage}
            </p>
          )}
        </div>
      </CompactAccordion>
    </div>
  );
}
