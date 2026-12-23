import { findHitAnnotationId } from './annotation-hit-test.util';

describe('findHitAnnotationId', () => {
  /** Pixels a click may miss the outline by in these tests. */
  const TOLERANCE = 6;

  let stage: HTMLElement;

  /**
   * Adds a marker element the way the map renders one: a square whose inner
   * circle is the ring, centred at the given viewport point.
   */
  function addMarker(options: {
    id?: string;
    centerX: number;
    centerY: number;
    radius: number;
    hitSquare?: number;
  }): HTMLElement {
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
    stage.appendChild(marker);
    return marker;
  }

  /** A click at a viewport point. */
  function clickAt(clientX: number, clientY: number): MouseEvent {
    return new MouseEvent('click', { clientX, clientY });
  }

  beforeEach(() => {
    stage = document.createElement('div');
    document.body.appendChild(stage);
  });

  afterEach(() => {
    stage.remove();
  });

  it('should find nothing on a page without markers', () => {
    expect(findHitAnnotationId(clickAt(100, 100), TOLERANCE)).toBeNull();
  });

  describe('a ring', () => {
    beforeEach(() => {
      addMarker({ id: 'ring', centerX: 200, centerY: 200, radius: 50 });
    });

    it('should be hit by a click on its outline', () => {
      expect(findHitAnnotationId(clickAt(250, 200), TOLERANCE)).toBe('ring');
      expect(findHitAnnotationId(clickAt(200, 150), TOLERANCE)).toBe('ring');
      // On the diagonal: 50 px from the centre.
      expect(findHitAnnotationId(clickAt(200 - 35.36, 200 + 35.36), TOLERANCE)).toBe('ring');
    });

    it('should be hit by a click that misses the outline by no more than the tolerance', () => {
      expect(findHitAnnotationId(clickAt(250 + TOLERANCE, 200), TOLERANCE)).toBe('ring');
      expect(findHitAnnotationId(clickAt(250 - TOLERANCE, 200), TOLERANCE)).toBe('ring');
    });

    it('should not be hit by a click farther from the outline than the tolerance', () => {
      expect(findHitAnnotationId(clickAt(250 + TOLERANCE + 1, 200), TOLERANCE)).toBeNull();
      expect(findHitAnnotationId(clickAt(250 - TOLERANCE - 1, 200), TOLERANCE)).toBeNull();
    });

    it('should not be hit by a click at its centre', () => {
      expect(findHitAnnotationId(clickAt(200, 200), TOLERANCE)).toBeNull();
    });

    it('should not be hit by a click in the corner of its box, outside the circle', () => {
      expect(findHitAnnotationId(clickAt(248, 248), TOLERANCE)).toBeNull();
    });

    it('should be hit from farther away with a larger tolerance', () => {
      expect(findHitAnnotationId(clickAt(265, 200), TOLERANCE)).toBeNull();
      expect(findHitAnnotationId(clickAt(265, 200), 15)).toBe('ring');
    });
  });

  describe('a Signal marker', () => {
    /** Brackets on a square 1.4 times the ring radius from the centre: 70 px. */
    beforeEach(() => {
      addMarker({ id: 'signal', centerX: 200, centerY: 200, radius: 50, hitSquare: 1.4 });
    });

    it('should be hit by a click on a side of its bracket square', () => {
      expect(findHitAnnotationId(clickAt(270, 200), TOLERANCE)).toBe('signal');
      expect(findHitAnnotationId(clickAt(180, 130), TOLERANCE)).toBe('signal');
    });

    it('should be hit by a click on a corner of the square, where the brackets are', () => {
      expect(findHitAnnotationId(clickAt(270, 270), TOLERANCE)).toBe('signal');
      expect(findHitAnnotationId(clickAt(130, 130), TOLERANCE)).toBe('signal');
    });

    it('should not be hit by a click on the ring it does not draw', () => {
      expect(findHitAnnotationId(clickAt(250, 200), TOLERANCE)).toBeNull();
    });

    it('should not be hit by a click inside or well outside the square', () => {
      expect(findHitAnnotationId(clickAt(200, 200), TOLERANCE)).toBeNull();
      expect(findHitAnnotationId(clickAt(290, 200), TOLERANCE)).toBeNull();
    });

    it('should be hit past the edge of its own element, which the brackets reach beyond', () => {
      const marker = stage.querySelector<HTMLElement>('.annotation-marker');
      const box = marker?.getBoundingClientRect();

      expect(box?.right).toBe(250);
      expect(findHitAnnotationId(clickAt(272, 215), TOLERANCE)).toBe('signal');
    });
  });

  describe('several markers', () => {
    it('should hit the marker whose outline the click is on', () => {
      addMarker({ id: 'left', centerX: 100, centerY: 200, radius: 40 });
      addMarker({ id: 'right', centerX: 300, centerY: 200, radius: 40 });

      expect(findHitAnnotationId(clickAt(140, 200), TOLERANCE)).toBe('left');
      expect(findHitAnnotationId(clickAt(260, 200), TOLERANCE)).toBe('right');
    });

    it('should reach a small ring nested inside a larger one', () => {
      addMarker({ id: 'small', centerX: 200, centerY: 200, radius: 20 });
      addMarker({ id: 'large', centerX: 200, centerY: 200, radius: 100 });

      expect(findHitAnnotationId(clickAt(220, 200), TOLERANCE)).toBe('small');
      expect(findHitAnnotationId(clickAt(300, 200), TOLERANCE)).toBe('large');
    });

    it('should prefer the marker drawn on top, the later one on the page, where two outlines meet', () => {
      addMarker({ id: 'below', centerX: 200, centerY: 200, radius: 50 });
      addMarker({ id: 'on-top', centerX: 200, centerY: 200, radius: 50 });

      expect(findHitAnnotationId(clickAt(250, 200), TOLERANCE)).toBe('on-top');
    });

    it('should skip a marker that carries no annotation id', () => {
      addMarker({ id: 'named', centerX: 200, centerY: 200, radius: 50 });
      addMarker({ centerX: 200, centerY: 200, radius: 50 });

      expect(findHitAnnotationId(clickAt(250, 200), TOLERANCE)).toBe('named');
    });
  });
});
