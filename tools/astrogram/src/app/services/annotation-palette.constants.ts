import type { ColoredAnnotationKind } from '../models/annotation-kind.model';

/**
 * Theme token (CSS custom property on the document root) that holds the
 * default colour of each annotation kind. The hex values themselves live only
 * in `libs/theme/tokens.css`.
 */
export const ANNOTATION_KIND_COLOR_TOKENS: Readonly<Record<ColoredAnnotationKind, string>> = {
  galaxy: '--db-color-ann-galaxy',
  'open-cluster': '--db-color-ann-open-cluster',
  'globular-cluster': '--db-color-ann-globular-cluster',
  'planetary-nebula': '--db-color-ann-planetary',
  nebula: '--db-color-ann-nebula',
  'supernova-remnant': '--db-color-ann-supernova-remnant',
  quasar: '--db-color-ann-quasar',
  star: '--db-color-ann-star',
  'galaxy-cluster': '--db-color-ann-galaxy-cluster',
};
