import { useRef } from 'react';
import { FolderInput } from 'lucide-react';
import type { CameraProfile } from '../types/lensalink';

interface MobileHeaderProps {
  connectedCamera: CameraProfile | null;
  isHardwareLive: boolean;
  isOnline: boolean;
  onGoHome: () => void;
  onGoConnections: () => void;
  onImportFiles: (files: FileList) => void;
}

export function MobileHeader({
  connectedCamera,
  isHardwareLive,
  isOnline,
  onGoHome,
  onGoConnections,
  onImportFiles,
}: MobileHeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="sticky top-0 z-30 h-11 px-3 bg-white/95 backdrop-blur-xs border-b border-[#E2E5EB] flex items-center justify-between gap-2 shrink-0">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={onGoHome}
        className="font-display text-[15px] font-bold tracking-tight text-[#111317] whitespace-nowrap shrink-0"
      >
        LensaLink
      </button>

      <button
        type="button"
        onClick={onGoConnections}
        className="min-w-0 flex-1 text-center px-1"
      >
        <span
          className={`block font-mono text-[11px] truncate ${
            isHardwareLive ? 'text-[#059669] font-semibold' : 'text-[#5B6270]'
          }`}
        >
          {connectedCamera
            ? connectedCamera.modelCode
            : isOnline
              ? 'Siap Sambung'
              : 'Offline'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="min-h-[32px] px-2.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
      >
        <FolderInput className="w-3.5 h-3.5 shrink-0" />
        <span>Impor</span>
      </button>
    </header>
  );
}
