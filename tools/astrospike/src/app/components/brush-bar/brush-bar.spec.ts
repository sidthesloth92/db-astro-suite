import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import { BRUSH_SIZE_DEFAULT_CSS_PX } from '../../constants/exclude-area.constants';
import { DetectedStar } from '../../models/detected-star.model';
import { ExcludeStroke } from '../../models/exclude-area.model';
import { ImageLoadService } from '../../services/image-load.service';
import { SpikeEditorService } from '../../services/spike-editor.service';
import { SpikeExportService } from '../../services/spike-export.service';
import { StarDetectionService } from '../../services/star-detection.service';
import { BrushBar } from './brush-bar';

/** Builds a detected star at an image position (id = flux-sorted index). */
function makeStar(id: number, x: number, y: number): DetectedStar {
  return {
    id,
    x,
    y,
    flux: 100 - id,
    peak: 1,
    area: 4,
    elongation: 1,
    color: { r: 255, g: 255, b: 255 },
    haloColor: { r: 255, g: 255, b: 255 },
  };
}

/** A painted dab of radius 1 over one image point. */
function dabAt(x: number, y: number): ExcludeStroke {
  return { mode: 'paint', radius: 1, points: [{ x, y }] };
}

describe('BrushBar', () => {
  let fixture: ComponentFixture<BrushBar>;
  let editor: SpikeEditorService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BrushBar],
      providers: [
        {
          provide: ImageLoadService,
          useValue: jasmine.createSpyObj<ImageLoadService>('ImageLoadService', ['loadImageFile']),
        },
        {
          provide: StarDetectionService,
          useValue: jasmine.createSpyObj<StarDetectionService>('StarDetectionService', ['detect']),
        },
        {
          provide: SpikeExportService,
          useValue: jasmine.createSpyObj<SpikeExportService>('SpikeExportService', ['exportImage']),
        },
        {
          provide: AnalyticsService,
          useValue: jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackEvent']),
        },
      ],
    });
    await TestBed.compileComponents();
    editor = TestBed.inject(SpikeEditorService);
    // Nine stars 10 px apart: the default cut (total^0.5) spikes the first three.
    editor.allStars.set(Array.from({ length: 9 }, (_unused, i) => makeStar(i, i * 10, 0)));
    fixture = TestBed.createComponent(BrushBar);
    fixture.detectChanges();
  });

  /** The bar's own text, whitespace collapsed. */
  function text(): string {
    return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
  }

  /** The mode tab with this label. */
  function modeTab(label: string): HTMLButtonElement {
    const tabs: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('button[role="tab"]');
    const match = Array.from(tabs).find((tab) => tab.textContent?.trim() === label);
    if (match === undefined) {
      throw new Error(`mode tab "${label}" not rendered`);
    }
    return match;
  }

  /** The action button with this label. */
  function action(label: string): HTMLButtonElement {
    const buttons: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('.brush-bar__actions button');
    const match = Array.from(buttons).find((button) => button.textContent?.trim() === label);
    if (match === undefined) {
      throw new Error(`action "${label}" not rendered`);
    }
    return match;
  }

  /** The brush size slider. */
  function sizeSlider(): HTMLInputElement {
    const slider: HTMLInputElement | null =
      fixture.nativeElement.querySelector('input[type="range"]');
    if (slider === null) {
      throw new Error('size slider not rendered');
    }
    return slider;
  }

  it('should be labelled as the hide-spikes tool', () => {
    const section: HTMLElement | null = fixture.nativeElement.querySelector(
      'section[aria-label="Hide spikes in an area"]',
    );
    expect(section).toBeTruthy();
    expect(text()).toContain('Paint over stars to remove their spikes and glow.');
  });

  it('should start on Paint and switch the brush to Erase and back', () => {
    expect(modeTab('Paint').getAttribute('aria-selected')).toBe('true');

    modeTab('Erase').click();
    fixture.detectChanges();
    expect(editor.brushMode()).toBe('erase');
    expect(modeTab('Erase').getAttribute('aria-selected')).toBe('true');

    modeTab('Paint').click();
    fixture.detectChanges();
    expect(editor.brushMode()).toBe('paint');
  });

  it('should show the brush size and change it from the slider', () => {
    expect(text()).toContain(`${BRUSH_SIZE_DEFAULT_CSS_PX} px`);

    sizeSlider().value = '80';
    sizeSlider().dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(editor.brushSize()).toBe(80);
    expect(text()).toContain('80 px');
  });

  it('should count the spikes the painted areas hide, in the right number', () => {
    expect(text()).toContain('0 spikes hidden');

    editor.excludeStrokes.set([dabAt(0, 0)]);
    fixture.detectChanges();
    expect(text()).toContain('1 spike hidden');

    editor.excludeStrokes.set([dabAt(0, 0), dabAt(10, 0)]);
    fixture.detectChanges();
    expect(text()).toContain('2 spikes hidden');
  });

  it('should not count faint stars that had no spikes to lose', () => {
    editor.excludeStrokes.set([dabAt(80, 0)]);
    fixture.detectChanges();

    expect(text()).toContain('0 spikes hidden');
  });

  it('should only offer Clear all once something is painted', () => {
    expect(action('Clear all').disabled).toBeTrue();

    editor.excludeStrokes.set([dabAt(0, 0)]);
    fixture.detectChanges();

    expect(action('Clear all').disabled).toBeFalse();
  });

  it('should clear every painted area from Clear all', () => {
    const clearSpy = spyOn(editor, 'clearExcludeAreas').and.callThrough();
    editor.excludeStrokes.set([dabAt(0, 0), dabAt(10, 0)]);
    fixture.detectChanges();

    action('Clear all').click();
    fixture.detectChanges();

    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(editor.excludeStrokes()).toEqual([]);
    expect(text()).toContain('0 spikes hidden');
  });

  it('should leave brush mode from Done and keep the painted areas', () => {
    editor.toggleBrushMode();
    editor.excludeStrokes.set([dabAt(0, 0)]);
    fixture.detectChanges();

    action('Done').click();

    expect(editor.isBrushing()).toBeFalse();
    expect(editor.excludeStrokes().length).toBe(1);
  });
});
