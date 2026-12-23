import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationStyleColorScheme } from '../models/annotation-style-colors.model';

/** Prefix of the annotation colour tokens in `libs/theme/tokens.css`. */
const TOKEN = '--db-color-ann-';

/**
 * Global colours of each label style, as theme tokens (the hex values live
 * only in `libs/theme/tokens.css`): the colour of custom circles, and the one
 * colour "Use one color" gives every type. Minimal: a pale cyan ring and
 * white text. Atlas: one warm ink. Callout: white. Signal and Tag: white.
 * Every style starts each object type in its own palette colour.
 */
export const ANNOTATION_STYLE_COLOR_SCHEMES: Readonly<
  Record<AnnotationLabelStyle, AnnotationStyleColorScheme>
> = {
  minimal: { ringToken: `${TOKEN}minimal-ring`, textToken: `${TOKEN}minimal-text` },
  atlas: { ringToken: `${TOKEN}atlas-ink`, textToken: `${TOKEN}atlas-ink` },
  callout: { ringToken: `${TOKEN}callout-ink`, textToken: `${TOKEN}callout-ink` },
  signal: { ringToken: `${TOKEN}untyped`, textToken: `${TOKEN}untyped` },
  tag: { ringToken: `${TOKEN}untyped`, textToken: `${TOKEN}untyped` },
};
