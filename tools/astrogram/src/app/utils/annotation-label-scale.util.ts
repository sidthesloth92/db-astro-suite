import {
  LABEL_BASE_IMAGE_SHORT_SIDE_PX,
  LABEL_MIN_IMAGE_SCALE,
} from './annotation-label-layout.constants';

/**
 * How much larger than their base size the labels of an image are drawn: the
 * image's short side over 1080 px, never below 1 (also while the size is
 * unknown: 0, or not a number). Labels are laid out in image pixels, so
 * without it a label on a 5,000 px photo would be a fifth the size it is on a
 * 1,080 px one once both are shown at the same size. Everything else that has
 * a fixed pixel size on the map (line widths, the smallest ring, the Signal
 * brackets) is drawn times the same scale, so a photo of any size looks like
 * the 1,080 px one scaled up.
 *
 * @param imageShortSide The shorter side of the image in px, 0 when unknown.
 */
export function resolveLabelImageScale(imageShortSide: number): number {
  const scale = imageShortSide / LABEL_BASE_IMAGE_SHORT_SIDE_PX;
  // Written so that a size that is not a number also gives the base size.
  return scale > LABEL_MIN_IMAGE_SCALE ? scale : LABEL_MIN_IMAGE_SCALE;
}
