export type TabId = 'ringkasan' | 'remote' | 'galeri' | 'sd' | 'koneksi';

export type MediaFormat = 'RAW' | 'JPEG' | 'VIDEO';
export type CullFlag = 'pick' | 'reject' | null;
export type StarRating = 0 | 1 | 2 | 3 | 4 | 5;

export interface GpsCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface CameraProfile {
  id: string;
  brand: 'Sony';
  series: string;
  name: string;
  modelCode: string;
  lens: string;
  formatMode: string;
  rawExtension: string;
  filePrefix: string;
  band: '2.4 GHz' | '5 GHz';
  connectionMethod: string;
  specSummary: string;
  imageUrl: string;
  capabilities: {
    wifiRemoteApi: boolean;
    ftpTransfer: boolean;
    usbStreaming: boolean;
  };
}

export interface WifiConfig {
  endpointUrl: string;
  postviewSize: 'Original' | '2M';
  pollShutterEvents: boolean;
}

export interface ExposureParamState<T = string> {
  current: T | null;
  candidates: T[];
}

export interface LiveCameraParams {
  shootMode: ExposureParamState;
  shutterSpeed: ExposureParamState;
  fNumber: ExposureParamState;
  iso: ExposureParamState;
  exposureCompensation: ExposureParamState<number>;
  whiteBalance: ExposureParamState;
  focusMode: ExposureParamState;
  selfTimer: ExposureParamState<number>;
  liveviewStatus: boolean;
  touchAfSupported: boolean;
  movieRecording: boolean;
  cameraFunction: 'Remote Shooting' | 'Contents Transfer' | string;
}

export interface WifiState {
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  cameraStatus: string | null;
  postviewSizeActive: string | null;
  isPollingShutter: boolean;
  isTriggeringShutter: boolean;
  capturedCount: number;
  lastShotFilename: string | null;
  errorMessage: string | null;
  params: LiveCameraParams;
}

export interface CameraContentItem {
  uri: string;
  title: string;
  contentKind: string;
  createdTime: string;
  thumbnailUrl: string;
  smallUrl: string;
  originalUrl: string;
  format: MediaFormat;
  badgeLabel: string;
  fileSizeMb?: number;
  transferState?: 'idle' | 'downloading' | 'done' | 'error';
}

export interface FtpConfig {
  host: string;
  port: string;
  username: string;
  password: string;
  remoteDirectory: string;
  transferTarget: 'JPEG' | 'RAW+J' | 'RAW';
  autoFtpOnShoot: boolean;
  secureFtps: boolean;
}

export interface FolderWatchState {
  isWatching: boolean;
  folderName: string | null;
  syncedShotCount: number;
  lastDetectedFilename: string | null;
  errorMessage: string | null;
}

export interface NativeFtpState {
  isAndroid: boolean;
  running: boolean;
  ip: string;
  port: number;
  receivedCount: number;
  lastFilename: string | null;
  error: string | null;
}

export interface MediaItem {
  id: string;
  filename: string;
  format: MediaFormat;
  badgeLabel: string;
  sizeMb: number;
  width?: number;
  height?: number;
  exifSummary: string;
  iso: string;
  aperture: string;
  shutter: string;
  focalLength: string;
  lensModel?: string;
  capturedAt: string;
  cameraModel: string;
  imageUrl: string;
  thumbUrl?: string;
  alt: string;
  selected: boolean;
  transferred: boolean;
  fileBlob?: Blob | null;
  mimeType: string;
  source: 'wifi-remote' | 'ftp-inbox' | 'usb-live' | 'sd-import' | 'camera-sd';
  folderId: string;
  rating: StarRating;
  cullFlag: CullFlag;
  gpsCoords?: GpsCoords | null;
  driveStatus?: 'uploading' | 'uploaded' | 'error' | null;
  driveUrl?: string;
  driveError?: string | null;
}

export interface GalleryFolder {
  id: string;
  name: string;
}

export interface GdriveConfig {
  enabled: boolean;
  mode: 'apps-script' | 'oauth';
  webAppUrl: string;
  accessToken: string;
  folderName: string;
  folderId: string;
}

export interface GdriveState {
  isUploading: boolean;
  uploadedCount: number;
  lastUploadedName: string | null;
  lastUploadError: string | null;
}

export interface AppSettings {
  autoJpeg: boolean;
  transferQuality: 'original' | '2m';
  geotagEnabled: boolean;
  wifiBand: '5 GHz' | '2.4 GHz';
}

export interface RecentSession {
  title: string;
  timeLabel: string;
  fileCount: number;
  totalSizeMb: number;
  previewImageUrls: Array<{ id: string; url: string; alt: string }>;
}

export interface HistogramData {
  bins: number;
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
  meanLuma: number;
  clippedHighlightsPct: number;
  clippedShadowsPct: number;
}
