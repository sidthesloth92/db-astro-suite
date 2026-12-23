import { Injectable, inject, signal } from '@angular/core';
import { DEFAULT_DARK_THEME_OPACITY } from '../constants/theme-canvas.constants';
import { DEFAULT_ANNOTATION_FILTERS } from '../constants/stellar-map.constants';
import {
  DEFAULT_PREVIEW_SIZE_KEY,
  PREVIEW_SIZES,
  type PreviewSizeKey,
} from '../constants/preview-sizes.constants';
import type { AnnotationColorField, ColoredAnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import { AnnotationStyle, GlobalAnnotationSettings } from '../models/annotation-settings.models';
import { ImageAnnotation } from '../models/annotation.models';
import {
  CardData,
  DEFAULT_FILTERS,
  DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
  StellarMapData,
} from '../models/card-data.model';
import type { CardThemeAccents, CardThemeId } from '../models/card-theme.model';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { AnnotationStyleColorsService } from './annotation-style-colors.service';

@Injectable({
  providedIn: 'root',
})
export class CardDataService {
  private readonly styleColors = inject(AnnotationStyleColorsService);

  readonly cardData = signal<CardData>({
    title: 'NGC 2237 - Rosette Nebula',
    description:
      "The first ever nebula that I shot was the Rosette. Here it is in pink on Valentine's Day 🌹",
    caption:
      "The first ever nebula that I shot was the Rosette. I still remember looking at the first frame as it came through in disbelief, as to how to the naked eye I couldn't see anything but it was just right there hidden among the stars.",
    date: new Date().toISOString().split('T')[0],
    location: 'Irving, Texas',
    author: '@astrogram',
    filters: JSON.parse(JSON.stringify(DEFAULT_FILTERS)),
    equipment: [
      { icon: '🔭', label: 'Telescope', value: 'Askar 103 APO' },
      { icon: '📷', label: 'Camera', value: 'ZWO ASI2600MM Air' },
      { icon: '🏗️', label: 'Mount', value: 'Sky-Watcher Wave 150i' },
      { icon: '🎯', label: 'Guide Scope and Camera', value: 'SVBony SV106 60mm+ ASI120MM Mini' },
      { icon: '🌈', label: 'Filters', value: 'Astronomik MaxFR 6nm SHO' },
    ],
    software: [
      { icon: '💻', label: 'Computer', name: 'ASIAIR' },
      { icon: '⚙️', label: 'Editing', name: 'PixInsight + Photoshop' },
      { icon: '✨', label: 'Processing', name: 'Seti Astro Suite' },
    ],
    bortleScale: 9,
    pixelSize: 3.76, // ASI2600MM pixel size
    focalLength: null,
    accentColor: '#ff2d95',
    accentColorRgb: '255, 45, 149',
    secondaryAccentColor: '#00E5FF',
    cardOpacity: DEFAULT_DARK_THEME_OPACITY,
    backgroundImage: 'assets/img/rosette.jpg',
    aspectRatio: '3:4',
    cardTheme: 'original',
    hashtags: '#space #astrophotography',
    annotations: [],
  });

  readonly activeMode = signal<'infographic' | 'stellar-map'>('infographic');

  /**
   * Currently selected preview-size preset key. The matching `aspectRatio`
   * is mirrored into `cardData` / `stellarMapData` by `setPreviewSize()`.
   */
  readonly previewSizeKey = signal<PreviewSizeKey>(DEFAULT_PREVIEW_SIZE_KEY);

  /**
   * Requested export format. Drives `BaseCardPreviewComponent.exportCard()` —
   * defaults to `'jpeg'` to preserve historical behaviour.
   */
  readonly exportFormat = signal<'jpeg' | 'png' | 'webp'>('jpeg');

  readonly stellarMapData = signal<StellarMapData>(this.createStellarMapDefaults());

  /**
   * Transient UI selection — lives outside StellarMapData because selection
   * is ephemeral view state, not part of the persisted document model.
   */
  readonly selectedAnnotationId = signal<string | null>(null);

  selectAnnotation(id: string | null) {
    this.selectedAnnotationId.set(id);
  }

  /**
   * Returns the Stellar map to its starting state: no image or objects, and
   * the default filters, display and style settings, with nothing selected.
   * The chosen label style and "Size labels by importance" are kept, and the
   * colours go back to that style's starting colours, as if it had just been
   * picked. Settings shared with the Infographics card (preview size, export
   * format) are left as they are.
   */
  resetStellarMap(): void {
    const { labelStyle, sizeLabelsByImportance } = this.stellarMapData().globalAnnotationSettings;
    this.selectedAnnotationId.set(null);
    this.stellarMapData.set(this.createStellarMapDefaults(labelStyle, sizeLabelsByImportance));
  }

  /**
   * A fresh Stellar map document with every option at its default (new
   * objects each call), drawn in the given label style with its starting
   * colours.
   *
   * @param labelStyle The label style to start with.
   * @param sizeLabelsByImportance Whether labels are sized by importance.
   */
  private createStellarMapDefaults(
    labelStyle: AnnotationLabelStyle = DEFAULT_GLOBAL_ANNOTATION_SETTINGS.labelStyle,
    sizeLabelsByImportance: boolean = DEFAULT_GLOBAL_ANNOTATION_SETTINGS.sizeLabelsByImportance,
  ): StellarMapData {
    // A token that cannot be read starts on the default global colour instead.
    const colors = this.styleColors.startingColors(labelStyle, DEFAULT_GLOBAL_ANNOTATION_SETTINGS);
    return {
      backgroundImage: null,
      rawFile: null,
      // Default to source-image dimensions so the uploaded stellar image is
      // shown at its natural aspect, and exported at its native size, out
      // of the box.
      aspectRatio: 'auto',
      annotations: [],
      filters: { ...DEFAULT_ANNOTATION_FILTERS },
      globalAnnotationSettings: {
        ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
        labelStyle,
        sizeLabelsByImportance,
        color: colors.global.color,
        labelColor: colors.global.labelColor,
      },
      kindStyles: colors.kindStyles,
    };
  }

  /**
   * Switches every label on the map to another label style and writes that
   * style's starting colours into the global and type colours, the way
   * picking a card theme sets its accent. Colours an object has of its own
   * are kept, and later edits to any colour still win. While "Use one color"
   * is on it stays on: every type takes the new style's colour, and the
   * style's type colours come back when it is switched off.
   */
  setLabelStyle(style: AnnotationLabelStyle): void {
    const colors = this.styleColors.startingColors(style, DEFAULT_GLOBAL_ANNOTATION_SETTINGS);
    this.stellarMapData.update((d) => {
      const isOneColor = !!d.kindStylesBeforeOneColor;
      return {
        ...d,
        globalAnnotationSettings: {
          ...d.globalAnnotationSettings,
          labelStyle: style,
          color: colors.global.color,
          labelColor: colors.global.labelColor,
        },
        kindStyles: isOneColor ? buildKindStyles(() => ({ ...colors.global })) : colors.kindStyles,
        kindStylesBeforeOneColor: isOneColor ? colors.kindStyles : null,
      };
    });
  }

  updateGlobalAnnotationSettings(patch: Partial<GlobalAnnotationSettings>) {
    this.stellarMapData.update((d) => ({
      ...d,
      globalAnnotationSettings: { ...d.globalAnnotationSettings, ...patch },
    }));
  }

  /**
   * Sets both the ring and the label colour of one annotation kind. The map
   * then no longer has one colour, so "Use one color" switches off, keeping
   * the colours as they now are.
   */
  updateKindColor(kind: ColoredAnnotationKind, hex: string): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: { ...d.kindStyles, [kind]: { color: hex, labelColor: hex } },
      kindStylesBeforeOneColor: null,
    }));
  }

  /**
   * Sets one colour (ring or label) of one annotation kind, leaving the other
   * as it is. Switches "Use one color" off, like `updateKindColor`.
   */
  updateKindColorField(kind: ColoredAnnotationKind, field: AnnotationColorField, hex: string): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: { ...d.kindStyles, [kind]: { ...d.kindStyles[kind], [field]: hex } },
      kindStylesBeforeOneColor: null,
    }));
  }

  /**
   * Sets the global ring or label colour (the Circle and Label colours of the
   * Style panel) and draws the whole map in one colour, as "Use one color"
   * does: the picked colour is stored, and every annotation kind takes the
   * global ring and label colour. If "Use one color" was off it is now on,
   * with the type colours as they were remembered first; if it was on, what
   * is remembered stays. Switching it off afterwards brings those type
   * colours back. Any colour an object has of its own is kept.
   */
  applyColorToAllKinds(field: AnnotationColorField, hex: string): void {
    this.stellarMapData.update((d) => {
      const globalAnnotationSettings = { ...d.globalAnnotationSettings, [field]: hex };
      const { color, labelColor } = globalAnnotationSettings;
      return {
        ...d,
        globalAnnotationSettings,
        kindStyles: buildKindStyles(() => ({ color, labelColor })),
        kindStylesBeforeOneColor: d.kindStylesBeforeOneColor ?? d.kindStyles,
      };
    });
  }

  /**
   * Switches "Use one color" on or off. On: the type colours are remembered
   * and every annotation kind takes the current global ring and label colour
   * (the Circle and Label colours of the Style panel), so the whole map is
   * drawn in one colour. Off: the remembered type colours come back. Any
   * colour an object has of its own is kept either way.
   */
  toggleOneKindColor(): void {
    this.stellarMapData.update((d) => {
      const saved = d.kindStylesBeforeOneColor;
      if (saved) {
        return { ...d, kindStyles: saved, kindStylesBeforeOneColor: null };
      }
      const { color, labelColor } = d.globalAnnotationSettings;
      return {
        ...d,
        kindStyles: buildKindStyles(() => ({ color, labelColor })),
        kindStylesBeforeOneColor: d.kindStyles,
      };
    });
  }

  /**
   * Restores every annotation kind to the starting colours of the current
   * label style: each type in its own palette colour. A colour whose theme token cannot be read
   * falls back to the current global colours. Switches "Use one color" off.
   * The global colours and any colour an object has of its own are left as
   * they are.
   */
  resetKindColors(): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStylesBeforeOneColor: null,
      kindStyles: this.styleColors.startingColors(
        d.globalAnnotationSettings.labelStyle,
        d.globalAnnotationSettings,
      ).kindStyles,
    }));
  }

  updateAnnotationStyle(id: string, patch: Partial<AnnotationStyle>) {
    this.stellarMapData.update((d) => ({
      ...d,
      annotations: d.annotations.map((ann) =>
        ann.id === id ? { ...ann, style: { ...(ann.style ?? {}), ...patch } } : ann,
      ),
    }));
  }

  /** Immutably repositions an annotation, clamping both axes to [0, 100]. */
  updateAnnotationPosition(id: string, xPercent: number, yPercent: number) {
    const clamped = {
      xPercent: Math.min(100, Math.max(0, xPercent)),
      yPercent: Math.min(100, Math.max(0, yPercent)),
    };
    this.stellarMapData.update((d) => ({
      ...d,
      annotations: d.annotations.map((ann) => (ann.id === id ? { ...ann, ...clamped } : ann)),
    }));
  }

  clearAnnotationStyleField(id: string, field: keyof AnnotationStyle) {
    this.stellarMapData.update((d) => ({
      ...d,
      annotations: d.annotations.map((ann) => {
        if (ann.id !== id || !ann.style) return ann;
        const { [field]: _removed, ...rest } = ann.style;
        return {
          ...ann,
          // safe: all AnnotationStyle fields are optional; a partial spread always satisfies the interface
          style: Object.keys(rest).length > 0 ? (rest as AnnotationStyle) : undefined,
        };
      }),
    }));
  }

  removeAnnotation(id: string) {
    this.selectedAnnotationId.set(null);
    this.stellarMapData.update((d) => ({
      ...d,
      annotations: d.annotations.filter((ann) => ann.id !== id),
    }));
  }

  resetAnnotationStyle(id: string, snapshot: AnnotationStyle | undefined) {
    this.stellarMapData.update((d) => ({
      ...d,
      annotations: d.annotations.map((ann) =>
        ann.id === id ? { ...ann, style: snapshot ? { ...snapshot } : undefined } : ann,
      ),
    }));
  }

  addAnnotation(ann: ImageAnnotation) {
    this.stellarMapData.update((d) => ({ ...d, annotations: [...d.annotations, ann] }));
    this.selectedAnnotationId.set(ann.id);
  }

  /**
   * Switches the preview to a named size preset, mirroring its `aspectRatio`
   * into the active mode's data signal so the preview surface reshapes
   * immediately. Single source of truth for both the toolbar dropdown and
   * the Style inspector's format picker — both call through here.
   */
  setPreviewSize(key: PreviewSizeKey) {
    const meta = PREVIEW_SIZES[key];
    if (!meta) return;
    this.previewSizeKey.set(key);
    // Layout preset only affects the infographic card. Stellar-map keeps
    // its own aspect (defaults to `auto` = uploaded image's natural size)
    // so picking 1080×1080 here doesn't crop the stellar image.
    this.cardData.update((data) => ({ ...data, aspectRatio: meta.ratio }));
  }

  /**
   * Selects a card theme and applies its defaults. Accents and the opacity
   * are passed in by the caller so this service never depends on the theme
   * registry (which imports theme components). Later manual edits in the
   * Color section still win.
   */
  setCardTheme(id: CardThemeId, accents: CardThemeAccents, cardOpacity: number) {
    this.cardData.update((data) => ({
      ...data,
      cardTheme: id,
      accentColor: accents.accentColor,
      accentColorRgb: accents.accentColorRgb,
      secondaryAccentColor: accents.secondaryAccentColor,
      cardOpacity,
    }));
  }

  updateData(newData: Partial<CardData>) {
    this.cardData.update((data) => ({ ...data, ...newData }));
  }

  // Helper method for nested updates to maintain immutability and trigger signals
  mutateData(mutator: (data: CardData) => void) {
    this.cardData.update((data) => {
      const cloned = JSON.parse(JSON.stringify(data)); // Deep clone to break references
      mutator(cloned);
      return cloned;
    });
  }
}
