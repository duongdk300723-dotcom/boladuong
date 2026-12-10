import { AlertCircle, Plus, RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { MobileHeader, NAV_ITEMS, Sidebar } from './components/Navigation';
import {
  AppUpdateBanner,
  OfflineNoticeBanner,
} from './components/PWAStatusAndInstall';
import { QuickAddModal } from './components/QuickAddModal';
import { TaskFormModal } from './components/TaskFormModal';
import { ToastBar, ToastNotice } from './components/ToastBar';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CalendarPage } from './pages/CalendarPage';
import { DashboardPage } from './pages/DashboardPage';
import { FocusPage } from './pages/FocusPage';
import { GoalsPage } from './pages/GoalsPage';
import { HabitsPage } from './pages/HabitsPage';
import { NotesPage } from './pages/NotesPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useFocusTimers } from './hooks/useFocusTimers';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { categoryService } from './services/categoryService';
import { goalService } from './services/goalService';
import { habitService } from './services/habitService';
import { noteService } from './services/noteService';
import {
  resolveThemePreferenceToMode,
  settingsService,
} from './services/settingsService';
import { taskService } from './services/taskService';
import { PlanningSuggestion } from './types/assistant';
import {
  DashboardWidgetConfig,
  DEFAULT_DASHBOARD_WIDGETS,
} from './types/dashboard';
import { CreateGoalInput, Goal, UpdateGoalInput } from './types/goal';
import { CreateHabitInput, Habit, UpdateHabitInput } from './types/habit';
import { CreateNoteInput, Note, UpdateNoteInput } from './types/note';
import {
  Category,
  CreateTaskInput,
  DEFAULT_REMINDER_PREFERENCES,
  NavSection,
  ReminderPreferences,
  Task,
  ThemeMode,
  ThemePreference,
  UpdateTaskInput,
} from './types/task';
import { findConflictingTasks } from './utils/calendar';
import { formatShortDateVN, getTodayISO } from './utils/dateTime';
import { isHabitCompletedOnDate, isHabitScheduledOnDate } from './utils/habits';
import { generatePlanningSuggestions } from './utils/planningAssistant';
import {
  resolveEffectiveTaskReminder,
  showBrowserNotificationIfGranted,
} from './utils/reminders';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isOnline = useOnlineStatus();
  const appUpdate = useAppUpdate();

  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const savedPref = localStorage.getItem('personalflow_theme_pref');
      if (
        savedPref === 'light' ||
        savedPref === 'dark' ||
        savedPref === 'system'
      ) {
        return savedPref;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'system';
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });

  const [reminderPreferences, setReminderPreferences] =
    useState<ReminderPreferences>({ ...DEFAULT_REMINDER_PREFERENCES });

  const [tasks, setTasks] = useState<Task[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [widgetLayout, setWidgetLayout] = useState<DashboardWidgetConfig[]>(() =>
    DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w }))
  );
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>(
    []
  );
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  // Modals
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDefaultDate, setQuickAddDefaultDate] = useState<string | undefined>(
    undefined
  );
  const [quickAddDefaultStartTime, setQuickAddDefaultStartTime] = useState<
    string | undefined
  >(undefined);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);

  // Confirmation dialogs
  const [taskPendingDelete, setTaskPendingDelete] = useState<Task | null>(null);
  const [goalPendingDelete, setGoalPendingDelete] = useState<Goal | null>(null);
  const [habitPendingDelete, setHabitPendingDelete] = useState<Habit | null>(null);
  const [notePendingDelete, setNotePendingDelete] = useState<Note | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  // Toast & Undo state
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const firedRemindersRef = useRef<Set<string>>(new Set());

  const showToast = useCallback(
    (notice: Omit<ToastNotice, 'id'>, durationMs = 7000) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = String(Date.now());
      setToast({ ...notice, id });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, durationMs);
    },
    []
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const applyThemeClass = useCallback((mode: ThemeMode) => {
    if (typeof document === 'undefined') return;
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', mode === 'dark' ? '#0F172A' : '#2563EB');
    }
  }, []);

  const handleNotifyFromTimers = useCallback(
    (message: string) => {
      showToast({ message }, 7000);
    },
    [showToast]
  );

  const handleTimerError = useCallback((message: string) => {
    setDbError(message);
  }, []);

  const focusTimers = useFocusTimers({
    tasks,
    onNotify: handleNotifyFromTimers,
    onError: handleTimerError,
  });

  const loadInitialData = useCallback(async () => {
    setIsLoadingTasks(true);
    setDbError(null);
    try {
      const [
        loadedTasks,
        loadedCategories,
        loadedGoals,
        loadedHabits,
        loadedNotes,
        loadedThemePref,
        loadedReminderPrefs,
        loadedLayout,
        loadedDismissed,
      ] = await Promise.all([
        taskService.getAllTasks(),
        categoryService.getCategories(),
        goalService.getAllGoals(),
        habitService.getAllHabits(),
        noteService.getAllNotes(),
        settingsService.getThemePreference(),
        settingsService.getReminderPreferences(),
        settingsService.getDashboardLayout(),
        settingsService.getDismissedSuggestions(),
      ]);
      const resolvedTheme = resolveThemePreferenceToMode(loadedThemePref);
      setTasks(loadedTasks);
      setCategories(loadedCategories);
      setGoals(loadedGoals);
      setHabits(loadedHabits);
      setNotes(loadedNotes);
      setThemePreference(loadedThemePref);
      setTheme(resolvedTheme);
      setReminderPreferences(loadedReminderPrefs);
      setWidgetLayout(loadedLayout);
      setDismissedSuggestionIds(loadedDismissed);
      applyThemeClass(resolvedTheme);
    } catch (err) {
      setDbError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu từ IndexedDB.'
      );
    } finally {
      setIsLoadingTasks(false);
    }
  }, [applyThemeClass]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Listen to OS color scheme changes when themePreference === 'system'
  useEffect(() => {
    if (themePreference !== 'system' || typeof window === 'undefined') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      const resolved = resolveThemePreferenceToMode('system');
      setTheme(resolved);
      applyThemeClass(resolved);
    };
    handleChange();
    mql.addEventListener?.('change', handleChange);
    return () => mql.removeEventListener?.('change', handleChange);
  }, [themePreference, applyThemeClass]);

  // Global keyboard shortcut: Alt + N opens Quick Add
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        setQuickAddDefaultDate(undefined);
        setQuickAddDefaultStartTime(undefined);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Local reminder watcher (checks every 15s while app is open)
  useEffect(() => {
    const checkReminders = () => {
      const now = new Date();
      const todayISO = getTodayISO();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      for (const task of tasks) {
        const slot = resolveEffectiveTaskReminder(task);
        if (!slot) continue;
        if (slot.date === todayISO && slot.time === hhmm) {
          const key = `${task.id}_${slot.date}_${slot.time}`;
          if (!firedRemindersRef.current.has(key)) {
            firedRemindersRef.current.add(key);
            const msg = `Nhắc nhở (${slot.time}): ${task.title}`;
            if (reminderPreferences.inAppEnabled) {
              showToast({ message: msg }, 10000);
            }
            if (reminderPreferences.browserNotificationEnabled) {
              showBrowserNotificationIfGranted(
                'PersonalFlow — Nhắc nhở công việc',
                msg
              );
            }
          }
        }
      }

      if (reminderPreferences.habitReminderEnabled) {
        for (const habit of habits) {
          if (!habit.reminderTime || habit.reminderTime !== hhmm) continue;
          if (
            !isHabitScheduledOnDate(habit, todayISO) ||
            isHabitCompletedOnDate(habit, todayISO)
          ) {
            continue;
          }
          const key = `habit_${habit.id}_${todayISO}_${hhmm}`;
          if (!firedRemindersRef.current.has(key)) {
            firedRemindersRef.current.add(key);
            const msg = `Nhắc nhở thói quen (${hhmm}): ${habit.name}`;
            if (reminderPreferences.inAppEnabled) {
              showToast({ message: msg }, 10000);
            }
            if (reminderPreferences.browserNotificationEnabled) {
              showBrowserNotificationIfGranted(
                'PersonalFlow — Nhắc nhở thói quen',
                msg
              );
            }
          }
        }
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 15000);
    return () => window.clearInterval(interval);
  }, [tasks, habits, reminderPreferences, showToast]);

  const handleChangeThemePreference = async (nextPref: ThemePreference) => {
    const resolved = resolveThemePreferenceToMode(nextPref);
    setThemePreference(nextPref);
    setTheme(resolved);
    applyThemeClass(resolved);
    try {
      await settingsService.setThemePreference(nextPref);
    } catch {
      // Theme still applies visually even if IndexedDB write fails
    }
  };

  const handleToggleTheme = () => {
    void handleChangeThemePreference(theme === 'dark' ? 'light' : 'dark');
  };

  const handleChangeReminderPreferences = async (
    nextPrefs: ReminderPreferences
  ) => {
    setReminderPreferences(nextPrefs);
    try {
      await settingsService.setReminderPreferences(nextPrefs);
    } catch {
      // Ignore silent persistence error
    }
  };

  const handleOpenQuickAdd = (defaultDate?: string, defaultStartTime?: string) => {
    setQuickAddDefaultDate(defaultDate);
    setQuickAddDefaultStartTime(defaultStartTime);
    setQuickAddOpen(true);
  };

  const handleCreateTask = async (input: CreateTaskInput) => {
    const created = await taskService.createTask(input);
    setTasks((prev) => [created, ...prev]);
    setDbError(null);
  };

  const handleUpdateTask = async (id: string, patch: UpdateTaskInput) => {
    const updated = await taskService.updateTask(id, patch);
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    setDbError(null);
  };

  const handleRescheduleTask = async (
    task: Task,
    newDueDate: string,
    newStartTime: string,
    newEndTime: string
  ) => {
    try {
      const conflicts = findConflictingTasks(
        {
          id: task.id,
          dueDate: newDueDate,
          startTime: newStartTime,
          endTime: newEndTime,
          status: task.status,
        },
        tasks
      );

      const updated = await taskService.updateTask(task.id, {
        dueDate: newDueDate,
        startTime: newStartTime,
        endTime: newEndTime,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      setDbError(null);

      if (conflicts.length > 0) {
        showToast(
          {
            message: `Đã chuyển "${task.title}" sang ${formatShortDateVN(
              newDueDate
            )} lúc ${newStartTime}. Cảnh báo: trùng giờ với ${conflicts.length} công việc khác.`,
          },
          8000
        );
      } else {
        showToast({
          message: `Đã cập nhật lịch "${task.title}" (${formatShortDateVN(
            newDueDate
          )} lúc ${newStartTime}).`,
        });
      }
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể cập nhật lịch công việc.'
      );
    }
  };

  const handleToggleComplete = async (task: Task) => {
    try {
      const { updatedTask, nextOccurrence } =
        await taskService.toggleTaskCompletion(task);

      setTasks((prev) => {
        const mapped = prev.map((t) => (t.id === task.id ? updatedTask : t));
        return nextOccurrence ? [nextOccurrence, ...mapped] : mapped;
      });
      setDbError(null);

      if (nextOccurrence) {
        showToast({
          message: `Đã hoàn thành và tạo lượt lặp tiếp theo (${formatShortDateVN(
            nextOccurrence.dueDate
          )}).`,
        });
      }
    } catch (err) {
      setDbError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái công việc.'
      );
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!taskPendingDelete) return;
    const deletedSnapshot = taskPendingDelete;
    setTaskPendingDelete(null);

    try {
      await taskService.deleteTask(deletedSnapshot.id);
      setTasks((prev) => prev.filter((t) => t.id !== deletedSnapshot.id));
      setDbError(null);

      showToast(
        {
          message: `Đã xóa "${deletedSnapshot.title}"`,
          actionLabel: 'Hoàn tác',
          onAction: () => {
            void (async () => {
              try {
                const restored = await taskService.restoreTask(deletedSnapshot);
                setTasks((prev) => {
                  if (prev.some((t) => t.id === restored.id)) return prev;
                  return [restored, ...prev];
                });
                dismissToast();
                showToast({
                  message: `Đã khôi phục "${restored.title}"`,
                });
              } catch (restoreErr) {
                setDbError(
                  restoreErr instanceof Error
                    ? restoreErr.message
                    : 'Không thể hoàn tác xóa công việc.'
                );
              }
            })();
          },
        },
        9000
      );
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể xóa công việc.'
      );
    }
  };

  const handleConfirmClearAll = async () => {
    setConfirmClearAllOpen(false);
    try {
      await taskService.clearAllTasks();
      setTasks([]);
      setDbError(null);
      showToast({ message: 'Đã xóa toàn bộ công việc khỏi IndexedDB.' });
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể xóa toàn bộ dữ liệu.'
      );
    }
  };

  const handleCreateCategory = async (name: string, color: string) => {
    const created = await categoryService.createCategory(name, color);
    setCategories((prev) => [...prev, created]);
  };

  const handleUpdateCategory = async (
    id: string,
    patch: { name?: string; color?: string }
  ) => {
    const updated = await categoryService.updateCategory(id, patch);
    setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
  };

  const handleDeleteCategory = async (id: string) => {
    await categoryService.deleteCategory(id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
  };

  // Goal handlers
  const handleCreateGoal = async (input: CreateGoalInput): Promise<Goal> => {
    const created = await goalService.createGoal(input);
    setGoals((prev) => [created, ...prev]);
    setDbError(null);
    return created;
  };

  const handleUpdateGoal = async (
    id: string,
    patch: UpdateGoalInput
  ): Promise<Goal> => {
    const updated = await goalService.updateGoal(id, patch);
    setGoals((prev) => prev.map((g) => (g.id === id ? updated : g)));
    setDbError(null);
    return updated;
  };

  const handleCreateTaskForGoal = async (
    input: CreateTaskInput
  ): Promise<Task> => {
    const created = await taskService.createTask(input);
    setTasks((prev) => [created, ...prev]);
    setDbError(null);
    return created;
  };

  const handleConfirmDeleteGoal = async () => {
    if (!goalPendingDelete) return;
    const target = goalPendingDelete;
    setGoalPendingDelete(null);
    try {
      await goalService.deleteGoal(target.id);
      setGoals((prev) => prev.filter((g) => g.id !== target.id));
      showToast({ message: `Đã xóa mục tiêu "${target.title}".` });
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể xóa mục tiêu.'
      );
    }
  };

  // Habit handlers
  const handleCreateHabit = async (input: CreateHabitInput): Promise<Habit> => {
    const created = await habitService.createHabit(input);
    setHabits((prev) => [...prev, created]);
    setDbError(null);
    return created;
  };

  const handleUpdateHabit = async (
    id: string,
    patch: UpdateHabitInput
  ): Promise<Habit> => {
    const updated = await habitService.updateHabit(id, patch);
    setHabits((prev) => prev.map((h) => (h.id === id ? updated : h)));
    setDbError(null);
    return updated;
  };

  const handleSetHabitLogCount = async (
    habit: Habit,
    dateISO: string,
    nextCount: number
  ): Promise<Habit> => {
    const updated = await habitService.setHabitLogCount(habit, dateISO, nextCount);
    setHabits((prev) => prev.map((h) => (h.id === habit.id ? updated : h)));
    setDbError(null);
    return updated;
  };

  const handleToggleHabitRestDate = async (
    habit: Habit,
    dateISO: string
  ): Promise<Habit> => {
    const updated = await habitService.toggleHabitRestDate(habit, dateISO);
    setHabits((prev) => prev.map((h) => (h.id === habit.id ? updated : h)));
    setDbError(null);
    return updated;
  };

  const handleConfirmDeleteHabit = async () => {
    if (!habitPendingDelete) return;
    const target = habitPendingDelete;
    setHabitPendingDelete(null);
    try {
      await habitService.deleteHabit(target.id);
      setHabits((prev) => prev.filter((h) => h.id !== target.id));
      showToast({ message: `Đã xóa thói quen "${target.name}".` });
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể xóa thói quen.'
      );
    }
  };

  // Note handlers
  const handleCreateNote = useCallback(
    async (input?: CreateNoteInput): Promise<Note> => {
      const created = await noteService.createNote(input);
      setNotes((prev) => [created, ...prev]);
      setDbError(null);
      return created;
    },
    []
  );

  const handleUpdateNote = useCallback(
    async (id: string, patch: UpdateNoteInput): Promise<Note> => {
      const updated = await noteService.updateNote(id, patch);
      setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
      setDbError(null);
      return updated;
    },
    []
  );

  const handleConfirmDeleteNote = async () => {
    if (!notePendingDelete) return;
    const target = notePendingDelete;
    setNotePendingDelete(null);
    try {
      await noteService.deleteNote(target.id);
      setNotes((prev) => prev.filter((n) => n.id !== target.id));
      showToast({
        message: `Đã xóa ghi chú "${target.title.trim() || 'Không có tiêu đề'}".`,
      });
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : 'Không thể xóa ghi chú.'
      );
    }
  };

  // Dashboard layout & Planning Assistant rules
  const allSuggestions = useMemo(
    () =>
      generatePlanningSuggestions({
        tasks,
        goals,
        habits,
        focusSessions: focusTimers.focusSessions,
        taskTimeLogs: focusTimers.taskTimeLogs,
      }),
    [
      tasks,
      goals,
      habits,
      focusTimers.focusSessions,
      focusTimers.taskTimeLogs,
    ]
  );

  const activeSuggestions = useMemo(
    () =>
      allSuggestions.filter((s) => !dismissedSuggestionIds.includes(s.id)),
    [allSuggestions, dismissedSuggestionIds]
  );

  const dismissedInScopeCount = useMemo(
    () =>
      allSuggestions.filter((s) => dismissedSuggestionIds.includes(s.id)).length,
    [allSuggestions, dismissedSuggestionIds]
  );

  const handleUpdateWidgetLayout = useCallback(
    (nextLayout: DashboardWidgetConfig[]) => {
      const normalized = nextLayout.map((w, idx) => ({ ...w, order: idx }));
      setWidgetLayout(normalized);
      void settingsService.setDashboardLayout(normalized).catch(() => {
        // Ignore silent save error
      });
    },
    []
  );

  const handleDismissSuggestion = useCallback((suggestionId: string) => {
    setDismissedSuggestionIds((prev) => {
      if (prev.includes(suggestionId)) return prev;
      const next = [...prev, suggestionId];
      void settingsService.setDismissedSuggestions(next).catch(() => {});
      return next;
    });
  }, []);

  const handleRestoreDismissedSuggestions = useCallback(() => {
    setDismissedSuggestionIds([]);
    void settingsService.setDismissedSuggestions([]).catch(() => {});
    showToast({ message: 'Đã khôi phục toàn bộ gợi ý đã bỏ qua.' });
  }, [showToast]);

  const handleApplySuggestion = useCallback(
    async (suggestion: PlanningSuggestion) => {
      const todayISO = getTodayISO();
      const { payload } = suggestion;
      try {
        switch (payload.kind) {
          case 'reschedule_tasks_date': {
            const updatedMap = new Map<string, Task>();
            for (const taskId of payload.taskIds) {
              const target = tasks.find((t) => t.id === taskId);
              if (!target) continue;
              const patch: UpdateTaskInput = {
                dueDate: payload.targetDateISO,
              };
              if (
                target.status === 'overdue' &&
                payload.targetDateISO >= todayISO
              ) {
                patch.status = 'todo';
              }
              const updated = await taskService.updateTask(taskId, patch);
              updatedMap.set(taskId, updated);
            }
            if (updatedMap.size > 0) {
              setTasks((prev) =>
                prev.map((t) => updatedMap.get(t.id) ?? t)
              );
              showToast({
                message: `Đã áp dụng: chuyển ${updatedMap.size} công việc sang ${formatShortDateVN(
                  payload.targetDateISO
                )}.`,
              });
            }
            break;
          }

          case 'resolve_conflict_shift': {
            const updated = await taskService.updateTask(payload.taskId, {
              dueDate: payload.targetDateISO,
              startTime: payload.newStartTime,
              endTime: payload.newEndTime,
            });
            setTasks((prev) =>
              prev.map((t) => (t.id === payload.taskId ? updated : t))
            );
            showToast({
              message: `Đã chuyển "${updated.title}" sang ${payload.newStartTime} – ${payload.newEndTime}.`,
            });
            break;
          }

          case 'prioritize_and_focus_today': {
            const patch: UpdateTaskInput = {
              dueDate: payload.targetDateISO,
            };
            if (payload.priority) patch.priority = payload.priority;
            if (payload.setInProgress) patch.status = 'in_progress';
            const updated = await taskService.updateTask(payload.taskId, patch);
            setTasks((prev) =>
              prev.map((t) => (t.id === payload.taskId ? updated : t))
            );
            showToast({
              message: `Đã ưu tiên và đưa "${updated.title}" vào kế hoạch hôm nay.`,
            });
            break;
          }

          case 'set_task_in_progress': {
            const updated = await taskService.updateTask(payload.taskId, {
              status: 'in_progress',
            });
            setTasks((prev) =>
              prev.map((t) => (t.id === payload.taskId ? updated : t))
            );
            showToast({
              message: `Đã chuyển "${updated.title}" sang trạng thái Đang làm.`,
            });
            break;
          }

          case 'complete_habit_today': {
            const habit = habits.find((h) => h.id === payload.habitId);
            if (habit) {
              const updated = await habitService.setHabitLogCount(
                habit,
                payload.dateISO,
                payload.nextCount
              );
              setHabits((prev) =>
                prev.map((h) => (h.id === habit.id ? updated : h))
              );
              showToast({
                message: `Đã hoàn thành thói quen "${habit.name}" hôm nay.`,
              });
            }
            break;
          }

          case 'set_habit_reminder': {
            const updated = await habitService.updateHabit(payload.habitId, {
              reminderTime: payload.reminderTime,
            });
            setHabits((prev) =>
              prev.map((h) => (h.id === payload.habitId ? updated : h))
            );
            showToast({
              message: `Đã bật nhắc nhở ${payload.reminderTime} cho "${updated.name}".`,
            });
            break;
          }

          case 'start_break_mode': {
            await focusTimers.switchToBreakPhase(payload.breakType);
            setActiveSection('focus');
            break;
          }

          case 'navigate': {
            setActiveSection(payload.section);
            break;
          }
        }
      } catch (err) {
        setDbError(
          err instanceof Error
            ? err.message
            : 'Không thể áp dụng đề xuất lập kế hoạch.'
        );
      }
    },
    [tasks, habits, focusTimers, showToast]
  );

  const activeTaskCount = tasks.filter((t) => t.status !== 'completed').length;
  const currentNavLabel =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label ?? 'Tổng quan';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:flex">
      {/* Left Navigation Sidebar */}
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        activeTaskCount={activeTaskCount}
        isOnline={isOnline}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader
          currentLabel={currentNavLabel}
          theme={theme}
          isOnline={isOnline}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onToggleTheme={handleToggleTheme}
          onOpenQuickAdd={() => handleOpenQuickAdd()}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:py-8">
          <AppUpdateBanner
            needRefresh={appUpdate.needRefresh}
            onApplyUpdate={() => void appUpdate.applyUpdate()}
            onDismiss={appUpdate.dismissUpdateBanner}
          />
          <OfflineNoticeBanner isOnline={isOnline} />
          {dbError && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{dbError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadInitialData();
                  void focusTimers.reloadFocusData();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Thử lại
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardPage
              tasks={tasks}
              categories={categories}
              goals={goals}
              habits={habits}
              focusSessions={focusTimers.focusSessions}
              taskTimeLogs={focusTimers.taskTimeLogs}
              widgetLayout={widgetLayout}
              suggestions={activeSuggestions}
              dismissedSuggestionsCount={dismissedInScopeCount}
              isLoading={isLoadingTasks}
              onOpenQuickAdd={handleOpenQuickAdd}
              onToggleComplete={handleToggleComplete}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onDeleteTask={(task) => setTaskPendingDelete(task)}
              onSetHabitLogCount={handleSetHabitLogCount}
              onUpdateWidgetLayout={handleUpdateWidgetLayout}
              onApplySuggestion={handleApplySuggestion}
              onDismissSuggestion={handleDismissSuggestion}
              onRestoreDismissedSuggestions={handleRestoreDismissedSuggestions}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'calendar' && (
            <CalendarPage
              tasks={tasks}
              categories={categories}
              isLoading={isLoadingTasks}
              onOpenQuickAdd={handleOpenQuickAdd}
              onToggleComplete={handleToggleComplete}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onDeleteTask={(task) => setTaskPendingDelete(task)}
              onRescheduleTask={(task, newDueDate, newStartTime, newEndTime) =>
                void handleRescheduleTask(
                  task,
                  newDueDate,
                  newStartTime,
                  newEndTime
                )
              }
            />
          )}

          {activeSection === 'tasks' && (
            <TasksPage
              tasks={tasks}
              categories={categories}
              isLoading={isLoadingTasks}
              onOpenNewTaskModal={() => {
                setEditingTask(null);
                setTaskModalOpen(true);
              }}
              onOpenCategoryManager={() => setCategoryManagerOpen(true)}
              onToggleComplete={handleToggleComplete}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onDeleteTask={(task) => setTaskPendingDelete(task)}
            />
          )}

          {activeSection === 'goals' && (
            <GoalsPage
              goals={goals}
              tasks={tasks}
              isLoading={isLoadingTasks}
              onCreateGoal={handleCreateGoal}
              onUpdateGoal={handleUpdateGoal}
              onDeleteGoal={(goal) => setGoalPendingDelete(goal)}
              onCreateTaskForGoal={handleCreateTaskForGoal}
              onToggleTaskComplete={handleToggleComplete}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
            />
          )}

          {activeSection === 'habits' && (
            <HabitsPage
              habits={habits}
              isLoading={isLoadingTasks}
              onCreateHabit={handleCreateHabit}
              onUpdateHabit={handleUpdateHabit}
              onSetHabitLogCount={handleSetHabitLogCount}
              onToggleHabitRestDate={handleToggleHabitRestDate}
              onDeleteHabit={(habit) => setHabitPendingDelete(habit)}
            />
          )}

          {activeSection === 'focus' && (
            <FocusPage
              tasks={tasks}
              nowMs={focusTimers.nowMs}
              isLoaded={focusTimers.isLoaded}
              pomodoroSettings={focusTimers.pomodoroSettings}
              pomodoroRuntime={focusTimers.pomodoroRuntime}
              stopwatchRuntime={focusTimers.stopwatchRuntime}
              focusSessions={focusTimers.focusSessions}
              taskTimeLogs={focusTimers.taskTimeLogs}
              onStartPomodoro={focusTimers.startPomodoro}
              onPausePomodoro={focusTimers.pausePomodoro}
              onResumePomodoro={focusTimers.resumePomodoro}
              onFinishPomodoro={focusTimers.finishPomodoroEarly}
              onSkipPomodoro={focusTimers.skipPomodoro}
              onSwitchToBreak={focusTimers.switchToBreakPhase}
              onSelectPhase={focusTimers.selectPomodoroPhase}
              onSelectPomodoroTask={focusTimers.setPomodoroTask}
              onUpdatePomodoroDurations={focusTimers.updatePomodoroDurations}
              onStartStopwatch={focusTimers.startStopwatch}
              onPauseStopwatch={focusTimers.pauseStopwatch}
              onResumeStopwatch={focusTimers.resumeStopwatch}
              onFinishStopwatch={focusTimers.finishStopwatch}
            />
          )}

          {activeSection === 'notes' && (
            <NotesPage
              notes={notes}
              tasks={tasks}
              goals={goals}
              habits={habits}
              isLoading={isLoadingTasks}
              onCreateNote={handleCreateNote}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={(note) => setNotePendingDelete(note)}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsPage
              themePreference={themePreference}
              onChangeThemePreference={(pref) =>
                void handleChangeThemePreference(pref)
              }
              reminderPreferences={reminderPreferences}
              onChangeReminderPreferences={handleChangeReminderPreferences}
              pomodoroSettings={focusTimers.pomodoroSettings}
              onUpdatePomodoroDurations={focusTimers.updatePomodoroDurations}
              isOnline={isOnline}
              needAppRefresh={appUpdate.needRefresh}
              isCheckingUpdate={appUpdate.isChecking}
              updateCheckFeedback={appUpdate.checkFeedback}
              onCheckForUpdate={appUpdate.checkForUpdate}
              onApplyAppUpdate={appUpdate.applyUpdate}
              tasks={tasks}
              categories={categories}
              goals={goals}
              habits={habits}
              notes={notes}
              focusSessions={focusTimers.focusSessions}
              taskTimeLogs={focusTimers.taskTimeLogs}
              onOpenCategoryManager={() => setCategoryManagerOpen(true)}
              onRequestClearAll={() => setConfirmClearAllOpen(true)}
              onDataMutated={async () => {
                await Promise.all([
                  loadInitialData(),
                  focusTimers.reloadFocusData(),
                ]);
              }}
              onNotify={(msg) => showToast({ message: msg })}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsPage
              tasks={tasks}
              categories={categories}
              goals={goals}
              habits={habits}
              focusSessions={focusTimers.focusSessions}
              taskTimeLogs={focusTimers.taskTimeLogs}
              isLoading={isLoadingTasks}
              onOpenQuickAdd={() => handleOpenQuickAdd()}
              onNavigate={setActiveSection}
            />
          )}
        </main>
      </div>

      {/* Undo / Notification Toast */}
      <ToastBar toast={toast} onDismiss={dismissToast} />

      {/* Floating Quick Add Button (Accessible from all main pages) */}
      <button
        type="button"
        onClick={() => handleOpenQuickAdd()}
        title="Thêm nhanh công việc (Alt + N)"
        aria-label="Thêm nhanh công việc"
        className="fixed bottom-5 right-5 z-30 inline-flex h-12 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-transform duration-150 hover:scale-[1.02] hover:bg-blue-700 active:scale-[0.98] focus:outline-none focus:ring-4 focus:ring-blue-600/30 dark:bg-blue-500 dark:shadow-blue-950/50 dark:hover:bg-blue-600 sm:bottom-6 sm:right-6"
      >
        <Plus className="h-5 w-5 stroke-[2.25]" />
        <span className="whitespace-nowrap">Thêm nhanh</span>
      </button>

      {/* Quick Add Modal */}
      <QuickAddModal
        isOpen={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onCreateTask={handleCreateTask}
        categories={categories}
        defaultDate={quickAddDefaultDate}
        defaultStartTime={quickAddDefaultStartTime}
        allTasks={tasks}
      />

      {/* Full Task Create / Edit Modal */}
      <TaskFormModal
        isOpen={taskModalOpen}
        task={editingTask}
        categories={categories}
        allTasks={tasks}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onCreate={handleCreateTask}
        onUpdate={handleUpdateTask}
        onRequestDelete={(task) => setTaskPendingDelete(task)}
      />

      {/* Category Manager Modal */}
      <CategoryManagerModal
        isOpen={categoryManagerOpen}
        categories={categories}
        onClose={() => setCategoryManagerOpen(false)}
        onCreateCategory={handleCreateCategory}
        onUpdateCategory={handleUpdateCategory}
        onDeleteCategory={handleDeleteCategory}
      />

      {/* Delete Task Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(taskPendingDelete)}
        title="Xóa công việc"
        message={
          taskPendingDelete
            ? `Bạn có chắc muốn xóa "${taskPendingDelete.title}"? Bạn vẫn có thể hoàn tác ngay sau khi xóa.`
            : ''
        }
        confirmLabel="Xóa công việc"
        cancelLabel="Hủy"
        onConfirm={() => void handleConfirmDeleteTask()}
        onCancel={() => setTaskPendingDelete(null)}
      />

      {/* Clear All Local Tasks Confirmation */}
      <ConfirmDialog
        isOpen={confirmClearAllOpen}
        title="Xóa toàn bộ công việc?"
        message="Tất cả công việc đang lưu trong IndexedDB sẽ bị xóa vĩnh viễn khỏi trình duyệt này."
        confirmLabel="Xóa tất cả"
        cancelLabel="Hủy"
        onConfirm={() => void handleConfirmClearAll()}
        onCancel={() => setConfirmClearAllOpen(false)}
      />

      {/* Delete Goal Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(goalPendingDelete)}
        title="Xóa mục tiêu"
        message={
          goalPendingDelete
            ? `Bạn có chắc muốn xóa mục tiêu "${goalPendingDelete.title}"? Các công việc liên quan vẫn được giữ lại.`
            : ''
        }
        confirmLabel="Xóa mục tiêu"
        cancelLabel="Hủy"
        onConfirm={() => void handleConfirmDeleteGoal()}
        onCancel={() => setGoalPendingDelete(null)}
      />

      {/* Delete Habit Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(habitPendingDelete)}
        title="Xóa thói quen"
        message={
          habitPendingDelete
            ? `Bạn có chắc muốn xóa thói quen "${habitPendingDelete.name}" cùng lịch sử theo dõi?`
            : ''
        }
        confirmLabel="Xóa thói quen"
        cancelLabel="Hủy"
        onConfirm={() => void handleConfirmDeleteHabit()}
        onCancel={() => setHabitPendingDelete(null)}
      />

      {/* Delete Note Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(notePendingDelete)}
        title="Xóa ghi chú"
        message={
          notePendingDelete
            ? `Bạn có chắc muốn xóa ghi chú "${
                notePendingDelete.title.trim() || 'Không có tiêu đề'
              }"?`
            : ''
        }
        confirmLabel="Xóa ghi chú"
        cancelLabel="Hủy"
        onConfirm={() => void handleConfirmDeleteNote()}
        onCancel={() => setNotePendingDelete(null)}
      />
    </div>
  );
}
