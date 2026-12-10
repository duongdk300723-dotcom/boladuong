import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Flag,
  Link2,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  Unlink,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { GoalFormModal } from '../components/goals/GoalFormModal';
import {
  CreateGoalInput,
  GOAL_STATUS_LABELS,
  Goal,
  GoalStatus,
  UpdateGoalInput,
} from '../types/goal';
import {
  CreateTaskInput,
  PRIORITY_LABELS,
  Task,
} from '../types/task';
import {
  formatShortDateVN,
  generateUniqueId,
  getTodayISO,
} from '../utils/dateTime';
import { computeGoalMetrics, ComputedGoalMetrics } from '../utils/goals';

type GoalFilterTab = 'all' | GoalStatus;

interface GoalsPageProps {
  goals: Goal[];
  tasks: Task[];
  isLoading: boolean;
  onCreateGoal: (input: CreateGoalInput) => Promise<Goal>;
  onUpdateGoal: (id: string, patch: UpdateGoalInput) => Promise<Goal>;
  onDeleteGoal: (goal: Goal) => void;
  onCreateTaskForGoal: (input: CreateTaskInput) => Promise<Task>;
  onToggleTaskComplete: (task: Task) => void;
  onEditTask: (task: Task) => void;
}

const FILTER_TABS: { id: GoalFilterTab; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'in_progress', label: 'Đang thực hiện' },
  { id: 'due_soon', label: 'Sắp đến hạn' },
  { id: 'behind', label: 'Chậm tiến độ' },
  { id: 'completed', label: 'Đã hoàn thành' },
];

function getStatusTextClass(status: GoalStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'behind':
      return 'text-red-600 dark:text-red-400';
    case 'due_soon':
      return 'text-amber-600 dark:text-amber-400';
    case 'in_progress':
      return 'text-blue-600 dark:text-blue-400';
  }
}

export const GoalsPage: React.FC<GoalsPageProps> = ({
  goals,
  tasks,
  isLoading,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
  onCreateTaskForGoal,
  onToggleTaskComplete,
  onEditTask,
}) => {
  const todayISO = getTodayISO();

  const [filterTab, setFilterTab] = useState<GoalFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);

  // Inline controls inside selected Goal detail
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDueDate, setNewSubtaskDueDate] = useState('');
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [attachSearch, setAttachSearch] = useState('');
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState('');

  const goalsWithMetrics = useMemo(() => {
    return goals
      .map((goal) => ({
        goal,
        metrics: computeGoalMetrics(goal, tasks, todayISO),
      }))
      .sort((a, b) => {
        if (a.metrics.status === 'completed' && b.metrics.status !== 'completed')
          return 1;
        if (a.metrics.status !== 'completed' && b.metrics.status === 'completed')
          return -1;
        const dlA = a.goal.deadline || '9999-99-99';
        const dlB = b.goal.deadline || '9999-99-99';
        if (dlA !== dlB) return dlA.localeCompare(dlB);
        return b.goal.createdAt.localeCompare(a.goal.createdAt);
      });
  }, [goals, tasks, todayISO]);

  const counts = useMemo(() => {
    const map: Record<GoalFilterTab, number> = {
      all: goalsWithMetrics.length,
      in_progress: 0,
      due_soon: 0,
      behind: 0,
      completed: 0,
    };
    for (const item of goalsWithMetrics) {
      map[item.metrics.status]++;
    }
    return map;
  }, [goalsWithMetrics]);

  const filteredGoals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return goalsWithMetrics.filter(({ goal, metrics }) => {
      if (filterTab !== 'all' && metrics.status !== filterTab) return false;
      if (
        q &&
        !goal.title.toLowerCase().includes(q) &&
        !goal.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [goalsWithMetrics, filterTab, searchQuery]);

  const selectedItem = useMemo(() => {
    if (filteredGoals.length === 0) return null;
    const found = filteredGoals.find((x) => x.goal.id === selectedGoalId);
    return found ?? filteredGoals[0];
  }, [filteredGoals, selectedGoalId]);

  const unlinkedCandidateTasks = useMemo(() => {
    if (!selectedItem) return [];
    const linkedSet = new Set(
      selectedItem.metrics.linkedTasks.map((t) => t.id)
    );
    const q = attachSearch.trim().toLowerCase();
    return tasks
      .filter((t) => !linkedSet.has(t.id))
      .filter((t) => !q || t.title.toLowerCase().includes(q))
      .slice(0, 20);
  }, [selectedItem, tasks, attachSearch]);

  const handleAddSubtask = async (
    goal: Goal,
    metrics: ComputedGoalMetrics
  ) => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    const createdTask = await onCreateTaskForGoal({
      title: trimmed,
      dueDate: newSubtaskDueDate,
      deadline: goal.deadline || '',
      category: 'goal',
      priority: goal.priority,
      goalId: goal.id,
    });
    const nextIds = Array.from(
      new Set([...metrics.linkedTasks.map((t) => t.id), createdTask.id])
    );
    await onUpdateGoal(goal.id, { linkedTaskIds: nextIds });
    setNewSubtaskTitle('');
    setNewSubtaskDueDate('');
  };

  const handleAttachExistingTask = async (
    goal: Goal,
    taskId: string,
    metrics: ComputedGoalMetrics
  ) => {
    const nextIds = Array.from(
      new Set([...metrics.linkedTasks.map((t) => t.id), taskId])
    );
    await onUpdateGoal(goal.id, { linkedTaskIds: nextIds });
  };

  const handleDetachTask = async (
    goal: Goal,
    taskId: string,
    metrics: ComputedGoalMetrics
  ) => {
    const nextIds = metrics.linkedTasks
      .map((t) => t.id)
      .filter((id) => id !== taskId);
    await onUpdateGoal(goal.id, { linkedTaskIds: nextIds });
  };

  const handleAddMilestoneInline = async (goal: Goal) => {
    const trimmed = newMilestoneTitle.trim();
    if (!trimmed) return;
    await onUpdateGoal(goal.id, {
      milestones: [
        ...goal.milestones,
        {
          id: generateUniqueId(),
          title: trimmed,
          targetDate: newMilestoneDate,
          completed: false,
        },
      ],
    });
    setNewMilestoneTitle('');
    setNewMilestoneDate('');
  };

  const handleToggleMilestone = async (goal: Goal, milestoneId: string) => {
    await onUpdateGoal(goal.id, {
      milestones: goal.milestones.map((m) =>
        m.id === milestoneId ? { ...m, completed: !m.completed } : m
      ),
    });
  };

  const handleDeleteMilestone = async (goal: Goal, milestoneId: string) => {
    await onUpdateGoal(goal.id, {
      milestones: goal.milestones.filter((m) => m.id !== milestoneId),
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Mục tiêu
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Chia nhỏ mục tiêu lớn thành nhiệm vụ thực tế và theo dõi tiến độ theo thời gian.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingGoal(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          <span className="whitespace-nowrap">Tạo mục tiêu</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Đang thực hiện
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
            {counts.in_progress}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Sắp đến hạn
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {counts.due_soon}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Chậm tiến độ
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-red-600 dark:text-red-400">
            {counts.behind}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Đã hoàn thành
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {counts.completed}
          </p>
        </div>
      </div>

      {/* Visual Goal Progress Chart (Only shown when goals exist) */}
      {goalsWithMetrics.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Biểu đồ tiến độ thực tế
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Tính trực tiếp từ công việc đã hoàn thành
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {goalsWithMetrics.slice(0, 6).map(({ goal, metrics }) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => setSelectedGoalId(goal.id)}
                className="block w-full text-left group"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-slate-700 group-hover:text-blue-600 dark:text-slate-200 dark:group-hover:text-blue-400">
                    {goal.title}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {metrics.progressPercent}% ({metrics.completedTasks}/
                    {metrics.totalTasks} việc)
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${metrics.progressPercent}%`,
                      backgroundColor: goal.color || '#2563EB',
                    }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Lọc mục tiêu theo trạng thái"
          className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}{' '}
                <span className="font-mono tabular-nums opacity-75">
                  ({counts[tab.id]})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm mục tiêu..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Empty State or Master-Detail Split */}
      {filteredGoals.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Target className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            {goals.length === 0
              ? 'Bạn chưa có mục tiêu nào'
              : 'Không có mục tiêu phù hợp với bộ lọc'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Tạo mục tiêu mới để đặt deadline, chia nhỏ thành công việc cụ thể và theo dõi phần trăm tiến độ thực tế.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingGoal(null);
              setFormOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            Tạo mục tiêu đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Goal List Cards */}
          <div className="space-y-3 xl:col-span-6">
            {filteredGoals.map(({ goal, metrics }) => {
              const isSelected = selectedItem?.goal.id === goal.id;
              return (
                <div
                  key={goal.id}
                  onClick={() => setSelectedGoalId(goal.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedGoalId(goal.id);
                    }
                  }}
                  className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors dark:bg-slate-900 ${
                    isSelected
                      ? 'border-blue-500 ring-1 ring-blue-500/30 dark:border-blue-500'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: goal.color || '#2563EB' }}
                        />
                        <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                          {goal.title}
                        </h3>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${getStatusTextClass(
                            metrics.status
                          )}`}
                        >
                          {GOAL_STATUS_LABELS[metrics.status]}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {metrics.timeRemainingLabel}
                        </span>
                        <span>·</span>
                        <span>Ưu tiên {PRIORITY_LABELS[goal.priority]}</span>
                      </div>
                    </div>

                    <span className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {metrics.progressPercent}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div
                    className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                    role="progressbar"
                    aria-valuenow={metrics.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${metrics.progressPercent}%`,
                        backgroundColor: goal.color || '#2563EB',
                      }}
                    />
                  </div>

                  {/* Real Task & Milestone Counts */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      Đã xong{' '}
                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                        {metrics.completedTasks}
                      </strong>
                      /{metrics.totalTasks} nhiệm vụ · Còn lại{' '}
                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                        {metrics.remainingTasks}
                      </strong>
                    </span>
                    {metrics.totalMilestones > 0 && (
                      <span className="tabular-nums">
                        Cột mốc: {metrics.completedMilestones}/
                        {metrics.totalMilestones}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Focused Goal Detail Panel */}
          {selectedItem && (
            <section
              aria-label="Chi tiết mục tiêu"
              className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-6 xl:self-start"
            >
              {/* Header + Actions */}
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            selectedItem.goal.color || '#2563EB',
                        }}
                      />
                      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {selectedItem.goal.title}
                      </h2>
                    </div>
                    {selectedItem.goal.description && (
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                        {selectedItem.goal.description}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateGoal(selectedItem.goal.id, {
                          isCompleted: !selectedItem.goal.isCompleted,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selectedItem.metrics.status === 'completed'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {selectedItem.goal.isCompleted
                        ? 'Đã hoàn thành'
                        : 'Đánh dấu hoàn thành'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingGoal(selectedItem.goal);
                        setFormOpen(true);
                      }}
                      aria-label="Chỉnh sửa mục tiêu"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteGoal(selectedItem.goal)}
                      aria-label="Xóa mục tiêu"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Dates & Behind Reason */}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Bắt đầu: {formatShortDateVN(selectedItem.goal.startDate)}
                  </span>
                  <span>
                    Deadline:{' '}
                    {selectedItem.goal.deadline
                      ? formatShortDateVN(selectedItem.goal.deadline)
                      : 'Chưa đặt'}
                  </span>
                  <span
                    className={`font-semibold ${getStatusTextClass(
                      selectedItem.metrics.status
                    )}`}
                  >
                    {selectedItem.metrics.timeRemainingLabel}
                  </span>
                </div>

                {selectedItem.metrics.behindReason && (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{selectedItem.metrics.behindReason}</span>
                  </div>
                )}
              </div>

              {/* Tasks Inside Goal */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Nhiệm vụ thực hiện (
                      {selectedItem.metrics.completedTasks}/
                      {selectedItem.metrics.totalTasks})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tiến độ mục tiêu tự cập nhật khi hoàn thành từng công việc
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAttachPicker((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Gắn việc hiện có
                  </button>
                </div>

                {/* Attach Existing Task Picker */}
                {showAttachPicker && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={attachSearch}
                        onChange={(e) => setAttachSearch(e.target.value)}
                        placeholder="Tìm công việc hiện có để gắn vào mục tiêu..."
                        className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    {unlinkedCandidateTasks.length === 0 ? (
                      <p className="py-2 text-center text-xs text-slate-500">
                        Không còn công việc nào chưa gắn.
                      </p>
                    ) : (
                      <div className="max-h-36 space-y-1 overflow-y-auto">
                        {unlinkedCandidateTasks.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              void handleAttachExistingTask(
                                selectedItem.goal,
                                t.id,
                                selectedItem.metrics
                              )
                            }
                            className="flex w-full items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-blue-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-blue-950/40"
                          >
                            <span className="truncate">{t.title}</span>
                            <span className="shrink-0 font-medium text-blue-600 dark:text-blue-400">
                              + Gắn
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Linked Tasks List */}
                {selectedItem.metrics.linkedTasks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Chưa có nhiệm vụ nào. Hãy thêm nhiệm vụ nhỏ bên dưới hoặc gắn công việc hiện có.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedItem.metrics.linkedTasks.map((task) => {
                      const isDone = task.status === 'completed';
                      return (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/30"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onToggleTaskComplete(task)}
                              aria-label={
                                isDone
                                  ? 'Đánh dấu chưa hoàn thành'
                                  : 'Đánh dấu hoàn thành'
                              }
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                isDone
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                              }`}
                            >
                              {isDone && (
                                <Check className="h-3 w-3 stroke-[2.5]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onEditTask(task)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p
                                className={`truncate text-sm font-medium ${
                                  isDone
                                    ? 'text-slate-400 line-through dark:text-slate-500'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {task.title}
                              </p>
                              {task.dueDate && (
                                <p className="text-[11px] text-slate-500">
                                  Ngày thực hiện: {formatShortDateVN(task.dueDate)}
                                </p>
                              )}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              void handleDetachTask(
                                selectedItem.goal,
                                task.id,
                                selectedItem.metrics
                              )
                            }
                            title="Gỡ khỏi mục tiêu (không xóa công việc)"
                            aria-label="Gỡ khỏi mục tiêu"
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Quick Create Subtask Inline */}
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddSubtask(
                          selectedItem.goal,
                          selectedItem.metrics
                        );
                      }
                    }}
                    placeholder="Thêm nhiệm vụ nhỏ cho mục tiêu..."
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={newSubtaskDueDate}
                    onChange={(e) => setNewSubtaskDueDate(e.target.value)}
                    aria-label="Ngày thực hiện nhiệm vụ nhỏ"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleAddSubtask(
                        selectedItem.goal,
                        selectedItem.metrics
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm nhiệm vụ
                  </button>
                </div>
              </div>

              {/* Milestones Section */}
              <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Flag className="h-4 w-4 text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Cột mốc ({selectedItem.metrics.completedMilestones}/
                    {selectedItem.metrics.totalMilestones})
                  </h3>
                </div>

                {selectedItem.goal.milestones.length > 0 && (
                  <ul className="space-y-1.5">
                    {selectedItem.goal.milestones.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleMilestone(selectedItem.goal, m.id)
                          }
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              m.completed
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                            }`}
                          >
                            {m.completed && (
                              <Check className="h-3 w-3 stroke-[2.5]" />
                            )}
                          </span>
                          <span
                            className={`truncate font-medium ${
                              m.completed
                                ? 'text-slate-400 line-through'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {m.title}
                          </span>
                        </button>
                        {m.targetDate && (
                          <span className="shrink-0 font-mono text-[11px] text-slate-500">
                            {formatShortDateVN(m.targetDate)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteMilestone(selectedItem.goal, m.id)
                          }
                          aria-label="Xóa cột mốc"
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newMilestoneTitle}
                    onChange={(e) => setNewMilestoneTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddMilestoneInline(selectedItem.goal);
                      }
                    }}
                    placeholder="Thêm cột mốc mới..."
                    className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={newMilestoneDate}
                    onChange={(e) => setNewMilestoneDate(e.target.value)}
                    aria-label="Ngày mục tiêu cột mốc"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleAddMilestoneInline(selectedItem.goal)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm mốc
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Goal Create / Edit Modal */}
      <GoalFormModal
        isOpen={formOpen}
        goal={editingGoal}
        allTasks={tasks}
        onClose={() => {
          setFormOpen(false);
          setEditingGoal(null);
        }}
        onCreate={async (input) => {
          const created = await onCreateGoal(input);
          setSelectedGoalId(created.id);
        }}
        onUpdate={async (id, patch) => {
          await onUpdateGoal(id, patch);
        }}
      />
    </div>
  );
};
