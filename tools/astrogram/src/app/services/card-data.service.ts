import { Injectable, inject, signal } from '@angular/core';
import { DEFAULT_DARK_THEME_OPACITY } from '../constants/theme-canvas.constants';
import {
  DEFAULT_PREVIEW_SIZE_KEY,
  PREVIEW_SIZES,
  type PreviewSizeKey,
} from '../constants/preview-sizes.constants';
import type { AnnotationColorField, ColoredAnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationRevealRequest } from '../models/annotation-reveal-request.model';
import { AnnotationStyle, GlobalAnnotationSettings } from '../models/annotation-settings.models';
import { ImageAnnotation } from '../models/annotation.models';
import {
  AnnotationFilters,
  CardData,
  DEFAULT_FILTERS,
  DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
  StellarMapData,
} from '../models/card-data.model';
import type { CardThemeAccents, CardThemeId } from '../models/card-theme.model';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { isAnnotationShown, revealAnnotationFilters } from '../utils/annotation-visibility.util';
import { AnnotationPaletteService } from './annotation-palette.service';

@Injectable({
  providedIn: 'root',
})
export class CardDataService {
  private readonly annotationPalette = inject(AnnotationPaletteService);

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

  readonly stellarMapData = signal<StellarMapData>({
    backgroundImage: null,
    rawFile: null,
    // Default to source-image dimensions so the uploaded stellar image is
    // shown at its natural aspect — and exported at its native size — out
    // of the box. Users can switch to a fixed preset (1:1, 4:5, etc.) via
    // the Layout panel if they want a social-media crop.
    aspectRatio: 'auto',
    annotations: [],
    filters: {
      // Off by default: most galaxies in a frame only have a survey number
      // (PGC), and hiding them left users unable to find them.
      onlyNamed: false,
      // On by default: a catalogued galaxy or quasar that left no light in
      // the picture is clutter. It never hides an object the server did not
      // measure.
      onlyDetected: true,
      showMessier: true,
      showNGC: true,
      showIC: true,
      showCaldwell: true,
      showSharpless: true,
      showAbellClusters: true,
      showGalaxies: true,
      showOpenClusters: true,
      showGlobularClusters: true,
      showPlanetaryNebulae: true,
      showNebulae: true,
      // Quasars and anonymous field stars are opt-in: on a wide field they
      // outnumber everything else and bury the deep-sky targets.
      showQuasars: false,
      showNamedStars: true,
      showHDStars: true,
      showFieldStars: false,
      maxStarMagnitude: 7,
    },
    globalAnnotationSettings: { ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS },
    // Seeded from the theme palette. Any kind whose token cannot be read
    // starts on the global annotation colour instead.
    kindStyles: this.annotationPalette.kindStyles(DEFAULT_GLOBAL_ANNOTATION_SETTINGS),
  });

  /**
   * Transient UI selection — lives outside StellarMapData because selection
   * is ephemeral view state, not part of the persisted document model.
   */
  readonly selectedAnnotationId = signal<string | null>(null);

  selectAnnotation(id: string | null) {
    this.selectedAnnotationId.set(id);
  }

  /**
   * The latest request to point the user at an annotation ("Find"), or null
   * when there has been none. Transient view state, like the selection: the
   * map pans to the object and the phone shell clears the sheet off it.
   */
  readonly revealRequest = signal<AnnotationRevealRequest | null>(null);

  /** Applies a partial change to the annotation filters, leaving the other filters as they are. */
  updateAnnotationFilters(patch: Partial<AnnotationFilters>): void {
    this.stellarMapData.update((d) => ({ ...d, filters: { ...d.filters, ...patch } }));
  }

  /**
   * Points the user at one annotation: selects it, changes the filters just
   * enough for it to be drawn when they hide it (see
   * `revealAnnotationFilters`), and publishes a reveal request so the map
   * brings it into view. Does nothing at all (no filter change, no selection,
   * no request) for an id that is not on the map, or for an annotation the
   * allowed filter changes still cannot draw.
   */
  revealAnnotation(id: string): void {
    const data = this.stellarMapData();
    const annotation = data.annotations.find((candidate) => candidate.id === id);
    if (!annotation) {
      return;
    }
    const filters = revealAnnotationFilters(annotation, data.filters);
    if (!isAnnotationShown(annotation, filters)) {
      return;
    }
    if (filters !== data.filters) {
      this.stellarMapData.update((d) => ({ ...d, filters }));
    }
    this.selectedAnnotationId.set(id);
    this.revealRequest.set({ annotationId: id });
  }

  updateGlobalAnnotationSettings(patch: Partial<GlobalAnnotationSettings>) {
    this.stellarMapData.update((d) => ({
      ...d,
      globalAnnotationSettings: { ...d.globalAnnotationSettings, ...patch },
    }));
  }

  /** Sets both the ring and the label colour of one annotation kind. */
  updateKindColor(kind: ColoredAnnotationKind, hex: string): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: { ...d.kindStyles, [kind]: { color: hex, labelColor: hex } },
    }));
  }

  /** Sets one colour (ring or label) of one annotation kind, leaving the other as it is. */
  updateKindColorField(kind: ColoredAnnotationKind, field: AnnotationColorField, hex: string): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: { ...d.kindStyles, [kind]: { ...d.kindStyles[kind], [field]: hex } },
    }));
  }

  /** Gives every annotation kind the same ring or label colour. */
  applyColorToAllKinds(field: AnnotationColorField, hex: string): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: buildKindStyles((kind) => ({ ...d.kindStyles[kind], [field]: hex })),
    }));
  }

  /**
   * Restores every annotation kind to its default palette colour. A kind whose
   * theme token cannot be read falls back to the current global colours.
   */
  resetKindColors(): void {
    this.stellarMapData.update((d) => ({
      ...d,
      kindStyles: this.annotationPalette.kindStyles(d.globalAnnotationSettings),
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
