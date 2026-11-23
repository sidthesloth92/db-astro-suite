import type { ImageAnnotation } from '../models/annotation.models';

/**
 * A per-annotation memo for derived views. Annotations are replaced, never
 * changed in place, so an annotation object that is still the same and a key
 * that is still the same (everything else its view depends on) mean its view
 * can be reused. Dragging one object then rebuilds one view, not thousands.
 * Entries go away with their annotation objects (a `WeakMap`).
 *
 * @returns A function that returns the cached view of an annotation for a
 *   key, building and caching it with `build` when there is none.
 */
export function createAnnotationViewMemo<T>(): (
  annotation: ImageAnnotation,
  key: string,
  build: () => T,
) => T {
  const cache = new WeakMap<ImageAnnotation, { readonly key: string; readonly view: T }>();
  return (annotation, key, build) => {
    const hit = cache.get(annotation);
    if (hit && hit.key === key) {
      return hit.view;
    }
    const view = build();
    cache.set(annotation, { key, view });
    return view;
  };
}
