/**
 * Outline hit-test of every annotation marker on the page. A marker's outline
 * is its ring (the marker element's circle), or, when the element carries a
 * `data-hit-square` ratio (Signal's brackets), the square its brackets sit
 * on, that ratio times the ring's radius from the centre. Brackets reach
 * past the marker element, so every marker is measured, not only those under
 * the pointer. Markers later on the page (drawn on top) are tried first.
 *
 * Returns the id of the first annotation whose outline falls within
 * `tolerance` pixels of the click, or `null` if none does.
 */
export function findHitAnnotationId(
  event: MouseEvent,
  tolerance: number,
): string | null {
  const markers = Array.from(document.querySelectorAll<HTMLElement>('.annotation-marker')).reverse();
  for (const el of markers) {
    const rect = el.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = Math.abs(event.clientX - rect.left - radius);
    const dy = Math.abs(event.clientY - rect.top - radius);
    const square = Number(el.dataset['hitSquare']);
    const isHit = square
      ? Math.abs(Math.max(dx, dy) - radius * square) <= tolerance
      : Math.abs(Math.hypot(dx, dy) - radius) <= tolerance;
    const id = el.dataset['annotationId'];
    if (isHit && id) {
      return id;
    }
  }
  return null;
}
