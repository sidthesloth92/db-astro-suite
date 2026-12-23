import { RING_OUTSIDE_TOLERANCE_PX } from './annotation-hit-test.constants';
import { findHitAnnotationId } from './annotation-hit-test.util';

describe('findHitAnnotationId', () => {
  /** Pixels a press may miss the outline by in these tests. */
  const TOLERANCE = 6;

  /** The annotations layer of the map under test. */
  let layer: HTMLElement;

  /**
   * Adds a marker element the way the map renders one: a square whose inner
   * circle is the ring, centred at the given viewport point.
   */
  function addMarker(
    options: {
      id?: string;
      centerX: number;
      centerY: number;
      radius: number;
      hitSquare?: number;
    },
    parent: HTMLElement = layer,
  ): HTMLElement {
    const marker = document.createElement('div');
    marker.className = 'annotation-marker';
    marker.style.position = 'fixed';
    marker.style.left = `${options.centerX - options.radius}px`;
    marker.style.top = `${options.centerY - options.radius}px`;
    marker.style.width = `${options.radius * 2}px`;
    marker.style.height = `${options.radius * 2}px`;
    if (options.id !== undefined) {
      marker.dataset['annotationId'] = options.id;
    }
    if (options.hitSquare !== undefined) {
      marker.dataset['hitSquare'] = String(options.hitSquare);
    }
    parent.appendChild(marker);
    return marker;
  }

  /** A press at a viewport point. */
  function pressAt(clientX: number, clientY: number): MouseEvent {
    return new MouseEvent('pointerdown', { clientX, clientY });
  }

  /** The annotation a press at a viewport point hits, with the given annotation selected. */
  function hitAt(clientX: number, clientY: number, selectedId: string | null = null): string | null {
    return findHitAnnotationId(layer, pressAt(clientX, clientY), TOLERANCE, selectedId);
  }

  beforeEach(() => {
    layer = document.createElement('div');
    document.body.appendChild(layer);
  });

  afterEach(() => {
    layer.remove();
  });

  it('should find nothing on a map without markers', () => {
    expect(hitAt(100, 100)).toBeNull();
  });

  it('should only test the markers of the layer it is given', () => {
    const elsewhere = document.createElement('div');
    document.body.appendChild(elsewhere);
    addMarker({ id: 'other-map', centerX: 200, centerY: 200, radius: 50 }, elsewhere);

    expect(hitAt(248, 200)).toBeNull();
    expect(findHitAnnotationId(elsewhere, pressAt(248, 200), TOLERANCE)).toBe('other-map');

    elsewhere.remove();
  });

  describe('a ring', () => {
    beforeEach(() => {
      addMarker({ id: 'ring', centerX: 200, centerY: 200, radius: 50 });
    });

    it('should be hit by a press on its outline', () => {
      expect(hitAt(250, 200)).toBe('ring');
      expect(hitAt(200, 150)).toBe('ring');
      // On the diagonal: 50 px from the centre.
      expect(hitAt(200 - 35.3, 200 + 35.3)).toBe('ring');
    });

    it('should be hit from inside the circle, up to the tolerance from the line', () => {
      expect(hitAt(250 - TOLERANCE, 200)).toBe('ring');
      expect(hitAt(250 - TOLERANCE - 1, 200)).toBeNull();
    });

    it('should not be hit from the sky beside it, where a pan or a tap to deselect starts', () => {
      expect(RING_OUTSIDE_TOLERANCE_PX).toBeLessThan(TOLERANCE);
      expect(hitAt(250 + TOLERANCE, 200)).toBeNull();
      expect(hitAt(250 + RING_OUTSIDE_TOLERANCE_PX + 1, 200)).toBeNull();
    });

    it('should forgive a press a hair outside the line', () => {
      expect(hitAt(250 + RING_OUTSIDE_TOLERANCE_PX, 200)).toBe('ring');
    });

    it('should not be hit by a press at its centre', () => {
      expect(hitAt(200, 200)).toBeNull();
    });

    it('should not be hit by a press in the corner of its box, outside the circle', () => {
      expect(hitAt(248, 248)).toBeNull();
    });

    it('should be hit from deeper inside with a larger tolerance', () => {
      expect(hitAt(235, 200)).toBeNull();
      expect(findHitAnnotationId(layer, pressAt(235, 200), 15)).toBe('ring');
    });
  });

  describe('a ring too small to have an inside', () => {
    it('should be hit anywhere on it, its centre included', () => {
      addMarker({ id: 'dot', centerX: 200, centerY: 200, radius: 4 });

      expect(hitAt(200, 200)).toBe('dot');
      expect(hitAt(203, 200)).toBe('dot');
    });

    it('should not be hit from the sky around it', () => {
      addMarker({ id: 'dot', centerX: 200, centerY: 200, radius: 4 });

      expect(hitAt(200 + 4 + RING_OUTSIDE_TOLERANCE_PX + 1, 200)).toBeNull();
      expect(hitAt(210, 210)).toBeNull();
    });
  });

  describe('a Signal marker', () => {
    /** Brackets on a square 1.4 times the ring radius from the centre: 70 px. */
    beforeEach(() => {
      addMarker({ id: 'signal', centerX: 200, centerY: 200, radius: 50, hitSquare: 1.4 });
    });

    it('should be hit by a press on a side of its bracket square', () => {
      expect(hitAt(270, 200)).toBe('signal');
      expect(hitAt(180, 130)).toBe('signal');
    });

    it('should be hit by a press on a corner of the square, where the brackets are', () => {
      expect(hitAt(270, 270)).toBe('signal');
      expect(hitAt(130, 130)).toBe('signal');
    });

    it('should be hit within the tolerance on either side of the square', () => {
      expect(hitAt(270 - TOLERANCE, 200)).toBe('signal');
      expect(hitAt(270 + TOLERANCE, 200)).toBe('signal');
      expect(hitAt(270 - TOLERANCE - 1, 200)).toBeNull();
      expect(hitAt(270 + TOLERANCE + 1, 200)).toBeNull();
    });

    it('should not be hit by a press on the ring it does not draw', () => {
      expect(hitAt(250, 200)).toBeNull();
    });

    it('should not be hit by a press inside or well outside the square', () => {
      expect(hitAt(200, 200)).toBeNull();
      expect(hitAt(290, 200)).toBeNull();
    });

    it('should be hit past the edge of its own element, which the brackets reach beyond', () => {
      const box = layer.querySelector<HTMLElement>('.annotation-marker')?.getBoundingClientRect();

      expect(box?.right).toBe(250);
      expect(hitAt(272, 215)).toBe('signal');
    });
  });

  describe('several markers', () => {
    it('should hit the marker whose outline the press is on', () => {
      addMarker({ id: 'left', centerX: 100, centerY: 200, radius: 40 });
      addMarker({ id: 'right', centerX: 300, centerY: 200, radius: 40 });

      expect(hitAt(138, 200)).toBe('left');
      expect(hitAt(262, 200)).toBe('right');
    });

    it('should not hit either of two rings from the empty sky between them', () => {
      // The rings are 20 px apart: a press halfway is 10 px from both.
      addMarker({ id: 'left', centerX: 100, centerY: 200, radius: 40 });
      addMarker({ id: 'right', centerX: 200, centerY: 200, radius: 40 });

      expect(hitAt(150, 200)).toBeNull();
    });

    it('should reach a small ring nested inside a larger one', () => {
      addMarker({ id: 'small', centerX: 200, centerY: 200, radius: 20 });
      addMarker({ id: 'large', centerX: 200, centerY: 200, radius: 100 });

      expect(hitAt(218, 200)).toBe('small');
      expect(hitAt(298, 200)).toBe('large');
    });

    it('should hit the marker whose outline is nearest, whichever comes first', () => {
      // Two rings whose lines run 4 px apart at this point: 1 px from one, 5 px from the other.
      const near = { id: 'near', centerX: 200, centerY: 200, radius: 50 };
      const far = { id: 'far', centerX: 200, centerY: 200, radius: 54 };

      addMarker(near);
      addMarker(far);
      expect(hitAt(249, 200)).toBe('near');

      layer.replaceChildren();
      addMarker(far);
      addMarker(near);
      expect(hitAt(249, 200)).toBe('near');
    });

    it('should prefer the marker drawn on top, the later one, where two outlines are equally near', () => {
      addMarker({ id: 'below', centerX: 200, centerY: 200, radius: 50 });
      addMarker({ id: 'on-top', centerX: 200, centerY: 200, radius: 50 });

      expect(hitAt(249, 200)).toBe('on-top');
    });

    it('should skip a marker that carries no annotation id', () => {
      addMarker({ id: 'named', centerX: 200, centerY: 200, radius: 50 });
      addMarker({ centerX: 200, centerY: 200, radius: 50 });

      expect(hitAt(249, 200)).toBe('named');
    });
  });

  describe('the selected annotation', () => {
    /**
     * A large ring with a small marker drawn over it, right on its line. At
     * x = 302 a press is on the small marker's own line and 2 px off the
     * large ring's, so the small marker is the nearer one.
     */
    beforeEach(() => {
      addMarker({ id: 'large', centerX: 200, centerY: 200, radius: 100 });
      addMarker({ id: 'small', centerX: 296, centerY: 200, radius: 6 });
    });

    it('should lose a press on its outline to a nearer marker while it is not selected', () => {
      expect(hitAt(302, 200)).toBe('small');
    });

    it('should be grabbed by a press on its outline, whatever else is nearer', () => {
      expect(hitAt(302, 200, 'large')).toBe('large');
    });

    it('should leave the other marker selectable where the press is not on the selected outline', () => {
      // On the small marker, 9 px inside the large ring's line.
      expect(hitAt(291, 200, 'large')).toBe('small');
    });

    it('should not be hit away from its outline just because it is selected', () => {
      expect(hitAt(200, 200, 'large')).toBeNull();
      expect(hitAt(320, 200, 'large')).toBeNull();
    });

    it('should make no difference when the selected annotation is not on the map', () => {
      expect(hitAt(302, 200, 'gone')).toBe('small');
    });
  });
});
