import { useCallback, useState } from 'react';
import {
  Check,
  Download,
  HardDrive,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import {
  fetchCameraContentList,
  fetchCameraSources,
  switchCameraFunction,
} from '../services/sonyCameraApi';
import type {
  CameraContentItem,
  MediaFormat,
  TabId,
  WifiConfig,
  WifiState,
} from '../types/lensalink';

interface CameraSdBrowserProps {
  wifiConfig: WifiConfig;
  wifiState: WifiState;
  onConnectWifiRemote: () => Promise<void>;
  onImportCameraBlob: (blob: Blob, filename: string) => Promise<void>;
  onNavigate: (tab: TabId) => void;
}

export function CameraSdBrowser({
  wifiConfig,
  wifiState,
  onConnectWifiRemote,
  onImportCameraBlob,
  onNavigate,
}: CameraSdBrowserProps) {
  const [sources, setSources] = useState<string[]>(['storage:memoryCard1']);
  const [activeSource, setActiveSource] = useState('storage:memoryCard1');
  const [items, setItems] = useState<CameraContentItem[]>([]);
  const [selectedUris, setSelectedUris] = useState<Set<string>>(new Set());
  const [formatFilter, setFormatFilter] = useState<'all' | MediaFormat>('all');
  const [transferSize, setTransferSize] = useState<'original' | '2m'>('original');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modeNote, setModeNote] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState<{
    active: boolean;
    done: number;
    total: number;
    currentName: string;
  } | null>(null);

  const loadSdContents = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setModeNote(null);
    try {
      try {
        await switchCameraFunction(wifiConfig.endpointUrl, 'Contents Transfer');
      } catch {
        // Ignore if model exposes avContent directly
      }
      const srcs = await fetchCameraSources(wifiConfig.endpointUrl);
      setSources(srcs);
      const targetSrc = srcs.includes(activeSource) ? activeSource : srcs[0];
      setActiveSource(targetSrc);
      const list = await fetchCameraContentList(wifiConfig.endpointUrl, targetSrc, 0, 50);
      setItems(list);
      setSelectedUris(new Set());
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membaca isi kartu SD kamera Sony.'
      );
    } finally {
      setLoading(false);
    }
  }, [wifiConfig.endpointUrl, activeSource]);

  const returnToShootingMode = async () => {
    setErrorMsg(null);
    try {
      await switchCameraFunction(wifiConfig.endpointUrl, 'Remote Shooting');
      setModeNote('Kamera dikembalikan ke mode potret.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kamera tidak mendukung alih mode via API.'
      );
    }
  };

  const filteredItems =
    formatFilter === 'all' ? items : items.filter((it) => it.format === formatFilter);

  const toggleSelect = (uri: string) => {
    setSelectedUris((prev) => {
      const next = new Set(prev);
      if (next.has(uri)) next.delete(uri);
      else next.add(uri);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const allSelected =
      filteredItems.length > 0 && filteredItems.every((it) => selectedUris.has(it.uri));
    if (allSelected) setSelectedUris(new Set());
    else setSelectedUris(new Set(filteredItems.map((it) => it.uri)));
  };

  const handleBatchTransfer = async () => {
    const targets = items.filter((it) => selectedUris.has(it.uri));
    if (targets.length === 0) return;

    setTransferProgress({
      active: true,
      done: 0,
      total: targets.length,
      currentName: targets[0].title,
    });
    setErrorMsg(null);

    let failed = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const item = targets[i];
      setTransferProgress({
        active: true,
        done: i,
        total: targets.length,
        currentName: item.title,
      });
      const url =
        transferSize === 'original'
          ? item.originalUrl || item.smallUrl
          : item.smallUrl || item.originalUrl;
      try {
        if (!url) throw new Error('URL file kosong');
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        await onImportCameraBlob(blob, item.title);
        setItems((prev) =>
          prev.map((x) => (x.uri === item.uri ? { ...x, transferState: 'done' } : x))
        );
      } catch {
        failed += 1;
        setItems((prev) =>
          prev.map((x) => (x.uri === item.uri ? { ...x, transferState: 'error' } : x))
        );
      }
    }

    setTransferProgress({
      active: false,
      done: targets.length - failed,
      total: targets.length,
      currentName: failed > 0 ? `${failed} gagal diunduh` : 'Transfer selesai',
    });
    setSelectedUris(new Set());
  };

  if (wifiState.status !== 'connected') {
    return (
      <div className="px-3 pt-3 pb-20">
        <div className="rounded-xl border border-[#E2E5EB] bg-white p-6 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-xl bg-[#F7F8FA] border border-[#E2E5EB] flex items-center justify-center">
            <Wifi className="w-5 h-5 text-[#5B6270]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-[15px] font-bold text-[#111317]">
              Wi-Fi Kamera Belum Terhubung
            </h2>
            <p className="text-[12px] text-[#5B6270]">
              Browser isi kartu SD Sony memerlukan koneksi Wi-Fi aktif ke perangkat keras asli.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void onConnectWifiRemote()}
              disabled={wifiState.status === 'connecting'}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#EA580C] text-white text-[12px] font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              {wifiState.status === 'connecting' ? 'Menyambung...' : 'Sambung Wi-Fi'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('koneksi')}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] text-[#111317] text-[12px] font-semibold whitespace-nowrap"
            >
              Koneksi
            </button>
          </div>
          {wifiState.errorMessage && (
            <p className="text-[11px] text-[#E11D48] break-words">{wifiState.errorMessage}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="px-3 pt-3 pb-24 space-y-2.5">
      {/* Compact Header Card */}
      <div className="rounded-xl bg-white border border-[#E2E5EB] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <HardDrive className="w-4 h-4 text-[#EA580C] shrink-0" />
            <select
              value={activeSource}
              onChange={(e) => setActiveSource(e.target.value)}
              aria-label="Slot Kartu SD"
              className="min-w-0 flex-1 bg-[#F7F8FA] border border-[#E2E5EB] rounded-lg px-2 py-1 text-[12px] font-semibold text-[#111317] truncate"
            >
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s.replace('storage:', 'Slot ')}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => void loadSdContents()}
            disabled={loading}
            className="min-h-[34px] px-3 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{items.length === 0 ? 'Muat SD' : 'Segarkan'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E2E5EB]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
            {(['all', 'JPEG', 'RAW', 'VIDEO'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`min-h-[28px] px-2 rounded-md text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                  formatFilter === fmt
                    ? 'bg-[#111317] border-[#111317] text-white'
                    : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#5B6270]'
                }`}
              >
                {fmt === 'all' ? 'Semua' : fmt}
              </button>
            ))}
          </div>

          <div className="flex items-center p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E2E5EB] text-[10px] font-mono shrink-0">
            <button
              type="button"
              onClick={() => setTransferSize('original')}
              className={`px-2 py-0.5 rounded ${
                transferSize === 'original'
                  ? 'bg-white text-[#111317] font-semibold shadow-xs'
                  : 'text-[#5B6270]'
              }`}
            >
              Asli
            </button>
            <button
              type="button"
              onClick={() => setTransferSize('2m')}
              className={`px-2 py-0.5 rounded ${
                transferSize === '2m'
                  ? 'bg-white text-[#111317] font-semibold shadow-xs'
                  : 'text-[#5B6270]'
              }`}
            >
              2M
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B6270]">
          <span className="truncate tabular-nums">{filteredItems.length} item</span>
          <div className="flex items-center gap-3 shrink-0">
            {filteredItems.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="font-semibold text-[#111317] whitespace-nowrap"
              >
                {filteredItems.every((it) => selectedUris.has(it.uri)) ? 'Batal Pilih' : 'Pilih Semua'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void returnToShootingMode()}
              className="font-semibold text-[#EA580C] whitespace-nowrap"
            >
              Mode Potret
            </button>
          </div>
        </div>
      </div>

      {modeNote && (
        <div className="p-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] text-[#065F46]">
          {modeNote}
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[11px] text-[#BE123C] break-words">
          {errorMsg}
        </div>
      )}

      {transferProgress && (
        <div className="p-2.5 rounded-xl bg-white border border-[#E2E5EB] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <span className="truncate text-[#111317] min-w-0">
              {transferProgress.currentName}
            </span>
            <span className="text-[#EA580C] font-semibold shrink-0">
              {transferProgress.done}/{transferProgress.total}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
            <div
              className="h-full bg-[#EA580C] transition-all"
              style={{
                width: `${Math.round((transferProgress.done / Math.max(1, transferProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-3 gap-1.5">
          {filteredItems.map((it) => {
            const isSel = selectedUris.has(it.uri);
            return (
              <button
                key={it.uri}
                type="button"
                onClick={() => toggleSelect(it.uri)}
                className={`rounded-lg overflow-hidden bg-white border text-left ${
                  isSel ? 'border-[#EA580C] ring-2 ring-[#EA580C]/25' : 'border-[#E2E5EB]'
                }`}
              >
                <div className="aspect-square bg-[#F1F3F5] relative">
                  {it.thumbnailUrl ? (
                    <img
                      src={it.thumbnailUrl}
                      alt={it.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-mono text-[10px] text-[#5B6270]">
                      {it.badgeLabel}
                    </div>
                  )}

                  <span
                    className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full border flex items-center justify-center ${
                      isSel
                        ? 'bg-[#EA580C] border-[#EA580C] text-white'
                        : 'bg-white/95 border-[#CBD5E1] text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </span>
                </div>

                <div className="px-1.5 py-1 border-t border-[#E2E5EB] flex items-center justify-between gap-1 text-[9px] font-mono">
                  <span className="truncate text-[#111317] min-w-0">{it.title}</span>
                  <span
                    className={`shrink-0 ${
                      it.transferState === 'done' ? 'text-[#059669] font-semibold' : 'text-[#5B6270]'
                    }`}
                  >
                    {it.transferState === 'done' ? 'OK' : it.badgeLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        !loading && (
          <div className="rounded-xl border border-[#E2E5EB] bg-white p-5 text-center text-[12px] text-[#5B6270]">
            Ketuk <strong className="text-[#111317]">Muat SD</strong> untuk membaca berkas kartu memori kamera.
          </div>
        )
      )}

      {selectedUris.size > 0 && (
        <div className="fixed bottom-[64px] left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[406px] p-2.5 rounded-xl bg-white border border-[#FED7AA] shadow-lg flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#111317] truncate min-w-0">
            {selectedUris.size} dipilih ({transferSize === 'original' ? 'Asli' : '2M'})
          </span>
          <button
            type="button"
            disabled={transferProgress?.active}
            onClick={() => void handleBatchTransfer()}
            className="min-h-[36px] px-3 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Transfer</span>
          </button>
        </div>
      )}
    </div>
  );
}
