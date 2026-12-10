import { CreateNoteInput, Note, UpdateNoteInput } from '../types/note';
import { generateUniqueId } from '../utils/dateTime';
import { LocalDatabaseError, runTransaction, STORE_NOTES } from './db';

function normalizeNoteRecord(raw: Note): Note {
  return {
    id: raw.id,
    title: raw.title ?? '',
    content: raw.content ?? '',
    category: raw.category ?? 'Chung',
    isPinned: Boolean(raw.isPinned),
    taskId: raw.taskId ?? '',
    goalId: raw.goalId ?? '',
    habitId: raw.habitId ?? '',
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export const noteService = {
  async getAllNotes(): Promise<Note[]> {
    const records = await runTransaction<Note[]>(STORE_NOTES, 'readonly', (store) =>
      store.getAll()
    );
    return (records ?? [])
      .map(normalizeNoteRecord)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  },

  async createNote(input: CreateNoteInput = {}): Promise<Note> {
    const now = new Date().toISOString();
    const newNote: Note = {
      id: generateUniqueId(),
      title: input.title ?? '',
      content: input.content ?? '',
      category: input.category || 'Chung',
      isPinned: Boolean(input.isPinned),
      taskId: input.taskId ?? '',
      goalId: input.goalId ?? '',
      habitId: input.habitId ?? '',
      createdAt: now,
      updatedAt: now,
    };

    await runTransaction(STORE_NOTES, 'readwrite', (store) => store.add(newNote));
    return newNote;
  },

  async updateNote(id: string, patch: UpdateNoteInput): Promise<Note> {
    const existing = await runTransaction<Note | undefined>(
      STORE_NOTES,
      'readonly',
      (store) => store.get(id)
    );

    if (!existing) {
      throw new LocalDatabaseError('Không tìm thấy ghi chú cần cập nhật.');
    }

    const prev = normalizeNoteRecord(existing);
    const updated: Note = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    await runTransaction(STORE_NOTES, 'readwrite', (store) => store.put(updated));
    return updated;
  },

  async deleteNote(id: string): Promise<void> {
    await runTransaction(STORE_NOTES, 'readwrite', (store) => store.delete(id));
  },
};
