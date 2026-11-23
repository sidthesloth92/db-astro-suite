import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationStyleColorScheme } from '../models/annotation-style-colors.model';

/** Prefix of the annotation colour tokens in `libs/theme/tokens.css`. */
const TOKEN = '--db-color-ann-';

/**
 * Starting colours of each label style, as theme tokens (the hex values live
 * only in `libs/theme/tokens.css`). Minimal: a pale cyan ring and white text
 * for everything. Atlas: one warm ink. Callout: white. Signal and Tag: every
 * type in its own palette colour, custom circles in white.
 */
export const ANNOTATION_STYLE_COLOR_SCHEMES: Readonly<
  Record<AnnotationLabelStyle, AnnotationStyleColorScheme>
> = {
  minimal: { ringToken: `${TOKEN}minimal-ring`, textToken: `${TOKEN}minimal-text`, isByType: false },
  atlas: { ringToken: `${TOKEN}atlas-ink`, textToken: `${TOKEN}atlas-ink`, isByType: false },
  callout: { ringToken: `${TOKEN}callout-ink`, textToken: `${TOKEN}callout-ink`, isByType: false },
  signal: { ringToken: `${TOKEN}untyped`, textToken: `${TOKEN}untyped`, isByType: true },
  tag: { ringToken: `${TOKEN}untyped`, textToken: `${TOKEN}untyped`, isByType: true },
};
