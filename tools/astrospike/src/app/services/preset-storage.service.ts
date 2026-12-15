import { inject, Injectable } from '@angular/core';
import { STORAGE_SERVICE_TOKEN } from '@db-astro-suite/ui';
import { CUSTOM_PRESETS_STORAGE_KEY } from '../constants/custom-preset.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { parseStoredJson, sanitizeCustomPresets } from '../utils/custom-preset.util';

/**
 * @class PresetStorageService
 * @description
 * Reads and writes the presets the user saved, so they are there on the next
 * visit. Stored only in this browser.
 *
 * Storage is a convenience, never a requirement. With no storage provider, or
 * with storage that refuses (private browsing, a full quota, a blocked site),
 * reads report that nothing could be read and writes are skipped, and the
 * studio keeps working with the presets it holds in memory.
 *
 * @responsibilities
 * - Read the stored presets, repairing or dropping damaged entries
 * - Write the presets
 * - Keep a storage failure from ever reaching the editor
 */
@Injectable({ providedIn: 'root' })
export class PresetStorageService {
  private readonly storage = inject(STORAGE_SERVICE_TOKEN, { optional: true });

  /**
   * Reads the user's custom presets.
   * @returns The stored presets (empty when none are stored), or null when
   *   there is no storage to read or it refused. Null means "unknown", which
   *   callers must not mistake for "the user has no presets".
   */
  readCustomPresets(): CustomPreset[] | null {
    if (this.storage === null) {
      return null;
    }
    let text: string | null;
    try {
      text = this.storage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    } catch (error) {
      console.warn('AstroSpike could not read its saved presets:', error);
      return null;
    }
    try {
      return sanitizeCustomPresets(parseStoredJson(text));
    } catch (error) {
      console.warn('AstroSpike could not use its saved presets:', error);
      return null;
    }
  }

  /**
   * Stores the user's custom presets, replacing the stored list. A refusal
   * is logged and otherwise ignored.
   * @param presets The full list to store.
   */
  writeCustomPresets(presets: readonly CustomPreset[]): void {
    if (this.storage === null) {
      return;
    }
    try {
      this.storage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
    } catch (error) {
      console.warn('AstroSpike could not save its presets:', error);
    }
  }
}
