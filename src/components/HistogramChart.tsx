import type { HistogramData } from '../types/lensalink';

interface HistogramChartProps {
  data: HistogramData | null;
  compact?: boolean;
}

function buildAreaPath(values: number[], width: number, height: number): string {
  if (values.length === 0) return '';
  const step = width / Math.max(1, values.length - 1);
  let d = `M 0 ${height}`;
  for (let i = 0; i < values.length; i += 1) {
    const x = i * step;
    const y = height - Math.max(0, Math.min(1, values[i])) * (height - 2);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${width} ${height} Z`;
  return d;
}

export function HistogramChart({ data, compact = false }: HistogramChartProps) {
  if (!data) {
    return (
      <div
        className={`${
          compact ? 'h-12 px-2' : 'h-24 px-3'
        } flex items-center justify-center rounded-lg border border-[#E2E5EB] bg-[#F7F8FA] text-[11px] font-mono text-[#5B6270]`}
      >
        Histogram menunggu gambar
      </div>
    );
  }

  const w = 240;
  const h = compact ? 44 : 80;

  return (
    <div
      className={
        compact
          ? 'rounded-lg bg-white/95 border border-[#E2E5EB] px-2 py-1.5 shadow-xs'
          : 'rounded-lg border border-[#E2E5EB] bg-[#F7F8FA] p-2.5 space-y-2'
      }
    >
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className={`w-full ${compact ? 'h-9' : 'h-16'} block overflow-visible`}
        aria-label="Histogram RGB dan Luminance"
      >
        <line x1={w * 0.25} y1={0} x2={w * 0.25} y2={h} stroke="rgba(17,19,23,0.08)" strokeWidth="1" />
        <line x1={w * 0.5} y1={0} x2={w * 0.5} y2={h} stroke="rgba(17,19,23,0.14)" strokeWidth="1" />
        <line x1={w * 0.75} y1={0} x2={w * 0.75} y2={h} stroke="rgba(17,19,23,0.08)" strokeWidth="1" />

        <path d={buildAreaPath(data.r, w, h)} fill="rgba(225, 29, 72, 0.28)" />
        <path d={buildAreaPath(data.g, w, h)} fill="rgba(5, 150, 105, 0.26)" />
        <path d={buildAreaPath(data.b, w, h)} fill="rgba(37, 99, 235, 0.28)" />
        <path
          d={buildAreaPath(data.luma, w, h)}
          fill="rgba(17, 19, 23, 0.14)"
          stroke="rgba(17, 19, 23, 0.72)"
          strokeWidth="1.25"
        />
      </svg>

      {!compact && (
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5B6270]">
          <span>Mean {data.meanLuma}%</span>
          <span>Shadow {data.clippedShadowsPct}%</span>
          <span className={data.clippedHighlightsPct > 5 ? 'text-[#EA580C] font-semibold' : ''}>
            Highlight {data.clippedHighlightsPct}%
          </span>
        </div>
      )}
    </div>
  );
}
