import {
  LABEL_BASE_IMAGE_SHORT_SIDE_PX,
  LABEL_MIN_IMAGE_SCALE,
} from './annotation-label-layout.constants';
import { resolveLabelImageScale } from './annotation-label-scale.util';

describe('resolveLabelImageScale', () => {
  it('should draw labels at their base size on an image 1080 px across its short side', () => {
    expect(LABEL_BASE_IMAGE_SHORT_SIDE_PX).toBe(1080);
    expect(resolveLabelImageScale(1080)).toBe(1);
  });

  it('should draw labels larger in proportion on a larger image', () => {
    expect(resolveLabelImageScale(2160)).toBe(2);
    expect(resolveLabelImageScale(1620)).toBe(1.5);
    expect(resolveLabelImageScale(5400)).toBe(5);
  });

  it('should give a label the same share of every large picture', () => {
    const basePx = 16;

    for (const shortSide of [1080, 2500, 4000, 6000, 16384]) {
      const share = (basePx * resolveLabelImageScale(shortSide)) / shortSide;

      expect(share).withContext(`${shortSide} px`).toBeCloseTo(basePx / 1080, 10);
    }
  });

  it('should never draw labels smaller than their base size on a smaller image', () => {
    expect(resolveLabelImageScale(1079)).toBe(LABEL_MIN_IMAGE_SCALE);
    expect(resolveLabelImageScale(540)).toBe(1);
    expect(resolveLabelImageScale(1)).toBe(1);
  });

  it('should draw labels at their base size while the image size is unknown', () => {
    expect(resolveLabelImageScale(0)).toBe(1);
  });

  it('should draw labels at their base size for a size that is not a number, never at NaN', () => {
    expect(resolveLabelImageScale(Number.NaN)).toBe(1);
    expect(resolveLabelImageScale(-500)).toBe(1);
  });
});
