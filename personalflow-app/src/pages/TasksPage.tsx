import { FolderCog, ListTodo, Plus, RotateCcw, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { TaskRow } from '../components/TaskRow';
import {
  Category,
  PRIORITY_LABELS,
  PRIORITY_OPTIONS,
  PRIORITY_WEIGHT,
  STATUS_LABELS,
  STATUS_OPTIONS,
  STATUS_WEIGHT,
  Task,
  TaskPriority,
  TaskStatus,
} from '../types/task';
import {
  getEndOfWeekISO,
  getTodayISO,
  getTomorrowISO,
  isTaskOverdue,
  resolveCategoryDisplay,
} from '../utils/dateTime';

interface TasksPageProps {
  tasks: Task[];
  categories: Category[];
  isLoading: boolean;
  onOpenNewTaskModal: () => void;
  onOpenCategoryManager: () => void;
  onToggleComplete: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

type TaskViewTab =
  | 'all'
  | 'today'
  | 'tomorrow'
  | 'upcoming'
  | 'overdue'
  | 'completed'
  | 'unscheduled';

type DateFilter =
  | 'all'
  | 'today'
  | 'tomorrow'
  | 'this_week'
  | 'has_date'
  | 'no_date'
  | 'custom';

type DeadlineFilter =
  | 'all'
  | 'has_deadline'
  | 'overdue_deadline'
  | 'due_today'
  | 'no_deadline';

type SortOption =
  | 'smart'
  | 'dueDate'
  | 'deadline'
  | 'category'
  | 'priority'
  | 'status'
  | 'newest';

export const TasksPage: React.FC<TasksPageProps> = ({
  tasks,
  categories,
  isLoading,
  onOpenNewTaskModal,
  onOpenCategoryManager,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
}) => {
  const [viewTab, setViewTab] = useState<TaskViewTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customDate, setCustomDate] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [sortBy, setSortBy] = useState<SortOption>('smart');

  const todayISO = getTodayISO();
  const tomorrowISO = getTomorrowISO();
  const endOfWeekISO = getEndOfWeekISO();

  const viewCounts = useMemo(() => {
    let today = 0;
    let tomorrow = 0;
    let upcoming = 0;
    let overdue = 0;
    let completed = 0;
    let unscheduled = 0;

    for (const t of tasks) {
      if (t.dueDate === todayISO) today += 1;
      if (t.dueDate === tomorrowISO) tomorrow += 1;
      if (t.dueDate && t.dueDate > todayISO && t.status !== 'completed') {
        upcoming += 1;
      }
      if (isTaskOverdue(t, todayISO)) overdue += 1;
      if (t.status === 'completed') completed += 1;
      if (!t.dueDate && !t.deadline) unscheduled += 1;
    }

    return {
      all: tasks.length,
      today,
      tomorrow,
      upcoming,
      overdue,
      completed,
      unscheduled,
    };
  }, [tasks, todayISO, tomorrowISO]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = tasks.filter((task) => {
      // View Tab
      switch (viewTab) {
        case 'today':
          if (task.dueDate !== todayISO) return false;
          break;
        case 'tomorrow':
          if (task.dueDate !== tomorrowISO) return false;
          break;
        case 'upcoming':
          if (!task.dueDate || task.dueDate <= todayISO || task.status === 'completed') {
            return false;
          }
          break;
        case 'overdue':
          if (!isTaskOverdue(task, todayISO)) return false;
          break;
        case 'completed':
          if (task.status !== 'completed') return false;
          break;
        case 'unscheduled':
          if (task.dueDate || task.deadline) return false;
          break;
        case 'all':
        default:
          break;
      }

      // Date Filter
      if (dateFilter === 'today' && task.dueDate !== todayISO) return false;
      if (dateFilter === 'tomorrow' && task.dueDate !== tomorrowISO) return false;
      if (
        dateFilter === 'this_week' &&
        (!task.dueDate || task.dueDate < todayISO || task.dueDate > endOfWeekISO)
      ) {
        return false;
      }
      if (dateFilter === 'has_date' && !task.dueDate) return false;
      if (dateFilter === 'no_date' && Boolean(task.dueDate)) return false;
      if (dateFilter === 'custom' && customDate && task.dueDate !== customDate) {
        return false;
      }

      // Deadline Filter
      if (deadlineFilter === 'has_deadline' && !task.deadline) return false;
      if (
        deadlineFilter === 'overdue_deadline' &&
        (!task.deadline || task.deadline >= todayISO || task.status === 'completed')
      ) {
        return false;
      }
      if (deadlineFilter === 'due_today' && task.deadline !== todayISO) return false;
      if (deadlineFilter === 'no_deadline' && Boolean(task.deadline)) return false;

      // Category Filter
      if (categoryFilter === 'uncategorized') {
        const exists = categories.some((c) => c.id === task.category);
        if (task.category && exists) return false;
      } else if (categoryFilter !== 'all' && task.category !== categoryFilter) {
        return false;
      }

      // Priority Filter
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
        return false;
      }

      // Status Filter
      if (statusFilter === 'overdue') {
        if (!isTaskOverdue(task, todayISO)) return false;
      } else if (statusFilter !== 'all' && task.status !== statusFilter) {
        return false;
      }

      // Text Search
      if (q) {
        const catName = resolveCategoryDisplay(task.category, categories).name;
        const haystack = [
          task.title,
          task.description,
          task.notes,
          catName,
          ...task.checklist.map((i) => i.text),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'newest') {
        return b.createdAt.localeCompare(a.createdAt);
      }

      if (sortBy === 'priority') {
        const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        if (pDiff !== 0) return pDiff;
        return b.createdAt.localeCompare(a.createdAt);
      }

      if (sortBy === 'status') {
        const aWeight = isTaskOverdue(a, todayISO)
          ? STATUS_WEIGHT.overdue
          : STATUS_WEIGHT[a.status];
        const bWeight = isTaskOverdue(b, todayISO)
          ? STATUS_WEIGHT.overdue
          : STATUS_WEIGHT[b.status];
        if (bWeight !== aWeight) return bWeight - aWeight;
        return b.createdAt.localeCompare(a.createdAt);
      }

      if (sortBy === 'category') {
        const nameA = resolveCategoryDisplay(a.category, categories).name;
        const nameB = resolveCategoryDisplay(b.category, categories).name;
        const cCmp = nameA.localeCompare(nameB, 'vi');
        if (cCmp !== 0) return cCmp;
      }

      if (sortBy === 'deadline') {
        if (a.deadline && b.deadline) {
          const dlCmp = a.deadline.localeCompare(b.deadline);
          if (dlCmp !== 0) return dlCmp;
        } else if (a.deadline) {
          return -1;
        } else if (b.deadline) {
          return 1;
        }
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      }

      if (sortBy === 'dueDate') {
        if (a.dueDate && b.dueDate) {
          const dCmp = a.dueDate.localeCompare(b.dueDate);
          if (dCmp !== 0) return dCmp;
        } else if (a.dueDate) {
          return -1;
        } else if (b.dueDate) {
          return 1;
        }
        return a.startTime.localeCompare(b.startTime);
      }

      // smart sort: active before completed, earlier dueDate, startTime, priority
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;

      if (a.dueDate && b.dueDate) {
        const dCmp = a.dueDate.localeCompare(b.dueDate);
        if (dCmp !== 0) return dCmp;
      } else if (a.dueDate) {
        return -1;
      } else if (b.dueDate) {
        return 1;
      }

      if (a.startTime && b.startTime) {
        const tCmp = a.startTime.localeCompare(b.startTime);
        if (tCmp !== 0) return tCmp;
      } else if (a.startTime) {
        return -1;
      } else if (b.startTime) {
        return 1;
      }

      const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      if (pDiff !== 0) return pDiff;

      return b.createdAt.localeCompare(a.createdAt);
    });

    return list;
  }, [
    tasks,
    categories,
    viewTab,
    searchQuery,
    dateFilter,
    customDate,
    deadlineFilter,
    categoryFilter,
    priorityFilter,
    statusFilter,
    sortBy,
    todayISO,
    tomorrowISO,
    endOfWeekISO,
  ]);

  const hasActiveFilters =
    viewTab !== 'all' ||
    searchQuery.trim() !== '' ||
    dateFilter !== 'all' ||
    deadlineFilter !== 'all' ||
    categoryFilter !== 'all' ||
    priorityFilter !== 'all' ||
    statusFilter !== 'all';

  const resetFilters = () => {
    setViewTab('all');
    setSearchQuery('');
    setDateFilter('all');
    setCustomDate('');
    setDeadlineFilter('all');
    setCategoryFilter('all');
    setPriorityFilter('all');
    setStatusFilter('all');
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-28 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-80 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Quản lý công việc
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Tổng cộng{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {tasks.length}
            </span>{' '}
            công việc · Hiển thị{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {filteredTasks.length}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCategoryManager}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderCog className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            <span className="whitespace-nowrap">Danh mục</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTaskModal}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            <span className="whitespace-nowrap">Tạo công việc</span>
          </button>
        </div>
      </div>

      {/* 7 Smart View Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            { key: 'all', label: 'Tất cả', count: viewCounts.all },
            { key: 'today', label: 'Hôm nay', count: viewCounts.today },
            { key: 'tomorrow', label: 'Ngày mai', count: viewCounts.tomorrow },
            { key: 'upcoming', label: 'Sắp tới', count: viewCounts.upcoming },
            { key: 'overdue', label: 'Quá hạn', count: viewCounts.overdue },
            { key: 'completed', label: 'Hoàn thành', count: viewCounts.completed },
            { key: 'unscheduled', label: 'Chưa có lịch', count: viewCounts.unscheduled },
          ] as const
        ).map((tab) => {
          const active = viewTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setViewTab(tab.key)}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-blue-600 text-white shadow-sm dark:bg-blue-500'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}{' '}
              <span
                className={`ml-0.5 font-mono tabular-nums ${
                  active ? 'opacity-90' : 'opacity-65'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search, Filters & Sort Bar */}
      <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên, mô tả, ghi chú, danh mục hoặc checklist..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 lg:self-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại bộ lọc
            </button>
          )}
        </div>

        {/* Multi-criteria Filter & Sort Row */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <select
            aria-label="Lọc theo ngày thực hiện"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as DateFilter)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Ngày: Tất cả</option>
            <option value="today">Ngày: Hôm nay</option>
            <option value="tomorrow">Ngày: Ngày mai</option>
            <option value="this_week">Ngày: Trong tuần này</option>
            <option value="has_date">Đã có ngày thực hiện</option>
            <option value="no_date">Chưa có ngày thực hiện</option>
            <option value="custom">Chọn ngày cụ thể...</option>
          </select>

          <select
            aria-label="Lọc theo deadline"
            value={deadlineFilter}
            onChange={(e) => setDeadlineFilter(e.target.value as DeadlineFilter)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Deadline: Tất cả</option>
            <option value="has_deadline">Có deadline</option>
            <option value="due_today">Hết hạn hôm nay</option>
            <option value="overdue_deadline">Quá deadline</option>
            <option value="no_deadline">Không có deadline</option>
          </select>

          <select
            aria-label="Lọc theo danh mục"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Danh mục: Tất cả</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="uncategorized">Không danh mục</option>
          </select>

          <select
            aria-label="Lọc theo mức ưu tiên"
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as 'all' | TaskPriority)
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Ưu tiên: Tất cả</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p} value={p}>
                Ưu tiên: {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | TaskStatus)
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Trạng thái: Tất cả</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            aria-label="Sắp xếp công việc"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="smart">Sắp xếp: Thông minh</option>
            <option value="dueDate">Theo ngày thực hiện</option>
            <option value="deadline">Theo deadline</option>
            <option value="category">Theo danh mục</option>
            <option value="priority">Theo mức ưu tiên</option>
            <option value="status">Theo trạng thái</option>
            <option value="newest">Mới tạo nhất</option>
          </select>
        </div>

        {dateFilter === 'custom' && (
          <div className="flex items-center gap-2 pt-1">
            <label
              htmlFor="tasks-custom-date-filter"
              className="text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Ngày cần lọc:
            </label>
            <input
              id="tasks-custom-date-filter"
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      {/* Task List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <ListTodo className="h-10 w-10 text-slate-300 dark:text-slate-700" />
            <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              Chưa có công việc nào
            </h2>
            <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Mọi công việc bạn tạo sẽ được lưu an toàn ngay trên trình duyệt bằng IndexedDB.
            </p>
            <button
              type="button"
              onClick={onOpenNewTaskModal}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
            >
              <Plus className="h-4 w-4" />
              Tạo công việc đầu tiên
            </button>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Search className="h-8 w-8 text-slate-300 dark:text-slate-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Không tìm thấy công việc phù hợp
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Thử thay đổi thẻ xem, từ khóa tìm kiếm hoặc điều chỉnh bộ lọc hiện tại.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                categories={categories}
                onToggleComplete={onToggleComplete}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
                showStatusLabel
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
