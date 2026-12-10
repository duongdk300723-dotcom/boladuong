import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileJson,
  GitMerge,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  BackupCounts,
  BackupImportMode,
  BackupMergePlan,
  BackupValidationResult,
  ConflictResolutionChoice,
} from '../../types/backup';

interface BackupRestoreModalProps {
  isOpen: boolean;
  fileName: string;
  validation: BackupValidationResult | null;
  mergePlan: BackupMergePlan | null;
  currentCounts: BackupCounts;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirmImport: (
    mode: BackupImportMode,
    conflictDecisions: Record<string, ConflictResolutionChoice>,
    confirmV1ReplaceWipe?: boolean
  ) => Promise<void>;
}

function formatDateTimeVN(iso: string): string {
  if (!iso) return 'Không rõ';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  isOpen,
  fileName,
  validation,
  mergePlan,
  currentCounts,
  isSubmitting,
  onClose,
  onConfirmImport,
}) => {
  const [mode, setMode] = useState<BackupImportMode>('merge');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [v1AcademicWipeConfirmed, setV1AcademicWipeConfirmed] = useState(false);
  const [conflictDecisions, setConflictDecisions] = useState<
    Record<string, ConflictResolutionChoice>
  >({});

  useEffect(() => {
    if (!isOpen) return;
    setMode('merge');
    setReplaceConfirmed(false);
    setV1AcademicWipeConfirmed(false);
    const defaults: Record<string, ConflictResolutionChoice> = {};
    if (mergePlan) {
      for (const conflict of mergePlan.conflicts) {
        defaults[conflict.conflictKey] = 'keep_local';
      }
    }
    setConflictDecisions(defaults);
  }, [isOpen, mergePlan, fileName]);

  if (!isOpen || !validation) return null;

  const handleBulkPick = (
    strategy: 'keep_local' | 'newer_by_updated_at' | 'keep_both'
  ) => {
    if (!mergePlan) return;
    const next: Record<string, ConflictResolutionChoice> = {};
    for (const item of mergePlan.conflicts) {
      if (strategy === 'keep_local') {
        next[item.conflictKey] = 'keep_local';
      } else if (strategy === 'keep_both') {
        next[item.conflictKey] = 'keep_both';
      } else {
        next[item.conflictKey] =
          item.newerSide === 'incoming' ? 'use_incoming' : 'keep_local';
      }
    }
    setConflictDecisions(next);
  };

  const countItems = [
    {
      label: 'Công việc',
      incoming: validation.counts.tasks,
      local: currentCounts.tasks,
      newCount: mergePlan?.newCounts.tasks ?? 0,
    },
    {
      label: 'Danh mục',
      incoming: validation.counts.categories,
      local: currentCounts.categories,
      newCount: mergePlan?.newCounts.categories ?? 0,
    },
    {
      label: 'Mục tiêu',
      incoming: validation.counts.goals,
      local: currentCounts.goals,
      newCount: mergePlan?.newCounts.goals ?? 0,
    },
    {
      label: 'Thói quen',
      incoming: validation.counts.habits,
      local: currentCounts.habits,
      newCount: mergePlan?.newCounts.habits ?? 0,
    },
    {
      label: 'Ghi chú',
      incoming: validation.counts.notes,
      local: currentCounts.notes,
      newCount: mergePlan?.newCounts.notes ?? 0,
    },
    {
      label: 'Phiên tập trung',
      incoming:
        validation.counts.focusSessions + validation.counts.taskTimeLogs,
      local: currentCounts.focusSessions + currentCounts.taskTimeLogs,
      newCount:
        (mergePlan?.newCounts.focusSessions ?? 0) +
        (mergePlan?.newCounts.taskTimeLogs ?? 0),
    },
    {
      label: 'Học kỳ',
      incoming: validation.counts.semesters,
      local: currentCounts.semesters,
      newCount: mergePlan?.newCounts.semesters ?? 0,
      isAcademic: true,
    },
    {
      label: 'Môn học',
      incoming: validation.counts.subjects,
      local: currentCounts.subjects,
      newCount: mergePlan?.newCounts.subjects ?? 0,
      isAcademic: true,
    },
    {
      label: 'Quy tắc lịch học',
      incoming: validation.counts.classSchedules,
      local: currentCounts.classSchedules,
      newCount: mergePlan?.newCounts.classSchedules ?? 0,
      isAcademic: true,
    },
    {
      label: 'Ngoại lệ buổi học',
      incoming: validation.counts.classExceptions,
      local: currentCounts.classExceptions,
      newCount: mergePlan?.newCounts.classExceptions ?? 0,
      isAcademic: true,
    },
  ];

  const requiresV1WipeConfirmation =
    mode === 'replace' && !validation.hasAcademicData;
  const localAcademicTotal =
    currentCounts.semesters +
    currentCounts.subjects +
    currentCounts.classSchedules +
    currentCounts.classExceptions;

  const canSubmit =
    validation.valid &&
    !isSubmitting &&
    (mode === 'merge' ||
      (mode === 'replace' &&
        replaceConfirmed &&
        (!requiresV1WipeConfirmation || v1AcademicWipeConfirmed)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-restore-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <FileJson className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="backup-restore-modal-title"
                className="truncate text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Kiểm tra & Nhập bản sao lưu JSON
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Tệp đã chọn: <span className="font-mono">{fileName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng cửa sổ"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Validation Errors */}
          {!validation.valid && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/40">
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                <div className="space-y-1.5 text-sm text-red-800 dark:text-red-200">
                  <p className="font-semibold">
                    Tệp sao lưu không hợp lệ — không thể nhập dữ liệu
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* File Metadata & Warnings */}
          {validation.valid && (
            <>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-4">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Ngày xuất dữ liệu
                  </p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {formatDateTimeVN(validation.exportedAt)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Phiên bản ứng dụng
                  </p>
                  <p className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {validation.appVersion || 'Không rõ'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Cấu trúc dữ liệu
                  </p>
                  <p className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {validation.schemaVersion > 0
                      ? `v${validation.schemaVersion}`
                      : 'Phiên bản cũ'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Kiểm tra toàn vẹn
                  </p>
                  <p className="mt-1 flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    {validation.checksumStatus === 'valid'
                      ? 'Checksum hợp lệ'
                      : 'Định dạng hợp lệ'}
                  </p>
                </div>
              </div>

              {validation.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                  {validation.warnings.map((w, idx) => (
                    <p key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* Summary Counts Table */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Số lượng dữ liệu trong bản sao lưu
                </h3>
                <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {countItems.map((row) => (
                    <div
                      key={row.label}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {row.label}
                      </p>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {row.isAcademic && !validation.hasAcademicData
                            ? 'Không có (v1)'
                            : row.incoming}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Trên máy: {row.local}
                          {mode === 'merge' && row.newCount > 0
                            ? ` (+${row.newCount} mới)`
                            : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Import Mode Selection */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Chọn chế độ nhập dữ liệu
                </h3>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setMode('merge')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      mode === 'merge'
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800'
                    }`}
                  >
                    <GitMerge className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Gộp dữ liệu an toàn (Khuyên dùng)
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Giữ nguyên dữ liệu hiện có, thêm các mục mới từ tệp và cho phép bạn chọn cách xử lý khi có xung đột giữa hai thiết bị.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('replace')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      mode === 'replace'
                        ? 'border-red-600 bg-red-50/70 dark:border-red-500 dark:bg-red-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800'
                    }`}
                  >
                    <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Thay thế toàn bộ dữ liệu
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Xóa toàn bộ dữ liệu hiện tại trên thiết bị này và khôi phục nguyên trạng nội dung từ tệp sao lưu.
                      </p>
                    </div>
                  </button>
                </div>

                {mode === 'replace' && (
                  <div className="mt-3 space-y-2.5">
                    {requiresV1WipeConfirmation && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                        <p className="flex items-start gap-2 font-semibold">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>
                            Cảnh báo: Tệp sao lưu v1 không có dữ liệu học vụ — chế độ Thay thế sẽ xóa toàn bộ dữ liệu học vụ hiện có!
                          </span>
                        </p>
                        <p className="mt-1 pl-6 leading-relaxed opacity-90">
                          Bản sao lưu này không bao gồm Học kỳ, Môn học, Quy tắc thời khóa biểu và Ngoại lệ buổi học.
                          {localAcademicTotal > 0
                            ? ` Thiết bị hiện đang có ${currentCounts.semesters} học kỳ, ${currentCounts.subjects} môn học, ${currentCounts.classSchedules} quy tắc lịch và ${currentCounts.classExceptions} ngoại lệ sẽ bị xóa sạch khi Thay thế.`
                            : ' Toàn bộ 4 kho dữ liệu học vụ sẽ được đặt về trống.'}{' '}
                          Nếu muốn giữ dữ liệu học vụ trên máy, hãy chọn chế độ <strong>Gộp dữ liệu an toàn</strong> hoặc xuất tệp sao lưu v2 mới.
                        </p>
                      </div>
                    )}

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                      <input
                        type="checkbox"
                        checked={replaceConfirmed}
                        onChange={(e) => setReplaceConfirmed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-500"
                      />
                      <span>
                        Tôi xác nhận thay thế toàn bộ dữ liệu hiện tại bằng bản sao lưu này. (Hệ thống vẫn tạo điểm khôi phục dự phòng trước khi ghi đè).
                      </span>
                    </label>

                    {requiresV1WipeConfirmation && (
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100">
                        <input
                          type="checkbox"
                          checked={v1AcademicWipeConfirmed}
                          onChange={(e) =>
                            setV1AcademicWipeConfirmed(e.target.checked)
                          }
                          className="mt-0.5 h-4 w-4 rounded border-red-400 text-red-600 focus:ring-red-500"
                        />
                        <span>
                          Tôi hiểu bản sao lưu v1 thiếu dữ liệu học vụ và đồng ý xóa toàn bộ dữ liệu Học kỳ, Môn học, Thời khóa biểu và Ngoại lệ buổi học hiện có.
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Merge Plan & Conflicts */}
              {mode === 'merge' && mergePlan && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-slate-700 dark:text-slate-300">
                      Kết quả phân tích gộp:{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {mergePlan.totalNew} mục mới
                      </strong>{' '}
                      •{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {mergePlan.totalUnchanged} mục trùng khớp (bỏ qua)
                      </strong>{' '}
                      •{' '}
                      <strong
                        className={
                          mergePlan.totalConflicts > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {mergePlan.totalConflicts} xung đột
                      </strong>
                    </div>
                  </div>

                  {mergePlan.conflicts.length > 0 && (
                    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Xử lý xung đột ({mergePlan.conflicts.length} mục)
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            Các mục dưới đây có cùng mã định danh nhưng khác nội dung trên hai thiết bị. Mặc định giữ bản trên máy để tránh mất dữ liệu.
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleBulkPick('newer_by_updated_at')}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                          >
                            Chọn bản mới hơn
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkPick('keep_local')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Giữ bản trên máy
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkPick('keep_both')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Giữ cả hai tất cả
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {mergePlan.conflicts.map((item) => {
                          const selected =
                            conflictDecisions[item.conflictKey] ?? 'keep_local';
                          return (
                            <div
                              key={item.conflictKey}
                              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {item.entityLabel}
                                  </span>
                                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {item.title}
                                  </p>
                                </div>
                                {item.newerSide !== 'equal' && (
                                  <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                                    {item.newerSide === 'incoming'
                                      ? 'Bản trong tệp mới hơn'
                                      : 'Bản trên máy mới hơn'}
                                  </span>
                                )}
                              </div>

                              <div className="mt-2.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/70">
                                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                    <span>Trên thiết bị này</span>
                                    <span>
                                      {formatDateTimeVN(item.localUpdatedAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-slate-800 dark:text-slate-200">
                                    {item.localSummary}
                                  </p>
                                </div>

                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/70">
                                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                    <span>Từ tệp nhập</span>
                                    <span>
                                      {formatDateTimeVN(item.incomingUpdatedAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-slate-800 dark:text-slate-200">
                                    {item.incomingSummary}
                                  </p>
                                </div>
                              </div>

                              <div className="mt-3 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConflictDecisions((prev) => ({
                                      ...prev,
                                      [item.conflictKey]: 'keep_local',
                                    }))
                                  }
                                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                    selected === 'keep_local'
                                      ? 'border-blue-600 bg-blue-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  Giữ bản trên máy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConflictDecisions((prev) => ({
                                      ...prev,
                                      [item.conflictKey]: 'use_incoming',
                                    }))
                                  }
                                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                    selected === 'use_incoming'
                                      ? 'border-blue-600 bg-blue-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  Dùng bản từ tệp
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConflictDecisions((prev) => ({
                                      ...prev,
                                      [item.conflictKey]: 'keep_both',
                                    }))
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                    selected === 'keep_both'
                                      ? 'border-blue-600 bg-blue-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <Copy className="h-3 w-3" />
                                  Giữ cả hai
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Safety Notice */}
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  An toàn dữ liệu: Hệ thống tự động lưu điểm khôi phục trước khi nhập và ghi toàn bộ qua một giao dịch nguyên tử. Nếu xảy ra lỗi giữa chừng, dữ liệu cũ được giữ nguyên hoàn toàn.
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          {validation.valid && (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() =>
                void onConfirmImport(
                  mode,
                  conflictDecisions,
                  requiresV1WipeConfirmation
                    ? v1AcademicWipeConfirmed
                    : undefined
                )
              }
              className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                mode === 'replace'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isSubmitting
                ? 'Đang xử lý...'
                : mode === 'replace'
                ? 'Xác nhận thay thế dữ liệu'
                : 'Áp dụng gộp dữ liệu'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
