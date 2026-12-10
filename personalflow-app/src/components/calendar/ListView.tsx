import {
  AlertTriangle,
  Calendar,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  Category,
  PRIORITY_LABELS,
  STATUS_LABELS,
  STATUS_OPTIONS,
  Task,
  TaskStatus,
} from '../../types/task';
import {
  addDaysToISO,
  formatDurationVN,
  getConflictTaskIdsForDate,
  getTaskDurationMinutes,
} from '../../utils/calendar';
import {
  formatShortDateVN,
  formatTimeRangeVN,
  formatVietnameseDateFull,
  parseLocalDateISO,
  resolveCategoryDisplay,
  toLocalDateISO,
} from '../../utils/dateTime';

type RangePreset = 'next7' | 'today' | 'next30' | 'thisMonth' | 'all' | 'custom';
type GroupMode = 'date' | 'category';

interface ListViewProps {
  todayISO: string;
  tasks: Task[];
  categories: Category[];
  onOpenQuickAdd: (date?: string, startTime?: string) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
}

export const ListView: React.FC<ListViewProps> = ({
  todayISO,
  tasks,
  categories,
  onOpenQuickAdd,
  onEditTask,
  onDeleteTask,
  onToggleComplete,
}) => {
  const [rangePreset, setRangePreset] = useState<RangePreset>('next30');
  const [customFrom, setCustomFrom] = useState(todayISO);
  const [customTo, setCustomTo] = useState(addDaysToISO(todayISO, 30));
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | TaskStatus>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>('date');

  const activeRange = useMemo(() => {
    const todayDate = parseLocalDateISO(todayISO) ?? new Date();
    switch (rangePreset) {
      case 'today':
        return { from: todayISO, to: todayISO };
      case 'next7':
        return { from: todayISO, to: addDaysToISO(todayISO, 6) };
      case 'next30':
        return { from: todayISO, to: addDaysToISO(todayISO, 29) };
      case 'thisMonth': {
        const first = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
        const last = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0);
        return { from: toLocalDateISO(first), to: toLocalDateISO(last) };
      }
      case 'custom':
        return { from: customFrom, to: customTo };
      case 'all':
        return { from: '', to: '' };
    }
  }, [rangePreset, todayISO, customFrom, customTo]);

  // Conflict lookup per date across all tasks so list items always reveal conflicts accurately
  const conflictsByDate = useMemo(() => {
    const byDate = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      const arr = byDate.get(t.dueDate) ?? [];
      arr.push(t);
      byDate.set(t.dueDate, arr);
    }
    const conflictSets = new Map<string, Set<string>>();
    for (const [dateISO, dayList] of byDate.entries()) {
      const c = getConflictTaskIdsForDate(dayList);
      if (c.size > 0) conflictSets.set(dateISO, c);
    }
    return conflictSets;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return tasks
      .map((t) => ({
        task: t,
        effectiveDate: t.dueDate || t.deadline || '',
      }))
      .filter(({ task, effectiveDate }) => {
        if (activeRange.from || activeRange.to) {
          if (!effectiveDate) return false;
          if (activeRange.from && effectiveDate < activeRange.from) return false;
          if (activeRange.to && effectiveDate > activeRange.to) return false;
        }

        if (categoryFilter !== 'all' && task.category !== categoryFilter) {
          return false;
        }

        if (statusFilter === 'active' && task.status === 'completed') return false;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'active' &&
          task.status !== statusFilter
        ) {
          return false;
        }

        if (q) {
          const matches =
            task.title.toLowerCase().includes(q) ||
            task.description.toLowerCase().includes(q) ||
            task.notes.toLowerCase().includes(q);
          if (!matches) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Chronological: dated tasks sorted ascending, undated last
        if (a.effectiveDate && !b.effectiveDate) return -1;
        if (!a.effectiveDate && b.effectiveDate) return 1;
        if (a.effectiveDate !== b.effectiveDate) {
          return a.effectiveDate.localeCompare(b.effectiveDate);
        }
        if (a.task.startTime && b.task.startTime) {
          return a.task.startTime.localeCompare(b.task.startTime);
        }
        if (a.task.startTime) return -1;
        if (b.task.startTime) return 1;
        return a.task.title.localeCompare(b.task.title);
      });
  }, [tasks, activeRange, categoryFilter, statusFilter, searchQuery]);

  const groupedEntries = useMemo(() => {
    if (groupMode === 'date') {
      const map = new Map<string, { label: string; items: Task[] }>();
      for (const { task, effectiveDate } of filteredTasks) {
        const key = effectiveDate || '__undated__';
        if (!map.has(key)) {
          const parsed = effectiveDate ? parseLocalDateISO(effectiveDate) : null;
          const label = parsed
            ? `${formatShortDateVN(effectiveDate)} — ${formatVietnameseDateFull(parsed)}`
            : 'Chưa xếp ngày cụ thể';
          map.set(key, { label, items: [] });
        }
        map.get(key)!.items.push(task);
      }
      return Array.from(map.entries()).map(([key, val]) => ({
        key,
        label: val.label,
        color: undefined as string | undefined,
        items: val.items,
      }));
    }

    // Group by category
    const map = new Map<string, { label: string; color: string; items: Task[] }>();
    for (const { task } of filteredTasks) {
      const cat = resolveCategoryDisplay(task.category, categories);
      const key = task.category || '__none__';
      if (!map.has(key)) {
        map.set(key, { label: cat.name, color: cat.color, items: [] });
      }
      map.get(key)!.items.push(task);
    }
    return Array.from(map.entries()).map(([key, val]) => ({
      key,
      label: val.label,
      color: val.color,
      items: val.items,
    }));
  }, [filteredTasks, groupMode, categories]);

  return (
    <div className="space-y-4">
      {/* Filter & Search Toolbar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        {/* Preset Date Ranges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'today', label: 'Hôm nay' },
                { id: 'next7', label: '7 ngày tới' },
                { id: 'next30', label: '30 ngày tới' },
                { id: 'thisMonth', label: 'Tháng này' },
                { id: 'all', label: 'Tất cả' },
                { id: 'custom', label: 'Khoảng ngày tùy chỉnh' },
              ] as { id: RangePreset; label: string }[]
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setRangePreset(preset.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  rangePreset === preset.id
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {filteredTasks.length} lịch trình phù hợp
          </span>
        </div>

        {/* Custom From / To Dates */}
        {rangePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Từ ngày:</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Đến ngày:</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        )}

        {/* Search + Category + Status + Group Mode */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên, mô tả hoặc ghi chú..."
              aria-label="Tìm kiếm lịch trình"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Lọc theo danh mục"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="all">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | TaskStatus)
            }
            aria-label="Lọc theo trạng thái"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang cần làm (chưa xong)</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={groupMode}
            onChange={(e) => setGroupMode(e.target.value as GroupMode)}
            aria-label="Phân nhóm danh sách"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="date">Phân nhóm: Theo ngày</option>
            <option value="category">Phân nhóm: Theo danh mục</option>
          </select>
        </div>
      </div>

      {/* Agenda Groups */}
      {groupedEntries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Calendar className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Không có lịch trình nào trong khoảng lọc này
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hãy thử mở rộng khoảng ngày hoặc thêm mới một công việc có lịch trình.
          </p>
          <button
            type="button"
            onClick={() => onOpenQuickAdd(todayISO)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            Thêm công việc mới
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedEntries.map((group) => (
            <section
              key={group.key}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  {group.color && (
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: group.color }}
                    />
                  )}
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {group.label}
                  </h3>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {group.items.length} mục
                </span>
              </header>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {group.items.map((task) => {
                  const cat = resolveCategoryDisplay(task.category, categories);
                  const dotColor = task.color || cat.color;
                  const isDone = task.status === 'completed';
                  const durationMin = getTaskDurationMinutes(task);
                  const hasConflict = Boolean(
                    task.dueDate && conflictsByDate.get(task.dueDate)?.has(task.id)
                  );
                  const effectiveDate = task.dueDate || task.deadline;

                  return (
                    <li
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          onClick={() => onToggleComplete(task)}
                          aria-label={
                            isDone
                              ? 'Đánh dấu chưa hoàn thành'
                              : 'Đánh dấu hoàn thành'
                          }
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            isDone
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900'
                          }`}
                        >
                          {isDone && <Check className="h-3 w-3 stroke-[2.5]" />}
                        </button>

                        {/* Time / Date Column */}
                        <div className="w-28 shrink-0 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {groupMode === 'category' && effectiveDate && (
                            <p className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {formatShortDateVN(effectiveDate)}
                            </p>
                          )}
                          {task.startTime ? (
                            <p className="whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                              {formatTimeRangeVN(task.startTime, task.endTime)}
                            </p>
                          ) : (
                            <p className="font-sans text-slate-400 dark:text-slate-500">
                              Chưa có giờ
                            </p>
                          )}
                          {durationMin !== null && (
                            <p className="text-[11px] text-slate-400">
                              {formatDurationVN(durationMin)}
                            </p>
                          )}
                        </div>

                        {/* Task Info */}
                        <div
                          onClick={() => onEditTask(task)}
                          className="min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              className={`text-sm font-medium ${
                                isDone
                                  ? 'text-slate-400 line-through dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </p>
                            {hasConflict && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Trùng lịch
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                              {cat.name}
                            </span>
                            <span>• {PRIORITY_LABELS[task.priority]}</span>
                            <span>• {STATUS_LABELS[task.status]}</span>
                            {!task.dueDate && task.deadline && (
                              <span className="text-amber-600 dark:text-amber-400">
                                • Hạn chót
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          aria-label={`Chỉnh sửa ${task.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task)}
                          aria-label={`Xóa ${task.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
