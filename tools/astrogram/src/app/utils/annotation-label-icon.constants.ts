import type { ColoredAnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationLabelIcon } from '../models/annotation-label-view.model';
import { LABEL_ICON_GLYPH_RADIUS, LABEL_ICON_HALF } from './annotation-glyph.constants';
import { buildKindGlyph } from './annotation-glyph.util';
import { buildKindRecord } from './annotation-kind.util';

/**
 * The small type icon of each kind, drawn inside Signal cards and Tag pills.
 * Built once, so a redrawn label shares its icon instead of rebuilding it.
 */
export const LABEL_ICONS: Readonly<Record<ColoredAnnotationKind, AnnotationLabelIcon>> =
  buildKindRecord((kind) => ({
    viewBox: `${-LABEL_ICON_HALF} ${-LABEL_ICON_HALF} ${LABEL_ICON_HALF * 2} ${LABEL_ICON_HALF * 2}`,
    paths: buildKindGlyph(kind, LABEL_ICON_GLYPH_RADIUS),
  }));
