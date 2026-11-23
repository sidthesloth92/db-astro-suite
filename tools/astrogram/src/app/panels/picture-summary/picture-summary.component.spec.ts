import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ImageAnnotation } from '../../models/annotation.models';
import type { MeasurementSummary } from '../../models/measurement-summary.model';
import { AnnotationPaletteService } from '../../services/annotation-palette.service';
import { CardDataService } from '../../services/card-data.service';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { PictureSummaryComponent } from './picture-summary.component';

/** A faint-object check that ran. */
const MEASURED: MeasurementSummary = { status: 'measured', durationMs: 300, measured: 3, confirmed: 1 };

/** A catalogue object with the given fields over a survey-number galaxy. */
function makeObject(id: string, overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id,
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: id,
    name: id,
    visible: true,
    source: 'local',
    type: 'G',
    ...overrides,
  };
}

describe('PictureSummaryComponent', () => {
  let svc: CardDataService;
  let fixture: ComponentFixture<PictureSummaryComponent>;
  let root: HTMLElement;

  /**
   * Puts a solved picture on the map and renders the summary. Pass `null` for
   * a response without a measurement summary (an older server).
   */
  function solve(
    annotations: ImageAnnotation[],
    measurement: MeasurementSummary | null = MEASURED,
  ): void {
    svc.stellarMapData.update((d) => ({
      ...d,
      annotations,
      measurement: measurement ?? undefined,
    }));
    fixture = TestBed.createComponent(PictureSummaryComponent);
    fixture.detectChanges();
    root = fixture.nativeElement;
  }

  function section(): HTMLElement | null {
    return root.querySelector<HTMLElement>('section[data-testid="picture-summary"]');
  }

  /** Text with its whitespace collapsed, as a reader meets it. */
  function textOf(element: Element | null | undefined): string {
    return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  /** The summary lines, in order. */
  function lines(): string[] {
    return Array.from(section()?.querySelectorAll('p') ?? []).map((line) => textOf(line));
  }

  /** A button of the summary, found by its accessible name (its text). */
  function button(name: 'Show them' | 'Find'): HTMLButtonElement | null {
    return (
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
        (candidate) => textOf(candidate) === name,
      ) ?? null
    );
  }

  /** The sentence a button is described by. */
  function descriptionOf(target: HTMLButtonElement | null): string {
    const id = target?.getAttribute('aria-describedby');
    return id ? textOf(root.querySelector(`#${id}`)) : '';
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PictureSummaryComponent],
      providers: [
        {
          provide: AnnotationPaletteService,
          useValue: {
            kindStyles: () => buildKindStyles(() => ({ color: '#000001', labelColor: '#000002' })),
          },
        },
      ],
    }).compileComponents();
    svc = TestBed.inject(CardDataService);
  });

  it('should render nothing before a solve', () => {
    solve([], null);

    expect(section()).toBeNull();
    expect(root.textContent?.trim()).toBe('');
  });

  it('should be a labelled region once a picture is solved', () => {
    solve([makeObject('PGC 1')]);

    expect(section()?.getAttribute('aria-label')).toBe('Picture summary');
  });

  it('should say how many objects are shown', () => {
    solve([makeObject('PGC 1'), makeObject('PGC 2')]);

    expect(lines()).toEqual(['2 objects shown.']);
    expect(button('Show them')).toBeNull();
    expect(button('Find')).toBeNull();
  });

  describe('objects too faint for the picture', () => {
    const annotations = [
      makeObject('PGC 1', { isDetected: true }),
      makeObject('PGC 2', { isDetected: false }),
      makeObject('PGC 3', { isDetected: false }),
    ];

    it('should say how many more are catalogued and offer to show them', () => {
      solve(annotations);

      expect(lines()[0]).toBe(
        '1 object shown. 2 more are catalogued here but too faint for this picture. Show them',
      );
      const showThem = button('Show them');
      expect(showThem?.tagName).toBe('BUTTON');
      expect(showThem?.type).toBe('button');
      expect(descriptionOf(showThem)).toBe(
        '1 object shown. 2 more are catalogued here but too faint for this picture.',
      );
    });

    it('should switch "In my image only" off when "Show them" is clicked', () => {
      solve(annotations);
      const before = svc.stellarMapData().filters;

      button('Show them')?.click();
      fixture.detectChanges();

      expect(svc.stellarMapData().filters).toEqual({ ...before, onlyDetected: false });
      expect(lines()).toEqual(['3 objects shown.']);
      expect(button('Show them')).toBeNull();
    });

    it('should offer "Show them" again once the filter is switched back on', () => {
      solve(annotations);
      button('Show them')?.click();
      fixture.detectChanges();

      svc.updateAnnotationFilters({ onlyDetected: true });
      fixture.detectChanges();

      expect(button('Show them')).not.toBeNull();
    });
  });

  describe('farthest object', () => {
    const galaxy = makeObject('IC 342', { distanceLy: 10_700_000, distanceMethod: 'standard-candle' });
    const quasar = makeObject('Quasar 1', {
      type: 'QSO',
      distanceLy: 9_200_000_000,
      distanceMethod: 'redshift',
      isDetected: true,
    });

    it('should name the farthest object and offer to find it', () => {
      solve([galaxy, makeObject('PGC 2', { distanceLy: 4_000_000 })]);

      expect(lines()).toEqual([
        '2 objects shown.',
        'Farthest: IC 342, a galaxy 10.7 million light-years away. Find',
      ]);
      const find = button('Find');
      expect(find?.tagName).toBe('BUTTON');
      expect(find?.type).toBe('button');
      expect(descriptionOf(find)).toBe('Farthest: IC 342, a galaxy 10.7 million light-years away.');
    });

    it('should select the farthest object when "Find" is clicked', () => {
      solve([galaxy, makeObject('PGC 2', { distanceLy: 4_000_000 })]);
      const filtersBefore = svc.stellarMapData().filters;

      button('Find')?.click();

      expect(svc.selectedAnnotationId()).toBe('IC 342');
      expect(svc.stellarMapData().filters).toBe(filtersBefore);
    });

    it('should switch on the type toggle that hides the farthest object when "Find" is clicked', () => {
      solve([galaxy, quasar]);
      expect(svc.stellarMapData().filters.showQuasars).toBeFalse();
      expect(lines()[1]).toBe('Farthest: Quasar 1, a quasar 9.2 billion light-years away. Find');

      button('Find')?.click();
      fixture.detectChanges();

      expect(svc.selectedAnnotationId()).toBe('Quasar 1');
      expect(svc.stellarMapData().filters.showQuasars).toBeTrue();
      expect(lines()[0]).toBe('2 objects shown.');
    });

    it('should say "about" for an estimated distance', () => {
      solve([
        makeObject('2MASX J14030580+5414503', {
          catalog: 'GLADE',
          distanceLy: 2_100_000_000,
          distanceMethod: 'photometric-redshift',
        }),
      ]);

      expect(lines()[1]).toBe(
        'Farthest: 2MASX J14030580+5414503, a galaxy about 2.1 billion light-years away. Find',
      );
    });

    it('should leave the headline out when no object has a distance', () => {
      solve([makeObject('PGC 1'), makeObject('PGC 2')]);

      expect(lines()).toEqual(['2 objects shown.']);
      expect(button('Find')).toBeNull();
    });
  });

  describe('faint-object check', () => {
    const NOTICE =
      'The faint-object check did not run for this picture, so nothing is hidden for being too faint.';

    it('should say nothing about the check when it ran', () => {
      solve([makeObject('PGC 1')]);

      expect(lines()).not.toContain(NOTICE);
    });

    it('should say the check did not run when the server reports so', () => {
      solve([makeObject('PGC 1')], { status: 'timeout', durationMs: 4000, measured: 0, confirmed: 0 });

      expect(lines()).toEqual(['1 object shown.', NOTICE]);
    });

    it('should say the check did not run for a response from an older server', () => {
      solve([makeObject('PGC 1')], null);

      expect(lines()).toEqual(['1 object shown.', NOTICE]);
    });
  });

  it('should follow the map as filters change', () => {
    solve([makeObject('PGC 1'), makeObject('Sh2-155', { type: 'HII', catalog: 'Sh2' })]);
    expect(lines()[0]).toBe('2 objects shown.');

    svc.updateAnnotationFilters({ showNebulae: false, showSharpless: false });
    fixture.detectChanges();

    expect(lines()[0]).toBe('1 object shown.');
  });

  it('should disappear when the map is cleared', () => {
    solve([makeObject('PGC 1')]);

    svc.stellarMapData.update((d) => ({ ...d, annotations: [], measurement: undefined }));
    fixture.detectChanges();

    expect(section()).toBeNull();
  });
});
