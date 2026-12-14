import { Injectable, computed, inject } from '@angular/core';
import { PresetPickerOption } from '@db-astro-suite/ui';
import {
  SCENE_2D_PRESETS,
  SCENE_3D_PRESETS,
  STARS_2D_PRESETS,
  STARS_3D_PRESETS,
} from '../constants/look-preset.constant';
import { LookPreset, LookPresetGlyph } from '../models/look-preset.model';
import { PanelSection } from '../models/simulation.model';
import { matchingPresetId } from '../utils/look-preset.util';
import { Scene3dService } from './scene3d.service';
import { SimulationService } from './simulation.service';

/**
 * The preset cards at the top of the Scene and Stars tabs: which presets the current mode
 * offers, which one (if any) matches the current sliders, and applying one.
 */
@Injectable({ providedIn: 'root' })
export class LookPresetService {
  private readonly simService = inject(SimulationService);
  private readonly scene3d = inject(Scene3dService);

  /** Scene-tab presets for the current mode, as picker options. */
  readonly sceneOptions = computed<readonly PresetPickerOption[]>(() =>
    this.simService.is3dMode() ? SCENE_3D_PRESETS : SCENE_2D_PRESETS,
  );

  /** Stars-tab presets for the current mode, as picker options. */
  readonly starOptions = computed<readonly PresetPickerOption[]>(() =>
    this.simService.is3dMode() ? STARS_3D_PRESETS : STARS_2D_PRESETS,
  );

  /** Id of the Scene preset matching the current sliders, or null ("Custom"). */
  readonly activeSceneId = computed<string | null>(() =>
    this.simService.is3dMode()
      ? matchingPresetId(SCENE_3D_PRESETS, (key) => this.scene3d.controls[key]())
      : matchingPresetId(SCENE_2D_PRESETS, (key) => this.simService.getControlValue(key)),
  );

  /** Id of the Stars preset matching the current sliders, or null ("Custom"). */
  readonly activeStarId = computed<string | null>(() =>
    this.simService.is3dMode()
      ? matchingPresetId(
          STARS_3D_PRESETS,
          (key) => this.scene3d.controls[key](),
          this.scene3d.hasSharpStars(),
        )
      : matchingPresetId(STARS_2D_PRESETS, (key) => this.simService.getControlValue(key)),
  );

  /** Preview glyph for a preset card in the given tab. */
  glyphFor(section: PanelSection, id: string): LookPresetGlyph {
    const list = this.listFor(section);
    return list.find((preset) => preset.id === id)?.glyph ?? 'classic';
  }

  /** Applies the preset with this id from the given tab. Unknown ids are ignored. */
  apply(section: PanelSection, id: string): void {
    if (this.simService.is3dMode()) {
      const preset = (section === 'scene' ? SCENE_3D_PRESETS : STARS_3D_PRESETS).find(
        (item) => item.id === id,
      );
      if (preset === undefined) return;
      for (const [key, value] of Object.entries(preset.values)) {
        // Object.entries widens keys to string; they come from a Scene3dControlKey record.
        if (value !== undefined) this.scene3d.updateControl(key as keyof typeof preset.values, value);
      }
      if (preset.sharpStars !== undefined) this.scene3d.setSharpStars(preset.sharpStars);
      return;
    }
    const preset = (section === 'scene' ? SCENE_2D_PRESETS : STARS_2D_PRESETS).find(
      (item) => item.id === id,
    );
    if (preset === undefined) return;
    for (const [key, value] of Object.entries(preset.values)) {
      // Object.entries widens keys to string; they come from a ControlKey record.
      if (value !== undefined) this.simService.updateControl(key as keyof typeof preset.values, value);
    }
  }

  /** Presets of the given tab for the current mode. */
  private listFor(section: PanelSection): readonly Pick<LookPreset<string>, 'id' | 'glyph'>[] {
    if (this.simService.is3dMode()) {
      return section === 'scene' ? SCENE_3D_PRESETS : STARS_3D_PRESETS;
    }
    return section === 'scene' ? SCENE_2D_PRESETS : STARS_2D_PRESETS;
  }
}
