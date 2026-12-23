import type { ImageAnnotation } from '../models/annotation.models';
import { createAnnotationViewMemo } from './annotation-view-memo.util';

/** A view built for an annotation: which build produced it. */
interface TestView {
  readonly build: number;
}

/** An annotation object; a new object on every call, as the app replaces them. */
function annotation(id = 'a'): ImageAnnotation {
  return { id, xPercent: 50, yPercent: 50, radiusDb: 10, label: id, visible: true };
}

describe('createAnnotationViewMemo', () => {
  let builds: number;
  /** Builds a new view and counts the call. */
  const build = (): TestView => ({ build: ++builds });

  beforeEach(() => {
    builds = 0;
  });

  it('should build the view of an annotation the first time it is asked for', () => {
    const memo = createAnnotationViewMemo<TestView>();

    const view = memo(annotation(), 'key', build);

    expect(view).toEqual({ build: 1 });
    expect(builds).toBe(1);
  });

  it('should reuse the view while the annotation object and the key stay the same', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const a = annotation();

    const first = memo(a, 'key', build);
    const second = memo(a, 'key', build);
    const third = memo(a, 'key', build);

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(builds).toBe(1);
  });

  it('should build the view again when the key changes', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const a = annotation();

    const first = memo(a, 'atlas|1', build);
    const second = memo(a, 'signal|1', build);

    expect(second).not.toBe(first);
    expect(second).toEqual({ build: 2 });
  });

  it('should remember only the latest key of an annotation', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const a = annotation();
    memo(a, 'atlas|1', build);
    memo(a, 'signal|1', build);

    const back = memo(a, 'atlas|1', build);

    expect(back).toEqual({ build: 3 });
  });

  it('should build the view again for an annotation that was replaced, even with the same id and key', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const before = annotation('m31');
    const moved = { ...before, xPercent: 60 };

    const first = memo(before, 'key', build);
    const second = memo(moved, 'key', build);

    expect(second).not.toBe(first);
    expect(builds).toBe(2);
  });

  it('should keep the views of other annotations when one of them is replaced', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const dragged = annotation('dragged');
    const others = ['b', 'c', 'd'].map((id) => annotation(id));
    const viewsBefore = others.map((other) => memo(other, 'key', build));
    memo(dragged, 'key', build);

    memo({ ...dragged, xPercent: 60 }, 'key', build);
    const viewsAfter = others.map((other) => memo(other, 'key', build));

    // One build per annotation, plus one for the dragged copy.
    expect(builds).toBe(others.length + 2);
    viewsAfter.forEach((view, index) => expect(view).toBe(viewsBefore[index]));
  });

  it('should keep the views of two memos apart', () => {
    const views = createAnnotationViewMemo<TestView>();
    const items = createAnnotationViewMemo<TestView>();
    const a = annotation();

    const view = views(a, 'key', build);
    const item = items(a, 'key', build);

    expect(item).not.toBe(view);
    expect(builds).toBe(2);
  });

  it('should not call the builder when it has the view already', () => {
    const memo = createAnnotationViewMemo<TestView>();
    const a = annotation();
    memo(a, 'key', build);
    const never = jasmine.createSpy('build');

    memo(a, 'key', never);

    expect(never).not.toHaveBeenCalled();
  });
});
