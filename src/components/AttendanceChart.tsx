import { useState } from 'react';

interface TrendPoint {
  date: string;
  present: number;
  absent: number;
  total: number;
  percentage: number;
}

interface AttendanceChartProps {
  data: TrendPoint[];
}

function formatShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function AttendanceChart({ data }: AttendanceChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-sm text-slate-500">
        No attendance sessions recorded yet.
      </div>
    );
  }

  const chartHeight = 200;
  const topPad = 18;
  const bottomPad = 36;
  const usableHeight = chartHeight - topPad - bottomPad;
  const colWidth = 62;
  const gap = 14;
  const chartWidth = Math.max(460, data.length * (colWidth + gap) + 52);
  const startX = 44;

  const yTicks = [0, 25, 50, 75, 100];
  const thresholdY = topPad + usableHeight * (1 - 0.75);
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      {activePoint && (
        <div className="pointer-events-none absolute right-2 top-0 z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
          <div className="font-semibold text-slate-900">{formatShortDate(activePoint.date)}</div>
          <div className="mt-1 flex items-center gap-3 font-mono tabular-nums text-slate-600">
            <span className="text-blue-700">{activePoint.percentage.toFixed(1)}%</span>
            <span>P: {activePoint.present}</span>
            <span>A: {activePoint.absent}</span>
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-56 w-full min-w-[420px]"
          role="img"
          aria-label="Daily attendance percentage chart"
        >
          {yTicks.map((tick) => {
            const y = topPad + usableHeight * (1 - tick / 100);
            return (
              <g key={tick}>
                <line
                  x1={startX}
                  x2={chartWidth - 10}
                  y1={y}
                  y2={y}
                  stroke={tick === 75 ? '#93c5fd' : '#e2e8f0'}
                  strokeWidth={tick === 75 ? 1.2 : 1}
                  strokeDasharray={tick === 75 ? '4 4' : undefined}
                />
                <text
                  x={startX - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[10px] tabular-nums"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {data.map((point, idx) => {
            const x = startX + idx * (colWidth + gap) + 12;
            const barWidth = Math.min(38, colWidth - 14);
            const barHeight = Math.max(4, (usableHeight * point.percentage) / 100);
            const y = topPad + usableHeight - barHeight;
            const isHovered = hoveredIdx === idx;
            const isLow = point.percentage < 75;

            return (
              <g
                key={point.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x - 8}
                  y={topPad}
                  width={barWidth + 16}
                  height={usableHeight + 24}
                  fill={isHovered ? '#eff6ff' : 'transparent'}
                  rx={6}
                />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={5}
                  fill={
                    isLow
                      ? isHovered
                        ? '#b91c1c'
                        : '#dc2626'
                      : isHovered
                        ? '#1d4ed8'
                        : '#2563eb'
                  }
                  className="transition-colors duration-150"
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 5}
                  textAnchor="middle"
                  className="fill-slate-700 font-mono text-[10px] font-medium tabular-nums"
                >
                  {Math.round(point.percentage)}%
                </text>
                <text
                  x={x + barWidth / 2}
                  y={chartHeight - 12}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px]"
                >
                  {formatShortDate(point.date)}
                </text>
              </g>
            );
          })}

          <text
            x={chartWidth - 12}
            y={thresholdY - 4}
            textAnchor="end"
            className="fill-blue-700 text-[9px] font-medium"
          >
            75% target
          </text>
        </svg>
      </div>
    </div>
  );
}
