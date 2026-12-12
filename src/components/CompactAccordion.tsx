import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface CompactAccordionProps {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function CompactAccordion({
  title,
  summary,
  open,
  onToggle,
  children,
}: CompactAccordionProps) {
  return (
    <section className="rounded-xl bg-white border border-[#E2E5EB] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors"
      >
        <div className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-[#111317] truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 max-w-[52%]">
          {summary && (
            <span className="font-mono text-[11px] text-[#5B6270] truncate">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[#6B7280] shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {open && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#E2E5EB]">{children}</div>
      )}
    </section>
  );
}
