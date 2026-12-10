import { CheckSquare, Plus, Search, Square, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CreateGoalInput, Goal, GoalMilestone, UpdateGoalInput } from '../../types/goal';
import {
  COLOR_SWATCHES,
  PRIORITY_LABELS,
  PRIORITY_OPTIONS,
  Task,
  TaskPriority,
} from '../../types/task';
import { generateUniqueId, getTodayISO } from '../../utils/dateTime';

interface GoalFormModalProps {
  isOpen: boolean;
  goal: Goal | null;
  allTasks: Task[];
  onClose: () => void;
  onCreate: (input: CreateGoalInput) => Promise<void>;
  onUpdate: (id: string, patch: UpdateGoalInput) => Promise<void>;
}

export const GoalFormModal: React.FC<GoalFormModalProps> = ({
  isOpen,
  goal,
  allTasks,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const titleRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [deadline, setDeadline] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [color, setColor] = useState(COLOR_SWATCHES[4]);
  const [milestones, setMilestones] = useState<GoalMilestone[]>([]);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState('');
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [taskSearch, setTaskSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (goal) {
      setTitle(goal.title);
      setDescription(goal.description);
      setStartDate(goal.startDate || getTodayISO());
      setDeadline(goal.deadline);
      setPriority(goal.priority);
      setColor(goal.color || COLOR_SWATCHES[4]);
      setMilestones(goal.milestones.map((m) => ({ ...m })));
      const initialIds = new Set(goal.linkedTaskIds);
      for (const t of allTasks) {
        if (t.goalId === goal.id) initialIds.add(t.id);
      }
      setLinkedTaskIds(Array.from(initialIds));
    } else {
      setTitle('');
      setDescription('');
      setStartDate(getTodayISO());
      setDeadline('');
      setPriority('medium');
      setColor(COLOR_SWATCHES[4]);
      setMilestones([]);
      setLinkedTaskIds([]);
    }
    setNewMilestoneTitle('');
    setNewMilestoneDate('');
    setTaskSearch('');
    setError(null);
    setIsSaving(false);

    const timer = window.setTimeout(() => titleRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, goal, allTasks]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return allTasks
      .filter((t) => !q || t.title.toLowerCase().includes(q))
      .slice(0, 30);
  }, [allTasks, taskSearch]);

  if (!isOpen) return null;

  const handleAddMilestone = () => {
    const trimmed = newMilestoneTitle.trim();
    if (!trimmed) return;
    setMilestones((prev) => [
      ...prev,
      {
        id: generateUniqueId(),
        title: trimmed,
        targetDate: newMilestoneDate,
        completed: false,
      },
    ]);
    setNewMilestoneTitle('');
    setNewMilestoneDate('');
  };

  const handleToggleLinkedTask = (taskId: string) => {
    setLinkedTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = title.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên mục tiêu.');
      titleRef.current?.focus();
      return;
    }

    if (deadline && startDate && deadline < startDate) {
      setError('Deadline phải bằng hoặc sau ngày bắt đầu.');
      return;
    }

    setIsSaving(true);
    try {
      const cleanedMilestones = milestones
        .map((m) => ({ ...m, title: m.title.trim() }))
        .filter((m) => m.title.length > 0);

      if (goal) {
        await onUpdate(goal.id, {
          title: trimmed,
          description: description.trim(),
          startDate,
          deadline,
          priority,
          color,
          milestones: cleanedMilestones,
          linkedTaskIds,
        });
      } else {
        await onCreate({
          title: trimmed,
          description: description.trim(),
          startDate,
          deadline,
          priority,
          color,
          milestones: cleanedMilestones,
          linkedTaskIds,
        });
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể lưu mục tiêu.'
      );
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2
            id="goal-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {goal ? 'Chỉnh sửa mục tiêu' : 'Tạo mục tiêu mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="goal-title-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tên mục tiêu <span className="text-red-500">*</span>
            </label>
            <input
              ref={titleRef}
              id="goal-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Đạt chứng chỉ IELTS 7.5"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="goal-desc-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Mô tả mục tiêu
            </label>
            <textarea
              id="goal-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Lý do, phạm vi hoặc kết quả mong muốn..."
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="goal-start-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Ngày bắt đầu
              </label>
              <input
                id="goal-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="goal-deadline"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Deadline (tùy chọn)
              </label>
              <input
                id="goal-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Priority */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Mức độ ưu tiên
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950 sm:grid-cols-4">
              {PRIORITY_OPTIONS.map((prio) => {
                const active = priority === prio;
                return (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => setPriority(prio)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? prio === 'urgent'
                          ? 'bg-red-600 text-white'
                          : prio === 'high'
                          ? 'bg-amber-600 text-white'
                          : 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {PRIORITY_LABELS[prio]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Màu nhận diện
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Chọn màu ${swatch}`}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color === swatch
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          {/* Milestones */}
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Các cột mốc ({milestones.length})
            </span>

            {milestones.length > 0 && (
              <ul className="mb-2.5 space-y-1.5">
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setMilestones((prev) =>
                          prev.map((item) =>
                            item.id === m.id
                              ? { ...item, completed: !item.completed }
                              : item
                          )
                        )
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {m.completed ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span
                        className={`truncate ${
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
                        {m.targetDate}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setMilestones((prev) =>
                          prev.filter((item) => item.id !== m.id)
                        )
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
                    handleAddMilestone();
                  }
                }}
                placeholder="Tên cột mốc mới..."
                className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="date"
                value={newMilestoneDate}
                onChange={(e) => setNewMilestoneDate(e.target.value)}
                aria-label="Ngày dự kiến cột mốc"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddMilestone}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm mốc
              </button>
            </div>
          </div>

          {/* Attach existing tasks */}
          {allTasks.length > 0 && (
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Gắn công việc hiện có ({linkedTaskIds.length} đã chọn)
                </span>
              </div>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="Tìm công việc hiện có..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-1.5 dark:border-slate-800">
                {filteredTasks.map((task) => {
                  const selected = linkedTaskIds.includes(task.id);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleToggleLinkedTask(task.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {selected ? (
                          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <span
                          className={`truncate ${
                            task.status === 'completed' ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {task.title}
                        </span>
                      </span>
                      {task.status === 'completed' && (
                        <span className="shrink-0 text-[10px] text-emerald-600 dark:text-emerald-400">
                          Đã xong
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
            >
              {isSaving
                ? 'Đang lưu...'
                : goal
                ? 'Lưu thay đổi'
                : 'Tạo mục tiêu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
