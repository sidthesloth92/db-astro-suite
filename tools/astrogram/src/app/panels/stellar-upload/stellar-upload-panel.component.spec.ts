import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import type { StellarMapData } from '../../models/card-data.model';
import { DEFAULT_GLOBAL_ANNOTATION_SETTINGS } from '../../models/annotation-settings.models';
import { AstrosolveService } from '../../services/astrosolve.service';
import { CardDataService } from '../../services/card-data.service';
import type { AstroSolveResponse } from '../../services/models/astrosolve.response';
import { WcsService } from '../../services/wcs.service';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { StellarUploadPanelComponent } from './stellar-upload-panel.component';

function makeAnalyticsStub(): Record<string, jasmine.Spy> {
  return new Proxy({} as Record<string, jasmine.Spy>, {
    get(target, prop: string) {
      if (!target[prop]) {
        target[prop] = jasmine.createSpy(prop);
      }
      return target[prop];
    },
  });
}

const emptyMap: StellarMapData = {
  backgroundImage: null,
  rawFile: null,
  aspectRatio: 'auto',
  annotations: [],
  filters: {
    onlyNamed: false,
    onlyDetected: true,
    showMessier: true,
    showNGC: true,
    showIC: true,
    showCaldwell: true,
    showSharpless: true,
    showAbellClusters: true,
    showGalaxies: true,
    showOpenClusters: true,
    showGlobularClusters: true,
    showPlanetaryNebulae: true,
    showNebulae: true,
    showQuasars: true,
    showNamedStars: true,
    showHDStars: true,
    showFieldStars: true,
    maxStarMagnitude: 7,
  },
  globalAnnotationSettings: { ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS },
  kindStyles: buildKindStyles(() => ({ color: '#101010', labelColor: '#202020' })),
};

describe('StellarUploadPanelComponent', () => {
  let dataStub: {
    stellarMapData: ReturnType<typeof signal<StellarMapData>>;
  };
  let wcsStub: {
    initialize: jasmine.Spy;
    skyToPix: jasmine.Spy;
    getArcsecPerPixel: jasmine.Spy;
    getImageWidth: jasmine.Spy;
    getImageHeight: jasmine.Spy;
  };
  let solveStub: {
    loadLimits: jasmine.Spy;
    formatLimitsHint: jasmine.Spy;
    hasAccessKey: jasmine.Spy;
    validateForUpload: jasmine.Spy;
    saveAccessKey: jasmine.Spy;
    clearAccessKey: jasmine.Spy;
    solveImage: jasmine.Spy;
  };

  beforeEach(async () => {
    dataStub = {
      stellarMapData: signal<StellarMapData>({ ...emptyMap }),
    };
    solveStub = {
      loadLimits: jasmine.createSpy('loadLimits').and.resolveTo({}),
      formatLimitsHint: jasmine.createSpy('formatLimitsHint').and.returnValue('JPG/PNG · max 10 MB'),
      hasAccessKey: jasmine.createSpy('hasAccessKey').and.returnValue(true),
      validateForUpload: jasmine.createSpy('validateForUpload'),
      saveAccessKey: jasmine.createSpy('saveAccessKey'),
      clearAccessKey: jasmine.createSpy('clearAccessKey'),
      solveImage: jasmine.createSpy('solveImage'),
    };
    wcsStub = {
      initialize: jasmine.createSpy('initialize'),
      skyToPix: jasmine.createSpy('skyToPix').and.returnValue({ x: 500, y: 400 }),
      getArcsecPerPixel: jasmine.createSpy('getArcsecPerPixel').and.returnValue(2),
      getImageWidth: jasmine.createSpy('getImageWidth').and.returnValue(1000),
      getImageHeight: jasmine.createSpy('getImageHeight').and.returnValue(800),
    };

    await TestBed.configureTestingModule({
      imports: [StellarUploadPanelComponent],
      providers: [
        { provide: CardDataService, useValue: dataStub },
        { provide: AstrosolveService, useValue: solveStub },
        { provide: WcsService, useValue: wcsStub },
        { provide: AnalyticsService, useValue: makeAnalyticsStub() },
      ],
    }).compileComponents();
  });

  it('renders the upload card when no image is loaded', () => {
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('.upload-card') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Upload Target');
  });

  it('shows the solve bar when an image is uploaded but no annotations exist', () => {
    dataStub.stellarMapData.update((d) => ({ ...d, backgroundImage: 'data:img' }));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    const solveBtn = fixture.nativeElement.querySelector('.solve-btn') as HTMLElement;
    expect(solveBtn).toBeTruthy();
  });

  it('surfaces a UI hint when loadLimits rejects', async () => {
    solveStub.loadLimits.and.rejectWith(new Error('network'));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.loadLimitsError()).toContain('Could not load');
  });

  it('renders the FOV preset dropdown defaulting to Auto when an image is uploaded', () => {
    dataStub.stellarMapData.update((d) => ({ ...d, backgroundImage: 'data:img' }));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('dba-ui-select');
    expect(select).toBeTruthy();
    expect(fixture.componentInstance.fovPreset()).toBe('auto' as never);
  });

  it('updates the selected preset signal on dropdown change', () => {
    dataStub.stellarMapData.update((d) => ({ ...d, backgroundImage: 'data:img' }));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.onFovPresetChange('narrow');
    expect(fixture.componentInstance.fovPreset()).toBe('narrow' as never);
  });

  it('passes the selected FOV preset into solveImage', async () => {
    // Reject so the success path (which touches the bare WcsService stub) is
    // skipped — solveImage is invoked with hints before any WcsService call,
    // so the recorded args still carry the preset.
    solveStub.solveImage.and.rejectWith(new Error('stop'));
    dataStub.stellarMapData.update((d) => ({
      ...d,
      backgroundImage: 'data:img',
      rawFile: new File(['x'], 'shot.jpg', { type: 'image/jpeg' }),
    }));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    cmp.onFovPresetChange('wide');
    await cmp.triggerPlateSolve('test-key');
    const hints = solveStub.solveImage.calls.mostRecent().args[1] as { fovPreset?: string };
    expect(hints.fovPreset).toBe('wide');
  });

  it('resets the map document on resetMap()', () => {
    dataStub.stellarMapData.update((d) => ({
      ...d,
      backgroundImage: 'data:img',
      annotations: [
        { id: 'x', xPercent: 0, yPercent: 0, radiusDb: 10, label: 'X', visible: true, source: 'custom' },
      ],
    }));
    const fixture = TestBed.createComponent(StellarUploadPanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.resetMap();
    expect(dataStub.stellarMapData().backgroundImage).toBeNull();
    expect(dataStub.stellarMapData().annotations.length).toBe(0);
  });

  describe('faint-object check of a solve', () => {
    const response: AstroSolveResponse = {
      metadata: { ra: 10, dec: 20, scale: 2, wcs: 'WCS', radius_searched: 1 },
      objects: [
        {
          name: 'PGC 1',
          type: 'G',
          ra: 10,
          dec: 20,
          magnitude: 16,
          source: 'local',
          position: { x: 0.25, y: 0.75 },
          visibility: { snr: 0.4, confirmed: false },
        },
      ],
      measurement: { status: 'measured', durationMs: 120, measured: 1, confirmed: 0 },
    };

    beforeEach(() => {
      dataStub.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: 'data:img',
        rawFile: new File(['x'], 'shot.jpg', { type: 'image/jpeg' }),
      }));
    });

    it('should keep the measurement summary of the solve with the map', async () => {
      solveStub.solveImage.and.resolveTo(response);
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(dataStub.stellarMapData().measurement).toEqual(response.measurement);
    });

    it('should place a solved object where the server says it is and record its verdict', async () => {
      solveStub.solveImage.and.resolveTo(response);
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      const [annotation] = dataStub.stellarMapData().annotations;
      expect(annotation.xPercent).toBe(25);
      expect(annotation.yPercent).toBe(75);
      expect(annotation.isDetected).toBeFalse();
    });

    it('should leave the measurement summary undefined when the server sends none', async () => {
      solveStub.solveImage.and.resolveTo({ ...response, measurement: undefined });
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(dataStub.stellarMapData().measurement).toBeUndefined();
    });

    it('should replace the measurement summary of an earlier solve', async () => {
      dataStub.stellarMapData.update((d) => ({
        ...d,
        measurement: { status: 'measured', durationMs: 5, measured: 9, confirmed: 9 },
      }));
      solveStub.solveImage.and.resolveTo({
        ...response,
        measurement: { status: 'timeout', durationMs: 4000, measured: 0, confirmed: 0 },
      });
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(dataStub.stellarMapData().measurement?.status).toBe('timeout');
    });

    it('should drop the measurement summary when the map is cleared', () => {
      dataStub.stellarMapData.update((d) => ({ ...d, measurement: response.measurement }));
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      fixture.componentInstance.resetMap();

      expect(dataStub.stellarMapData().measurement).toBeUndefined();
    });
  });

  describe('type colours across a session', () => {
    /** The user's own choices, which a new image or a new solve must not undo. */
    const chosenKindStyles = buildKindStyles((kind) => ({
      color: kind === 'galaxy' ? '#aa0000' : '#101010',
      labelColor: '#202020',
    }));

    beforeEach(() => {
      dataStub.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: 'data:img',
        rawFile: new File(['x'], 'shot.jpg', { type: 'image/jpeg' }),
        kindStyles: chosenKindStyles,
        globalAnnotationSettings: { ...d.globalAnnotationSettings, color: '#00bb00' },
        filters: { ...d.filters, showQuasars: false },
      }));
    });

    it('should keep the chosen type colours, global style and filters when the map is cleared', () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      fixture.componentInstance.resetMap();

      const data = dataStub.stellarMapData();
      expect(data.annotations).toEqual([]);
      expect(data.kindStyles).toEqual(chosenKindStyles);
      expect(data.globalAnnotationSettings.color).toBe('#00bb00');
      expect(data.filters.showQuasars).toBeFalse();
    });

    it('should keep the chosen type colours, global style and filters after a new solve', async () => {
      const response: AstroSolveResponse = {
        metadata: { ra: 10, dec: 20, scale: 2, wcs: 'WCS', radius_searched: 1 },
        objects: [
          { name: 'NGC 3031', type: 'G', ra: 10, dec: 20, magnitude: 7, source: 'local' },
          { name: 'PGC 28630', type: 'G', ra: 10.1, dec: 20.1, magnitude: 15, source: 'local' },
        ],
      };
      solveStub.solveImage.and.resolveTo(response);
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      const data = dataStub.stellarMapData();
      expect(data.annotations.map((a) => a.label)).toEqual(['NGC 3031', 'PGC 28630']);
      expect(data.kindStyles).toEqual(chosenKindStyles);
      expect(data.globalAnnotationSettings.color).toBe('#00bb00');
      expect(data.filters.showQuasars).toBeFalse();
    });
  });
});
