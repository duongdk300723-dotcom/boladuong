import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FolderCog,
  Globe,
  HardDrive,
  History,
  Info,
  Laptop,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Timer,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  OnlineStatusBadge,
  PWAInstallButton,
} from '../components/PWAStatusAndInstall';
import { BackupRestoreModal } from '../components/settings/BackupRestoreModal';
import { IcsImportModal } from '../components/settings/IcsImportModal';
import { backupService } from '../services/backupService';
import { DB_NAME } from '../services/db';
import {
  APP_VERSION,
  BackupCounts,
  BackupImportMode,
  BackupMergePlan,
  BackupRestoreSnapshot,
  BackupValidationResult,
  ConflictResolutionChoice,
  ParsedICSEvent,
} from '../types/backup';
import { FocusSession, PomodoroSettings, TaskTimeLog } from '../types/focus';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import { Note } from '../types/note';
import {
  Category,
  REMINDER_PRESET_LABELS,
  REMINDER_PRESET_OPTIONS,
  ReminderOffsetPreset,
  ReminderPreferences,
  Task,
  ThemePreference,
} from '../types/task';
import { getTodayISO } from '../utils/dateTime';
import {
  exportReportAndScheduleToPDF,
  exportScheduleToICS,
  exportTasksToCSV,
  exportTasksToXLSX,
  parseICSContent,
  triggerFileDownload,
} from '../utils/exportFormats';
import {
  getBrowserNotificationStatus,
  getUpcomingReminders,
  requestBrowserNotificationPermissionExplicitly,
} from '../utils/reminders';

interface SettingsPageProps {
  themePreference: ThemePreference;
  onChangeThemePreference: (pref: ThemePreference) => void;
  reminderPreferences: ReminderPreferences;
  onChangeReminderPreferences: (prefs: ReminderPreferences) => Promise<void>;
  pomodoroSettings: PomodoroSettings;
  onUpdatePomodoroDurations: (next: PomodoroSettings) => Promise<void>;
  isOnline: boolean;
  needAppRefresh: boolean;
  isCheckingUpdate: boolean;
  updateCheckFeedback: string | null;
  onCheckForUpdate: () => Promise<void>;
  onApplyAppUpdate: () => Promise<void>;
  tasks: Task[];
  categories: Category[];
  goals?: Goal[];
  habits?: Habit[];
  notes?: Note[];
  focusSessions?: FocusSession[];
  taskTimeLogs?: TaskTimeLog[];
  onOpenCategoryManager: () => void;
  onRequestClearAll: () => void;
  onDataMutated: () => Promise<void>;
  onNotify?: (message: string) => void;
}

function formatTimestampVN(iso: string | null): string {
  if (!iso) return 'Chưa có';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytesVN(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  themePreference,
  onChangeThemePreference,
  reminderPreferences,
  onChangeReminderPreferences,
  pomodoroSettings,
  onUpdatePomodoroDurations,
  isOnline,
  needAppRefresh,
  isCheckingUpdate,
  updateCheckFeedback,
  onCheckForUpdate,
  onApplyAppUpdate,
  tasks,
  categories,
  goals = [],
  habits = [],
  notes = [],
  focusSessions = [],
  taskTimeLogs = [],
  onOpenCategoryManager,
  onRequestClearAll,
  onDataMutated,
  onNotify,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [latestSnapshot, setLatestSnapshot] =
    useState<BackupRestoreSnapshot | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{
    usage: number | null;
    quota: number | null;
    persisted: boolean | null;
  }>({ usage: null, quota: null, persisted: null });
  const [academicCounts, setAcademicCounts] = useState<{
    semesters: number;
    subjects: number;
    classSchedules: number;
    classExceptions: number;
  }>({
    semesters: 0,
    subjects: 0,
    classSchedules: 0,
    classExceptions: 0,
  });

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationStatus().permission);

  // Pomodoro inputs
  const [workMin, setWorkMin] = useState(pomodoroSettings.workMinutes);
  const [shortBreakMin, setShortBreakMin] = useState(
    pomodoroSettings.shortBreakMinutes
  );
  const [longBreakMin, setLongBreakMin] = useState(
    pomodoroSettings.longBreakMinutes
  );

  useEffect(() => {
    setWorkMin(pomodoroSettings.workMinutes);
    setShortBreakMin(pomodoroSettings.shortBreakMinutes);
    setLongBreakMin(pomodoroSettings.longBreakMinutes);
  }, [pomodoroSettings]);

  // Backup JSON restore modal state
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [selectedJsonFileName, setSelectedJsonFileName] = useState('');
  const [validationResult, setValidationResult] =
    useState<BackupValidationResult | null>(null);
  const [mergePlan, setMergePlan] = useState<BackupMergePlan | null>(null);
  const [isApplyingBackup, setIsApplyingBackup] = useState(false);

  // ICS import modal state
  const icsInputRef = useRef<HTMLInputElement | null>(null);
  const [icsModalOpen, setIcsModalOpen] = useState(false);
  const [selectedIcsFileName, setSelectedIcsFileName] = useState('');
  const [parsedIcsEvents, setParsedIcsEvents] = useState<ParsedICSEvent[]>([]);
  const [isImportingIcs, setIsImportingIcs] = useState(false);

  // Rollback confirm dialog
  const [confirmRollbackOpen, setConfirmRollbackOpen] = useState(false);
  const [isRollingBack, setIsRollingBack] = useState(false);

  const completedCount = tasks.filter((t) => t.status === 'completed').length;

  const upcomingReminders = useMemo(
    () => getUpcomingReminders(tasks, habits),
    [tasks, habits]
  );

  const currentCounts: BackupCounts = useMemo(
    () => ({
      tasks: tasks.length,
      categories: categories.length,
      goals: goals.length,
      habits: habits.length,
      habitLogEntries: habits.reduce(
        (sum, h) => sum + Object.keys(h.logs || {}).length,
        0
      ),
      focusSessions: focusSessions.length,
      taskTimeLogs: taskTimeLogs.length,
      notes: notes.length,
      settings: 0,
      semesters: academicCounts.semesters,
      subjects: academicCounts.subjects,
      classSchedules: academicCounts.classSchedules,
      classExceptions: academicCounts.classExceptions,
    }),
    [
      tasks,
      categories,
      goals,
      habits,
      focusSessions,
      taskTimeLogs,
      notes,
      academicCounts,
    ]
  );

  const loadStorageAndBackupMeta = useCallback(async () => {
    const [lastAt, snapshot, acadCounts] = await Promise.all([
      backupService.getLastBackupAt(),
      backupService.getLatestRestoreSnapshot(),
      backupService.getAcademicCounts(),
    ]);
    setLastBackupAt(lastAt);
    setLatestSnapshot(snapshot);
    setAcademicCounts(acadCounts);

    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        const est = navigator.storage.estimate
          ? await navigator.storage.estimate()
          : null;
        const persisted = navigator.storage.persisted
          ? await navigator.storage.persisted()
          : null;
        setStorageEstimate({
          usage: typeof est?.usage === 'number' ? est.usage : null,
          quota: typeof est?.quota === 'number' ? est.quota : null,
          persisted,
        });
      } catch {
        // Ignore storage estimate unavailability
      }
    }
  }, []);

  useEffect(() => {
    void loadStorageAndBackupMeta();
  }, [loadStorageAndBackupMeta, tasks.length, notes.length]);

  const showSuccess = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
  };

  const showError = (msg: string) => {
    setStatusMessage(null);
    setErrorMessage(msg);
  };

  const handleToggleBrowserNotification = async () => {
    const status = getBrowserNotificationStatus();
    if (!status.supported) {
      setNotificationPermission('unsupported');
      showError(
        'Trình duyệt hiện tại không hỗ trợ Web Notification API. Thông báo trong ứng dụng vẫn hoạt động bình thường.'
      );
      return;
    }

    if (reminderPreferences.browserNotificationEnabled) {
      await onChangeReminderPreferences({
        ...reminderPreferences,
        browserNotificationEnabled: false,
      });
      showSuccess('Đã tắt thông báo trình duyệt.');
      return;
    }

    let perm = status.permission;
    if (perm === 'default') {
      perm = await requestBrowserNotificationPermissionExplicitly();
      setNotificationPermission(perm);
    }

    if (perm === 'granted') {
      await onChangeReminderPreferences({
        ...reminderPreferences,
        browserNotificationEnabled: true,
      });
      showSuccess(
        'Đã bật thông báo trình duyệt khi ứng dụng đang mở hoặc chạy nền trong trình duyệt.'
      );
    } else if (perm === 'denied') {
      showError(
        'Quyền thông báo đang bị chặn trong cài đặt trình duyệt. Hãy cho phép quyền thông báo trong phần cài đặt trang web của trình duyệt.'
      );
    } else {
      showSuccess('Bạn chưa cấp quyền thông báo trình duyệt.');
    }
  };

  const handleSavePomodoroSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: PomodoroSettings = {
      workMinutes: Math.max(1, Math.min(120, Number(workMin) || 25)),
      shortBreakMinutes: Math.max(
        1,
        Math.min(60, Number(shortBreakMin) || 5)
      ),
      longBreakMinutes: Math.max(1, Math.min(90, Number(longBreakMin) || 15)),
    };
    try {
      await onUpdatePomodoroDurations(next);
      showSuccess(
        `Đã lưu thời lượng Pomodoro (${next.workMinutes}p làm việc · ${next.shortBreakMinutes}p nghỉ ngắn · ${next.longBreakMinutes}p nghỉ dài).`
      );
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu cài đặt Pomodoro.'
      );
    }
  };

  const handleExportFullBackup = async () => {
    try {
      const { backup, jsonString } =
        await backupService.exportAllDataToBackup();
      const filename = `personalflow-backup-${getTodayISO()}.json`;
      const blob = new Blob([jsonString], {
        type: 'application/json;charset=utf-8',
      });
      triggerFileDownload(blob, filename);
      setLastBackupAt(backup.exportedAt);
      showSuccess(
        `Đã xuất bản sao lưu v${backup.schemaVersion} đầy đủ (${filename}): ${backup.counts.tasks} công việc, ${backup.counts.goals} mục tiêu, ${backup.counts.habits} thói quen (${backup.counts.habitLogEntries} lượt lịch sử), ${backup.counts.notes} ghi chú, ${backup.counts.focusSessions + backup.counts.taskTimeLogs} bản ghi tập trung, ${backup.counts.semesters} học kỳ, ${backup.counts.subjects} môn học, ${backup.counts.classSchedules} quy tắc lịch, ${backup.counts.classExceptions} ngoại lệ.`
      );
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : 'Không thể xuất tệp sao lưu JSON.'
      );
    }
  };

  const handleCreateManualSnapshot = async () => {
    try {
      const snapshot = await backupService.saveRestoreSnapshot(
        'Điểm khôi phục thủ công'
      );
      setLatestSnapshot(snapshot);
      showSuccess(
        `Đã lưu điểm khôi phục an toàn lúc ${formatTimestampVN(
          snapshot.createdAt
        )}.`
      );
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo điểm khôi phục.'
      );
    }
  };

  const handleSelectBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const validation = backupService.parseAndValidateBackupJson(rawText);
      let plan: BackupMergePlan | null = null;
      if (validation.valid && validation.data) {
        plan = await backupService.analyzeMergePlan(validation.data, {
          schemaVersion: validation.schemaVersion,
          hasAcademicData: validation.hasAcademicData,
        });
      }
      setSelectedJsonFileName(file.name);
      setValidationResult(validation);
      setMergePlan(plan);
      setRestoreModalOpen(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc tệp JSON đã chọn.'
      );
    }
  };

  const handleConfirmBackupImport = async (
    mode: BackupImportMode,
    conflictDecisions: Record<string, ConflictResolutionChoice>,
    confirmV1ReplaceWipe?: boolean
  ) => {
    if (!validationResult?.valid || !validationResult.data) return;
    setIsApplyingBackup(true);
    try {
      const summary = await backupService.executeBackupImport({
        incomingData: validationResult.data,
        mode,
        conflictDecisions,
        sourceSchemaVersion: validationResult.schemaVersion,
        confirmV1ReplaceWipe,
      });
      await onDataMutated();
      await loadStorageAndBackupMeta();
      setRestoreModalOpen(false);

      const message =
        mode === 'replace'
          ? `Đã khôi phục toàn bộ dữ liệu từ bản sao lưu (${summary.added} bản ghi). Đã lưu điểm khôi phục trước khi ghi đè.`
          : `Đã gộp dữ liệu xong: thêm ${summary.added} mục mới, cập nhật ${summary.updated} mục, tạo ${summary.duplicated} bản sao và giữ nguyên ${summary.skipped} mục.`;
      showSuccess(message);
      onNotify?.(message);
    } catch (err) {
      setRestoreModalOpen(false);
      showError(
        err instanceof Error
          ? err.message
          : 'Nhập bản sao lưu thất bại. Dữ liệu cũ vẫn được giữ nguyên.'
      );
    } finally {
      setIsApplyingBackup(false);
    }
  };

  const handleConfirmRollback = async () => {
    setConfirmRollbackOpen(false);
    setIsRollingBack(true);
    try {
      const restored = await backupService.rollbackToLatestSnapshot();
      await onDataMutated();
      await loadStorageAndBackupMeta();
      const msg = `Đã hoàn tác dữ liệu về điểm khôi phục lúc ${formatTimestampVN(
        restored.createdAt
      )}.`;
      showSuccess(msg);
      onNotify?.(msg);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : 'Không thể hoàn tác về điểm khôi phục.'
      );
    } finally {
      setIsRollingBack(false);
    }
  };

  const handleExportCSV = () => {
    try {
      const { filename, count } = exportTasksToCSV(tasks, categories);
      showSuccess(`Đã xuất tệp CSV (${filename}) gồm ${count} công việc.`);
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể xuất tệp CSV.'
      );
    }
  };

  const handleExportXLSX = () => {
    try {
      const { filename, count } = exportTasksToXLSX({
        tasks,
        categories,
        goals,
        habits,
        notes,
        focusSessions,
        taskTimeLogs,
      });
      showSuccess(
        `Đã xuất tệp Excel (${filename}) gồm ${count} công việc và bảng tổng quan.`
      );
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể xuất tệp Excel.'
      );
    }
  };

  const handleExportPDF = () => {
    try {
      const { filename, pageCount } = exportReportAndScheduleToPDF({
        tasks,
        categories,
        goals,
        habits,
        focusSessions,
        taskTimeLogs,
      });
      showSuccess(
        `Đã xuất báo cáo & lịch trình PDF (${filename}, ${pageCount} trang).`
      );
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể xuất tệp PDF.'
      );
    }
  };

  const handleExportICS = () => {
    try {
      const { filename, count } = exportScheduleToICS(tasks, categories);
      showSuccess(
        `Đã xuất lịch trình ICS (${filename}) với ${count} công việc có ngày thực hiện.`
      );
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể xuất tệp lịch ICS.'
      );
    }
  };

  const handleSelectIcsFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const events = parseICSContent(rawText, tasks);
      setSelectedIcsFileName(file.name);
      setParsedIcsEvents(events);
      setIcsModalOpen(true);
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể đọc tệp ICS đã chọn.'
      );
    }
  };

  const handleConfirmIcsImport = async (includeDuplicates: boolean) => {
    setIsImportingIcs(true);
    try {
      const { imported, skippedDuplicates } =
        await backupService.importIcsEventsAtomic(
          parsedIcsEvents,
          includeDuplicates
        );
      await onDataMutated();
      await loadStorageAndBackupMeta();
      setIcsModalOpen(false);
      const msg = `Đã nhập ${imported} sự kiện vào Lịch trình${
        skippedDuplicates > 0
          ? ` (bỏ qua ${skippedDuplicates} sự kiện trùng lặp)`
          : ''
      }.`;
      showSuccess(msg);
      onNotify?.(msg);
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Không thể nhập tệp lịch ICS.'
      );
    } finally {
      setIsImportingIcs(false);
    }
  };

  const hasAnyData =
    tasks.length > 0 ||
    goals.length > 0 ||
    habits.length > 0 ||
    notes.length > 0 ||
    focusSessions.length > 0 ||
    taskTimeLogs.length > 0 ||
    categories.length > 0 ||
    academicCounts.semesters > 0 ||
    academicCounts.subjects > 0 ||
    academicCounts.classSchedules > 0 ||
    academicCounts.classExceptions > 0;

  const permissionLabel =
    notificationPermission === 'granted'
      ? 'Đã cấp quyền'
      : notificationPermission === 'denied'
      ? 'Đã chặn bởi trình duyệt'
      : notificationPermission === 'unsupported'
      ? 'Trình duyệt không hỗ trợ'
      : 'Chưa cấp quyền';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Cài đặt
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Tùy chỉnh giao diện, nhắc nhở, Pomodoro, cài đặt PWA ngoại tuyến và sao lưu đồng bộ dữ liệu
        </p>
      </div>

      {/* Global Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Appearance (Light / Dark / System) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Giao diện
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Chọn giao diện sáng, tối hoặc tự động theo thiết lập hệ điều hành.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onChangeThemePreference('light')}
            className={`flex min-h-[56px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              themePreference === 'light'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="h-5 w-5 shrink-0 text-amber-500" />
            <div>
              <p className="text-sm font-semibold">Chế độ sáng</p>
              <p className="mt-0.5 text-xs opacity-75">Nền sáng rõ nét</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeThemePreference('dark')}
            className={`flex min-h-[56px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              themePreference === 'dark'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="h-5 w-5 shrink-0 text-blue-500" />
            <div>
              <p className="text-sm font-semibold">Chế độ tối</p>
              <p className="mt-0.5 text-xs opacity-75">Dịu mắt ban đêm</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeThemePreference('system')}
            className={`flex min-h-[56px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              themePreference === 'system'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Monitor className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
            <div>
              <p className="text-sm font-semibold">Tự động theo hệ thống</p>
              <p className="mt-0.5 text-xs opacity-75">Đồng bộ với thiết bị</p>
            </div>
          </button>
        </div>
      </section>

      {/* Regional & Display Standards (Module D) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Khu vực & Định dạng hiển thị
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Cấu hình chuẩn hóa đồng nhất trên toàn bộ lịch, công việc và thống kê.
            </p>
          </div>
          <Globe className="h-5 w-5 shrink-0 text-slate-400" />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-slate-500 dark:text-slate-400">Múi giờ</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              Việt Nam (GMT+7)
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-slate-500 dark:text-slate-400">Ngôn ngữ</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              Tiếng Việt
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-slate-500 dark:text-slate-400">Tuần bắt đầu</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              Thứ Hai
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-slate-500 dark:text-slate-400">Định dạng ngày</p>
            <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              DD/MM/YYYY
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-slate-500 dark:text-slate-400">Định dạng giờ</p>
            <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              24 tiếng (HH:mm)
            </p>
          </div>
        </div>
      </section>

      {/* Module A & B: PWA Install, Offline Status & App Version Update */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ứng dụng PWA & Hoạt động ngoại tuyến
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Phiên bản hiện tại: <span className="font-mono font-medium">{APP_VERSION}</span> · Không phụ thuộc CDN bên ngoài · Cập nhật ứng dụng không làm mất dữ liệu IndexedDB.
            </p>
          </div>
          <OnlineStatusBadge isOnline={isOnline} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <PWAInstallButton variant="settings" />

          <button
            type="button"
            disabled={isCheckingUpdate}
            onClick={() => void onCheckForUpdate()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw
              className={`h-4 w-4 ${isCheckingUpdate ? 'animate-spin' : ''}`}
            />
            Kiểm tra cập nhật
          </button>

          {needAppRefresh && (
            <button
              type="button"
              onClick={() => void onApplyAppUpdate()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Cập nhật lên phiên bản mới
            </button>
          )}
        </div>

        {updateCheckFeedback && (
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
            {updateCheckFeedback}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              iPhone / iPad (Safari)
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Nhấn nút <strong>Chia sẻ</strong> ở Safari → chọn <strong>Thêm vào MH chính</strong> để cài đặt như ứng dụng độc lập.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Android (Chrome / Edge)
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Nhấn <strong>Cài đặt ứng dụng</strong> ngay trong ứng dụng hoặc chọn menu <strong>⋮ → Cài đặt ứng dụng</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Windows / macOS
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Nhấn biểu tượng cài đặt ở cuối thanh địa chỉ Chrome/Edge để mở PersonalFlow ở cửa sổ riêng và dùng ngoại tuyến.
            </p>
          </div>
        </div>
      </section>

      {/* Module C: Reminders, Notification API Opt-in & Upcoming Reminders */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Cài đặt nhắc nhở & Thông báo
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tùy chỉnh nhắc nhở trong ứng dụng, thông báo trình duyệt và theo dõi các lịch nhắc sắp tới.
            </p>
          </div>
          <Bell className="h-5 w-5 shrink-0 text-slate-400" />
        </div>

        <div className="mt-4 space-y-3">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Thông báo nhắc nhở trong ứng dụng
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hiển thị thanh nhắc nhở nổi khi đến giờ thực hiện công việc hoặc thói quen
              </p>
            </div>
            <input
              type="checkbox"
              checked={reminderPreferences.inAppEnabled}
              onChange={(e) =>
                void onChangeReminderPreferences({
                  ...reminderPreferences,
                  inAppEnabled: e.target.checked,
                })
              }
              className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Nhắc nhở thói quen hằng ngày
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tự động nhắc đối với các thói quen có thiết lập giờ nhắc và chưa hoàn thành trong ngày
              </p>
            </div>
            <input
              type="checkbox"
              checked={reminderPreferences.habitReminderEnabled}
              onChange={(e) =>
                void onChangeReminderPreferences({
                  ...reminderPreferences,
                  habitReminderEnabled: e.target.checked,
                })
              }
              className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Thông báo hệ thống qua trình duyệt (Notification API)
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Trạng thái quyền: <strong>{permissionLabel}</strong> · Chỉ xin quyền khi bạn chủ động nhấn bật.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleBrowserNotification()}
              className={`min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                reminderPreferences.browserNotificationEnabled &&
                notificationPermission === 'granted'
                  ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              {reminderPreferences.browserNotificationEnabled &&
              notificationPermission === 'granted'
                ? 'Đang bật (Nhấn để tắt)'
                : 'Bật thông báo trình duyệt'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Mức nhắc mặc định đề xuất
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Áp dụng nhanh khi thiết lập nhắc nhở cho công việc có giờ bắt đầu
              </p>
            </div>
            <select
              aria-label="Mức nhắc mặc định"
              value={reminderPreferences.defaultPreset}
              onChange={(e) =>
                void onChangeReminderPreferences({
                  ...reminderPreferences,
                  defaultPreset: e.target.value as ReminderOffsetPreset,
                })
              }
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {REMINDER_PRESET_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {REMINDER_PRESET_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Upcoming Reminders List */}
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Danh sách nhắc nhở sắp tới (7 ngày tới · {upcomingReminders.length})
          </h3>
          {upcomingReminders.length === 0 ? (
            <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
              Chưa có lịch nhắc nhở nào trong 7 ngày tới. Bạn có thể bật nhắc nhở (trước 5 phút, 15 phút, 30 phút, 1 giờ, 1 ngày hoặc tùy chỉnh) ngay trong biểu mẫu tạo/sửa công việc hoặc thói quen.
            </p>
          ) : (
            <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {upcomingReminders.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {item.presetLabel} ·{' '}
                      <span className="font-mono">{item.time}</span> ({item.date})
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    <Clock className="h-3 w-3" />
                    {item.relativeLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Platform Technical Limitations Notice */}
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            Giới hạn kỹ thuật của thông báo ngoại tuyến (không dùng máy chủ Push)
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-relaxed opacity-90">
            <li>
              <strong>Trên Laptop (Windows / macOS):</strong> Thông báo trong ứng dụng và Notification API hoạt động khi trình duyệt hoặc cửa sổ PWA đang mở (kể cả khi thu nhỏ hoặc mất mạng). Nếu đóng hoàn toàn trình duyệt, trình duyệt sẽ ngừng đánh thức bộ hẹn giờ cục bộ.
            </li>
            <li>
              <strong>Trên điện thoại Android (Chrome / Edge):</strong> Thông báo hoạt động khi ứng dụng/tab đang mở hoặc giữ trạng thái nền gần đây; khi tắt hẳn ứng dụng khỏi bộ nhớ và ngoại tuyến, hệ điều hành không đánh thức trang web nếu không có máy chủ Push.
            </li>
            <li>
              <strong>Trên iPhone / iPad (iOS Safari PWA):</strong> Apple chỉ hỗ trợ thông báo nền thông qua máy chủ Web Push khi đã thêm ứng dụng ra màn hình chính; do PersonalFlow không dùng backend Push, nhắc nhở trên iOS hoạt động chính xác khi bạn đang mở ứng dụng.
            </li>
          </ul>
        </div>
      </section>

      {/* Pomodoro Settings in Settings (Module D) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Cài đặt Pomodoro
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tùy chỉnh thời lượng làm việc và nghỉ mặc định (được đồng bộ với trang Tập trung).
            </p>
          </div>
          <Timer className="h-5 w-5 shrink-0 text-slate-400" />
        </div>

        <form
          onSubmit={(e) => void handleSavePomodoroSettings(e)}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end"
        >
          <div>
            <label
              htmlFor="settings-pomo-work"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Làm việc (phút)
            </label>
            <input
              id="settings-pomo-work"
              type="number"
              min={1}
              max={120}
              value={workMin}
              onChange={(e) => setWorkMin(Number(e.target.value))}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="settings-pomo-short"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nghỉ ngắn (phút)
            </label>
            <input
              id="settings-pomo-short"
              type="number"
              min={1}
              max={60}
              value={shortBreakMin}
              onChange={(e) => setShortBreakMin(Number(e.target.value))}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="settings-pomo-long"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nghỉ dài (phút)
            </label>
            <input
              id="settings-pomo-long"
              type="number"
              min={1}
              max={90}
              value={longBreakMin}
              onChange={(e) => setLongBreakMin(Number(e.target.value))}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Lưu Pomodoro
          </button>
        </form>
      </section>

      {/* Categories Shortcut */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Danh mục công việc
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Hiện có{' '}
              <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                {categories.length}
              </span>{' '}
              danh mục được lưu trong IndexedDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCategoryManager}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderCog className="h-4 w-4" />
            Quản lý danh mục
          </button>
        </div>
      </section>

      {/* Storage Status, Backup & Restore */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Trạng thái lưu trữ, Sao lưu & Khôi phục dữ liệu
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Toàn bộ dữ liệu được lưu trực tiếp trong IndexedDB của trình duyệt này và không bị xóa khi cập nhật phiên bản ứng dụng.
            </p>
          </div>
          <Database className="h-5 w-5 shrink-0 text-slate-400" />
        </div>

        {/* IndexedDB Metrics */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-4 dark:border-slate-800 sm:grid-cols-3 lg:grid-cols-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Kho lưu trữ</p>
            <p className="mt-1 font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
              {DB_NAME}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Công việc</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {tasks.length} ({completedCount} xong)
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Mục tiêu</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {goals.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Thói quen</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {habits.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Ghi chú</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {notes.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Phiên tập trung</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {focusSessions.length + taskTimeLogs.length}
            </p>
          </div>
          <div className="col-span-2">
            <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <HardDrive className="h-3.5 w-3.5" />
              Dung lượng lưu trữ trình duyệt
            </p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {storageEstimate.usage !== null && storageEstimate.quota !== null
                ? `${formatBytesVN(storageEstimate.usage)} / ${formatBytesVN(
                    storageEstimate.quota
                  )}`
                : 'Hoạt động bình thường trên IndexedDB'}
            </p>
          </div>
        </div>

        {/* Backup & Restore Timestamps */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <History className="h-3.5 w-3.5" />
              Thời gian sao lưu gần nhất
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {formatTimestampVN(lastBackupAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Điểm khôi phục gần nhất
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {latestSnapshot
                  ? formatTimestampVN(latestSnapshot.createdAt)
                  : 'Chưa có điểm khôi phục'}
              </p>
            </div>
            {latestSnapshot && (
              <button
                type="button"
                disabled={isRollingBack}
                onClick={() => setConfirmRollbackOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Hoàn tác về điểm này
              </button>
            )}
          </div>
        </div>

        {/* JSON Backup & Restore Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportFullBackup()}
            disabled={!hasAnyData}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Xuất bản sao lưu
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="h-4 w-4" />
            Nhập bản sao lưu
          </button>

          <button
            type="button"
            onClick={() => void handleCreateManualSnapshot()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Lưu điểm khôi phục
          </button>

          <button
            type="button"
            onClick={onRequestClearAll}
            disabled={tasks.length === 0}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
          >
            <Trash2 className="h-4 w-4" />
            Xóa toàn bộ công việc
          </button>
        </div>

        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Chọn tệp sao lưu JSON"
          onChange={(e) => void handleSelectBackupFile(e)}
          className="hidden"
        />
      </section>

      {/* Multi-format Export & ICS Import */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Xuất & Nhập định dạng tài liệu
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Xuất danh sách công việc sang bảng tính, báo cáo PDF hoặc trao đổi lịch trình với Google Calendar, Apple Calendar, Outlook qua tệp .ics.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={tasks.length === 0}
            className="flex min-h-[76px] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <FileText className="h-5 w-5 text-slate-600 dark:text-slate-300" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Xuất CSV
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Bảng tính UTF-8
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportXLSX}
            disabled={!hasAnyData}
            className="flex min-h-[76px] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Xuất Excel
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Định dạng .xlsx
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            disabled={!hasAnyData}
            className="flex min-h-[76px] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <FileText className="h-5 w-5 text-red-600 dark:text-red-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Xuất PDF
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Báo cáo & lịch trình
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportICS}
            disabled={tasks.filter((t) => Boolean(t.dueDate || t.deadline)).length === 0}
            className="flex min-h-[76px] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <Calendar className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Xuất ICS
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Tệp lịch chuẩn .ics
            </span>
          </button>

          <button
            type="button"
            onClick={() => icsInputRef.current?.click()}
            className="flex min-h-[76px] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <Upload className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Nhập ICS
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Từ Google / Apple
            </span>
          </button>
        </div>

        <input
          ref={icsInputRef}
          type="file"
          accept=".ics,text/calendar"
          aria-label="Chọn tệp lịch ICS"
          onChange={(e) => void handleSelectIcsFile(e)}
          className="hidden"
        />
      </section>

      {/* Manual Sync Guide (Phone <-> Laptop) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hướng dẫn đồng bộ thủ công giữa Điện thoại và Laptop
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              PersonalFlow hoạt động hoàn toàn ngoại tuyến, không có đồng bộ đám mây tự động. Bạn có thể chuyển và gộp dữ liệu an toàn giữa hai thiết bị theo 4 bước sau:
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400">
            <Smartphone className="h-5 w-5" />
            <Laptop className="h-5 w-5" />
          </div>
        </div>

        <ol className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <li className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Bước 1: Xuất tệp sao lưu JSON ở thiết bị gửi
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Mở mục <strong>Cài đặt</strong> và nhấn <strong>Xuất bản sao lưu</strong> để lưu toàn bộ công việc, mục tiêu, thói quen, ghi chú và phiên tập trung thành tệp <code>.json</code>.
            </p>
          </li>

          <li className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Bước 2: Chuyển tệp sang thiết bị nhận
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Gửi tệp <code>.json</code> từ điện thoại sang laptop (hoặc ngược lại) qua AirDrop, Zalo, Email, Google Drive cá nhân hoặc cáp USB.
            </p>
          </li>

          <li className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Bước 3: Nhập và kiểm tra bản sao lưu
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Trên thiết bị nhận, nhấn <strong>Nhập bản sao lưu</strong> và chọn tệp vừa nhận. Hệ thống sẽ kiểm tra tính hợp lệ (checksum) và thống kê các mục mới hoặc xung đột.
            </p>
          </li>

          <li className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Bước 4: Chọn “Gộp dữ liệu an toàn”
            </p>
            <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
              Chế độ gộp giữ nguyên dữ liệu cũ, chỉ thêm mục mới và cho phép bạn chọn giữ bản trên máy, dùng bản từ tệp hoặc giữ cả hai khi cùng một mục bị sửa trên cả hai thiết bị.
            </p>
          </li>
        </ol>
      </section>

      {/* Modals */}
      <BackupRestoreModal
        isOpen={restoreModalOpen}
        fileName={selectedJsonFileName}
        validation={validationResult}
        mergePlan={mergePlan}
        currentCounts={currentCounts}
        isSubmitting={isApplyingBackup}
        onClose={() => setRestoreModalOpen(false)}
        onConfirmImport={handleConfirmBackupImport}
      />

      <IcsImportModal
        isOpen={icsModalOpen}
        fileName={selectedIcsFileName}
        events={parsedIcsEvents}
        isSubmitting={isImportingIcs}
        onClose={() => setIcsModalOpen(false)}
        onConfirmImport={handleConfirmIcsImport}
      />

      <ConfirmDialog
        isOpen={confirmRollbackOpen}
        title="Hoàn tác về điểm khôi phục gần nhất?"
        message={
          latestSnapshot
            ? `Dữ liệu hiện tại sẽ được khôi phục nguyên trạng về thời điểm ${formatTimestampVN(
                latestSnapshot.createdAt
              )} (${latestSnapshot.reason}).`
            : ''
        }
        confirmLabel="Hoàn tác ngay"
        cancelLabel="Hủy"
        destructive={false}
        onConfirm={() => void handleConfirmRollback()}
        onCancel={() => setConfirmRollbackOpen(false)}
      />
    </div>
  );
};
