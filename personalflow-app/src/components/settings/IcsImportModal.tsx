import { Calendar, CheckCircle2, Clock, CopyCheck, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { ParsedICSEvent } from '../../types/backup';

interface IcsImportModalProps {
  isOpen: boolean;
  fileName: string;
  events: ParsedICSEvent[];
  isSubmitting: boolean;
  onClose: () => void;
  onConfirmImport: (includeDuplicates: boolean) => Promise<void>;
}

export const IcsImportModal: React.FC<IcsImportModalProps> = ({
  isOpen,
  fileName,
  events,
  isSubmitting,
  onClose,
  onConfirmImport,
}) => {
  const [includeDuplicates, setIncludeDuplicates] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIncludeDuplicates(false);
    }
  }, [isOpen, fileName]);

  if (!isOpen) return null;

  const newEvents = events.filter((e) => !e.isDuplicate);
  const duplicateEvents = events.filter((e) => e.isDuplicate);
  const targetImportCount = includeDuplicates ? events.length : newEvents.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ics-import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
              <Calendar className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="ics-import-modal-title"
                className="truncate text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Xem trước lịch trình nhập từ tệp ICS
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Tệp: <span className="font-mono">{fileName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng cửa sổ"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {events.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              Không tìm thấy sự kiện hợp lệ (VEVENT) nào trong tệp ICS này.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-slate-500 dark:text-slate-400">Tổng sự kiện</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {events.length}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <p className="text-emerald-700 dark:text-emerald-400">Sự kiện mới</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-emerald-800 dark:text-emerald-300">
                    {newEvents.length}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-amber-700 dark:text-amber-400">Đã có / Trùng</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-amber-800 dark:text-amber-300">
                    {duplicateEvents.length}
                  </p>
                </div>
              </div>

              {duplicateEvents.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeDuplicates}
                    onChange={(e) => setIncludeDuplicates(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    Vẫn nhập cả {duplicateEvents.length} sự kiện đã trùng với lịch trình hiện có
                  </span>
                </label>
              )}

              <div className="space-y-2">
                {events.map((ev, idx) => (
                  <div
                    key={`${ev.uid || ev.title}_${idx}`}
                    className={`rounded-xl border p-3 text-xs ${
                      ev.isDuplicate && !includeDuplicates
                        ? 'border-slate-200 bg-slate-50/60 opacity-70 dark:border-slate-800 dark:bg-slate-950/40'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </p>
                      {ev.isDuplicate ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <CopyCheck className="h-3 w-3" />
                          {includeDuplicates
                            ? 'Trùng (sẽ nhập bản mới)'
                            : 'Trùng (bỏ qua)'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Sự kiện mới
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {ev.dueDate || 'Không rõ ngày'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {ev.startTime
                          ? ev.endTime
                            ? `${ev.startTime} – ${ev.endTime}`
                            : ev.startTime
                          : 'Cả ngày'}
                      </span>
                      {ev.duplicateReason && (
                        <span className="text-amber-700 dark:text-amber-400">
                          ({ev.duplicateReason})
                        </span>
                      )}
                    </div>
                    {ev.description && (
                      <p className="mt-1.5 line-clamp-2 text-slate-500 dark:text-slate-400">
                        {ev.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isSubmitting || targetImportCount === 0}
            onClick={() => void onConfirmImport(includeDuplicates)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? 'Đang nhập...'
              : `Nhập ${targetImportCount} sự kiện vào Lịch`}
          </button>
        </div>
      </div>
    </div>
  );
};
