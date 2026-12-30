import { createSeedData, CURRENT_SCHEMA_VERSION } from '../domain/seed';
import type { DatabaseState } from '../domain/types';
import { validateBackupData } from '../domain/validation';

const STORAGE_KEY = 'leo_firesafe_demo_db_v1';

/**
 * Central repository interface.
 * Production backend adapters (REST/GraphQL/SQL) can implement this same contract
 * later without redesigning UI components or domain logic.
 * NOTE: The LocalStorageAdapter below is strictly for local frontend demonstration
 * and does NOT provide production security or multi-user backend persistence.
 */
export interface FireSafeRepository {
  load(): DatabaseState;
  save(state: DatabaseState): void;
  reset(): DatabaseState;
  exportSnapshot(): DatabaseState;
  importSnapshot(raw: unknown): { ok: true; state: DatabaseState } | { ok: false; error: string };
}

export const localStorageRepository: FireSafeRepository = {
  load(): DatabaseState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = createSeedData();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      const checked = validateBackupData(parsed);
      if (!checked.ok) {
        console.warn('[LEO FireSafe] Stored data failed validation; re-initializing seed.', checked.error);
        const seeded = createSeedData();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      return {
        ...checked.data,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
    } catch (err) {
      console.warn('[LEO FireSafe] Could not read localStorage; using in-memory seed.', err);
      return createSeedData();
    }
  },

  save(state: DatabaseState): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('[LEO FireSafe] Failed to persist state to localStorage:', err);
    }
  },

  reset(): DatabaseState {
    const seeded = createSeedData();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    } catch (err) {
      console.error('[LEO FireSafe] Failed to reset localStorage:', err);
    }
    return seeded;
  },

  exportSnapshot(): DatabaseState {
    return this.load();
  },

  importSnapshot(raw: unknown) {
    const checked = validateBackupData(raw);
    if (!checked.ok) {
      return { ok: false as const, error: checked.error };
    }
    // Atomic save only after full validation passes
    const normalized: DatabaseState = {
      ...checked.data,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
    this.save(normalized);
    return { ok: true as const, state: normalized };
  },
};
