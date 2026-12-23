import {
  PINCH_ZOOM_PER_PIXEL,
  WHEEL_LINE_PIXELS,
  WHEEL_PAGE_PIXELS,
  WHEEL_ZOOM_MAX_STEP,
  WHEEL_ZOOM_PER_PIXEL,
} from '../constants/simulation.constant';

/**
 * The zoom multiplier for one wheel event: above 1 zooms in (scroll up or pinch out), below 1
 * zooms out. It grows with the scroll distance, so a long swipe zooms further than a short
 * one, and each event is capped at a 10% step.
 * @param event - The wheel event's delta, its unit and whether it is a trackpad pinch (ctrlKey)
 */
export function wheelZoomFactor(event: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>): number {
  const unit =
    event.deltaMode === 1 ? WHEEL_LINE_PIXELS : event.deltaMode === 2 ? WHEEL_PAGE_PIXELS : 1;
  const rate = event.ctrlKey ? PINCH_ZOOM_PER_PIXEL : WHEEL_ZOOM_PER_PIXEL;
  const step = -event.deltaY * unit * rate;
  const capped = Math.max(-WHEEL_ZOOM_MAX_STEP, Math.min(WHEEL_ZOOM_MAX_STEP, step));
  return Math.exp(capped);
}
