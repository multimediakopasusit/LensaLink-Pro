import { useRef, useState } from 'react';
import {
  Aperture,
  Camera,
  CloudUpload,
  HardDriveDownload,
  MapPin,
  Radio,
  Upload,
} from 'lucide-react';
import { CAMERA_CATALOG, DEFAULT_CAMERA_HERO_URL } from '../services/storageAndDrive';
import type {
  AppSettings,
  CameraProfile,
  FolderWatchState,
  GalleryFolder,
  GdriveConfig,
  GdriveState,
  GpsCoords,
  MediaItem,
  NativeFtpState,
  RecentSession,
  TabId,
  WifiState,
} from '../types/lensalink';
import { CompactAccordion } from './CompactAccordion';

interface HomeViewProps {
  connectedCamera: CameraProfile | null;
  recentSession: RecentSession | null;
  mediaItems: MediaItem[];
  settings: AppSettings;
  wifiState: WifiState;
  folderWatch: FolderWatchState;
  nativeFtp: NativeFtpState;
  gdriveConfig: GdriveConfig;
  gdriveState: GdriveState;
  folders: GalleryFolder[];
  activeFolderId: string;
  gpsCoords: GpsCoords | null;
  onNavigate: (tab: TabId) => void;
  onSelectCameraProfile: (cam: CameraProfile) => void;
  onSelectFolderAndOpenGallery: (folderId: string) => void;
  onToggleGeotag: () => void;
  onInspectMedia: (item: MediaItem) => void;
  onImportFiles: (files: FileList) => void;
}

export function HomeView({
  connectedCamera,
  recentSession,
  mediaItems,
  settings,
  wifiState,
  folderWatch,
  nativeFtp,
  gdriveConfig,
  gdriveState,
  folders,
  activeFolderId,
  gpsCoords,
  onNavigate,
  onSelectCameraProfile,
  onSelectFolderAndOpenGallery,
  onToggleGeotag,
  onInspectMedia,
  onImportFiles,
}: HomeViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [openSection, setOpenSection] = useState<'profiles' | 'folders' | null>(null);

  const pickedCount = mediaItems.filter((m) => m.cullFlag === 'pick' || m.rating >= 3).length;
  const activeChannelLabel =
    wifiState.status === 'connected'
      ? 'Wi-Fi API'
      : nativeFtp.running
        ? 'FTP Aktif'
        : folderWatch.isWatching
          ? 'Folder Inbox'
          : 'Siap Sambung';

  const activeFolderName =
    activeFolderId === 'all'
      ? 'Semua'
      : folders.find((f) => f.id === activeFolderId)?.name || 'Umum';

  const recent4 = mediaItems.slice(0, 4);
  const isLive =
    wifiState.status === 'connected' || nativeFtp.running || folderWatch.isWatching;

  return (
    <div className="px-3 pt-3 pb-20 space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Compact Camera Hub Card */}
      <section className="rounded-xl bg-white border border-[#E2E5EB] overflow-hidden">
        <div className="p-3 flex items-center gap-3">
          <div className="w-[76px] h-[56px] rounded-lg overflow-hidden bg-[#F1F3F5] border border-[#E2E5EB] shrink-0">
            <img
              src={connectedCamera?.imageUrl || DEFAULT_CAMERA_HERO_URL}
              alt={connectedCamera ? connectedCamera.name : 'Sony Alpha'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
              <span className={isLive ? 'text-[#059669] font-semibold' : 'text-[#EA580C] font-semibold'}>
                {isLive ? 'TERHUBUNG' : connectedCamera ? 'PROFIL AKTIF' : 'SIAP SAMBUNG'}
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="text-[#5B6270] truncate">{settings.wifiBand}</span>
            </div>
            <h1 className="font-display text-[15px] font-bold text-[#111317] truncate">
              {connectedCamera ? connectedCamera.name : 'Sony Alpha Hub'}
            </h1>
            <p className="text-[11px] text-[#5B6270] truncate">
              {connectedCamera ? connectedCamera.connectionMethod : 'Wi-Fi API · FTP · USB-C'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(isLive ? 'remote' : 'koneksi')}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {isLive ? <Aperture className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
            <span>{isLive ? 'Remote' : 'Sambung'}</span>
          </button>
        </div>

        {/* 3-Cell Proportional Telemetry */}
        <div className="grid grid-cols-3 divide-x divide-[#E2E5EB] border-t border-[#E2E5EB] bg-[#F7F8FA]">
          <button
            type="button"
            onClick={() => onNavigate('koneksi')}
            className="py-2 px-2 text-center min-w-0 hover:bg-[#EEF0F4]"
          >
            <div className="font-mono text-[11px] font-semibold text-[#111317] truncate tabular-nums">
              {activeChannelLabel}
            </div>
            <div className="text-[10px] text-[#5B6270] truncate">Jalur Sync</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('galeri')}
            className="py-2 px-2 text-center min-w-0 hover:bg-[#EEF0F4]"
          >
            <div className="font-mono text-[11px] font-semibold text-[#111317] truncate tabular-nums">
              {mediaItems.length} file
            </div>
            <div className="text-[10px] text-[#5B6270] truncate">
              {pickedCount > 0 ? `${pickedCount} pick` : 'Galeri'}
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleGeotag}
            className="py-2 px-2 text-center min-w-0 hover:bg-[#EEF0F4]"
          >
            <div
              className={`font-mono text-[11px] font-semibold truncate inline-flex items-center justify-center gap-0.5 max-w-full ${
                settings.geotagEnabled ? 'text-[#059669]' : 'text-[#5B6270]'
              }`}
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {settings.geotagEnabled ? (gpsCoords ? 'GPS Lock' : 'Aktif') : 'Mati'}
              </span>
            </div>
            <div className="text-[10px] text-[#5B6270] truncate">Geotag</div>
          </button>
        </div>
      </section>

      {/* Compact Quick Import & Navigation Actions */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[52px] px-3.5 py-2.5 rounded-xl bg-white border border-dashed border-[#CBD5E1] hover:border-[#EA580C] flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-[#EA580C]" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#111317] truncate">
                Impor Berkas SD / USB-OTG
              </p>
              <p className="text-[11px] text-[#5B6270] truncate">
                JPEG, Sony .ARW &amp; video EXIF asli
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-[#EA580C] whitespace-nowrap shrink-0">
            Pilih
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNavigate('sd')}
            className="min-h-[42px] px-3 rounded-xl bg-white border border-[#E2E5EB] hover:border-[#EA580C] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#111317] min-w-0"
          >
            <HardDriveDownload className="w-4 h-4 text-[#EA580C] shrink-0" />
            <span className="truncate">SD Kamera</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('koneksi')}
            className="min-h-[42px] px-3 rounded-xl bg-white border border-[#E2E5EB] hover:border-[#EA580C] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#111317] min-w-0"
          >
            <CloudUpload className="w-4 h-4 text-[#059669] shrink-0" />
            <span className="truncate">Inbox &amp; Drive</span>
          </button>
        </div>
      </div>

      {/* Compact Recent Session Strip */}
      <section className="rounded-xl bg-white border border-[#E2E5EB] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#111317] truncate">
            {recentSession ? recentSession.title : 'Foto Masuk Terbaru'}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('galeri')}
            className="text-[11px] font-semibold text-[#EA580C] whitespace-nowrap shrink-0"
          >
            Lihat Galeri
          </button>
        </div>

        {recent4.length > 0 ? (
          <div className="grid grid-cols-4 gap-1.5">
            {recent4.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onInspectMedia(item);
                  onNavigate('galeri');
                }}
                className="relative aspect-square rounded-lg overflow-hidden bg-[#F1F3F5] border border-[#E2E5EB]"
              >
                {item.thumbUrl || item.imageUrl ? (
                  <img
                    src={item.thumbUrl || item.imageUrl}
                    alt={item.alt}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-mono text-[10px] text-[#5B6270]">
                    {item.badgeLabel}
                  </div>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#5B6270] py-1">
            Belum ada foto tersimpan. Impor berkas atau potret via Remote untuk memulai.
          </p>
        )}
      </section>

      {/* Accordion 1: Profil Bodi Sony */}
      <CompactAccordion
        title="Profil Bodi Sony"
        summary={connectedCamera?.modelCode || 'Pilih seri'}
        open={openSection === 'profiles'}
        onToggle={() => setOpenSection((s) => (s === 'profiles' ? null : 'profiles'))}
      >
        <div className="divide-y divide-[#E2E5EB] border border-[#E2E5EB] rounded-lg overflow-hidden">
          {CAMERA_CATALOG.map((cam) => {
            const active = connectedCamera?.id === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCameraProfile(cam)}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left ${
                  active ? 'bg-[#FFF7ED]' : 'bg-white hover:bg-[#F7F8FA]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Camera
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#EA580C]' : 'text-[#6B7280]'
                    }`}
                  />
                  <span className="text-[12px] font-semibold text-[#111317] truncate">
                    {cam.name}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#5B6270] shrink-0">
                  {active ? 'Aktif' : cam.modelCode}
                </span>
              </button>
            );
          })}
        </div>
      </CompactAccordion>

      {/* Accordion 2: Folder & Ringkasan Drive */}
      <CompactAccordion
        title="Folder & Status Drive"
        summary={`${activeFolderName} · ${gdriveState.uploadedCount} unggah`}
        open={openSection === 'folders'}
        onToggle={() => setOpenSection((s) => (s === 'folders' ? null : 'folders'))}
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectFolderAndOpenGallery('all')}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium border ${
                activeFolderId === 'all'
                  ? 'bg-[#111317] border-[#111317] text-white'
                  : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#111317]'
              }`}
            >
              Semua ({mediaItems.length})
            </button>
            {folders.map((fld) => (
              <button
                key={fld.id}
                type="button"
                onClick={() => onSelectFolderAndOpenGallery(fld.id)}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium border max-w-full truncate ${
                  activeFolderId === fld.id
                    ? 'bg-[#111317] border-[#111317] text-white'
                    : 'bg-[#F7F8FA] border-[#E2E5EB] text-[#111317]'
                }`}
              >
                {fld.name}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E5EB] text-[11px]">
            <span className="text-[#5B6270] truncate">
              Folder Drive: {gdriveConfig.folderName || 'LensaLink Pro'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('koneksi')}
              className="font-semibold text-[#EA580C] whitespace-nowrap shrink-0"
            >
              Atur Drive
            </button>
          </div>
        </div>
      </CompactAccordion>
    </div>
  );
}
