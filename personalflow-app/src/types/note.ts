export interface Note {
  id: string;
  title: string;
  content: string;
  category: string;
  isPinned: boolean;
  taskId: string;
  goalId: string;
  habitId: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateNoteInput = {
  title?: string;
  content?: string;
  category?: string;
  isPinned?: boolean;
  taskId?: string;
  goalId?: string;
  habitId?: string;
};

export type UpdateNoteInput = Partial<Omit<Note, 'id' | 'createdAt'>>;

export const DEFAULT_NOTE_CATEGORIES: string[] = [
  'Chung',
  'Công việc',
  'Học tập',
  'Ý tưởng',
  'Cuộc họp',
  'Cá nhân',
];
