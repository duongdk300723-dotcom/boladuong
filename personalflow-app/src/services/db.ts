export const DB_NAME = 'personalflow_db';
export const DB_VERSION = 5;
export const STORE_TASKS = 'tasks';
export const STORE_SETTINGS = 'settings';
export const STORE_CATEGORIES = 'categories';
export const STORE_GOALS = 'goals';
export const STORE_HABITS = 'habits';
export const STORE_FOCUS_SESSIONS = 'focus_sessions';
export const STORE_TASK_TIME_LOGS = 'task_time_logs';
export const STORE_NOTES = 'notes';

// Academic stores introduced in DB_VERSION 5
export const STORE_SEMESTERS = 'semesters';
export const STORE_SUBJECTS = 'subjects';
export const STORE_CLASS_SCHEDULES = 'class_schedules';
export const STORE_CLASS_EXCEPTIONS = 'class_exceptions';

export class LocalDatabaseError extends Error {
  public readonly causeError?: unknown;

  constructor(message: string, causeError?: unknown) {
    super(message);
    this.name = 'LocalDatabaseError';
    this.causeError = causeError;
  }
}

const BLOCKED_OPEN_TIMEOUT_MS = 4000;

let dbPromise: Promise<IDBDatabase> | null = null;
let activeDb: IDBDatabase | null = null;

class RetryableClosedConnectionError extends Error {
  constructor() {
    super('Kết nối IndexedDB đã đóng trước khi khởi tạo giao dịch.');
    this.name = 'RetryableClosedConnectionError';
  }
}

function isClosedConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: unknown }).name;
  return name === 'InvalidStateError';
}

function invalidateConnection(staleDb: IDBDatabase): void {
  if (activeDb === staleDb) {
    activeDb = null;
    dbPromise = null;
  }
  try {
    staleDb.close();
  } catch {
    // Ignore if connection is already closed
  }
}

async function withClosedConnectionRetry<T>(
  attempt: (allowRetrySignal: boolean) => Promise<T>
): Promise<T> {
  try {
    return await attempt(true);
  } catch (error) {
    if (error instanceof RetryableClosedConnectionError) {
      return attempt(false);
    }
    throw error;
  }
}

function ensureStoreIndex(
  store: IDBObjectStore,
  indexName: string,
  keyPath: string | string[],
  options: IDBIndexParameters = { unique: false }
): void {
  if (!store.indexNames.contains(indexName)) {
    store.createIndex(indexName, keyPath, options);
  }
}

export function closeDatabaseConnection(): void {
  if (activeDb) {
    try {
      activeDb.close();
    } catch {
      // Ignore if connection is already closed
    }
    activeDb = null;
  }
  dbPromise = null;
}

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(
      new LocalDatabaseError(
        'Trình duyệt hiện tại không hỗ trợ IndexedDB để lưu trữ cục bộ.'
      )
    );
  }

  if (dbPromise) {
    return dbPromise;
  }

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;
    let upgradeError: unknown = null;

    const clearBlockedTimer = () => {
      if (blockedTimer !== null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        clearBlockedTimer();
        const db = request.result;
        const tx = request.transaction;

        const getOrCreateStore = (
          storeName: string,
          options: IDBObjectStoreParameters = { keyPath: 'id' }
        ): IDBObjectStore | null => {
          if (!db.objectStoreNames.contains(storeName)) {
            return db.createObjectStore(storeName, options);
          }
          return tx ? tx.objectStore(storeName) : null;
        };

        try {
          // 1-8: Giữ nguyên toàn bộ 8 object stores cũ, chỉ kiểm tra và tạo index còn thiếu
          const taskStore = getOrCreateStore(STORE_TASKS, { keyPath: 'id' });
          if (taskStore) {
            ensureStoreIndex(taskStore, 'dueDate', 'dueDate');
            ensureStoreIndex(taskStore, 'deadline', 'deadline');
            ensureStoreIndex(taskStore, 'status', 'status');
            ensureStoreIndex(taskStore, 'priority', 'priority');
            ensureStoreIndex(taskStore, 'category', 'category');
            ensureStoreIndex(taskStore, 'goalId', 'goalId');
            ensureStoreIndex(taskStore, 'subjectId', 'subjectId');
            ensureStoreIndex(taskStore, 'semesterId', 'semesterId');
            ensureStoreIndex(taskStore, 'createdAt', 'createdAt');
          }

          getOrCreateStore(STORE_SETTINGS, { keyPath: 'key' });
          getOrCreateStore(STORE_CATEGORIES, { keyPath: 'id' });

          const goalStore = getOrCreateStore(STORE_GOALS, { keyPath: 'id' });
          if (goalStore) {
            ensureStoreIndex(goalStore, 'startDate', 'startDate');
            ensureStoreIndex(goalStore, 'deadline', 'deadline');
            ensureStoreIndex(goalStore, 'priority', 'priority');
            ensureStoreIndex(goalStore, 'createdAt', 'createdAt');
          }

          const habitStore = getOrCreateStore(STORE_HABITS, { keyPath: 'id' });
          if (habitStore) {
            ensureStoreIndex(habitStore, 'startDate', 'startDate');
            ensureStoreIndex(habitStore, 'frequency', 'frequency');
            ensureStoreIndex(habitStore, 'createdAt', 'createdAt');
          }

          const focusStore = getOrCreateStore(STORE_FOCUS_SESSIONS, {
            keyPath: 'id',
          });
          if (focusStore) {
            ensureStoreIndex(focusStore, 'startedAt', 'startedAt');
            ensureStoreIndex(focusStore, 'taskId', 'taskId');
            ensureStoreIndex(focusStore, 'phase', 'phase');
          }

          const logStore = getOrCreateStore(STORE_TASK_TIME_LOGS, {
            keyPath: 'id',
          });
          if (logStore) {
            ensureStoreIndex(logStore, 'taskId', 'taskId');
            ensureStoreIndex(logStore, 'startedAt', 'startedAt');
          }

          const noteStore = getOrCreateStore(STORE_NOTES, { keyPath: 'id' });
          if (noteStore) {
            ensureStoreIndex(noteStore, 'category', 'category');
            ensureStoreIndex(noteStore, 'isPinned', 'isPinned');
            ensureStoreIndex(noteStore, 'updatedAt', 'updatedAt');
          }

          // 9-12: Bổ sung an toàn 4 object stores học vụ mới ở DB_VERSION 5
          const semesterStore = getOrCreateStore(STORE_SEMESTERS, {
            keyPath: 'id',
          });
          if (semesterStore) {
            ensureStoreIndex(semesterStore, 'status', 'status');
            ensureStoreIndex(semesterStore, 'startDate', 'startDate');
            ensureStoreIndex(semesterStore, 'endDate', 'endDate');
            ensureStoreIndex(semesterStore, 'createdAt', 'createdAt');
          }

          const subjectStore = getOrCreateStore(STORE_SUBJECTS, {
            keyPath: 'id',
          });
          if (subjectStore) {
            ensureStoreIndex(subjectStore, 'semesterId', 'semesterId');
            ensureStoreIndex(subjectStore, 'code', 'code');
            ensureStoreIndex(subjectStore, 'createdAt', 'createdAt');
          }

          const scheduleStore = getOrCreateStore(STORE_CLASS_SCHEDULES, {
            keyPath: 'id',
          });
          if (scheduleStore) {
            ensureStoreIndex(scheduleStore, 'semesterId', 'semesterId');
            ensureStoreIndex(scheduleStore, 'subjectId', 'subjectId');
            ensureStoreIndex(scheduleStore, 'weekday', 'weekday');
            ensureStoreIndex(scheduleStore, 'seriesGroupId', 'seriesGroupId');
            ensureStoreIndex(scheduleStore, 'effectiveFrom', 'effectiveFrom');
          }

          const exceptionStore = getOrCreateStore(STORE_CLASS_EXCEPTIONS, {
            keyPath: 'id',
          });
          if (exceptionStore) {
            ensureStoreIndex(exceptionStore, 'ruleId', 'ruleId');
            ensureStoreIndex(exceptionStore, 'semesterId', 'semesterId');
            ensureStoreIndex(exceptionStore, 'subjectId', 'subjectId');
            ensureStoreIndex(exceptionStore, 'originalDate', 'originalDate');
            ensureStoreIndex(exceptionStore, 'date', 'date');
            ensureStoreIndex(exceptionStore, 'status', 'status');
            ensureStoreIndex(
              exceptionStore,
              'makeupForExceptionId',
              'makeupForExceptionId'
            );
          }
        } catch (err) {
          upgradeError = err;
          try {
            tx?.abort();
          } catch {
            // Ignore abort failure if transaction already inactive
          }
        }
      };

      request.onsuccess = () => {
        clearBlockedTimer();
        const db = request.result;

        if (settled) {
          try {
            db.close();
          } catch {
            // Ignore close errors for superseded/timed-out request
          }
          return;
        }

        settled = true;
        activeDb = db;

        db.onversionchange = () => {
          if (activeDb === db) {
            activeDb = null;
          }
          if (dbPromise === promise) {
            dbPromise = null;
          }
          try {
            db.close();
          } catch {
            // Ignore close errors during version change
          }
        };

        db.onclose = () => {
          if (activeDb === db) {
            activeDb = null;
          }
          if (dbPromise === promise) {
            dbPromise = null;
          }
        };

        resolve(db);
      };

      request.onerror = () => {
        clearBlockedTimer();
        if (settled) return;
        settled = true;
        if (dbPromise === promise) {
          dbPromise = null;
        }
        reject(
          new LocalDatabaseError(
            'Không thể mở cơ sở dữ liệu cục bộ IndexedDB.',
            upgradeError ?? request.error
          )
        );
      };

      request.onblocked = () => {
        if (settled || blockedTimer !== null) return;

        console.warn(
          '[PersonalFlow DB] Cơ sở dữ liệu đang chờ một thẻ trình duyệt khác đóng kết nối.'
        );
        try {
          window.dispatchEvent(
            new CustomEvent('personalflow:db-blocked', {
              detail: { dbName: DB_NAME, version: DB_VERSION },
            })
          );
        } catch {
          // Ignore CustomEvent issues in restricted environments
        }

        blockedTimer = setTimeout(() => {
          blockedTimer = null;
          if (settled) return;
          settled = true;
          if (dbPromise === promise) {
            dbPromise = null;
          }
          reject(
            new LocalDatabaseError(
              'Cơ sở dữ liệu cục bộ đang bị khóa bởi một thẻ trình duyệt khác. Vui lòng đóng hoặc tải lại các tab PersonalFlow khác rồi thử lại.'
            )
          );
        }, BLOCKED_OPEN_TIMEOUT_MS);
      };
    } catch (error) {
      clearBlockedTimer();
      if (!settled) {
        settled = true;
        if (dbPromise === promise) {
          dbPromise = null;
        }
        reject(
          new LocalDatabaseError(
            'Đã xảy ra lỗi khi khởi tạo cơ sở dữ liệu cục bộ.',
            error
          )
        );
      }
    }
  });

  dbPromise = promise;
  return promise;
}

export async function runTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return withClosedConnectionRetry<T>(async (allowRetrySignal) => {
    const db = await openDatabase();

    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      let store: IDBObjectStore;

      try {
        tx = db.transaction(storeName, mode);
        store = tx.objectStore(storeName);
      } catch (error) {
        if (allowRetrySignal && isClosedConnectionError(error)) {
          invalidateConnection(db);
          reject(new RetryableClosedConnectionError());
          return;
        }
        reject(
          new LocalDatabaseError(
            'Lỗi kết nối cơ sở dữ liệu cục bộ.',
            error
          )
        );
        return;
      }

      let resultValue: T;

      tx.oncomplete = () => {
        resolve(resultValue);
      };

      tx.onerror = () => {
        reject(
          new LocalDatabaseError(
            'Giao dịch lưu trữ cục bộ gặp sự cố. Dữ liệu chưa được lưu.',
            tx.error
          )
        );
      };

      tx.onabort = () => {
        reject(
          new LocalDatabaseError(
            'Giao dịch lưu trữ cục bộ đã bị hủy.',
            tx.error
          )
        );
      };

      try {
        const request = operation(store);

        request.onsuccess = () => {
          resultValue = request.result;
        };

        request.onerror = () => {
          reject(
            new LocalDatabaseError(
              'Không thể thực hiện thao tác với cơ sở dữ liệu cục bộ.',
              request.error
            )
          );
        };
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // Ignore abort error if transaction already finished
        }
        reject(
          new LocalDatabaseError(
            'Lỗi kết nối cơ sở dữ liệu cục bộ.',
            error
          )
        );
      }
    });
  });
}

export async function runWriteBatch(
  storeName: string,
  operations: (store: IDBObjectStore) => void
): Promise<void> {
  return withClosedConnectionRetry<void>(async (allowRetrySignal) => {
    const db = await openDatabase();

    return new Promise<void>((resolve, reject) => {
      let tx: IDBTransaction;
      let store: IDBObjectStore;

      try {
        tx = db.transaction(storeName, 'readwrite');
        store = tx.objectStore(storeName);
      } catch (error) {
        if (allowRetrySignal && isClosedConnectionError(error)) {
          invalidateConnection(db);
          reject(new RetryableClosedConnectionError());
          return;
        }
        reject(new LocalDatabaseError('Lỗi khi ghi dữ liệu cục bộ.', error));
        return;
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(
          new LocalDatabaseError(
            'Không thể ghi hàng loạt dữ liệu vào IndexedDB.',
            tx.error
          )
        );
      tx.onabort = () =>
        reject(
          new LocalDatabaseError('Thao tác ghi hàng loạt đã bị hủy.', tx.error)
        );

      try {
        operations(store);
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // Ignore abort error if transaction already finished
        }
        reject(new LocalDatabaseError('Lỗi khi ghi dữ liệu cục bộ.', error));
      }
    });
  });
}

export const ALL_DATA_STORES = [
  STORE_TASKS,
  STORE_CATEGORIES,
  STORE_GOALS,
  STORE_HABITS,
  STORE_FOCUS_SESSIONS,
  STORE_TASK_TIME_LOGS,
  STORE_NOTES,
  STORE_SETTINGS,
] as const;

export const ACADEMIC_DATA_STORES = [
  STORE_SEMESTERS,
  STORE_SUBJECTS,
  STORE_CLASS_SCHEDULES,
  STORE_CLASS_EXCEPTIONS,
] as const;

export const ALL_V5_DATA_STORES = [
  ...ALL_DATA_STORES,
  ...ACADEMIC_DATA_STORES,
] as const;

export async function runMultiStoreTransaction<T>(
  storeNames: readonly string[],
  mode: IDBTransactionMode,
  executor: (stores: Record<string, IDBObjectStore>, tx: IDBTransaction) => T | Promise<void> | void
): Promise<T> {
  return withClosedConnectionRetry<T>(async (allowRetrySignal) => {
    const db = await openDatabase();

    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      const stores: Record<string, IDBObjectStore> = {};

      try {
        tx = db.transaction([...storeNames], mode);
        for (const name of storeNames) {
          stores[name] = tx.objectStore(name);
        }
      } catch (error) {
        if (allowRetrySignal && isClosedConnectionError(error)) {
          invalidateConnection(db);
          reject(new RetryableClosedConnectionError());
          return;
        }
        reject(
          new LocalDatabaseError(
            'Không thể khởi tạo giao dịch đa kho lưu trữ IndexedDB.',
            error
          )
        );
        return;
      }

      let resultValue: T;

      tx.oncomplete = () => {
        resolve(resultValue);
      };

      tx.onerror = () => {
        reject(
          new LocalDatabaseError(
            'Giao dịch đồng bộ dữ liệu thất bại. Hệ thống đã tự động hoàn tác để bảo vệ dữ liệu cũ.',
            tx.error
          )
        );
      };

      tx.onabort = () => {
        reject(
          new LocalDatabaseError(
            'Giao dịch nhập dữ liệu đã bị hủy. Dữ liệu hiện tại không bị thay đổi.',
            tx.error
          )
        );
      };

      try {
        const res = executor(stores, tx);
        resultValue = res as T;
      } catch (innerErr) {
        try {
          tx.abort();
        } catch {
          // Ignore abort error if tx already finished
        }
        reject(
          innerErr instanceof LocalDatabaseError
            ? innerErr
            : new LocalDatabaseError(
                innerErr instanceof Error
                  ? innerErr.message
                  : 'Lỗi xử lý dữ liệu trong giao dịch.',
                innerErr
              )
        );
      }
    });
  });
}
