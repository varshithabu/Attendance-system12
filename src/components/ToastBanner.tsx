import { CheckCircle2, AlertCircle, X } from 'lucide-react';

interface ToastBannerProps {
  kind: 'success' | 'error';
  message: string;
  onDismiss: () => void;
}

export function ToastBanner({ kind, message, onDismiss }: ToastBannerProps) {
  const isSuccess = kind === 'success';
  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      className={`no-print mb-5 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        isSuccess
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-red-200 bg-red-50 text-red-800'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        )}
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
        aria-label="Dismiss message"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
