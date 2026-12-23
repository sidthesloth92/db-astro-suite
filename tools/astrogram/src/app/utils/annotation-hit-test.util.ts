import { RING_OUTSIDE_TOLERANCE_PX } from './annotation-hit-test.constants';

/**
 * How far a press is from the outline of one marker, in screen pixels, or
 * `null` when the press is not on that marker.
 *
 * A ring is only hit from inside its circle, up to `tolerance` from the line
 * (plus a hair outside it, `RING_OUTSIDE_TOLERANCE_PX`): the press has to be
 * on the marker, not in the sky beside it. A marker that carries a
 * `data-hit-square` ratio (Signal's brackets) is outlined by the square its
 * brackets sit on, that ratio times the ring's radius from the centre. The
 * brackets reach past the marker element, so the square is hit within
 * `tolerance` on either side of it.
 */
function outlineDistance(el: HTMLElement, event: MouseEvent, tolerance: number): number | null {
  const rect = el.getBoundingClientRect();
  const radius = rect.width / 2;
  const dx = Math.abs(event.clientX - rect.left - radius);
  const dy = Math.abs(event.clientY - rect.top - radius);
  const square = Number(el.dataset['hitSquare']);
  if (square) {
    const distance = Math.abs(Math.max(dx, dy) - radius * square);
    return distance <= tolerance ? distance : null;
  }
  // Negative inside the circle, positive in the sky beside it.
  const offset = Math.hypot(dx, dy) - radius;
  return offset <= RING_OUTSIDE_TOLERANCE_PX && -offset <= tolerance ? Math.abs(offset) : null;
}

/**
 * Outline hit-test of the annotation markers of the map: which annotation a
 * press on the map is meant for, or `null` when it is on none of them (the
 * press then pans, pinches or deselects).
 *
 * A marker is hit on its outline, never on its filled centre, so a small
 * marker inside a large ring stays selectable (see `outlineDistance` for what
 * counts as on the outline of a ring and of a Signal marker). When the press
 * is on the outline of the selected annotation, that one is hit, whatever
 * else is near, so a press on it always grabs it. Otherwise the marker whose
 * outline is nearest to the press is hit, and of two equally near the one
 * drawn on top (the later one in the layer).
 *
 * @param layer The annotations layer: only its markers are tested.
 * @param event The press.
 * @param tolerance How far from an outline a press still hits it, in screen pixels.
 * @param selectedId Id of the selected annotation, if any.
 * @returns The id of the annotation that was hit, or `null`.
 */
export function findHitAnnotationId(
  layer: ParentNode,
  event: MouseEvent,
  tolerance: number,
  selectedId: string | null = null,
): string | null {
  const markers = layer.querySelectorAll<HTMLElement>('.annotation-marker');
  let hitId: string | null = null;
  let hitDistance = Infinity;
  // Last to first: of two outlines equally near, the marker drawn on top wins.
  for (let index = markers.length - 1; index >= 0; index--) {
    const el = markers[index];
    const id = el.dataset['annotationId'];
    if (!id) {
      continue;
    }
    const distance = outlineDistance(el, event, tolerance);
    if (distance === null) {
      continue;
    }
    if (id === selectedId) {
      return id;
    }
    if (distance < hitDistance) {
      hitId = id;
      hitDistance = distance;
    }
  }
  return hitId;
}
