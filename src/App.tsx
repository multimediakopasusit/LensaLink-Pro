import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraSdBrowser } from './components/CameraSdBrowser';
import { ConnectionsView } from './components/ConnectionsView';
import { GalleryView } from './components/GalleryView';
import { HomeView } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileHeader } from './components/MobileHeader';
import {
  DownloadProgressModal,
  FtpSettingsModal,
  PairingModal,
} from './components/Modals';
import { PhotoInspectorModal } from './components/PhotoInspectorModal';
import { RemoteView } from './components/RemoteView';
import {
  getNativeFtpIp,
  isAndroidNative,
  listenNativeFtpPhotos,
  readNativeFtpFileBlob,
  startNativeFtpServer,
  stopNativeFtpServer,
} from './services/capacitorBridge';
import {
  classifyMediaFormat,
  createFastThumbUrl,
  extractMediaExif,
} from './services/exifAndImage';
import {
  connectSonyWifiCamera,
  downloadSonyPostviewBlob,
  INITIAL_CAMERA_PARAMS,
  mergeSonyEventsIntoParams,
  pollSonyEvents,
  triggerSonyShutter,
} from './services/sonyCameraApi';
import {
  ACTIVE_CAM_ID_KEY,
  ACTIVE_FOLDER_KEY,
  buildCustomCameraProfile,
  CAMERA_CATALOG,
  CUSTOM_CAMS_STORAGE_KEY,
  DEFAULT_FTP_CONFIG,
  DEFAULT_GDRIVE_CONFIG,
  DEFAULT_SETTINGS,
  DEFAULT_WIFI_CONFIG,
  FOLDERS_STORAGE_KEY,
  formatSonyBodyName,
  formatWibNow,
  FTP_STORAGE_KEY,
  GDRIVE_STORAGE_KEY,
  isGdriveConfigured,
  isSupportedMediaFilename,
  listInboxFiles,
  loadCameraList,
  loadMediaListFromIdb,
  loadStoredJson,
  pickInboxDirectory,
  saveMediaListToIdb,
  SESSION_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  uploadToGoogleDrive,
  WIFI_STORAGE_KEY,
} from './services/storageAndDrive';
import type {
  AppSettings,
  CameraProfile,
  CullFlag,
  FolderWatchState,
  FtpConfig,
  GalleryFolder,
  GdriveConfig,
  GdriveState,
  GpsCoords,
  MediaItem,
  NativeFtpState,
  RecentSession,
  StarRating,
  TabId,
  WifiConfig,
  WifiState,
} from './types/lensalink';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('ringkasan');

  const [cameras, setCameras] = useState<CameraProfile[]>(loadCameraList);
  const [connectedCamId, setConnectedCamId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_CAM_ID_KEY) || null;
    } catch {
      return null;
    }
  });

  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [folders, setFolders] = useState<GalleryFolder[]>(() => {
    try {
      const raw = localStorage.getItem(FOLDERS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as GalleryFolder[]) : null;
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : [{ id: 'umum', name: 'Umum' }];
    } catch {
      return [{ id: 'umum', name: 'Umum' }];
    }
  });
  const [activeFolderId, setActiveFolderId] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_FOLDER_KEY) || 'all';
    } catch {
      return 'all';
    }
  });

  const [recentSession, setRecentSession] = useState<RecentSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RecentSession) : null;
    } catch {
      return null;
    }
  });

  const [settings, setSettings] = useState<AppSettings>(() =>
    loadStoredJson(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS)
  );

  const [wifiConfig, setWifiConfig] = useState<WifiConfig>(() =>
    loadStoredJson(WIFI_STORAGE_KEY, DEFAULT_WIFI_CONFIG)
  );
  const [wifiState, setWifiState] = useState<WifiState>({
    status: 'disconnected',
    cameraStatus: null,
    postviewSizeActive: null,
    isPollingShutter: false,
    isTriggeringShutter: false,
    capturedCount: 0,
    lastShotFilename: null,
    errorMessage: null,
    params: INITIAL_CAMERA_PARAMS,
  });

  const [ftpConfig, setFtpConfig] = useState<FtpConfig>(() =>
    loadStoredJson(FTP_STORAGE_KEY, DEFAULT_FTP_CONFIG)
  );
  const [folderWatch, setFolderWatch] = useState<FolderWatchState>({
    isWatching: false,
    folderName: null,
    syncedShotCount: 0,
    lastDetectedFilename: null,
    errorMessage: null,
  });
  const [nativeFtp, setNativeFtp] = useState<NativeFtpState>(() => ({
    isAndroid: isAndroidNative(),
    running: false,
    ip: '192.168.43.1',
    port: 2121,
    receivedCount: 0,
    lastFilename: null,
    error: null,
  }));

  const [gdriveConfig, setGdriveConfig] = useState<GdriveConfig>(() =>
    loadStoredJson(GDRIVE_STORAGE_KEY, DEFAULT_GDRIVE_CONFIG)
  );
  const [gdriveState, setGdriveState] = useState<GdriveState>({
    isUploading: false,
    uploadedCount: 0,
    lastUploadedName: null,
    lastUploadError: null,
  });

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [gpsCoords, setGpsCoords] = useState<GpsCoords | null>(null);

  // Modals & inspector state
  const [showFtpModal, setShowFtpModal] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [pairingMode, setPairingMode] = useState<'wifi' | 'qr' | 'ble' | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [backToast, setBackToast] = useState(false);

  // Refs
  const objectUrlsRef = useRef<string[]>([]);
  const seenWifiUrlsRef = useRef<Set<string>>(new Set());
  const seenInboxKeysRef = useRef<Set<string>>(new Set());
  const seenNativeFtpRef = useRef<Set<string>>(new Set());
  const inboxDirRef = useRef<FileSystemDirectoryHandle | null>(null);
  const idbLoadedRef = useRef(false);
  const idbSyncMapRef = useRef<Map<string, string>>(new Map());
  const tabHistRef = useRef<TabId[]>([]);
  const exitAskRef = useRef(0);

  const gdriveCfgRef = useRef(gdriveConfig);
  gdriveCfgRef.current = gdriveConfig;
  const activeFolderRef = useRef(activeFolderId);
  activeFolderRef.current = activeFolderId;
  const gpsRef = useRef(gpsCoords);
  gpsRef.current = settings.geotagEnabled ? gpsCoords : null;

  const connectedCamera =
    cameras.find((c) => c.id === connectedCamId) ??
    (wifiState.status === 'connected'
      ? buildCustomCameraProfile({
          id: 'wifi-remote-active',
          name: 'Sony Camera (Wi-Fi)',
          modelCode: 'Wi-Fi API',
          connectionMethod: 'Wi-Fi Remote API',
          specSummary: 'Terhubung via Wi-Fi Remote API',
        })
      : nativeFtp.running
        ? buildCustomCameraProfile({
            id: 'ftp-active',
            name: 'Sony Camera (FTP)',
            modelCode: 'FTP Server',
            connectionMethod: `FTP ${nativeFtp.ip}:${nativeFtp.port}`,
            specSummary: 'Server FTP Android Aktif',
          })
        : folderWatch.isWatching
          ? buildCustomCameraProfile({
              id: 'folder-watch-active',
              name: 'Sony Camera (Inbox)',
              modelCode: 'Folder Inbox',
              connectionMethod: folderWatch.folderName || 'Folder Inbox',
              specSummary: 'Pemantauan Folder Aktif',
            })
          : null);

  const connectedCamRef = useRef(connectedCamera);
  connectedCamRef.current = connectedCamera;

  const isHardwareLive =
    wifiState.status === 'connected' || nativeFtp.running || folderWatch.isWatching;

  // Enforce bright Studio Light mode permanently
  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

  // Persistence effects
  useEffect(() => {
    try {
      if (connectedCamId) localStorage.setItem(ACTIVE_CAM_ID_KEY, connectedCamId);
      else localStorage.removeItem(ACTIVE_CAM_ID_KEY);
    } catch {
      // Ignore
    }
  }, [connectedCamId]);

  useEffect(() => {
    try {
      localStorage.setItem(GDRIVE_STORAGE_KEY, JSON.stringify(gdriveConfig));
    } catch {
      // Ignore
    }
  }, [gdriveConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_FOLDER_KEY, activeFolderId);
    } catch {
      // Ignore
    }
  }, [activeFolderId]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    } catch {
      // Ignore
    }
  }, [folders]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      if (recentSession) localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(recentSession));
      else localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [recentSession]);

  useEffect(() => {
    try {
      localStorage.setItem(WIFI_STORAGE_KEY, JSON.stringify(wifiConfig));
    } catch {
      // Ignore
    }
  }, [wifiConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(FTP_STORAGE_KEY, JSON.stringify(ftpConfig));
    } catch {
      // Ignore
    }
  }, [ftpConfig]);

  // IndexedDB load & save
  useEffect(() => {
    let alive = true;
    loadMediaListFromIdb()
      .then((rows) => {
        if (!alive) return;
        idbLoadedRef.current = true;
        if (rows.length > 0) {
          rows.forEach((r) => {
            if (r.imageUrl) objectUrlsRef.current.push(r.imageUrl);
          });
          setMediaItems((prev) => (prev.length > 0 ? prev : rows));
        }
      })
      .catch(() => {
        idbLoadedRef.current = true;
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!idbLoadedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveMediaListToIdb(mediaItems, idbSyncMapRef.current);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mediaItems]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Online / Offline listener
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // Live GPS Geotag watcher
  useEffect(() => {
    if (!settings.geotagEnabled || !navigator.geolocation) {
      setGpsCoords(null);
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      () => {
        // Silent fallback if denied
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [settings.geotagEnabled]);

  const navigateToTab = useCallback(
    (nextTab: TabId) => {
      if (nextTab === activeTab) return;
      tabHistRef.current.push(activeTab);
      try {
        window.history.pushState({ llTab: nextTab }, '');
      } catch {
        // Ignore
      }
      setActiveTab(nextTab);
    },
    [activeTab]
  );

  const registerCameraProfile = useCallback((cam: CameraProfile) => {
    setCameras((prev) => {
      const next = prev.some((c) => c.id === cam.id) ? prev : [cam, ...prev];
      try {
        const builtinIds = new Set(CAMERA_CATALOG.map((c) => c.id));
        const customOnly = next.filter((c) => !builtinIds.has(c.id));
        localStorage.setItem(CUSTOM_CAMS_STORAGE_KEY, JSON.stringify(customOnly));
      } catch {
        // Ignore
      }
      return next;
    });
    setConnectedCamId(cam.id);
  }, []);

  const ingestCapturedMedia = useCallback(
    async (opts: {
      blob: Blob;
      filename: string;
      source: MediaItem['source'];
      fallbackMeta?: {
        iso?: string;
        aperture?: string;
        shutter?: string;
        focalLength?: string;
      };
    }) => {
      const { blob, filename, source, fallbackMeta } = opts;
      const exif = await extractMediaExif(blob);
      const { format, badgeLabel } = classifyMediaFormat(filename);
      const previewable =
        format !== 'RAW' &&
        format !== 'VIDEO' &&
        (blob.type.startsWith('image/') || isSupportedMediaFilename(filename));

      let imageUrl = '';
      if (previewable) {
        imageUrl = URL.createObjectURL(blob);
        objectUrlsRef.current.push(imageUrl);
      }

      const iso = exif.iso || fallbackMeta?.iso || 'ISO —';
      const aperture = exif.aperture || fallbackMeta?.aperture || 'f/—';
      const shutter = exif.shutter || fallbackMeta?.shutter || '—';
      const focalLength = exif.focalLength || fallbackMeta?.focalLength || '—';
      const sizeMb = Math.max(0.1, blob.size / 1048576);
      const capturedAt = exif.capturedAt || formatWibNow();
      const camRef = connectedCamRef.current;
      const cameraModel = exif.cameraModel || camRef?.modelCode || 'SONY';

      const newItem: MediaItem = {
        id: `media-${source}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        filename,
        format,
        badgeLabel,
        sizeMb,
        width: exif.width,
        height: exif.height,
        exifSummary: `${filename} · ${iso} · ${aperture} · ${shutter}`,
        iso,
        aperture,
        shutter,
        focalLength,
        lensModel: exif.lensModel || camRef?.lens,
        capturedAt,
        cameraModel,
        imageUrl,
        alt: `${filename} (${cameraModel})`,
        selected: false,
        transferred: false,
        fileBlob: blob,
        mimeType: blob.type || (format === 'RAW' ? 'image/x-sony-arw' : 'image/jpeg'),
        source,
        folderId:
          activeFolderRef.current && activeFolderRef.current !== 'all'
            ? activeFolderRef.current
            : 'umum',
        rating: 0,
        cullFlag: null,
        gpsCoords: gpsRef.current,
      };

      if (exif.cameraModel && exif.cameraModel.toUpperCase() !== 'SONY') {
        const bodyName = formatSonyBodyName(exif.cameraModel);
        setCameras((prev) =>
          prev.map((cam) =>
            cam.id === camRef?.id ||
            cam.id === 'wifi-remote-active' ||
            cam.id === 'ftp-active' ||
            cam.id === 'usb-live-active'
              ? { ...cam, name: bodyName, modelCode: exif.cameraModel! }
              : cam
          )
        );
      }

      if (previewable) {
        void createFastThumbUrl(blob).then((thumbUrl) => {
          if (thumbUrl) {
            objectUrlsRef.current.push(thumbUrl);
            setMediaItems((prev) =>
              prev.map((it) => (it.id === newItem.id ? { ...it, thumbUrl } : it))
            );
          }
        });
      }

      setMediaItems((prev) => [newItem, ...prev]);
      setRecentSession((prev) => ({
        title:
          source === 'wifi-remote'
            ? `Wi-Fi Shutter · ${camRef?.name ?? 'Sony'}`
            : source === 'ftp-inbox'
              ? `Sony FTP · ${camRef?.name ?? 'Sony'}`
              : source === 'usb-live'
                ? `USB-C Live · ${camRef?.name ?? 'Sony'}`
                : source === 'camera-sd'
                  ? `SD Kamera · ${camRef?.name ?? 'Sony'}`
                  : `Impor Lokal · ${camRef?.name ?? 'Sony'}`,
        timeLabel: formatWibNow(),
        fileCount: (prev?.fileCount ?? 0) + 1,
        totalSizeMb: Math.max(1, Math.round((prev?.totalSizeMb ?? 0) + sizeMb)),
        previewImageUrls: [
          { id: newItem.id, url: newItem.imageUrl, alt: newItem.alt },
          ...(prev?.previewImageUrls ?? []).slice(0, 2),
        ],
      }));

      const cfg = gdriveCfgRef.current;
      if (cfg.enabled && isGdriveConfigured(cfg)) {
        setMediaItems((prev) =>
          prev.map((it) =>
            it.id === newItem.id ? { ...it, driveStatus: 'uploading', driveError: null } : it
          )
        );
        setGdriveState((prev) => ({ ...prev, isUploading: true, lastUploadError: null }));
        uploadToGoogleDrive(newItem, cfg)
          .then((res) => {
            setMediaItems((prev) =>
              prev.map((it) =>
                it.id === newItem.id
                  ? {
                      ...it,
                      driveStatus: 'uploaded',
                      driveUrl: res.webViewLink || '',
                      driveError: null,
                    }
                  : it
              )
            );
            setGdriveState((prev) => ({
              ...prev,
              isUploading: false,
              uploadedCount: prev.uploadedCount + 1,
              lastUploadedName: newItem.filename,
              lastUploadError: null,
            }));
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : 'Gagal unggah ke Google Drive.';
            setMediaItems((prev) =>
              prev.map((it) =>
                it.id === newItem.id ? { ...it, driveStatus: 'error', driveError: msg } : it
              )
            );
            setGdriveState((prev) => ({ ...prev, isUploading: false, lastUploadError: msg }));
          });
      }
    },
    []
  );

  const manualUploadToDrive = useCallback(
    async (item: MediaItem) => {
      const cfg = gdriveCfgRef.current;
      if (!isGdriveConfigured(cfg)) {
        setInspectedId(null);
        navigateToTab('koneksi');
        return;
      }
      setMediaItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, driveStatus: 'uploading', driveError: null } : it
        )
      );
      setGdriveState((prev) => ({ ...prev, isUploading: true, lastUploadError: null }));
      try {
        const res = await uploadToGoogleDrive(item, cfg);
        setMediaItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, driveStatus: 'uploaded', driveUrl: res.webViewLink || '', driveError: null }
              : it
          )
        );
        setGdriveState((prev) => ({
          ...prev,
          isUploading: false,
          uploadedCount: prev.uploadedCount + 1,
          lastUploadedName: item.filename,
          lastUploadError: null,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal unggah ke Google Drive.';
        setMediaItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, driveStatus: 'error', driveError: msg } : it
          )
        );
        setGdriveState((prev) => ({ ...prev, isUploading: false, lastUploadError: msg }));
      }
    },
    [navigateToTab]
  );

  const downloadIncomingTakePictureUrls = useCallback(
    async (urls: string[]) => {
      for (const url of urls) {
        if (seenWifiUrlsRef.current.has(url)) continue;
        seenWifiUrlsRef.current.add(url);
        try {
          const { blob, filename } = await downloadSonyPostviewBlob(url);
          await ingestCapturedMedia({ blob, filename, source: 'wifi-remote' });
          setWifiState((prev) => ({
            ...prev,
            capturedCount: prev.capturedCount + 1,
            lastShotFilename: filename,
            errorMessage: null,
          }));
        } catch (err) {
          setWifiState((prev) => ({
            ...prev,
            errorMessage:
              err instanceof Error ? err.message : 'Gagal mengambil foto asli dari kamera Sony.',
          }));
        }
      }
    },
    [ingestCapturedMedia]
  );

  const handleConnectWifiRemote = useCallback(async () => {
    setWifiState((prev) => ({ ...prev, status: 'connecting', errorMessage: null }));
    try {
      const { events, params } = await connectSonyWifiCamera(
        wifiConfig.endpointUrl,
        wifiConfig.postviewSize
      );
      setWifiState((prev) => ({
        ...prev,
        status: 'connected',
        cameraStatus: events.cameraStatus || 'IDLE',
        postviewSizeActive: events.postviewImageSize || wifiConfig.postviewSize,
        isPollingShutter: true,
        errorMessage: null,
        params,
      }));
      if (!connectedCamRef.current) {
        registerCameraProfile(
          buildCustomCameraProfile({
            id: 'wifi-remote-active',
            name: 'Sony Camera (Wi-Fi)',
            modelCode: 'Wi-Fi API',
            connectionMethod: 'Wi-Fi Remote API',
            specSummary: 'Terhubung via Wi-Fi Remote API',
          })
        );
      }
      if (events.takePictureUrls.length > 0) {
        await downloadIncomingTakePictureUrls(events.takePictureUrls);
      }
    } catch (err) {
      setWifiState((prev) => ({
        ...prev,
        status: 'error',
        isPollingShutter: false,
        errorMessage:
          err instanceof Error ? err.message : 'Gagal terhubung ke Sony Camera Remote API.',
      }));
    }
  }, [
    wifiConfig.endpointUrl,
    wifiConfig.postviewSize,
    registerCameraProfile,
    downloadIncomingTakePictureUrls,
  ]);

  const handleDisconnectWifiRemote = () => {
    setWifiState((prev) => ({
      ...prev,
      status: 'disconnected',
      cameraStatus: null,
      isPollingShutter: false,
      errorMessage: null,
      params: INITIAL_CAMERA_PARAMS,
    }));
  };

  const handleTriggerWifiShutter = async () => {
    setWifiState((prev) => ({ ...prev, isTriggeringShutter: true, errorMessage: null }));
    try {
      const urls = await triggerSonyShutter(wifiConfig.endpointUrl);
      if (urls.length > 0) await downloadIncomingTakePictureUrls(urls);
    } catch (err) {
      setWifiState((prev) => ({
        ...prev,
        errorMessage:
          err instanceof Error ? err.message : 'Gagal memicu tombol shutter kamera Sony.',
      }));
    } finally {
      setWifiState((prev) => ({ ...prev, isTriggeringShutter: false }));
    }
  };

  // Poll Sony getEvent while connected
  useEffect(() => {
    if (wifiState.status !== 'connected') return;
    let cancelled = false;
    let busy = false;
    const timer = window.setInterval(async () => {
      if (cancelled || busy) return;
      busy = true;
      try {
        const events = await pollSonyEvents(wifiConfig.endpointUrl, false);
        if (cancelled) return;
        setWifiState((prev) => ({
          ...prev,
          cameraStatus: events.cameraStatus || prev.cameraStatus,
          postviewSizeActive: events.postviewImageSize || prev.postviewSizeActive,
          params: mergeSonyEventsIntoParams(prev.params, events),
        }));
        if (events.takePictureUrls.length > 0) {
          await downloadIncomingTakePictureUrls(events.takePictureUrls);
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        busy = false;
      }
    }, 800);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [wifiState.status, wifiConfig.endpointUrl, downloadIncomingTakePictureUrls]);

  // Folder inbox watcher
  const handleStartFolderWatch = async () => {
    setFolderWatch((prev) => ({ ...prev, errorMessage: null }));
    try {
      const dir = await pickInboxDirectory();
      inboxDirRef.current = dir;
      seenInboxKeysRef.current.clear();
      const files = await listInboxFiles(dir);
      for (const entry of files.slice(0, 6)) {
        seenInboxKeysRef.current.add(entry.key);
        await ingestCapturedMedia({
          blob: entry.file,
          filename: entry.file.name,
          source: 'ftp-inbox',
        });
      }
      for (const entry of files) seenInboxKeysRef.current.add(entry.key);
      setFolderWatch({
        isWatching: true,
        folderName: dir.name,
        syncedShotCount: Math.min(6, files.length),
        lastDetectedFilename: files[0]?.file.name ?? null,
        errorMessage: null,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setFolderWatch((prev) => ({
        ...prev,
        isWatching: false,
        errorMessage:
          err instanceof Error ? err.message : 'Gagal memulai pemantauan folder inbox FTP.',
      }));
    }
  };

  const handleStopFolderWatch = () => {
    inboxDirRef.current = null;
    setFolderWatch((prev) => ({ ...prev, isWatching: false, errorMessage: null }));
  };

  useEffect(() => {
    if (!folderWatch.isWatching || !inboxDirRef.current) return;
    let cancelled = false;
    let busy = false;
    const timer = window.setInterval(async () => {
      if (cancelled || busy || !inboxDirRef.current) return;
      busy = true;
      try {
        const files = await listInboxFiles(inboxDirRef.current);
        for (const entry of files) {
          if (cancelled) break;
          if (!seenInboxKeysRef.current.has(entry.key)) {
            seenInboxKeysRef.current.add(entry.key);
            await ingestCapturedMedia({
              blob: entry.file,
              filename: entry.file.name,
              source: 'ftp-inbox',
            });
            setFolderWatch((prev) => ({
              ...prev,
              syncedShotCount: prev.syncedShotCount + 1,
              lastDetectedFilename: entry.file.name,
            }));
          }
        }
      } catch {
        // Ignore transient scan errors
      } finally {
        busy = false;
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [folderWatch.isWatching, ingestCapturedMedia]);

  // Native Android FTP bridge
  const refreshNativeIp = useCallback(async () => {
    if (!isAndroidNative()) return;
    try {
      const { ip } = await getNativeFtpIp();
      setNativeFtp((prev) => ({ ...prev, ip, error: null }));
      setFtpConfig((prev) => ({ ...prev, host: ip }));
    } catch {
      // Ignore
    }
  }, []);

  const ingestRef = useRef(ingestCapturedMedia);
  ingestRef.current = ingestCapturedMedia;

  useEffect(() => {
    if (!isAndroidNative()) return;
    void refreshNativeIp();
    let alive = true;
    const handlePromise = listenNativeFtpPhotos((ev) => {
      if (!alive) return;
      const key = `${ev.savedPath}:${ev.receivedCount}`;
      if (seenNativeFtpRef.current.has(key)) return;
      seenNativeFtpRef.current.add(key);
      setNativeFtp((prev) => ({
        ...prev,
        receivedCount: ev.receivedCount,
        lastFilename: ev.filename,
        error: null,
      }));
      void readNativeFtpFileBlob(ev.savedPath, ev.mimeType)
        .then((blob) =>
          ingestRef.current({ blob, filename: ev.filename, source: 'ftp-inbox' })
        )
        .catch((err) => {
          setNativeFtp((prev) => ({
            ...prev,
            error:
              err instanceof Error
                ? err.message
                : 'Gagal membaca foto masuk dari kamera Sony.',
          }));
        });
    });

    return () => {
      alive = false;
      void handlePromise.then((h) => h?.remove());
    };
  }, [refreshNativeIp]);

  const handleStartNativeFtp = async () => {
    const parsedPort = Number.parseInt(ftpConfig.port, 10);
    const port =
      Number.isFinite(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
        ? parsedPort
        : 2121;
    try {
      const res = await startNativeFtpServer({
        port,
        username: ftpConfig.username,
        password: ftpConfig.password,
      });
      setNativeFtp((prev) => ({
        ...prev,
        running: res.running,
        ip: res.ip,
        port: res.port,
        receivedCount: res.receivedCount,
        error: null,
      }));
      if (res.running && !connectedCamRef.current) {
        registerCameraProfile(
          buildCustomCameraProfile({
            id: 'ftp-active',
            name: 'Sony Camera (FTP)',
            modelCode: 'FTP Server',
            connectionMethod: `FTP ${res.ip}:${res.port}`,
            specSummary: 'Server FTP Android Aktif',
          })
        );
      }
      setFtpConfig((prev) => ({ ...prev, host: res.ip, port: String(res.port) }));
    } catch (err) {
      setNativeFtp((prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : 'Gagal menyalakan server FTP Android.',
      }));
    }
  };

  const handleStopNativeFtp = async () => {
    try {
      await stopNativeFtpServer();
      setNativeFtp((prev) => ({ ...prev, running: false, error: null }));
    } catch (err) {
      setNativeFtp((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Gagal menghentikan server FTP.',
      }));
    }
  };

  // WakeLock while active
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;
    const active =
      nativeFtp.running || wifiState.status === 'connected' || folderWatch.isWatching;
    if (active && navigator.wakeLock) {
      void navigator.wakeLock
        .request('screen')
        .then((wl) => {
          wakeLock = wl;
        })
        .catch(() => {});
    }
    return () => {
      void wakeLock?.release().catch(() => {});
    };
  }, [nativeFtp.running, wifiState.status, folderWatch.isWatching]);

  const handleImportFiles = async (fileList: FileList) => {
    const valid = Array.from(fileList).filter(
      (f) => isSupportedMediaFilename(f.name) || f.type.startsWith('image/')
    );
    for (const file of valid) {
      await ingestCapturedMedia({ blob: file, filename: file.name, source: 'sd-import' });
    }
    if (valid.length > 0) {
      navigateToTab('galeri');
    }
  };

  const handleImportFtpFolderFiles = async (fileList: FileList) => {
    const valid = Array.from(fileList).filter(
      (f) => isSupportedMediaFilename(f.name) || f.type.startsWith('image/')
    );
    if (valid.length === 0) {
      setFolderWatch((prev) => ({
        ...prev,
        errorMessage: 'Tidak ditemukan foto JPEG atau Sony .ARW di folder yang dipilih.',
      }));
      return;
    }
    setFolderWatch((prev) => ({ ...prev, errorMessage: null }));
    for (const file of valid.slice(0, 20)) {
      await ingestCapturedMedia({ blob: file, filename: file.name, source: 'ftp-inbox' });
    }
    setFolderWatch((prev) => ({
      ...prev,
      syncedShotCount: prev.syncedShotCount + Math.min(20, valid.length),
      lastDetectedFilename: valid[0]?.name ?? prev.lastDetectedFilename,
    }));
    navigateToTab('galeri');
  };

  const handleCaptureUsbBlob = (
    blob: Blob,
    fallbackMeta: { iso?: string; aperture?: string; shutter?: string; focalLength?: string }
  ) => {
    if (!connectedCamRef.current) {
      registerCameraProfile(
        buildCustomCameraProfile({
          id: 'usb-live-active',
          name: 'Sony Camera (USB-C)',
          modelCode: 'USB-C',
          connectionMethod: 'USB-C Live View',
          specSummary: 'Terhubung via Kabel USB-C',
        })
      );
    }
    const seq = 4820 + mediaItems.length;
    const prefix = connectedCamera?.filePrefix ?? 'DSC0';
    void ingestCapturedMedia({
      blob,
      filename: `${prefix}${seq}.JPG`,
      source: 'usb-live',
      fallbackMeta,
    });
  };

  const handleUpdateCulling = (
    id: string,
    patch: { rating?: StarRating; cullFlag?: CullFlag }
  ) => {
    setMediaItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleToggleSelect = (id: string) => {
    setMediaItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, selected: !it.selected } : it))
    );
  };

  const handleSelectAllFiltered = (ids: string[], selected: boolean) => {
    const idSet = new Set(ids);
    setMediaItems((prev) =>
      prev.map((it) => (idSet.has(it.id) ? { ...it, selected } : it))
    );
  };

  const handleDeleteItem = (id: string) => {
    setMediaItems((prev) => prev.filter((it) => it.id !== id));
    if (inspectedId === id) setInspectedId(null);
  };

  const handleDeleteSelected = () => {
    const ids = new Set(mediaItems.filter((it) => it.selected).map((it) => it.id));
    if (ids.size === 0) return;
    setMediaItems((prev) => prev.filter((it) => !ids.has(it.id)));
    if (inspectedId && ids.has(inspectedId)) setInspectedId(null);
  };

  const handleCompleteDownload = useCallback((savedIds: string[], totalMb: number) => {
    const idSet = new Set(savedIds);
    setMediaItems((prev) => {
      const savedList = prev.filter((it) => idSet.has(it.id));
      setRecentSession({
        title: `Unduh Asli · ${connectedCamRef.current?.name ?? 'Sony'}`,
        timeLabel: formatWibNow(),
        fileCount: savedIds.length,
        totalSizeMb: Math.max(1, Math.round(totalMb)),
        previewImageUrls: savedList.slice(0, 3).map((it) => ({
          id: it.id,
          url: it.imageUrl,
          alt: it.alt,
        })),
      });
      return prev.map((it) =>
        idSet.has(it.id) ? { ...it, transferred: true, selected: false } : it
      );
    });
  }, []);

  const handleCreateFolder = (name: string) => {
    const id = `fld-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setFolders((prev) => [...prev, { id, name }]);
    setActiveFolderId(id);
  };

  // Back-button guard
  const backStateRef = useRef({
    activeTab,
    inspectedId,
    showDownloadModal,
    showFtpModal,
    pairingMode,
  });
  backStateRef.current = {
    activeTab,
    inspectedId,
    showDownloadModal,
    showFtpModal,
    pairingMode,
  };

  useEffect(() => {
    try {
      window.history.replaceState({ llRoot: true }, '');
      window.history.pushState({ llGuard: true }, '');
    } catch {
      // Ignore
    }
    const onBack = () => {
      const st = backStateRef.current;
      if (st.inspectedId) {
        setInspectedId(null);
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      if (st.showDownloadModal) {
        setShowDownloadModal(false);
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      if (st.showFtpModal) {
        setShowFtpModal(false);
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      if (st.pairingMode) {
        setPairingMode(null);
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      if (tabHistRef.current.length > 0) {
        const prev = tabHistRef.current.pop()!;
        setActiveTab(prev);
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      if (st.activeTab !== 'ringkasan') {
        setActiveTab('ringkasan');
        try {
          window.history.pushState({ llGuard: true }, '');
        } catch {}
        return;
      }
      const now = Date.now();
      if (now - exitAskRef.current < 2000) return;
      exitAskRef.current = now;
      setBackToast(true);
      window.setTimeout(() => setBackToast(false), 2000);
      try {
        window.history.pushState({ llGuard: true }, '');
      } catch {}
    };

    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  const selectedItems = mediaItems.filter((m) => m.selected);
  const inspectedIndex = inspectedId
    ? mediaItems.findIndex((m) => m.id === inspectedId)
    : -1;
  const inspectedItem = inspectedIndex >= 0 ? mediaItems[inspectedIndex] : null;

  return (
    <div className="min-h-screen w-full bg-[#ECEDF0] flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-[#F7F8FA] text-[#111317] border-x border-[#E2E5EB] flex flex-col relative">
        <MobileHeader
          connectedCamera={connectedCamera}
          isHardwareLive={isHardwareLive}
          isOnline={isOnline}
          onGoHome={() => navigateToTab('ringkasan')}
          onGoConnections={() => navigateToTab('koneksi')}
          onImportFiles={(files) => void handleImportFiles(files)}
        />

        <main className="flex-1 min-w-0">
          {activeTab === 'ringkasan' && (
            <HomeView
              connectedCamera={connectedCamera}
              recentSession={recentSession}
              mediaItems={mediaItems}
              settings={settings}
              wifiState={wifiState}
              folderWatch={folderWatch}
              nativeFtp={nativeFtp}
              gdriveConfig={gdriveConfig}
              gdriveState={gdriveState}
              folders={folders}
              activeFolderId={activeFolderId}
              gpsCoords={gpsCoords}
              onNavigate={navigateToTab}
              onSelectCameraProfile={(cam) => setConnectedCamId(cam.id)}
              onSelectFolderAndOpenGallery={(folderId) => {
                setActiveFolderId(folderId);
                navigateToTab('galeri');
              }}
              onToggleGeotag={() =>
                setSettings((s) => ({ ...s, geotagEnabled: !s.geotagEnabled }))
              }
              onInspectMedia={(it) => setInspectedId(it.id)}
              onImportFiles={(files) => void handleImportFiles(files)}
            />
          )}

          {activeTab === 'remote' && (
            <RemoteView
              camera={connectedCamera}
              wifiConfig={wifiConfig}
              wifiState={wifiState}
              settings={settings}
              gpsCoords={gpsCoords}
              onConnectWifiRemote={handleConnectWifiRemote}
              onTriggerWifiShutter={handleTriggerWifiShutter}
              onCaptureUsbBlob={handleCaptureUsbBlob}
              onUpdateWifiParamsLocal={(patch) =>
                setWifiState((prev) => ({
                  ...prev,
                  params: { ...prev.params, ...patch },
                }))
              }
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === 'galeri' && (
            <GalleryView
              mediaItems={mediaItems}
              folders={folders}
              activeFolderId={activeFolderId}
              onSelectFolder={setActiveFolderId}
              onCreateFolder={handleCreateFolder}
              onToggleSelect={handleToggleSelect}
              onSelectAllFiltered={handleSelectAllFiltered}
              onStartTransfer={() => setShowDownloadModal(true)}
              onDeleteSelected={handleDeleteSelected}
              onInspectMedia={(it) => setInspectedId(it.id)}
              onImportFiles={(files) => void handleImportFiles(files)}
            />
          )}

          {activeTab === 'sd' && (
            <CameraSdBrowser
              wifiConfig={wifiConfig}
              wifiState={wifiState}
              onConnectWifiRemote={handleConnectWifiRemote}
              onImportCameraBlob={async (blob, filename) => {
                await ingestCapturedMedia({ blob, filename, source: 'camera-sd' });
              }}
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === 'koneksi' && (
            <ConnectionsView
              connectedCamera={connectedCamera}
              wifiConfig={wifiConfig}
              wifiState={wifiState}
              ftpConfig={ftpConfig}
              folderWatch={folderWatch}
              nativeFtp={nativeFtp}
              gdriveConfig={gdriveConfig}
              settings={settings}
              gpsCoords={gpsCoords}
              onDisconnect={() => {
                setConnectedCamId(null);
                handleDisconnectWifiRemote();
              }}
              onOpenPairing={(mode) => setPairingMode(mode)}
              onUpdateWifiConfig={(patch) =>
                setWifiConfig((prev) => ({ ...prev, ...patch }))
              }
              onConnectWifiRemote={handleConnectWifiRemote}
              onDisconnectWifiRemote={handleDisconnectWifiRemote}
              onOpenFtpModal={() => setShowFtpModal(true)}
              onStartFolderWatch={handleStartFolderWatch}
              onStopFolderWatch={handleStopFolderWatch}
              onImportFtpFolderFiles={handleImportFtpFolderFiles}
              onStartNativeFtp={handleStartNativeFtp}
              onStopNativeFtp={handleStopNativeFtp}
              onRefreshNativeIp={refreshNativeIp}
              onUpdateGdriveConfig={(patch) =>
                setGdriveConfig((g) => ({ ...g, ...patch }))
              }
              onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            />
          )}
        </main>

        <MobileBottomNav
          activeTab={activeTab}
          galeriCount={mediaItems.length}
          onSelectTab={navigateToTab}
        />

        {backToast && (
          <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[#111317] text-white text-[11px] font-medium shadow-lg whitespace-nowrap">
            Tekan Back sekali lagi untuk keluar
          </div>
        )}

        {inspectedItem && (
          <PhotoInspectorModal
            item={inspectedItem}
            hasPrev={inspectedIndex > 0}
            hasNext={inspectedIndex >= 0 && inspectedIndex < mediaItems.length - 1}
            onPrev={() => {
              if (inspectedIndex > 0) setInspectedId(mediaItems[inspectedIndex - 1].id);
            }}
            onNext={() => {
              if (inspectedIndex < mediaItems.length - 1) {
                setInspectedId(mediaItems[inspectedIndex + 1].id);
              }
            }}
            onClose={() => setInspectedId(null)}
            onUpdateCulling={handleUpdateCulling}
            onUploadDrive={manualUploadToDrive}
            onDeleteItem={handleDeleteItem}
          />
        )}

        {showFtpModal && (
          <FtpSettingsModal
            config={ftpConfig}
            cameraName={connectedCamera?.name ?? 'Kamera Sony'}
            onUpdateConfig={(patch) => setFtpConfig((c) => ({ ...c, ...patch }))}
            onClose={() => setShowFtpModal(false)}
          />
        )}

        {pairingMode && (
          <PairingModal
            initialMode={pairingMode}
            onClose={() => setPairingMode(null)}
            onPairCamera={registerCameraProfile}
          />
        )}

        {showDownloadModal && selectedItems.length > 0 && (
          <DownloadProgressModal
            cameraName={connectedCamera?.name ?? 'Kamera Sony'}
            selectedItems={selectedItems}
            onClose={() => setShowDownloadModal(false)}
            onComplete={handleCompleteDownload}
          />
        )}
      </div>
    </div>
  );
}
