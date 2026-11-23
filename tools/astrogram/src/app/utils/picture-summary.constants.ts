import type { ColoredAnnotationKind } from '../models/annotation-kind.model';

/** Number of objects on the map: exactly one. */
export const SHOWN_ONE_TEXT = '1 object shown.';

/** Number of objects on the map. `{count}` is the number. */
export const SHOWN_MANY_TEXT = '{count} objects shown.';

/** What "In my image only" holds back: exactly one object. */
export const HIDDEN_ONE_TEXT = '1 more is catalogued here but too faint for this picture.';

/** What "In my image only" holds back. `{count}` is the number of objects. */
export const HIDDEN_MANY_TEXT =
  '{count} more are catalogued here but too faint for this picture.';

/**
 * The headline naming the farthest object. `{label}` is its name, `{kind}` its
 * kind with an article ("a galaxy") and `{distance}` its distance in full
 * words, with "about" when it is an estimate.
 */
export const FARTHEST_TEXT = 'Farthest: {label}, {kind} {distance} away.';

/** Shown when the server did not check which faint objects show in the picture. */
export const CHECK_DID_NOT_RUN_TEXT =
  'The faint-object check did not run for this picture, so nothing is hidden for being too faint.';

/** Each kind as it reads mid-sentence, with its article. */
export const KIND_PHRASES: Readonly<Record<ColoredAnnotationKind, string>> = {
  galaxy: 'a galaxy',
  'open-cluster': 'an open cluster',
  'globular-cluster': 'a globular cluster',
  'planetary-nebula': 'a planetary nebula',
  nebula: 'a nebula',
  quasar: 'a quasar',
  star: 'a star',
  'galaxy-cluster': 'a galaxy cluster',
};
