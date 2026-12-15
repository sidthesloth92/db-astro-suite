import {
  CUSTOM_PRESET_LIMIT,
  CUSTOM_PRESET_NAME_MAX_LENGTH,
} from '../constants/custom-preset.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { isRecord, sanitizeLook } from './editor-look.util';

/**
 * Parses stored JSON without throwing: text that is missing or is not JSON
 * reads as `undefined`.
 * @param text The stored text, or null when nothing is stored.
 */
export function parseStoredJson(text: string | null): unknown {
  if (text === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    // Stored text that is not JSON was damaged or written by something else.
    // It is unreadable by definition, so it is treated as absent.
    return undefined;
  }
}

/**
 * Turns untrusted stored data into the list of custom presets. Entries that
 * cannot be repaired are dropped one by one, so one damaged preset never
 * costs the user the others.
 * @param raw The parsed stored value.
 */
export function sanitizeCustomPresets(raw: unknown): CustomPreset[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const presets: CustomPreset[] = [];
  const seenIds = new Set<string>();
  for (const entry of raw) {
    if (!isRecord(entry)) {
      continue;
    }
    const id = entry['id'];
    const name = normalizePresetName(entry['name']);
    const look = sanitizeLook(entry['look']);
    if (typeof id !== 'string' || id.length === 0 || seenIds.has(id) || name === null || look === null) {
      continue;
    }
    seenIds.add(id);
    presets.push({ id, name, look: { ...look, customPresetId: id } });
    if (presets.length === CUSTOM_PRESET_LIMIT) {
      break;
    }
  }
  return presets;
}

/**
 * Tidies a preset name: surrounding space trimmed, inner runs of space
 * collapsed, cut to the longest allowed length.
 * @param value The name as typed or as stored.
 * @returns The tidy name, or null when nothing is left of it.
 */
export function normalizePresetName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const name = value.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_PRESET_NAME_MAX_LENGTH).trim();
  return name.length > 0 ? name : null;
}

/**
 * Builds an identifier for a new custom preset: unique enough among one
 * user's handful of presets without needing a secure context.
 */
export function newCustomPresetId(): string {
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
