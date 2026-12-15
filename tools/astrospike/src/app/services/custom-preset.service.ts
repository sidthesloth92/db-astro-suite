import { computed, inject, Injectable, signal } from '@angular/core';
import { CUSTOM_PRESET_LIMIT } from '../constants/custom-preset.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { EditorLook } from '../models/editor-look.model';
import { newCustomPresetId, normalizePresetName } from '../utils/custom-preset.util';
import { PresetStorageService } from './preset-storage.service';

/**
 * @class CustomPresetService
 * @description
 * Holds the looks the user saved under their own names, and keeps them
 * stored between visits.
 *
 * @responsibilities
 * - Load the stored presets at start-up, and again before every change
 * - Save a look under a name, replacing the preset that already has it
 * - Update a preset with the look on screen
 * - Delete a preset
 * - Store the list after every change
 */
@Injectable({ providedIn: 'root' })
export class CustomPresetService {
  private readonly presetStorage = inject(PresetStorageService);

  /** The user's presets, in the order they were first saved. */
  public readonly presets = signal<readonly CustomPreset[]>(
    this.presetStorage.readCustomPresets() ?? [],
  );

  /** True while there is room for one more preset. */
  public readonly hasRoom = computed(() => this.presets().length < CUSTOM_PRESET_LIMIT);

  /**
   * Finds a preset by id.
   * @param id The preset's id, or null.
   * @returns The preset, or null when the id is null or unknown.
   */
  find(id: string | null): CustomPreset | null {
    if (id === null) {
      return null;
    }
    return this.presets().find((preset) => preset.id === id) ?? null;
  }

  /**
   * Finds the preset that already carries a name, ignoring letter case.
   * @param name The name to look for.
   */
  findByName(name: string): CustomPreset | null {
    const wanted = normalizePresetName(name)?.toLowerCase() ?? null;
    if (wanted === null) {
      return null;
    }
    return this.presets().find((preset) => preset.name.toLowerCase() === wanted) ?? null;
  }

  /**
   * Saves a look under a name. A name already in use (ignoring letter case)
   * replaces that preset's look and keeps its place in the list, which is how
   * a preset is updated.
   *
   * @param name The name the user typed.
   * @param look The look to save.
   * @returns The saved preset, or null when the name is empty or the list is
   *   full and the name is new.
   */
  save(name: string, look: EditorLook): CustomPreset | null {
    const tidyName = normalizePresetName(name);
    if (tidyName === null) {
      return null;
    }
    this.refreshFromStorage();
    const existing = this.findByName(tidyName);
    if (existing === null && !this.hasRoom()) {
      return null;
    }
    const id = existing?.id ?? newCustomPresetId();
    const saved: CustomPreset = { id, name: tidyName, look: { ...look, customPresetId: id } };
    this.presets.update((presets) =>
      existing === null
        ? [...presets, saved]
        : presets.map((preset) => (preset.id === id ? saved : preset)),
    );
    this.presetStorage.writeCustomPresets(this.presets());
    return saved;
  }

  /**
   * Replaces a preset's look with a new one, keeping its name and its place
   * in the list.
   * @param id The preset to update.
   * @param look The look to store in it.
   * @returns The updated preset, or null when the id is unknown (deleted in
   *   another tab, for example).
   */
  update(id: string, look: EditorLook): CustomPreset | null {
    this.refreshFromStorage();
    const existing = this.find(id);
    if (existing === null) {
      return null;
    }
    const updated: CustomPreset = { ...existing, look: { ...look, customPresetId: id } };
    this.presets.update((presets) =>
      presets.map((preset) => (preset.id === id ? updated : preset)),
    );
    this.presetStorage.writeCustomPresets(this.presets());
    return updated;
  }

  /**
   * Deletes a preset. An unknown id changes nothing.
   * @param id The preset to delete.
   */
  remove(id: string): void {
    this.refreshFromStorage();
    if (this.find(id) === null) {
      return;
    }
    this.presets.update((presets) => presets.filter((preset) => preset.id !== id));
    this.presetStorage.writeCustomPresets(this.presets());
  }

  /**
   * Picks up presets saved in another tab since this one last looked. Every
   * change is applied on top of what is stored right now, so two open tabs
   * never overwrite each other's presets. With no readable storage the list
   * in memory is kept as it is.
   */
  private refreshFromStorage(): void {
    const stored = this.presetStorage.readCustomPresets();
    if (stored !== null) {
      this.presets.set(stored);
    }
  }
}
