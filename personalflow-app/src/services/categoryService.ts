import { Category, DEFAULT_CATEGORIES } from '../types/task';
import { generateUniqueId } from '../utils/dateTime';
import {
  LocalDatabaseError,
  runTransaction,
  runWriteBatch,
  STORE_CATEGORIES,
  STORE_SETTINGS,
} from './db';

const CATEGORIES_SEEDED_KEY = 'categories_seeded';

interface SeedFlagRecord {
  key: string;
  value: boolean;
}

export const categoryService = {
  async getCategories(): Promise<Category[]> {
    const existing = await runTransaction<Category[]>(
      STORE_CATEGORIES,
      'readonly',
      (store) => store.getAll()
    );

    if (existing && existing.length > 0) {
      return existing.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }

    const seededFlag = await runTransaction<SeedFlagRecord | undefined>(
      STORE_SETTINGS,
      'readonly',
      (store) => store.get(CATEGORIES_SEEDED_KEY)
    ).catch(() => undefined);

    if (seededFlag?.value) {
      return [];
    }

    const now = new Date().toISOString();
    const initialCategories: Category[] = DEFAULT_CATEGORIES.map((item, idx) => ({
      ...item,
      createdAt: new Date(Date.now() + idx).toISOString(),
      updatedAt: now,
    }));

    await runWriteBatch(STORE_CATEGORIES, (store) => {
      for (const cat of initialCategories) {
        store.put(cat);
      }
    });

    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: CATEGORIES_SEEDED_KEY, value: true })
    );

    return initialCategories;
  },

  async createCategory(name: string, color: string): Promise<Category> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new LocalDatabaseError('Tên danh mục không được để trống.');
    }

    const now = new Date().toISOString();
    const newCategory: Category = {
      id: `cat_${generateUniqueId()}`,
      name: trimmed,
      color: color || '#2563EB',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };

    await runTransaction(STORE_CATEGORIES, 'readwrite', (store) =>
      store.add(newCategory)
    );
    return newCategory;
  },

  async updateCategory(
    id: string,
    patch: { name?: string; color?: string }
  ): Promise<Category> {
    const existing = await runTransaction<Category | undefined>(
      STORE_CATEGORIES,
      'readonly',
      (store) => store.get(id)
    );

    if (!existing) {
      throw new LocalDatabaseError('Không tìm thấy danh mục cần cập nhật.');
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;

    const updated: Category = {
      ...existing,
      name: nextName,
      color: patch.color ?? existing.color,
      updatedAt: new Date().toISOString(),
    };

    await runTransaction(STORE_CATEGORIES, 'readwrite', (store) =>
      store.put(updated)
    );
    return updated;
  },

  async deleteCategory(id: string): Promise<void> {
    await runTransaction(STORE_CATEGORIES, 'readwrite', (store) =>
      store.delete(id)
    );
  },
};
