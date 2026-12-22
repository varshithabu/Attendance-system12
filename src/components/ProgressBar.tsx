interface ProgressBarProps {
  percentage: number;
  showStatusText?: boolean;
}

export function ProgressBar({ percentage, showStatusText = true }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const isGood = percentage >= 75;

  return (
    <div className="flex min-w-[140px] flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className={`font-mono font-semibold tabular-nums ${
            isGood ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          {percentage.toFixed(1)}%
        </span>
        {showStatusText && (
          <span className={isGood ? 'text-emerald-700' : 'text-red-700'}>
            {isGood ? 'Eligible' : 'Low'}
          </span>
        )}
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-all duration-200 ${
            isGood ? 'bg-emerald-600' : 'bg-red-600'
          }`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
