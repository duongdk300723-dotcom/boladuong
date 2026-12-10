import {
  DashboardWidgetConfig,
  DEFAULT_DASHBOARD_WIDGETS,
} from '../types/dashboard';
import {
  DEFAULT_REMINDER_PREFERENCES,
  ReminderPreferences,
  ThemeMode,
  ThemePreference,
} from '../types/task';
import { runTransaction, STORE_SETTINGS } from './db';

interface SettingRecord<T = unknown> {
  key: string;
  value: T;
}

const THEME_KEY = 'theme';
const THEME_PREF_KEY = 'theme_preference';
const DASHBOARD_LAYOUT_KEY = 'dashboard_layout';
const DISMISSED_SUGGESTIONS_KEY = 'dismissed_planning_suggestions';
const REMINDER_PREFS_KEY = 'reminder_preferences';
const LOCAL_THEME_CACHE_KEY = 'personalflow_theme';
const LOCAL_THEME_PREF_CACHE_KEY = 'personalflow_theme_pref';

export function resolveThemePreferenceToMode(pref: ThemePreference): ThemeMode {
  if (pref === 'light' || pref === 'dark') return pref;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export const settingsService = {
  async getThemePreference(): Promise<ThemePreference> {
    try {
      const prefRec = await runTransaction<SettingRecord<string> | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(THEME_PREF_KEY)
      );
      if (
        prefRec?.value === 'light' ||
        prefRec?.value === 'dark' ||
        prefRec?.value === 'system'
      ) {
        return prefRec.value;
      }

      const legacyRec = await runTransaction<SettingRecord<string> | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(THEME_KEY)
      );
      if (legacyRec?.value === 'dark' || legacyRec?.value === 'light') {
        return legacyRec.value;
      }
    } catch {
      // Fallback to localStorage
    }

    try {
      const cachedPref = localStorage.getItem(LOCAL_THEME_PREF_CACHE_KEY);
      if (
        cachedPref === 'light' ||
        cachedPref === 'dark' ||
        cachedPref === 'system'
      ) {
        return cachedPref;
      }
      const cachedLegacy = localStorage.getItem(LOCAL_THEME_CACHE_KEY);
      if (cachedLegacy === 'dark' || cachedLegacy === 'light') {
        return cachedLegacy;
      }
    } catch {
      // Ignore storage access restrictions
    }

    return 'system';
  },

  async setThemePreference(pref: ThemePreference): Promise<ThemeMode> {
    const resolved = resolveThemePreferenceToMode(pref);
    try {
      localStorage.setItem(LOCAL_THEME_PREF_CACHE_KEY, pref);
      localStorage.setItem(LOCAL_THEME_CACHE_KEY, resolved);
    } catch {
      // Ignore localStorage failures
    }

    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: THEME_PREF_KEY, value: pref })
    );
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: THEME_KEY, value: resolved })
    );
    return resolved;
  },

  async getTheme(): Promise<ThemeMode> {
    const pref = await this.getThemePreference();
    return resolveThemePreferenceToMode(pref);
  },

  async setTheme(theme: ThemeMode): Promise<void> {
    await this.setThemePreference(theme);
  },

  async getReminderPreferences(): Promise<ReminderPreferences> {
    try {
      const record = await runTransaction<
        SettingRecord<ReminderPreferences> | undefined
      >(STORE_SETTINGS, 'readonly', (store) => store.get(REMINDER_PREFS_KEY));
      if (record?.value && typeof record.value === 'object') {
        return {
          ...DEFAULT_REMINDER_PREFERENCES,
          ...record.value,
        };
      }
    } catch {
      // Return defaults
    }
    return { ...DEFAULT_REMINDER_PREFERENCES };
  },

  async setReminderPreferences(prefs: ReminderPreferences): Promise<void> {
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: REMINDER_PREFS_KEY, value: prefs })
    );
  },

  async getDashboardLayout(): Promise<DashboardWidgetConfig[]> {
    try {
      const record = await runTransaction<
        SettingRecord<DashboardWidgetConfig[]> | undefined
      >(STORE_SETTINGS, 'readonly', (store) => store.get(DASHBOARD_LAYOUT_KEY));

      if (Array.isArray(record?.value) && record.value.length > 0) {
        const savedById = new Map(record.value.map((w) => [w.id, w]));
        const merged = DEFAULT_DASHBOARD_WIDGETS.map((def) => {
          const existing = savedById.get(def.id);
          if (!existing) return def;
          return {
            ...def,
            visible:
              typeof existing.visible === 'boolean'
                ? existing.visible
                : def.visible,
            order:
              typeof existing.order === 'number' ? existing.order : def.order,
          };
        }).sort((a, b) => a.order - b.order);

        return merged.map((w, idx) => ({ ...w, order: idx }));
      }
    } catch {
      // Return defaults cleanly
    }
    return DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w }));
  },

  async setDashboardLayout(widgets: DashboardWidgetConfig[]): Promise<void> {
    const normalized = widgets.map((w, idx) => ({ ...w, order: idx }));
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: DASHBOARD_LAYOUT_KEY, value: normalized })
    );
  },

  async getDismissedSuggestions(): Promise<string[]> {
    try {
      const record = await runTransaction<SettingRecord<string[]> | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(DISMISSED_SUGGESTIONS_KEY)
      );
      if (Array.isArray(record?.value)) {
        return record.value.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      // Ignore read errors
    }
    return [];
  },

  async setDismissedSuggestions(ids: string[]): Promise<void> {
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: DISMISSED_SUGGESTIONS_KEY, value: ids.slice(-200) })
    );
  },
};
