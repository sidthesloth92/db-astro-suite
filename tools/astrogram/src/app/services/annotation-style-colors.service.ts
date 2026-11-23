import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { DEFAULT_ANNOTATION_LABEL_STYLE } from '../constants/annotation-label-style.constants';
import type { AnnotationKindStyle } from '../models/annotation-kind.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationStyleColors } from '../models/annotation-style-colors.model';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { normalizeHexColor } from '../utils/hex-color.util';
import { AnnotationPaletteService } from './annotation-palette.service';
import { ANNOTATION_STYLE_COLOR_SCHEMES } from './annotation-style-colors.constants';

/**
 * The colours each annotation label style starts with, read from the theme
 * tokens and handed out as plain `#rrggbb` strings. Picking a style writes
 * them into the colour settings, the way picking a card theme sets its
 * accent; later manual edits still win.
 *
 * Stateless: every call reads the tokens again. A token that cannot be read
 * falls back to the caller's colours, so no hex value is duplicated in app
 * code. The styles that colour by type take the type colours from
 * `AnnotationPaletteService`.
 */
@Injectable({ providedIn: 'root' })
export class AnnotationStyleColorsService {
  private readonly document = inject(DOCUMENT);
  private readonly palette = inject(AnnotationPaletteService);

  /**
   * The starting colours of a label style: the global ring and label colour,
   * and the colour of every object type.
   *
   * @param style The label style.
   * @param fallback Colours used for any token that cannot be read,
   *   normally the default global annotation colours.
   */
  startingColors(style: AnnotationLabelStyle, fallback: AnnotationKindStyle): AnnotationStyleColors {
    // A style the app does not know (a state saved by another version) starts
    // like the default style.
    const scheme =
      ANNOTATION_STYLE_COLOR_SCHEMES[style] ??
      ANNOTATION_STYLE_COLOR_SCHEMES[DEFAULT_ANNOTATION_LABEL_STYLE];
    const view = this.document.defaultView;
    const rootStyle = view ? view.getComputedStyle(this.document.documentElement) : null;
    const read = (token: string): string | null =>
      rootStyle ? normalizeHexColor(rootStyle.getPropertyValue(token)) : null;
    const global: AnnotationKindStyle = {
      color: read(scheme.ringToken) ?? fallback.color,
      labelColor: read(scheme.textToken) ?? fallback.labelColor,
    };
    return {
      global,
      kindStyles: scheme.isByType
        ? this.palette.kindStyles(fallback)
        : buildKindStyles(() => ({ ...global })),
    };
  }
}
