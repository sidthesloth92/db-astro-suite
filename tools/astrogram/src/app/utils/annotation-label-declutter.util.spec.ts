import type { AnnotationLabelAnchor } from '../models/annotation-label-anchor.types';
import type { LabelCandidate, LabelRect } from '../models/annotation-label-candidate.model';
import type { LabelLayoutItem } from '../models/annotation-label-layout-item.model';
import type { LabelObstacle } from '../models/annotation-label-obstacle.model';
import {
  LABEL_GRID_CELL_PX,
  LABEL_REFINE_MAX_LABELS,
  MARKER_OVERLAP_WEIGHT,
  SMALL_MARKER_MAX_RADIUS_PX,
} from './annotation-label-declutter.constants';
import { chooseLabelAnchors, createObstacleGrid } from './annotation-label-declutter.util';

/** A rectangle from its top-left corner and its size, in image pixels. */
function rect(left: number, top: number, width: number, height: number): LabelRect {
  return { left, top, right: left + width, bottom: top + height };
}

/** One place a label could take. */
function place(anchor: AnnotationLabelAnchor, area: LabelRect): LabelCandidate {
  return { anchor, rect: area };
}

/**
 * A label to lay out: a small marker of radius 8 at the given centre, on an
 * image drawn at the base label size, unless a case says otherwise.
 */
function label(
  id: string,
  centerX: number,
  centerY: number,
  candidates: readonly LabelCandidate[],
  extra: Partial<LabelLayoutItem> = {},
): LabelLayoutItem {
  return { id, priority: 1, candidates, centerX, centerY, markerRadius: 8, scale: 1, ...extra };
}

/** Area two rectangles share, 0 when they are apart. */
function sharedArea(a: LabelRect, b: LabelRect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/** Total area the given rectangles share with each other, every pair counted once. */
function totalSharedArea(rects: readonly LabelRect[]): number {
  let total = 0;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      total += sharedArea(rects[i], rects[j]);
    }
  }
  return total;
}

describe('chooseLabelAnchors', () => {
  /** Two markers 20 px apart whose labels below them would share most of their width. */
  const A = label('a', 100, 100, [
    place('below', rect(60, 115, 80, 20)),
    place('above', rect(60, 65, 80, 20)),
  ]);
  const B = label('b', 120, 100, [
    place('below', rect(80, 115, 80, 20)),
    place('above', rect(80, 65, 80, 20)),
  ]);

  it('should return no anchors for no labels', () => {
    expect(chooseLabelAnchors([]).size).toBe(0);
  });

  it('should keep a lone label at its first candidate', () => {
    const anchors = chooseLabelAnchors([A]);

    expect(anchors.size).toBe(1);
    expect(anchors.get('a')).toBe('below');
  });

  it('should let a label cover its own marker', () => {
    const overOwnMarker = label('a', 100, 100, [
      place('below', rect(60, 95, 80, 20)),
      place('above', rect(60, 65, 80, 20)),
    ]);

    expect(chooseLabelAnchors([overOwnMarker]).get('a')).toBe('below');
  });

  it('should keep every label at its first candidate when none of them are in the way', () => {
    const farApart = [
      label('a', 100, 100, [place('below', rect(60, 115, 80, 20)), place('above', rect(60, 65, 80, 20))]),
      label('b', 500, 100, [place('right', rect(515, 90, 80, 20)), place('left', rect(405, 90, 80, 20))]),
      label('c', 100, 500, [place('above', rect(60, 465, 80, 20)), place('below', rect(60, 515, 80, 20))]),
    ];

    const anchors = chooseLabelAnchors(farApart);

    expect(anchors.get('a')).toBe('below');
    expect(anchors.get('b')).toBe('right');
    expect(anchors.get('c')).toBe('above');
  });

  it('should give every label an anchor, by annotation id', () => {
    const anchors = chooseLabelAnchors([A, B]);

    expect(Array.from(anchors.keys()).sort()).toEqual(['a', 'b']);
  });

  it('should move the later of two labels whose first candidates overlap', () => {
    const anchors = chooseLabelAnchors([A, B]);

    expect(anchors.get('a')).toBe('below');
    expect(anchors.get('b')).toBe('above');
  });

  it('should keep the order given between labels of the same priority', () => {
    const anchors = chooseLabelAnchors([B, A]);

    expect(anchors.get('b')).toBe('below');
    expect(anchors.get('a')).toBe('above');
  });

  it('should keep the more important label at its first candidate whatever the order given', () => {
    const important = { ...A, priority: 3 };
    const minor = { ...B, priority: 1 };

    for (const items of [
      [important, minor],
      [minor, important],
    ]) {
      const anchors = chooseLabelAnchors(items);

      expect(anchors.get('a')).withContext(items.map((item) => item.id).join(',')).toBe('below');
      expect(anchors.get('b')).withContext(items.map((item) => item.id).join(',')).toBe('above');
    }
  });

  it('should move the other label instead when it is the less important one', () => {
    const anchors = chooseLabelAnchors([
      { ...A, priority: 1 },
      { ...B, priority: 3 },
    ]);

    expect(anchors.get('b')).toBe('below');
    expect(anchors.get('a')).toBe('above');
  });

  describe("a neighbour's marker", () => {
    /** A neighbour whose marker sits right where the label of `A` would go. */
    function neighbour(markerRadius: number, ownLabelTop: number): LabelLayoutItem {
      return label('n', 100, 125, [place('below', rect(60, ownLabelTop, 80, 20))], { markerRadius });
    }

    it('should move a label off a candidate that covers a small marker', () => {
      const anchors = chooseLabelAnchors([A, neighbour(8, 141)]);

      expect(anchors.get('a')).toBe('above');
      expect(anchors.get('n')).toBe('below');
    });

    it('should leave a label inside a large ring, which encloses a piece of sky', () => {
      const anchors = chooseLabelAnchors([A, neighbour(60, 192)]);

      expect(anchors.get('a')).toBe('below');
    });

    it('should count a marker as small up to the limit and as a large ring just past it', () => {
      // A marker this size covers the whole of the first candidate.
      const atLimit = chooseLabelAnchors([A, neighbour(SMALL_MARKER_MAX_RADIUS_PX, 160)]);
      const pastLimit = chooseLabelAnchors([A, neighbour(SMALL_MARKER_MAX_RADIUS_PX + 1, 160)]);

      expect(atLimit.get('a')).toBe('above');
      expect(pastLimit.get('a')).toBe('below');
    });

    it('should scale the small-marker limit with the picture', () => {
      // The same map twice as large: a 40 px marker is a large ring at the base
      // size and a small marker on a picture drawn at twice that size.
      const items = (scale: number): LabelLayoutItem[] => [
        label(
          'a',
          200,
          200,
          [place('below', rect(120, 230, 160, 40)), place('above', rect(120, 130, 160, 40))],
          { markerRadius: 16, scale },
        ),
        label('n', 200, 250, [place('below', rect(120, 300, 160, 40))], { markerRadius: 40, scale }),
      ];

      expect(chooseLabelAnchors(items(1)).get('a')).toBe('below');
      expect(chooseLabelAnchors(items(2)).get('a')).toBe('above');
    });
  });

  it('should take the least covered candidate when every one of them is covered', () => {
    // A large label that cannot move, and a minor label whose three places all lie on it.
    const fixed = label('fixed', 100, 60, [place('below', rect(50, 100, 100, 60))], {
      priority: 3,
      markerRadius: 30,
    });
    const crowded = label(
      'crowded',
      100,
      130,
      [
        place('below', rect(60, 110, 80, 20)), // wholly on the large label
        place('above', rect(60, 85, 80, 20)), // a thin strip on it
        place('right', rect(60, 150, 80, 20)), // about half on it
      ],
      { markerRadius: 30 },
    );

    const anchors = chooseLabelAnchors([fixed, crowded]);

    expect(anchors.get('fixed')).toBe('below');
    expect(anchors.get('crowded')).toBe('above');
  });

  it('should move an important label that was placed first once a label with nowhere else to go lands on it', () => {
    const first = { ...A, priority: 3 };
    const stuck = label('stuck', 110, 160, [place('above', rect(70, 118, 80, 20))]);

    const anchors = chooseLabelAnchors([first, stuck]);

    expect(anchors.get('stuck')).toBe('above');
    expect(anchors.get('a')).toBe('above');
  });

  describe('a very wide field', () => {
    /**
     * An important label placed first, and a label with nowhere else to go
     * that lands on it: going over the labels again moves the first one away.
     */
    const first = { ...A, priority: 3 };
    const stuck = label('stuck', 110, 160, [place('above', rect(70, 118, 80, 20))]);

    /** That pair among `count` labels in all, the others far away with one place each. */
    function field(count: number): LabelLayoutItem[] {
      const others: LabelLayoutItem[] = [];
      for (let index = 0; others.length < count - 2; index++) {
        const x = 1000 + (index % 100) * 200;
        const y = 1000 + Math.floor(index / 100) * 200;
        others.push(label(`far-${index}`, x, y, [place('below', rect(x - 40, y + 15, 80, 20))]));
      }
      return [first, stuck, ...others];
    }

    it('should go over the labels again up to the label limit', () => {
      const items = field(LABEL_REFINE_MAX_LABELS);

      const anchors = chooseLabelAnchors(items);

      expect(items.length).toBe(LABEL_REFINE_MAX_LABELS);
      expect(anchors.get('a')).toBe('above');
    });

    it('should keep the first placement of every label above the label limit', () => {
      const items = field(LABEL_REFINE_MAX_LABELS + 1);

      const anchors = chooseLabelAnchors(items);

      expect(anchors.size).toBe(LABEL_REFINE_MAX_LABELS + 1);
      expect(anchors.get('a')).toBe('below');
      expect(anchors.get('stuck')).toBe('above');
    });

    it('should still move a later label off an earlier one in that first placement', () => {
      const items = [...field(LABEL_REFINE_MAX_LABELS + 1), B];

      const anchors = chooseLabelAnchors(items);

      // `B` comes after `A`, whose first place it would cover: it takes its second place.
      expect(anchors.get('b')).toBe('above');
    });
  });

  describe('a crowd', () => {
    /** A 4 by 4 block of markers 60 px apart: labels 80 px wide below them run into each other. */
    function crowd(): LabelLayoutItem[] {
      const items: LabelLayoutItem[] = [];
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 4; column++) {
          const x = 200 + column * 60;
          const y = 200 + row * 60;
          items.push(
            label(
              `r${row}c${column}`,
              x,
              y,
              [
                place('below', rect(x - 40, y + 12, 80, 20)),
                place('above', rect(x - 40, y - 32, 80, 20)),
                place('right', rect(x + 12, y - 10, 80, 20)),
                place('left', rect(x - 92, y - 10, 80, 20)),
              ],
              { markerRadius: 6 },
            ),
          );
        }
      }
      return items;
    }

    /** The area each label covers at the anchor picked for it. */
    function chosenRects(
      items: readonly LabelLayoutItem[],
      anchors: ReadonlyMap<string, AnnotationLabelAnchor>,
    ): LabelRect[] {
      return items.map((item) => {
        const chosen = item.candidates.find((candidate) => candidate.anchor === anchors.get(item.id));
        if (!chosen) {
          throw new Error(`No candidate of "${item.id}" has the anchor picked for it`);
        }
        return chosen.rect;
      });
    }

    it('should only pick anchors that are among the candidates of each label', () => {
      const items = crowd();

      const anchors = chooseLabelAnchors(items);

      expect(anchors.size).toBe(items.length);
      expect(() => chosenRects(items, anchors)).not.toThrow();
    });

    it('should leave less overlap between labels than drawing every label at its first candidate', () => {
      const items = crowd();
      const everyFirst = totalSharedArea(items.map((item) => item.candidates[0].rect));

      const anchors = chooseLabelAnchors(items);

      expect(everyFirst).toBeGreaterThan(0);
      expect(totalSharedArea(chosenRects(items, anchors))).toBeLessThan(everyFirst);
    });

    it('should lay the same labels out the same way every time', () => {
      const first = chooseLabelAnchors(crowd());
      const second = chooseLabelAnchors(crowd());

      expect(Array.from(second.entries())).toEqual(Array.from(first.entries()));
    });

    it('should not change the labels it is given', () => {
      const items = crowd();
      const before = JSON.stringify(items);

      chooseLabelAnchors(items);

      expect(JSON.stringify(items)).toBe(before);
    });
  });
});

describe('createObstacleGrid', () => {
  /** An obstacle owned by label 1 unless a case says otherwise. */
  function obstacle(area: LabelRect, weight = 1, owner = 1): LabelObstacle {
    return { rect: area, weight, owner };
  }

  it('should report nothing covered while it is empty', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);

    expect(grid.coveredBy(rect(0, 0, 500, 500), 0)).toBe(0);
  });

  it('should report the area a rectangle shares with an obstacle that was added', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(10, 10, 40, 20)));

    // 20 px of its width and 10 px of its height lie on the obstacle.
    expect(grid.coveredBy(rect(30, 20, 40, 20), 0)).toBe(200);
  });

  it('should report nothing for a rectangle that only touches an obstacle or lies apart from it', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(10, 10, 40, 20)));

    expect(grid.coveredBy(rect(50, 10, 40, 20), 0)).toBe(0);
    expect(grid.coveredBy(rect(10, 30, 40, 20), 0)).toBe(0);
    expect(grid.coveredBy(rect(300, 300, 40, 20), 0)).toBe(0);
  });

  it('should no longer count an obstacle that was removed', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    const added = obstacle(rect(10, 10, 40, 20));
    grid.add(added);

    grid.remove(added);

    expect(grid.coveredBy(rect(0, 0, 100, 100), 0)).toBe(0);
  });

  it('should keep the other obstacles of a cell when one is removed', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    const stays = obstacle(rect(10, 10, 10, 10));
    const goes = obstacle(rect(30, 10, 10, 10), 1, 2);
    grid.add(stays);
    grid.add(goes);

    grid.remove(goes);

    expect(grid.coveredBy(rect(0, 0, 90, 90), 0)).toBe(100);
  });

  it('should ignore the removal of an obstacle that was never added', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(10, 10, 10, 10)));

    expect(() => grid.remove(obstacle(rect(10, 10, 10, 10)))).not.toThrow();
    expect(grid.coveredBy(rect(0, 0, 90, 90), 0)).toBe(100);
  });

  it('should count an obstacle once even when it and the rectangle span several cells', () => {
    const grid = createObstacleGrid(50);
    grid.add(obstacle(rect(0, 0, 300, 300)));

    // The rectangle lies wholly on the obstacle and crosses 25 cells.
    expect(grid.coveredBy(rect(40, 40, 200, 200), 0)).toBe(200 * 200);
  });

  it('should find an obstacle from a cell other than the one it starts in', () => {
    const grid = createObstacleGrid(50);
    grid.add(obstacle(rect(10, 10, 200, 20)));

    expect(grid.coveredBy(rect(180, 0, 20, 100), 0)).toBe(20 * 20);
  });

  it('should find an obstacle that lies left of or above the image', () => {
    const grid = createObstacleGrid(50);
    grid.add(obstacle(rect(-30, -30, 40, 40)));

    expect(grid.coveredBy(rect(-20, -20, 40, 40), 0)).toBe(30 * 30);
  });

  it("should skip the owner's own obstacles", () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(10, 10, 40, 20), 1, 7));

    expect(grid.coveredBy(rect(10, 10, 40, 20), 7)).toBe(0);
    expect(grid.coveredBy(rect(10, 10, 40, 20), 8)).toBe(800);
  });

  it('should multiply the shared area by the weight of the obstacle', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(10, 10, 16, 16), MARKER_OVERLAP_WEIGHT));

    expect(grid.coveredBy(rect(0, 0, 90, 90), 0)).toBe(16 * 16 * MARKER_OVERLAP_WEIGHT);
  });

  it('should count an obstacle once from every cell the rectangle reaches it through', () => {
    const grid = createObstacleGrid(50);
    // A tall obstacle and a wide rectangle that cross: both span many cells, and they share one 20 by 20 patch.
    grid.add(obstacle(rect(140, 0, 20, 400)));

    expect(grid.coveredBy(rect(0, 190, 400, 20), 0)).toBe(20 * 20);
  });

  it('should count two obstacles of one cell separately', () => {
    const grid = createObstacleGrid(50);
    grid.add(obstacle(rect(10, 10, 10, 10), 1, 1));
    grid.add(obstacle(rect(10, 10, 10, 10), 1, 2));

    expect(grid.coveredBy(rect(0, 0, 40, 40), 0)).toBe(200);
  });

  it('should add up the obstacles of every other label', () => {
    const grid = createObstacleGrid(LABEL_GRID_CELL_PX);
    grid.add(obstacle(rect(0, 0, 10, 10), 1, 1));
    grid.add(obstacle(rect(20, 0, 10, 10), 4, 2));
    grid.add(obstacle(rect(40, 0, 10, 10), 1, 3));

    // Label 3 is not held back by its own obstacle.
    expect(grid.coveredBy(rect(0, 0, 90, 90), 3)).toBe(100 + 400);
  });
});
