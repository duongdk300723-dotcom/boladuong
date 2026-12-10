import {
  ArrowLeft,
  Check,
  FileText,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import {
  CreateNoteInput,
  DEFAULT_NOTE_CATEGORIES,
  Note,
  UpdateNoteInput,
} from '../types/note';
import { Task } from '../types/task';
import { formatShortDateVN, toLocalDateISO } from '../utils/dateTime';

interface NotesPageProps {
  notes: Note[];
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  isLoading: boolean;
  onCreateNote: (input?: CreateNoteInput) => Promise<Note>;
  onUpdateNote: (id: string, patch: UpdateNoteInput) => Promise<Note>;
  onDeleteNote: (note: Note) => void;
}

function formatDateTimeShortVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = formatShortDateVN(toLocalDateISO(d));
  const timePart = `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
  return `${datePart} lúc ${timePart}`;
}

export const NotesPage: React.FC<NotesPageProps> = ({
  notes,
  tasks,
  goals,
  habits,
  isLoading,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);

  // Active editor local draft for smooth typing + debounced autosave
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCategory, setDraftCategory] = useState('Chung');
  const [draftTaskId, setDraftTaskId] = useState('');
  const [draftGoalId, setDraftGoalId] = useState('');
  const [draftHabitId, setDraftHabitId] = useState('');

  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  const autosaveTimerRef = useRef<number | null>(null);
  const pendingPatchRef = useRef<{ id: string; patch: UpdateNoteInput } | null>(
    null
  );
  const loadedNoteIdRef = useRef<string | null>(null);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_NOTE_CATEGORIES);
    for (const n of notes) {
      if (n.category.trim()) set.add(n.category.trim());
    }
    return Array.from(set);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (categoryFilter !== 'all' && n.category !== categoryFilter) {
          return false;
        }
        if (q) {
          const match =
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.category.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, searchQuery, categoryFilter]);

  const activeNote = useMemo(() => {
    if (notes.length === 0) return null;
    if (selectedNoteId) {
      const exact = notes.find((n) => n.id === selectedNoteId);
      if (exact) return exact;
    }
    return filteredNotes[0] ?? notes[0] ?? null;
  }, [notes, filteredNotes, selectedNoteId]);

  const flushPendingSave = useCallback(async () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;
    try {
      await onUpdateNote(pending.id, pending.patch);
      const now = new Date();
      setLastSavedTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(
          now.getMinutes()
        ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
      setSaveState('saved');
    } catch {
      // Errors surfaced at App level
    }
  }, [onUpdateNote]);

  // Sync editor draft when switching active note
  useEffect(() => {
    const nextId = activeNote?.id ?? null;
    if (loadedNoteIdRef.current !== nextId) {
      if (pendingPatchRef.current) {
        void flushPendingSave();
      }
      loadedNoteIdRef.current = nextId;
      if (activeNote) {
        setDraftTitle(activeNote.title);
        setDraftContent(activeNote.content);
        setDraftCategory(activeNote.category || 'Chung');
        setDraftTaskId(activeNote.taskId || '');
        setDraftGoalId(activeNote.goalId || '');
        setDraftHabitId(activeNote.habitId || '');
        setSaveState('saved');
      }
    }
  }, [activeNote, flushPendingSave]);

  // Flush unsaved edits on unmount
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      const pending = pendingPatchRef.current;
      if (pending) {
        pendingPatchRef.current = null;
        void onUpdateNote(pending.id, pending.patch);
      }
    };
  }, [onUpdateNote]);

  const scheduleAutosave = (
    noteId: string,
    nextFields: {
      title: string;
      content: string;
      category: string;
      taskId: string;
      goalId: string;
      habitId: string;
    }
  ) => {
    setSaveState('saving');
    pendingPatchRef.current = { id: noteId, patch: nextFields };

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void flushPendingSave();
    }, 350);
  };

  const handleFieldChange = (
    patch: Partial<{
      title: string;
      content: string;
      category: string;
      taskId: string;
      goalId: string;
      habitId: string;
    }>
  ) => {
    if (!activeNote) return;
    const next = {
      title: patch.title !== undefined ? patch.title : draftTitle,
      content: patch.content !== undefined ? patch.content : draftContent,
      category: patch.category !== undefined ? patch.category : draftCategory,
      taskId: patch.taskId !== undefined ? patch.taskId : draftTaskId,
      goalId: patch.goalId !== undefined ? patch.goalId : draftGoalId,
      habitId: patch.habitId !== undefined ? patch.habitId : draftHabitId,
    };
    if (patch.title !== undefined) setDraftTitle(patch.title);
    if (patch.content !== undefined) setDraftContent(patch.content);
    if (patch.category !== undefined) setDraftCategory(patch.category);
    if (patch.taskId !== undefined) setDraftTaskId(patch.taskId);
    if (patch.goalId !== undefined) setDraftGoalId(patch.goalId);
    if (patch.habitId !== undefined) setDraftHabitId(patch.habitId);

    scheduleAutosave(activeNote.id, next);
  };

  const handleCreateNewNote = async () => {
    if (pendingPatchRef.current) {
      await flushPendingSave();
    }
    const created = await onCreateNote({
      title: '',
      content: '',
      category: categoryFilter !== 'all' ? categoryFilter : 'Chung',
    });
    setSelectedNoteId(created.id);
    setMobileEditorOpen(true);
  };

  const handleSelectNote = async (note: Note) => {
    if (pendingPatchRef.current) {
      await flushPendingSave();
    }
    setSelectedNoteId(note.id);
    setMobileEditorOpen(true);
  };

  const handleTogglePin = async (note: Note) => {
    await onUpdateNote(note.id, { isPinned: !note.isPinned });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-[520px] animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Ghi chú
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Không gian viết ghi chú ngoại tuyến, tự động lưu vào IndexedDB và liên kết với công việc, mục tiêu hoặc thói quen.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCreateNewNote()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          <span className="whitespace-nowrap">Tạo ghi chú</span>
        </button>
      </div>

      {/* Empty State */}
      {notes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-base font-semibold text-slate-800 dark:text-slate-200">
            Chưa có ghi chú nào
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Tạo ghi chú mới để lưu ý tưởng, nội dung cuộc họp hoặc tài liệu cá nhân. Mọi thay đổi đều được tự động lưu.
          </p>
          <button
            type="button"
            onClick={() => void handleCreateNewNote()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
            Tạo ghi chú đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Sidebar: Note List (hidden on mobile when editing a note) */}
          <aside
            aria-label="Danh sách ghi chú"
            className={`space-y-3 lg:col-span-4 ${
              mobileEditorOpen ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Search & Category Filter */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tiêu đề hoặc nội dung..."
                  aria-label="Tìm kiếm ghi chú"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Lọc ghi chú theo phân loại"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="all">Tất cả phân loại ({notes.length})</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Notes List */}
            <div className="max-h-[600px] space-y-2 overflow-y-auto pr-0.5">
              {filteredNotes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Không tìm thấy ghi chú phù hợp.
                </div>
              ) : (
                filteredNotes.map((note) => {
                  const isActive = activeNote?.id === note.id;
                  const linkedTask = note.taskId
                    ? tasks.find((t) => t.id === note.taskId)?.title
                    : null;
                  const linkedGoal = note.goalId
                    ? goals.find((g) => g.id === note.goalId)?.title
                    : null;
                  const linkedHabit = note.habitId
                    ? habits.find((h) => h.id === note.habitId)?.name
                    : null;

                  return (
                    <div
                      key={note.id}
                      onClick={() => void handleSelectNote(note)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleSelectNote(note);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border bg-white p-3.5 transition-colors dark:bg-slate-900 ${
                        isActive
                          ? 'border-blue-500 ring-1 ring-blue-500/30 dark:border-blue-500'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {note.title.trim() || 'Ghi chú chưa đặt tên'}
                        </p>
                        {note.isPinned && (
                          <Pin
                            aria-label="Đã ghim"
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                          />
                        )}
                      </div>

                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {note.content.trim() || 'Chưa có nội dung...'}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {note.category || 'Chung'}
                        </span>
                        <span>·</span>
                        <span>{formatDateTimeShortVN(note.updatedAt)}</span>
                      </div>

                      {(linkedTask || linkedGoal || linkedHabit) && (
                        <p className="mt-1 truncate text-[11px] text-blue-600 dark:text-blue-400">
                          {[
                            linkedTask ? `Việc: ${linkedTask}` : null,
                            linkedGoal ? `Mục tiêu: ${linkedGoal}` : null,
                            linkedHabit ? `Thói quen: ${linkedHabit}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Spacious Editor */}
          {activeNote && (
            <section
              aria-label="Trình soạn thảo ghi chú"
              className={`flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8 ${
                mobileEditorOpen ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {/* Top Editor Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-6">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileEditorOpen(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Danh sách
                  </button>

                  <span
                    data-testid="note-autosave-status"
                    className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
                  >
                    {saveState === 'saving' ? (
                      'Đang tự lưu...'
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        {lastSavedTime
                          ? `Đã tự lưu lúc ${lastSavedTime}`
                          : 'Tự động lưu đang bật'}
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(activeNote)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      activeNote.isPinned
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {activeNote.isPinned ? (
                      <>
                        <PinOff className="h-3.5 w-3.5" />
                        Bỏ ghim
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5" />
                        Ghim ghi chú
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteNote(activeNote)}
                    aria-label="Xóa ghi chú"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>
              </div>

              {/* Editor Body */}
              <div className="flex flex-1 flex-col p-4 sm:p-6">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => handleFieldChange({ title: e.target.value })}
                  onBlur={() => void flushPendingSave()}
                  placeholder="Tiêu đề ghi chú..."
                  aria-label="Tiêu đề ghi chú"
                  className="w-full border-none bg-transparent text-xl font-bold tracking-tight text-slate-900 placeholder:text-slate-300 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-600 sm:text-2xl"
                />

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
                  <span>Tạo: {formatDateTimeShortVN(activeNote.createdAt)}</span>
                  <span>·</span>
                  <span>
                    Chỉnh sửa: {formatDateTimeShortVN(activeNote.updatedAt)}
                  </span>
                </div>

                {/* Category & Entity Linking Row */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 border-y border-slate-100 py-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Phân loại
                    <select
                      value={draftCategory}
                      onChange={(e) =>
                        handleFieldChange({ category: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Gắn công việc
                    <select
                      value={draftTaskId}
                      onChange={(e) =>
                        handleFieldChange({ taskId: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Không gắn</option>
                      {tasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Gắn mục tiêu
                    <select
                      value={draftGoalId}
                      onChange={(e) =>
                        handleFieldChange({ goalId: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Không gắn</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Gắn thói quen
                    <select
                      value={draftHabitId}
                      onChange={(e) =>
                        handleFieldChange({ habitId: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Không gắn</option>
                      {habits.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Spacious Writing Textarea */}
                <textarea
                  value={draftContent}
                  onChange={(e) =>
                    handleFieldChange({ content: e.target.value })
                  }
                  onBlur={() => void flushPendingSave()}
                  placeholder="Viết nội dung ghi chú tại đây... Hệ thống tự động lưu khi bạn gõ."
                  aria-label="Nội dung ghi chú"
                  className="mt-4 min-h-[340px] w-full flex-1 resize-y border-none bg-transparent text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-200 dark:placeholder:text-slate-600 sm:min-h-[420px] sm:text-base"
                />
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
