import { useRef, useState } from 'react';
import {
  Ban,
  Check,
  CheckSquare,
  CloudCheck,
  Download,
  Flag,
  FolderPlus,
  ImagePlus,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { getItemBlob } from '../services/storageAndDrive';
import type {
  GalleryFolder,
  MediaFormat,
  MediaItem,
} from '../types/lensalink';

interface GalleryViewProps {
  mediaItems: MediaItem[];
  folders: GalleryFolder[];
  activeFolderId: string;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (name: string) => void;
  onToggleSelect: (id: string) => void;
  onSelectAllFiltered: (ids: string[], selected: boolean) => void;
  onStartTransfer: () => void;
  onDeleteSelected: () => void;
  onInspectMedia: (item: MediaItem) => void;
  onImportFiles: (files: FileList) => void;
}

type GalleryFilter = 'all' | 'pick' | 'rated' | 'unrated' | MediaFormat;

export function GalleryView({
  mediaItems,
  folders,
  activeFolderId,
  onSelectFolder,
  onCreateFolder,
  onToggleSelect,
  onSelectAllFiltered,
  onStartTransfer,
  onDeleteSelected,
  onInspectMedia,
  onImportFiles,
}: GalleryViewProps) {
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const imgInputRef = useRef<HTMLInputElement>(null);

  const itemsInFolder =
    activeFolderId &&
    activeFolderId !== 'all' &&
    folders.some((f) => f.id === activeFolderId)
      ? mediaItems.filter((it) => (it.folderId || 'umum') === activeFolderId)
      : mediaItems;

  const filteredItems = itemsInFolder.filter((it) => {
    if (filter === 'all') return true;
    if (filter === 'pick') return it.cullFlag === 'pick';
    if (filter === 'rated') return it.rating >= 3;
    if (filter === 'unrated') return it.rating === 0 && !it.cullFlag;
    return it.format === filter;
  });

  const selectedItems = mediaItems.filter((it) => it.selected);
  const selectedTotalMb = selectedItems.reduce((sum, it) => sum + it.sizeMb, 0);
  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((it) => it.selected);

  const handleShareSelected = async () => {
    if (selectedItems.length === 0 || sharing) return;
    setSharing(true);
    setShareMsg(null);
    try {
      const files: File[] = [];
      for (const item of selectedItems) {
        const blob = await getItemBlob(item);
        const mime = blob.type || 'image/jpeg';
        files.push(
          new File([blob], item.filename || `LensaLink_${Date.now()}.jpg`, { type: mime })
        );
      }
      if (typeof navigator.share === 'function') {
        if (!navigator.canShare || navigator.canShare({ files })) {
          await navigator.share({
            files,
            title: files.length === 1 ? files[0].name : `${files.length} Foto LensaLink`,
          });
          setSharing(false);
          return;
        }
      }
      setShareMsg('Menu Bagikan tidak didukung browser ini. Gunakan Unduh.');
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setShareMsg('Gagal menyiapkan berkas untuk dibagikan.');
      }
    } finally {
      setSharing(false);
    }
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed);
    setNewFolderName('');
    setShowNewFolder(false);
  };

  return (
    <div className="px-3 pt-3 pb-20 space-y-2.5">
      <input
        ref={imgInputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Compact Top Folder & Action Bar */}
      <div className="rounded-xl bg-white border border-[#E2E5EB] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelectFolder('all')}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                activeFolderId === 'all'
                  ? 'bg-[#111317] border-[#111317] text-white'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#4B5260]'
              }`}
            >
              Semua ({mediaItems.length})
            </button>

            {folders.map((fld) => (
              <button
                key={fld.id}
                type="button"
                onClick={() => onSelectFolder(fld.id)}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap shrink-0 max-w-[110px] truncate ${
                  activeFolderId === fld.id
                    ? 'bg-[#111317] border-[#111317] text-white'
                    : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#4B5260]'
                }`}
              >
                {fld.name}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowNewFolder((v) => !v)}
              aria-label="Buat folder baru"
              className="min-h-[30px] px-2 rounded-lg border border-dashed border-[#CBD5E1] text-[#EA580C] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                if (selectMode) onSelectAllFiltered(filteredItems.map((i) => i.id), false);
              }}
              aria-label="Pilih massal"
              className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                selectMode
                  ? 'bg-[#FFF7ED] border-[#EA580C] text-[#EA580C]'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#111317]'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{selectMode ? 'Tutup' : 'Pilih'}</span>
            </button>

            <button
              type="button"
              onClick={() => imgInputRef.current?.click()}
              aria-label="Impor foto"
              className="w-[30px] h-[30px] rounded-lg bg-[#EA580C] text-white flex items-center justify-center shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showNewFolder && (
          <form onSubmit={handleCreateFolderSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nama folder baru..."
              className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E5EB] text-[12px] text-[#111317]"
            />
            <button
              type="submit"
              className="min-h-[34px] px-3 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold shrink-0"
            >
              Buat
            </button>
            <button
              type="button"
              onClick={() => setShowNewFolder(false)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6270] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {/* Filter Chips */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E2E5EB]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'pick', label: 'Pick' },
                { id: 'rated', label: '3+★' },
                { id: 'unrated', label: 'Baru' },
                { id: 'JPEG', label: 'JPEG' },
                { id: 'RAW', label: 'RAW' },
                { id: 'VIDEO', label: 'Video' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`min-h-[28px] px-2 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 border ${
                  filter === opt.id
                    ? 'bg-[#FFF7ED] border-[#EA580C] text-[#EA580C] font-semibold'
                    : 'bg-white border-[#E2E5EB] text-[#5B6270]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {selectMode && filteredItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onSelectAllFiltered(
                  filteredItems.map((it) => it.id),
                  !allFilteredSelected
                )
              }
              className="text-[11px] font-semibold text-[#EA580C] whitespace-nowrap shrink-0"
            >
              {allFilteredSelected ? 'Batal' : 'Semua'}
            </button>
          )}
        </div>
      </div>

      {/* Batch Action Bar */}
      {selectedItems.length > 0 && (
        <div className="p-2.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#111317] truncate min-w-0">
            {selectedItems.length} · {selectedTotalMb.toFixed(1)} MB
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onStartTransfer}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh</span>
            </button>
            <button
              type="button"
              disabled={sharing}
              onClick={() => void handleShareSelected()}
              className="min-h-[34px] px-2.5 rounded-lg bg-white border border-[#E2E5EB] text-[#111317] text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Bagikan</span>
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              aria-label="Hapus terpilih"
              className="w-[34px] h-[34px] rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#E11D48] flex items-center justify-center shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {shareMsg && <p className="text-[11px] text-[#EA580C] px-1">{shareMsg}</p>}

      {/* 3-Column Proportional Contact Sheet Grid */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-3 gap-1.5">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={`rounded-lg overflow-hidden bg-white border ${
                item.selected
                  ? 'border-[#EA580C] ring-2 ring-[#EA580C]/25'
                  : 'border-[#E2E5EB]'
              }`}
            >
              <div
                onClick={() => {
                  if (selectMode) onToggleSelect(item.id);
                  else onInspectMedia(item);
                }}
                className="relative aspect-square bg-[#F1F3F5] cursor-pointer"
              >
                {item.thumbUrl || item.imageUrl ? (
                  <img
                    src={item.thumbUrl || item.imageUrl}
                    alt={item.alt}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-mono text-[11px] font-semibold text-[#5B6270]">
                    {item.badgeLabel}
                  </div>
                )}

                {selectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(item.id);
                    }}
                    aria-label={`Pilih ${item.filename}`}
                    className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full border flex items-center justify-center ${
                      item.selected
                        ? 'bg-[#EA580C] border-[#EA580C] text-white'
                        : 'bg-white/95 border-[#CBD5E1] text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                )}

                {item.cullFlag === 'pick' && (
                  <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded bg-[#059669] text-white flex items-center justify-center">
                    <Flag className="w-3 h-3" />
                  </span>
                )}
                {item.cullFlag === 'reject' && (
                  <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded bg-[#E11D48] text-white flex items-center justify-center">
                    <Ban className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div
                onClick={() => onInspectMedia(item)}
                className="px-1.5 py-1 border-t border-[#E2E5EB] cursor-pointer space-y-0.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-semibold text-[#111317] truncate min-w-0">
                    {item.filename}
                  </span>
                  {item.driveStatus === 'uploaded' && (
                    <CloudCheck className="w-3 h-3 text-[#059669] shrink-0" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono tabular-nums text-[#5B6270]">
                  <span className="truncate min-w-0">{item.aperture}</span>
                  {item.rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#EA580C] font-semibold shrink-0">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      {item.rating}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[#E2E5EB] bg-white p-6 text-center space-y-2.5">
          <p className="text-[13px] font-bold text-[#111317]">Belum Ada Foto</p>
          <p className="text-[11px] text-[#5B6270]">
            Impor JPEG, Sony .ARW, atau tangkap foto melalui tab Remote.
          </p>
          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="min-h-[38px] px-4 rounded-lg bg-[#EA580C] text-white text-[12px] font-semibold"
          >
            Impor Berkas
          </button>
        </div>
      )}
    </div>
  );
}
