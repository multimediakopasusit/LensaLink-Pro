import { useEffect, useState } from 'react';
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  ExternalLink,
  Flag,
  MapPin,
  Share2,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { computeImageHistogram } from '../services/exifAndImage';
import { getItemBlob, savePhotoToDevice } from '../services/storageAndDrive';
import type { CullFlag, HistogramData, MediaItem, StarRating } from '../types/lensalink';
import { HistogramChart } from './HistogramChart';

interface PhotoInspectorModalProps {
  item: MediaItem;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onUpdateCulling: (id: string, patch: { rating?: StarRating; cullFlag?: CullFlag }) => void;
  onUploadDrive: (item: MediaItem) => Promise<void>;
  onDeleteItem: (id: string) => void;
}

export function PhotoInspectorModal({
  item,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onUpdateCulling,
  onUploadDrive,
  onDeleteItem,
}: PhotoInspectorModalProps) {
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 50, y: 50 });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setHistogram(null);
    setZoomed(false);
    setStatusMsg(null);
    if (item.imageUrl && item.format !== 'VIDEO') {
      void computeImageHistogram(item.imageUrl, 64).then((data) => {
        if (alive) setHistogram(data);
      });
    }
    return () => {
      alive = false;
    };
  }, [item.id, item.imageUrl, item.format]);

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!item.imageUrl) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setPan({ x: xPct, y: yPct });
    setZoomed((z) => !z);
  };

  const handleDownload = async () => {
    try {
      await savePhotoToDevice(item);
      setStatusMsg('Berkas ukuran asli disimpan ke perangkat.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal menyimpan berkas.');
    }
  };

  const handleShare = async () => {
    try {
      const blob = await getItemBlob(item);
      const file = new File([blob], item.filename, { type: blob.type || 'image/jpeg' });
      if (
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({ files: [file], title: item.filename });
      } else {
        setStatusMsg('Menu Bagikan tidak tersedia. Gunakan tombol Unduh.');
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setStatusMsg('Gagal membagikan foto.');
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspektor foto ${item.filename}`}
      className="fixed inset-0 z-50 bg-white text-[#111317] flex flex-col max-w-[430px] mx-auto border-x border-[#E2E5EB]"
    >
      {/* Top Bar */}
      <div className="h-12 px-3 flex items-center justify-between gap-2 border-b border-[#E2E5EB] bg-white shrink-0">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12px] font-semibold truncate">{item.filename}</p>
          <p className="font-mono text-[10px] text-[#5B6270] tabular-nums truncate">
            {item.badgeLabel} · {item.sizeMb.toFixed(1)} MB
            {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {item.imageUrl && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              aria-label="Toggle Loupe 1:1"
              className={`w-9 h-9 rounded-lg flex items-center justify-center border ${
                zoomed
                  ? 'bg-[#EA580C] border-[#EA580C] text-white'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#111317]'
              }`}
            >
              {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup inspektor"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5B6270] hover:bg-[#F1F3F5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="relative flex-1 min-h-0 bg-[#EEF0F4] flex items-center justify-center overflow-hidden">
        {item.imageUrl ? (
          <div
            onClick={handleImageClick}
            className="w-full h-full flex items-center justify-center cursor-zoom-in overflow-hidden p-2"
          >
            <img
              src={item.imageUrl}
              alt={item.alt}
              style={
                zoomed
                  ? {
                      transform: 'scale(2.35)',
                      transformOrigin: `${pan.x}% ${pan.y}%`,
                    }
                  : undefined
              }
              className="max-w-full max-h-full object-contain transition-transform duration-150 select-none"
            />
          </div>
        ) : (
          <div className="p-6 text-center space-y-1">
            <p className="font-mono text-[14px] font-semibold text-[#111317]">
              {item.badgeLabel}
            </p>
            <p className="text-[12px] text-[#5B6270]">
              Pratinjau tidak tersedia untuk berkas mentah, file asli tetap tersimpan.
            </p>
          </div>
        )}

        {hasPrev && (
          <button
            type="button"
            onClick={onPrev}
            aria-label="Foto sebelumnya"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 border border-[#E2E5EB] shadow-xs flex items-center justify-center text-[#111317]"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            onClick={onNext}
            aria-label="Foto berikutnya"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 border border-[#E2E5EB] shadow-xs flex items-center justify-center text-[#111317]"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Culling, Histogram & EXIF Sheet */}
      <div className="bg-white border-t border-[#E2E5EB] p-3 space-y-2.5 overflow-y-auto max-h-[50vh]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateCulling(item.id, {
                  cullFlag: item.cullFlag === 'pick' ? null : 'pick',
                })
              }
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                item.cullFlag === 'pick'
                  ? 'bg-[#ECFDF5] border-[#059669] text-[#059669]'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#4B5260]'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Pick</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateCulling(item.id, {
                  cullFlag: item.cullFlag === 'reject' ? null : 'reject',
                })
              }
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                item.cullFlag === 'reject'
                  ? 'bg-[#FFF1F2] border-[#E11D48] text-[#E11D48]'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#4B5260]'
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Tolak</span>
            </button>
          </div>

          <div className="flex items-center gap-0.5 shrink-0" aria-label="Rating bintang">
            {([1, 2, 3, 4, 5] as const).map((star) => {
              const active = item.rating >= star;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() =>
                    onUpdateCulling(item.id, {
                      rating: item.rating === star ? 0 : star,
                    })
                  }
                  aria-label={`Beri ${star} bintang`}
                  className="w-7 h-8 flex items-center justify-center"
                >
                  <Star
                    className={`w-4 h-4 ${
                      active ? 'text-[#EA580C] fill-[#EA580C]' : 'text-[#CBD5E1]'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {item.imageUrl && item.format !== 'VIDEO' && <HistogramChart data={histogram} />}

        <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] p-2 text-center">
          <div className="min-w-0">
            <div className="text-[10px] text-[#5B6270]">ISO</div>
            <div className="font-mono text-[11px] font-semibold tabular-nums truncate">
              {item.iso.replace('ISO ', '')}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-[#5B6270]">Aperture</div>
            <div className="font-mono text-[11px] font-semibold tabular-nums truncate">
              {item.aperture}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-[#5B6270]">Shutter</div>
            <div className="font-mono text-[11px] font-semibold tabular-nums truncate">
              {item.shutter}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-[#5B6270]">Fokal</div>
            <div className="font-mono text-[11px] font-semibold tabular-nums truncate">
              {item.focalLength}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B6270]">
          <span className="truncate min-w-0 flex-1">
            {item.cameraModel}
            {item.lensModel ? ` · ${item.lensModel}` : ''} · {item.capturedAt}
          </span>
          {item.gpsCoords && (
            <span className="font-mono tabular-nums inline-flex items-center gap-0.5 text-[#059669] shrink-0">
              <MapPin className="w-3 h-3" />
              {item.gpsCoords.lat.toFixed(3)},{item.gpsCoords.lng.toFixed(3)}
            </span>
          )}
        </div>

        {statusMsg && <p className="text-[11px] text-[#059669] truncate">{statusMsg}</p>}
        {item.driveError && <p className="text-[11px] text-[#E11D48] truncate">{item.driveError}</p>}

        <div className="grid grid-cols-4 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="min-h-[38px] px-1 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Unduh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-h-[38px] px-1 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] text-[#111317] text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>Bagikan</span>
          </button>

          {item.driveStatus === 'uploaded' && item.driveUrl ? (
            <a
              href={item.driveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-1 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Drive</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={item.driveStatus === 'uploading'}
              onClick={() => void onUploadDrive(item)}
              className="min-h-[38px] px-1 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] text-[#111317] text-[11px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-60 whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" />
              <span>{item.driveStatus === 'uploading' ? 'Kirim' : 'Drive'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onDeleteItem(item.id)}
            className="min-h-[38px] px-1 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48] text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hapus</span>
          </button>
        </div>
      </div>
    </div>
  );
}
