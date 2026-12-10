import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import React, { useState } from 'react';
import { Category, COLOR_SWATCHES } from '../types/task';

interface CategoryManagerModalProps {
  isOpen: boolean;
  categories: Category[];
  onClose: () => void;
  onCreateCategory: (name: string, color: string) => Promise<void>;
  onUpdateCategory: (
    id: string,
    patch: { name?: string; color?: string }
  ) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  isOpen,
  categories,
  onClose,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(COLOR_SWATCHES[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(COLOR_SWATCHES[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên danh mục.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onCreateCategory(trimmed, newColor);
      setNewName('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tạo danh mục mới.'
      );
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
    setError(null);
  };

  const saveEdit = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) {
      setError('Tên danh mục không được để trống.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onUpdateCategory(id, { name: trimmed, color: editColor });
      setEditingId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể cập nhật danh mục.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await onDeleteCategory(id);
      if (editingId === id) setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa danh mục.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-manager-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div>
            <h2
              id="category-manager-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Quản lý danh mục
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Xóa danh mục sẽ không xóa các công việc thuộc danh mục đó.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quản lý danh mục"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
          {/* Add New Category */}
          <form onSubmit={handleCreate} className="space-y-3">
            <label
              htmlFor="new-category-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Thêm danh mục mới
            </label>
            <div className="flex gap-2">
              <input
                id="new-category-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ví dụ: Dự án riêng, Gia đình..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                <Plus className="h-4 w-4" />
                Thêm
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Màu sắc:</span>
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setNewColor(swatch)}
                  aria-label={`Chọn màu ${swatch}`}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    newColor === swatch
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
              <input
                type="color"
                aria-label="Chọn màu tùy chỉnh"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="h-6 w-7 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-slate-700"
              />
            </div>
          </form>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Existing Categories List */}
          <div>
            <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              Danh mục hiện có ({categories.length})
            </p>
            {categories.length === 0 ? (
              <p className="rounded-lg border border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Chưa có danh mục nào. Bạn có thể thêm danh mục mới ở trên.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {categories.map((cat) => {
                  const isEditing = editingId === cat.id;
                  return (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      {isEditing ? (
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            aria-label="Đổi màu danh mục"
                            className="h-7 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-slate-700"
                          />
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void saveEdit(cat.id);
                              }
                            }}
                            className="min-w-[140px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveEdit(cat.id)}
                            aria-label="Lưu danh mục"
                            className="rounded-lg bg-blue-600 p-1.5 text-white hover:bg-blue-700"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Hủy sửa"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: cat.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                              {cat.name}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(cat)}
                              aria-label={`Sửa danh mục ${cat.name}`}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(cat.id)}
                              aria-label={`Xóa danh mục ${cat.name}`}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-5 py-3.5 dark:border-slate-800 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};
