import { CONTROLS } from '../constants/controls.constants';
import {
  DEFAULT_PRESET_ID,
  DIFFUSION_PRESET_SEED_AMOUNT,
  SPIKE_PRESETS,
} from '../constants/spike-presets.constants';
import { DiffusionModeSnapshot } from '../models/diffusion-mode-snapshot.model';
import { EditorControlKey } from '../models/editor-controls.model';
import { EditorLook } from '../models/editor-look.model';
import { SpikePresetId } from '../models/spike-preset.model';

/**
 * The look a first-time visitor gets: the default preset with every slider at
 * its initial value.
 */
export function defaultLook(): EditorLook {
  return {
    presetId: DEFAULT_PRESET_ID,
    spikeCount: SPIKE_PRESETS[DEFAULT_PRESET_ID].spikeCount,
    controls: {
      stars: CONTROLS.stars.initial,
      length: CONTROLS.length.initial,
      chroma: CONTROLS.chroma.initial,
      glow: CONTROLS.glow.initial,
      mist: CONTROLS.mist.initial,
      brightness: CONTROLS.brightness.initial,
      rotation: CONTROLS.rotation.initial,
    },
    diffusionSnapshot: null,
    customPresetId: null,
  };
}

/**
 * The look a built-in preset gives when picked from the defaults: its own arm
 * count with every slider at its initial value. Picking Diffusion also zeroes
 * Length and seeds Glow (see `SpikeEditorService.applyPreset`), so its stock
 * look does the same. A look that differs from this is an edited built-in,
 * which the preset picker offers to save.
 * @param presetId The built-in preset.
 */
export function stockLook(presetId: SpikePresetId): EditorLook {
  const base = defaultLook();
  const look: EditorLook = {
    ...base,
    presetId,
    spikeCount: SPIKE_PRESETS[presetId].spikeCount,
  };
  if (presetId !== 'diffusion') {
    return look;
  }
  return {
    ...look,
    controls: {
      ...base.controls,
      length: 0,
      glow: base.controls.glow === 0 ? DIFFUSION_PRESET_SEED_AMOUNT : base.controls.glow,
    },
    diffusionSnapshot: {
      length: base.controls.length,
      glow: base.controls.glow,
      brightness: base.controls.brightness,
    },
  };
}

/** True for a plain object whose fields can be inspected. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when the value names one of the built-in presets. */
function isPresetId(value: unknown): value is SpikePresetId {
  // Matched against the preset ids themselves, so a stored name such as
  // "constructor" can never pass as a preset.
  return typeof value === 'string' && Object.keys(SPIKE_PRESETS).includes(value);
}

/**
 * Reads one slider value from untrusted data: a finite number is clamped to
 * the slider's range, anything else becomes the slider's initial value.
 */
function controlValue(key: EditorControlKey, value: unknown): number {
  const { min, max, initial } = CONTROLS[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return initial;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns untrusted data (a stored look read back from the browser) into a
 * look the editor can safely apply.
 *
 * Stored data outlives the release that wrote it and can be edited by hand,
 * so nothing in it is taken on trust: an unknown preset rejects the whole
 * look, and every other field is repaired on its own, so a single bad value
 * never costs the user the rest of their settings.
 *
 * A look in the Diffusion mode always comes back with something to restore
 * on leaving it. Without that, leaving the mode would keep its zeroed Length
 * and the spike preset would show no spikes.
 *
 * @param raw The data to read.
 * @returns The repaired look, or null when it cannot be used at all.
 */
export function sanitizeLook(raw: unknown): EditorLook | null {
  if (!isRecord(raw) || !isPresetId(raw['presetId'])) {
    return null;
  }
  const presetId = raw['presetId'];
  const storedControls = isRecord(raw['controls']) ? raw['controls'] : {};
  const controls: Record<EditorControlKey, number> = {
    stars: controlValue('stars', storedControls['stars']),
    length: controlValue('length', storedControls['length']),
    chroma: controlValue('chroma', storedControls['chroma']),
    glow: controlValue('glow', storedControls['glow']),
    mist: controlValue('mist', storedControls['mist']),
    brightness: controlValue('brightness', storedControls['brightness']),
    rotation: controlValue('rotation', storedControls['rotation']),
  };
  const storedCount = raw['spikeCount'];
  const storedCustomId = raw['customPresetId'];
  return {
    presetId,
    spikeCount: storedCount === 4 || storedCount === 6 ? storedCount : SPIKE_PRESETS[presetId].spikeCount,
    controls,
    diffusionSnapshot:
      presetId === 'diffusion' ? diffusionSnapshotFrom(raw['diffusionSnapshot'], controls) : null,
    customPresetId:
      typeof storedCustomId === 'string' && storedCustomId.length > 0 ? storedCustomId : null,
  };
}

/**
 * Reads what the Diffusion mode restores on leaving. Missing values fall back
 * to the sliders' initial Length and Glow and to the look's own Brightness,
 * which is what leaving the mode would restore for someone who entered it
 * from an untouched spike preset.
 */
function diffusionSnapshotFrom(
  raw: unknown,
  controls: Readonly<Record<EditorControlKey, number>>,
): DiffusionModeSnapshot {
  const stored = isRecord(raw) ? raw : {};
  const has = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
  return {
    length: has(stored['length']) ? controlValue('length', stored['length']) : CONTROLS.length.initial,
    glow: has(stored['glow']) ? controlValue('glow', stored['glow']) : CONTROLS.glow.initial,
    brightness: has(stored['brightness'])
      ? controlValue('brightness', stored['brightness'])
      : controls.brightness,
  };
}

/**
 * True when two looks render the same: same preset, arm count and slider
 * values. Which custom preset a look came from, and what the Diffusion mode
 * would restore on leaving, do not change the picture and are not compared.
 * @param a One look.
 * @param b The other look.
 */
export function isSameLook(a: EditorLook, b: EditorLook): boolean {
  return (
    a.presetId === b.presetId &&
    a.spikeCount === b.spikeCount &&
    a.controls.stars === b.controls.stars &&
    a.controls.length === b.controls.length &&
    a.controls.chroma === b.controls.chroma &&
    a.controls.glow === b.controls.glow &&
    a.controls.mist === b.controls.mist &&
    a.controls.brightness === b.controls.brightness &&
    a.controls.rotation === b.controls.rotation
  );
}
