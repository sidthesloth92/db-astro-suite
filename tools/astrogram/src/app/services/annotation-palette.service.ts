import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import type { AnnotationKindStyle, AnnotationKindStyles } from '../models/annotation-kind.model';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { normalizeHexColor } from '../utils/hex-color.util';
import { ANNOTATION_KIND_COLOR_TOKENS } from './annotation-palette.constants';

/**
 * Default colour of each annotation kind, read from the theme tokens
 * (`--db-color-ann-*` in `libs/theme/tokens.css`) and handed out as plain
 * `#rrggbb` strings, the form the map renderer and the image exporter need.
 *
 * Stateless: every call reads the tokens from the document root again. A
 * token that cannot be read (the theme stylesheet is not loaded, there is no
 * window, or its value is not a hex or `rgb()` colour) is replaced by the
 * caller's fallback colour, so the palette hex values are never duplicated in
 * app code. Because nothing is remembered, a token that becomes readable later
 * is picked up by the next call (for example "Reset type colors").
 */
@Injectable({ providedIn: 'root' })
export class AnnotationPaletteService {
  private readonly document = inject(DOCUMENT);

  /**
   * The default ring and label colour of every kind.
   *
   * @param fallback Colours used for any kind whose token cannot be read,
   *   normally the global annotation colours.
   */
  kindStyles(fallback: AnnotationKindStyle): AnnotationKindStyles {
    const view = this.document.defaultView;
    const rootStyle = view ? view.getComputedStyle(this.document.documentElement) : null;
    return buildKindStyles((kind) => {
      const hex = rootStyle
        ? normalizeHexColor(rootStyle.getPropertyValue(ANNOTATION_KIND_COLOR_TOKENS[kind]))
        : null;
      return hex
        ? { color: hex, labelColor: hex }
        : { color: fallback.color, labelColor: fallback.labelColor };
    });
  }
}
