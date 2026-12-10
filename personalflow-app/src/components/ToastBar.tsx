import { RotateCcw, X } from 'lucide-react';
import React from 'react';

export interface ToastNotice {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastBarProps {
  toast: ToastNotice | null;
  onDismiss: () => void;
}

export const ToastBar: React.FC<ToastBarProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-sm text-white shadow-lg dark:border-slate-700 dark:bg-slate-800 sm:bottom-6 sm:left-72 sm:right-auto"
    >
      <span className="min-w-0 flex-1 truncate text-xs font-medium sm:text-sm">
        {toast.message}
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={toast.onAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Đóng thông báo"
          className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white dark:hover:bg-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
