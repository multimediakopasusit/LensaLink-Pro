import { Aperture, HardDrive, Images, LayoutGrid, Link2 } from 'lucide-react';
import type { TabId } from '../types/lensalink';

interface MobileBottomNavProps {
  activeTab: TabId;
  galeriCount: number;
  onSelectTab: (tab: TabId) => void;
}

const NAV_TABS: Array<{ id: TabId; label: string; icon: typeof LayoutGrid }> = [
  { id: 'ringkasan', label: 'Ringkas', icon: LayoutGrid },
  { id: 'remote', label: 'Remote', icon: Aperture },
  { id: 'galeri', label: 'Galeri', icon: Images },
  { id: 'sd', label: 'SD', icon: HardDrive },
  { id: 'koneksi', label: 'Koneksi', icon: Link2 },
];

export function MobileBottomNav({
  activeTab,
  galeriCount,
  onSelectTab,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigasi Utama"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 w-full max-w-[430px] h-14 bg-white/95 backdrop-blur-xs border-t border-[#E2E5EB] grid grid-cols-5 items-center px-1"
    >
      {NAV_TABS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-[46px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              active ? 'text-[#EA580C]' : 'text-[#5B6270] hover:text-[#111317]'
            }`}
          >
            <div className="relative flex items-center justify-center">
              <Icon className="w-[18px] h-[18px] shrink-0" />
              {item.id === 'galeri' && galeriCount > 0 && (
                <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-[14px] rounded-full bg-[#111317] text-white font-mono text-[9px] font-semibold leading-[14px] text-center tabular-nums">
                  {galeriCount > 99 ? '99+' : galeriCount}
                </span>
              )}
            </div>
            <span className="text-[10px] leading-none font-semibold tracking-tight truncate max-w-full">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
