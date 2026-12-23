import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import type { StellarMapData } from '../../models/card-data.model';
import { DEFAULT_GLOBAL_ANNOTATION_SETTINGS } from '../../models/annotation-settings.models';
import { AstrosolveService } from '../../services/astrosolve.service';
import { CardDataService } from '../../services/card-data.service';
import { AstrosolveError } from '../../services/models/astrosolve.error';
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
    showSupernovaRemnants: true,
    showQuasars: true,
    showNamedStars: true,
    showHDStars: true,
    showFieldStars: true,
    maxStarMagnitude: 7,
    maxDeepSkyMagnitude: 24,
    showLyndsNebulae: true,
  },
  globalAnnotationSettings: { ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS },
  kindStyles: buildKindStyles(() => ({ color: '#101010', labelColor: '#202020' })),
};

describe('StellarUploadPanelComponent', () => {
  let dataStub: {
    stellarMapData: ReturnType<typeof signal<StellarMapData>>;
    resetStellarMap: jasmine.Spy;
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
    prepareSolveUpload: jasmine.Spy;
    saveAccessKey: jasmine.Spy;
    clearAccessKey: jasmine.Spy;
    solveImage: jasmine.Spy;
  };

  beforeEach(async () => {
    const stellarMapData = signal<StellarMapData>({ ...emptyMap });
    dataStub = {
      stellarMapData,
      // The store's reset: back to the starting document.
      resetStellarMap: jasmine
        .createSpy('resetStellarMap')
        .and.callFake(() => stellarMapData.set({ ...emptyMap })),
    };
    solveStub = {
      loadLimits: jasmine.createSpy('loadLimits').and.resolveTo({}),
      formatLimitsHint: jasmine.createSpy('formatLimitsHint').and.returnValue('JPG/PNG · max 10 MB'),
      hasAccessKey: jasmine.createSpy('hasAccessKey').and.returnValue(true),
      validateForUpload: jasmine.createSpy('validateForUpload'),
      prepareSolveUpload: jasmine.createSpy('prepareSolveUpload'),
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

    it('should return type colours, global style, filters and field of view to their defaults when the map is cleared', () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();
      fixture.componentInstance.onFovPresetChange('wide');

      fixture.componentInstance.resetMap();

      const data = dataStub.stellarMapData();
      expect(dataStub.resetStellarMap).toHaveBeenCalledTimes(1);
      expect(data.annotations).toEqual([]);
      expect(data.kindStyles).toEqual(emptyMap.kindStyles);
      expect(data.globalAnnotationSettings.color).toBe(DEFAULT_GLOBAL_ANNOTATION_SETTINGS.color);
      expect(data.filters).toEqual(emptyMap.filters);
      expect(fixture.componentInstance.fovPreset()).toBe('auto');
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

  describe('picking a photo', () => {
    let fixture: ComponentFixture<StellarUploadPanelComponent>;

    /** A real PNG of the given pixel size, which the browser can decode for the map. */
    async function pngFile(width: number, height: number, name: string): Promise<File> {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no test photo'))), 'image/png');
      });
      return new File([png], name, { type: 'image/png' });
    }

    /** The rendered panel. */
    function panel(): HTMLElement {
      return fixture.nativeElement;
    }

    /** The hidden file input behind the upload card. */
    function fileInput(): HTMLInputElement {
      const input = panel().querySelector<HTMLInputElement>('input[type="file"]');
      if (!input) {
        throw new Error('No file input');
      }
      return input;
    }

    /** Picks the given files in the file input, as the file picker of the OS would. */
    function pick(...files: File[]): void {
      const transfer = new DataTransfer();
      for (const file of files) {
        transfer.items.add(file);
      }
      const input = fileInput();
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    }

    /** Waits until a condition holds, then refreshes the view; fails after four seconds. */
    async function until(condition: () => boolean, what: string): Promise<void> {
      const deadline = Date.now() + 4000;
      while (!condition()) {
        if (Date.now() > deadline) {
          throw new Error(`Timed out waiting for ${what}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      fixture.detectChanges();
    }

    /** The text of an element of the panel, or null when it is not shown. */
    function textOf(selector: string): string | null {
      const element = panel().querySelector(selector);
      return element ? (element.textContent?.trim() ?? '') : null;
    }

    beforeEach(() => {
      solveStub.validateForUpload.and.resolveTo({ ok: true });
      solveStub.prepareSolveUpload.and.callFake((file: File) => Promise.resolve(file));
      fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();
    });

    it('should show the photo itself on the map, at its own size', async () => {
      const photo = await pngFile(60, 40, 'm31.png');

      pick(photo);
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      const data = dataStub.stellarMapData();
      expect(data.backgroundImage).toMatch(/^data:image\/png;base64,/);
      expect(data.naturalWidth).toBe(60);
      expect(data.naturalHeight).toBe(40);
    });

    it('should keep the photo itself for the solve when the server takes it as it is', async () => {
      const photo = await pngFile(60, 40, 'm31.png');

      pick(photo);
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      expect(solveStub.validateForUpload).toHaveBeenCalledOnceWith(photo);
      expect(solveStub.prepareSolveUpload).toHaveBeenCalledOnceWith(photo);
      expect(dataStub.stellarMapData().rawFile).toBe(photo);
    });

    it('should keep the smaller copy for the solve and still show the photo at full size', async () => {
      const photo = await pngFile(60, 40, 'm31.png');
      const copy = await pngFile(30, 20, 'm31-solve.png');
      solveStub.prepareSolveUpload.and.resolveTo(copy);

      pick(photo);
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      const data = dataStub.stellarMapData();
      expect(data.rawFile).toBe(copy);
      expect(data.naturalWidth).toBe(60);
      expect(data.naturalHeight).toBe(40);
    });

    it('should offer the solve once the photo is on the map', async () => {
      pick(await pngFile(60, 40, 'm31.png'));
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      expect(textOf('.upload-card')).toBeNull();
      expect(textOf('.solve-btn')).toBe('ASTROSOLVE');
    });

    it('should show why a file was refused, on the upload card, and not load it', async () => {
      solveStub.validateForUpload.and.resolveTo({
        ok: false,
        kind: 'size',
        reason: 'File is 120.0 MB. Maximum allowed is 100 MB.',
      });

      pick(await pngFile(60, 40, 'm31.png'));
      await until(() => fixture.componentInstance.uploadError() !== '', 'the error');

      expect(textOf('.upload-error')).toBe('File is 120.0 MB. Maximum allowed is 100 MB.');
      expect(solveStub.prepareSolveUpload).not.toHaveBeenCalled();
      expect(dataStub.stellarMapData().backgroundImage).toBeNull();
      expect(dataStub.stellarMapData().rawFile).toBeNull();
      expect(fileInput().value).toBe('');
    });

    it('should show why a photo could not be prepared for solving, and not load it', async () => {
      solveStub.prepareSolveUpload.and.rejectWith(
        new AstrosolveError(
          'This photo could not be prepared for solving (no copy fits the server limits). Try a copy under 8000 px and 25 MB.',
        ),
      );

      pick(await pngFile(60, 40, 'm31.png'));
      await until(() => fixture.componentInstance.uploadError() !== '', 'the error');

      expect(textOf('.upload-error')).toBe(
        'This photo could not be prepared for solving (no copy fits the server limits). Try a copy under 8000 px and 25 MB.',
      );
      expect(dataStub.stellarMapData().backgroundImage).toBeNull();
      expect(fileInput().value).toBe('');
    });

    it('should clear an earlier error once a good photo is picked', async () => {
      solveStub.validateForUpload.and.resolveTo({ ok: false, kind: 'format', reason: 'Only .png files are accepted.' });
      pick(await pngFile(60, 40, 'notes.txt'));
      await until(() => fixture.componentInstance.uploadError() !== '', 'the error');
      solveStub.validateForUpload.and.resolveTo({ ok: true });

      pick(await pngFile(60, 40, 'm31.png'));
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      expect(fixture.componentInstance.uploadError()).toBe('');
    });

    it('should show the warning about a large file next to the solve button', async () => {
      const warning = 'This is a large file (22.0 MB). The plate solve may take a while.';
      solveStub.validateForUpload.and.resolveTo({ ok: true, softWarning: warning });

      pick(await pngFile(60, 40, 'm31.png'));
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      expect(textOf('.solve-status')).toBe(warning);
    });

    it('should do nothing when the file picker is closed without a file', async () => {
      pick();
      await fixture.whenStable();

      expect(solveStub.validateForUpload).not.toHaveBeenCalled();
      expect(dataStub.stellarMapData().backgroundImage).toBeNull();
    });

    it('should take the first file when several are dropped on the picker', async () => {
      const first = await pngFile(60, 40, 'first.png');
      const second = await pngFile(30, 20, 'second.png');

      pick(first, second);
      await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

      expect(solveStub.validateForUpload).toHaveBeenCalledOnceWith(first);
      expect(dataStub.stellarMapData().naturalWidth).toBe(60);
    });

    it('should show why a photo could not be loaded onto the map', async () => {
      // It passes the checks (stubbed here) but the browser cannot decode it.
      pick(new File(['these bytes are not a picture'], 'broken.png', { type: 'image/png' }));
      await until(() => fixture.componentInstance.uploadError() !== '', 'the error');

      expect(textOf('.upload-error')).toBe('The image could not be decoded.');
      expect(dataStub.stellarMapData().backgroundImage).toBeNull();
      expect(fileInput().value).toBe('');
    });

    describe('while a large photo is being prepared', () => {
      /** A step of the preparation that the test finishes by hand, like the slow work on a very large photo. */
      function slowStep(): { promise: Promise<File>; finish: (copy: File) => void; fail: (reason: Error) => void } {
        let finish: (copy: File) => void = () => undefined;
        let fail: (reason: Error) => void = () => undefined;
        const promise = new Promise<File>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        });
        return { promise, finish: (copy) => finish(copy), fail: (reason) => fail(reason) };
      }

      /** The upload card. */
      function card(): HTMLButtonElement {
        const button = panel().querySelector<HTMLButtonElement>('button.upload-card');
        if (!button) {
          throw new Error('No upload card');
        }
        return button;
      }

      /** Gives a finished or dropped preparation time to run to its end. */
      async function settle(): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 100));
        fixture.detectChanges();
      }

      it('should not look busy before a photo is picked', () => {
        expect(fixture.componentInstance.isPreparing()).toBeFalse();
        expect(textOf('.upload-title')).toBe('Upload Target');
        expect(card().disabled).toBeFalse();
        expect(card().getAttribute('aria-busy')).toBe('false');
      });

      it('should say "Preparing photo..." on the card, which is busy and takes no click', async () => {
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);

        pick(await pngFile(60, 40, 'm31.png'));
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        expect(textOf('.upload-title')).toBe('Preparing photo...');
        expect(card().textContent).not.toContain('Upload Target');
        expect(card().disabled).toBeTrue();
        expect(card().getAttribute('aria-busy')).toBe('true');
        expect(dataStub.stellarMapData().backgroundImage).toBeNull();
      });

      it('should say so from the moment the photo is picked, before it is even checked', async () => {
        const photo = await pngFile(60, 40, 'm31.png');
        solveStub.validateForUpload.and.returnValue(new Promise(() => undefined));

        pick(photo);
        fixture.detectChanges();

        expect(textOf('.upload-title')).toBe('Preparing photo...');
      });

      it('should show the photo and stop being busy once it is prepared', async () => {
        const photo = await pngFile(60, 40, 'm31.png');
        const copy = await pngFile(30, 20, 'm31-solve.png');
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);
        pick(photo);
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        step.finish(copy);
        await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

        expect(fixture.componentInstance.isPreparing()).toBeFalse();
        expect(dataStub.stellarMapData().rawFile).toBe(copy);
        expect(textOf('.upload-title')).toBeNull();
      });

      it('should go back to the upload card, with the reason, when the photo cannot be prepared', async () => {
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);
        pick(await pngFile(60, 40, 'm31.png'));
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        step.fail(new AstrosolveError('This photo could not be prepared for solving (out of memory).'));
        await until(() => fixture.componentInstance.uploadError() !== '', 'the error');

        expect(fixture.componentInstance.isPreparing()).toBeFalse();
        expect(textOf('.upload-title')).toBe('Upload Target');
        expect(textOf('.upload-error')).toBe('This photo could not be prepared for solving (out of memory).');
        expect(card().disabled).toBeFalse();
        expect(card().getAttribute('aria-busy')).toBe('false');
      });

      it('should ignore a photo picked while another is being prepared', async () => {
        const first = await pngFile(60, 40, 'first.png');
        const second = await pngFile(30, 20, 'second.png');
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);
        pick(first);
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        pick(second);
        step.finish(first);
        await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

        expect(solveStub.validateForUpload).toHaveBeenCalledOnceWith(first);
        expect(dataStub.stellarMapData().rawFile).toBe(first);
        expect(dataStub.stellarMapData().naturalWidth).toBe(60);
      });

      it('should take another photo once the first one has failed', async () => {
        const second = await pngFile(30, 20, 'second.png');
        solveStub.prepareSolveUpload.and.rejectWith(new AstrosolveError('No copy fits.'));
        pick(await pngFile(60, 40, 'first.png'));
        await until(() => fixture.componentInstance.uploadError() !== '', 'the error');
        solveStub.prepareSolveUpload.and.callFake((file: File) => Promise.resolve(file));

        pick(second);
        await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the photo to load');

        expect(dataStub.stellarMapData().rawFile).toBe(second);
        expect(fixture.componentInstance.uploadError()).toBe('');
      });

      it('should not put a photo on a map that was cleared while it was being prepared', async () => {
        const photo = await pngFile(60, 40, 'm31.png');
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);
        pick(photo);
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        fixture.componentInstance.resetMap();
        step.finish(photo);
        await settle();

        expect(dataStub.stellarMapData().backgroundImage).toBeNull();
        expect(dataStub.stellarMapData().rawFile).toBeNull();
        expect(fixture.componentInstance.isPreparing()).toBeFalse();
        expect(textOf('.upload-title')).toBe('Upload Target');
      });

      it('should never let an older photo overwrite a newer one', async () => {
        const older = await pngFile(60, 40, 'older.png');
        const newer = await pngFile(30, 20, 'newer.png');
        const step = slowStep();
        solveStub.prepareSolveUpload.and.callFake((file: File) =>
          file === older ? step.promise : Promise.resolve(file),
        );
        pick(older);
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');
        // The map is cleared and a newer photo is picked while the older one is still in the works.
        fixture.componentInstance.resetMap();
        pick(newer);
        await until(() => dataStub.stellarMapData().backgroundImage !== null, 'the newer photo to load');

        step.finish(older);
        await settle();

        expect(dataStub.stellarMapData().rawFile).toBe(newer);
        expect(dataStub.stellarMapData().naturalWidth).toBe(30);
        expect(dataStub.stellarMapData().naturalHeight).toBe(20);
      });

      it('should not show the failure of a photo whose turn has passed', async () => {
        const step = slowStep();
        solveStub.prepareSolveUpload.and.returnValue(step.promise);
        pick(await pngFile(60, 40, 'm31.png'));
        await until(() => solveStub.prepareSolveUpload.calls.count() === 1, 'the preparation to start');

        fixture.componentInstance.resetMap();
        step.fail(new AstrosolveError('No copy fits.'));
        await settle();

        expect(fixture.componentInstance.uploadError()).toBe('');
        expect(textOf('.upload-error')).toBeNull();
      });
    });
  });

  describe('solving a photo from a smaller copy', () => {
    /** The 2500 px copy that was sent in place of a 6000 by 4000 photo. */
    const copy = new File(['copy'], 'm31-solve.png', { type: 'image/png' });

    const response: AstroSolveResponse = {
      metadata: { ra: 10, dec: 20, scale: 2.4, wcs: 'WCS OF THE COPY', radius_searched: 1 },
      objects: [
        {
          name: 'NGC 224',
          type: 'G',
          ra: 10,
          dec: 20,
          magnitude: 3.4,
          source: 'local',
          sizeArcmin: 4,
          position: { x: 0.25, y: 0.75 },
        },
        { name: 'PGC 2', type: 'G', ra: 10.1, dec: 20.1, magnitude: 15, source: 'local' },
      ],
    };

    beforeEach(() => {
      dataStub.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: 'data:img',
        rawFile: copy,
        naturalWidth: 6000,
        naturalHeight: 4000,
      }));
      solveStub.solveImage.and.resolveTo(response);
      // What the plate solution gives once it is scaled to the 6000 by 4000 photo.
      wcsStub.getImageWidth.and.returnValue(6000);
      wcsStub.getImageHeight.and.returnValue(4000);
      wcsStub.getArcsecPerPixel.and.returnValue(1);
      wcsStub.skyToPix.and.returnValue({ x: 3000, y: 1000 });
    });

    it('should send the copy to be solved', async () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(solveStub.solveImage.calls.mostRecent().args[0]).toBe(copy);
    });

    it('should read the plate solution for the size of the photo on the map, not of the copy', async () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(wcsStub.initialize).toHaveBeenCalledOnceWith('WCS OF THE COPY', 6000, 4000);
    });

    it('should place an object the server positioned at the same place in the photo', async () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      const [positioned] = dataStub.stellarMapData().annotations;
      expect(positioned.xPercent).toBe(25);
      expect(positioned.yPercent).toBe(75);
    });

    it('should place an object without a position by projecting it onto the photo', async () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      // Pixel 3000, 1000 of a 6000 by 4000 photo.
      const [, projected] = dataStub.stellarMapData().annotations;
      expect(wcsStub.skyToPix).toHaveBeenCalledOnceWith(10.1, 20.1);
      expect(projected.xPercent).toBe(50);
      expect(projected.yPercent).toBe(25);
    });

    it('should size the rings in pixels of the photo', async () => {
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      // 4 arcminutes across at 1 arcsecond per photo pixel: 240 px, a radius of 120.
      expect(dataStub.stellarMapData().annotations[0].radiusDb).toBe(120);
    });

    it('should fall back to a 1080 px square when the size of the photo is unknown', async () => {
      dataStub.stellarMapData.update((d) => ({ ...d, naturalWidth: undefined, naturalHeight: undefined }));
      const fixture = TestBed.createComponent(StellarUploadPanelComponent);
      fixture.detectChanges();

      await fixture.componentInstance.triggerPlateSolve('test-key');

      expect(wcsStub.initialize).toHaveBeenCalledOnceWith('WCS OF THE COPY', 1080, 1080);
    });
  });
});
