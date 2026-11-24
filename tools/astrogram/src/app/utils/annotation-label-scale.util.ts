import {
  LABEL_BASE_IMAGE_SHORT_SIDE_PX,
  LABEL_MIN_IMAGE_SCALE,
} from './annotation-label-layout.constants';

/**
 * How much larger than their base size the labels of an image are drawn: the
 * image's short side over 1080 px, never below 1 (also while the size is
 * unknown, 0). Labels are laid out in image pixels, so without it a label on
 * a 5,000 px photo would be a fifth the size it is on a 1,080 px one once
 * both are shown at the same size.
 *
 * @param imageShortSide The shorter side of the image in px, 0 when unknown.
 */
export function resolveLabelImageScale(imageShortSide: number): number {
  return Math.max(LABEL_MIN_IMAGE_SCALE, imageShortSide / LABEL_BASE_IMAGE_SHORT_SIDE_PX);
}
