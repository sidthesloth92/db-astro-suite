import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { STORAGE_SERVICE_TOKEN, type StorageService } from '@db-astro-suite/ui';
import { environment } from '../../environments/environment';
import type { MeasurementSummary } from '../models/measurement-summary.model';
import {
  FALLBACK_UPLOAD_LIMITS,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_SIDE_PX,
  SOLVE_COPY_JPEG_QUALITY,
  SOLVE_COPY_LONG_SIDE_PX,
} from './astrosolve.constants';
import { AstrosolveService } from './astrosolve.service';
import { AstrosolveError } from './models/astrosolve.error';
import type {
  AstroSolveApiResponse,
  AstroSolveResponse,
  CatalogObject,
  SolveMetadata,
} from './models/astrosolve.response';
import { FovPreset } from './models/fov-preset.enum';
import type { UploadLimits } from './models/upload-limits.model';

/**
 * Tests for the AstrosolveService solve request wiring — specifically that
 * the FOV preset is forwarded to the backend as the `fov_preset` multipart
 * field (and omitted for the Auto default).
 */
describe('AstrosolveService.solveImage', () => {
  const SOLVE_URL = `${environment.apiBaseUrl}/api/v1/solve`;
  let service: AstrosolveService;
  let httpMock: HttpTestingController;

  const storageStub: StorageService = {
    getItem: (): string | null => 'test-key',
    setItem: (): void => undefined,
    removeItem: (): void => undefined,
  };

  const file = new File(['data'], 'shot.jpg', { type: 'image/jpeg' });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: STORAGE_SERVICE_TOKEN, useValue: storageStub },
      ],
    });
    service = TestBed.inject(AstrosolveService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function flushSolve(): FormData {
    const req = httpMock.expectOne(SOLVE_URL);
    const body = req.request.body as FormData;
    req.flush({ details: { metadata: {}, objects: [] } });
    return body;
  }

  it('appends fov_preset when a non-Auto preset is supplied', async () => {
    const promise = service.solveImage(file, { fovPreset: FovPreset.Narrow });
    const body = flushSolve();
    await promise;
    expect(body.get('fov_preset')).toBe('narrow');
  });

  it('omits fov_preset for the Auto default', async () => {
    const promise = service.solveImage(file, { fovPreset: FovPreset.Auto });
    const body = flushSolve();
    await promise;
    expect(body.get('fov_preset')).toBeNull();
  });

  it('omits fov_preset when no preset is supplied', async () => {
    const promise = service.solveImage(file, {});
    const body = flushSolve();
    await promise;
    expect(body.get('fov_preset')).toBeNull();
  });

  describe('solve response', () => {
    const metadata: SolveMetadata = { ra: 10, dec: 20, scale: 2, wcs: 'WCS', radius_searched: 1 };

    /** Answers the pending solve request with the given `details` payload. */
    function flushDetails(details: AstroSolveResponse): void {
      const body: AstroSolveApiResponse = { code: 'OK', message: 'Solved', details };
      httpMock.expectOne(SOLVE_URL).flush(body);
    }

    it('should return the band, distance method, redshift, morphology, position and visibility of each object', async () => {
      const galaxy: CatalogObject = {
        name: '2MASX J14030580+5414503',
        type: 'G',
        ra: 210.77,
        dec: 54.24,
        magnitude: 14.2,
        source: 'local',
        catalog: 'GLADE',
        distanceLy: 23_100_000,
        magnitudeBand: 'B',
        distanceMethod: 'photometric-redshift',
        redshift: 0.0123,
        morphType: 'SABc',
        position: { x: 0.25, y: 0.75 },
        visibility: { snr: 6.1, confirmed: true },
      };
      const promise = service.solveImage(file, {});
      flushDetails({ metadata, objects: [galaxy] });

      const result = await promise;

      expect(result.objects).toEqual([galaxy]);
    });

    it('should return the measurement summary of the faint-object check', async () => {
      const measurement: MeasurementSummary = {
        status: 'measured',
        durationMs: 412,
        measured: 38,
        confirmed: 21,
      };
      const promise = service.solveImage(file, {});
      flushDetails({ metadata, objects: [], measurement });

      const result = await promise;

      expect(result.measurement).toEqual(measurement);
    });

    it('should return a response from an older server, which sends none of the new fields', async () => {
      const galaxy: CatalogObject = {
        name: 'IC 342',
        type: 'G',
        ra: 56.7,
        dec: 68.1,
        magnitude: 9.68,
        source: 'local',
      };
      const promise = service.solveImage(file, {});
      flushDetails({ metadata, objects: [galaxy] });

      const result = await promise;

      expect(result.measurement).toBeUndefined();
      expect(result.objects[0].visibility).toBeUndefined();
      expect(result.objects[0].position).toBeUndefined();
    });
  });
});

/**
 * Tests for the path a picked photo takes before it is solved: the check of
 * the file, and the smaller copy sent for a photo over the server's limits.
 * The photos are real images, decoded and resized by the browser, with the
 * server's limits scaled down so they stay small.
 */
describe('AstrosolveService photo upload', () => {
  const LIMITS_URL = `${environment.apiBaseUrl}/api/v1/limits`;
  const MB = 1024 * 1024;

  /** What the server publishes in these tests: 4 MB, 100 px to 2600 px on a side. */
  const LIMITS: UploadLimits = {
    maxBytes: 4 * MB,
    minDimension: 100,
    maxDimension: 2600,
    allowedExtensions: ['.jpg', '.jpeg', '.png'],
  };

  let service: AstrosolveService;
  let httpMock: HttpTestingController;

  const storageStub: StorageService = {
    getItem: (): string | null => null,
    setItem: (): void => undefined,
    removeItem: (): void => undefined,
  };

  /** A PNG photo of the given pixel size (a flat colour, so it is small and quick to make). */
  async function photo(width: number, height: number, name = 'm31.png'): Promise<File> {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    ctx.fillStyle = 'rgb(16, 32, 48)';
    ctx.fillRect(0, 0, width, height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no test photo'))), 'image/png');
    });
    return new File([png], name, { type: 'image/png' });
  }

  /**
   * The same file reporting another size in bytes. Stands in for a photo too
   * heavy to build in a test: its picture is unchanged and still decodes.
   */
  function reportingSize(file: File, bytes: number): File {
    Object.defineProperty(file, 'size', { value: bytes });
    return file;
  }

  /** The pixel size of an encoded image. */
  async function pixelSize(file: Blob): Promise<{ width: number; height: number }> {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  }

  /** Lets the service load the given limits from the server. */
  async function serveLimits(limits: UploadLimits): Promise<void> {
    const loaded = service.loadLimits();
    httpMock.expectOne(LIMITS_URL).flush(limits);
    await loaded;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: STORAGE_SERVICE_TOKEN, useValue: storageStub },
      ],
    });
    service = TestBed.inject(AstrosolveService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('loadLimits', () => {
    it('should return the limits the server publishes', async () => {
      const loaded = service.loadLimits();
      httpMock.expectOne(LIMITS_URL).flush(LIMITS);

      expect(await loaded).toEqual(LIMITS);
    });

    it('should ask the server once and reuse the answer for the session', async () => {
      await serveLimits(LIMITS);

      expect(await service.loadLimits()).toEqual(LIMITS);
      httpMock.expectNone(LIMITS_URL);
    });

    it('should share one request between callers that ask at the same time', async () => {
      const first = service.loadLimits();
      const second = service.loadLimits();
      httpMock.expectOne(LIMITS_URL).flush(LIMITS);

      expect(await first).toEqual(LIMITS);
      expect(await second).toEqual(LIMITS);
    });

    it("should fall back to the server's default limits when it cannot be reached", async () => {
      const loaded = service.loadLimits();
      httpMock.expectOne(LIMITS_URL).error(new ProgressEvent('error'));

      expect(await loaded).toEqual(FALLBACK_UPLOAD_LIMITS);
    });
  });

  describe('formatLimitsHint', () => {
    it("should list the file types and the server's smallest photo, with the app's own largest photo", () => {
      expect(service.formatLimitsHint(LIMITS)).toBe(
        'JPG/JPEG/PNG · max 100 MB · 100×100 to 16384×16384',
      );
    });
  });

  describe('validateForUpload', () => {
    beforeEach(async () => {
      await serveLimits(LIMITS);
    });

    it('should accept a photo within the limits, without a warning', async () => {
      expect(await service.validateForUpload(await photo(400, 300))).toEqual({ ok: true });
    });

    it('should refuse a file type the server does not take', async () => {
      const files = [
        new File(['x'], 'frame.fits'),
        new File(['x'], 'photo.tiff', { type: 'image/tiff' }),
        new File(['x'], 'photo'),
        new File(['x'], 'photo.png.zip'),
      ];
      for (const file of files) {
        expect(await service.validateForUpload(file))
          .withContext(file.name)
          .toEqual({
            ok: false,
            kind: 'format',
            reason: 'Only .jpg, .jpeg, .png files are accepted.',
          });
      }
    });

    it('should read the file extension in any letter case', async () => {
      expect(await service.validateForUpload(await photo(400, 300, 'M31 FINAL.PNG'))).toEqual({
        ok: true,
      });
    });

    it("should refuse a file over the app's own 100 MB, with both sizes in the reason", async () => {
      const heavy = reportingSize(await photo(400, 300), 120 * MB);

      expect(PHOTO_MAX_BYTES).toBe(100 * MB);
      expect(await service.validateForUpload(heavy)).toEqual({
        ok: false,
        kind: 'size',
        reason: 'File is 120.0 MB. Maximum allowed is 100 MB.',
      });
    });

    it("should accept a file over the server's byte limit, which is solved from a smaller copy", async () => {
      const overServerLimit = reportingSize(await photo(400, 300), LIMITS.maxBytes + 1);
      const atAppLimit = reportingSize(await photo(400, 300), PHOTO_MAX_BYTES);

      expect(await service.validateForUpload(overServerLimit)).toEqual({ ok: true });
      expect(await service.validateForUpload(atAppLimit)).toEqual({ ok: true });
    });

    it("should accept a photo over the server's largest side, which is solved from a smaller copy", async () => {
      expect(await service.validateForUpload(await photo(3200, 1600))).toEqual({ ok: true });
    });

    it("should refuse a photo under the server's smallest side, with its size in the reason", async () => {
      expect(await service.validateForUpload(await photo(120, 80))).toEqual({
        ok: false,
        kind: 'dimension',
        reason: 'Image is 120×80. Minimum 100×100 required for a reliable plate solve.',
      });
      expect((await service.validateForUpload(await photo(99, 400))).ok).toBeFalse();
    });

    it('should accept a photo exactly on the smallest side', async () => {
      expect(await service.validateForUpload(await photo(100, 100))).toEqual({ ok: true });
    });

    it("should refuse a photo over the app's own largest side, with its size in the reason", async () => {
      expect(PHOTO_MAX_SIDE_PX).toBe(16384);
      expect(await service.validateForUpload(await photo(16400, 120))).toEqual({
        ok: false,
        kind: 'dimension',
        reason: 'Image is 16400×120. Maximum 16384×16384 allowed.',
      });
    });

    it('should refuse a file that cannot be read as an image', async () => {
      const broken = new File(['these bytes are not a picture'], 'broken.png', { type: 'image/png' });

      expect(await service.validateForUpload(broken)).toEqual({
        ok: false,
        kind: 'format',
        reason: 'Could not read image dimensions. The file may be corrupted.',
      });
    });

    it('should warn, without refusing, about a large file that is sent as it is', async () => {
      const large = reportingSize(await photo(400, 300), 3.5 * MB);

      expect(await service.validateForUpload(large)).toEqual({
        ok: true,
        softWarning: 'This is a large file (3.5 MB). The plate solve may take a while.',
      });
    });

    it("should not warn up to 80% of the server's byte limit", async () => {
      const atThreshold = reportingSize(await photo(400, 300), Math.floor(LIMITS.maxBytes * 0.8));

      expect(await service.validateForUpload(atThreshold)).toEqual({ ok: true });
    });

    it('should not warn about a large photo that is solved from a smaller copy', async () => {
      const overSide = reportingSize(await photo(3200, 1600), 3.5 * MB);

      expect(await service.validateForUpload(overSide)).toEqual({ ok: true });
    });
  });

  describe('validateForUpload when the limits cannot be loaded', () => {
    it("should check the photo against the server's default limits", async () => {
      const small = await photo(400, 300);

      const validation = service.validateForUpload(small);
      httpMock.expectOne(LIMITS_URL).error(new ProgressEvent('error'));

      expect(await validation).toEqual({
        ok: false,
        kind: 'dimension',
        reason: 'Image is 400×300. Minimum 1000×1000 required for a reliable plate solve.',
      });
    });
  });

  describe('prepareSolveUpload', () => {
    beforeEach(async () => {
      await serveLimits(LIMITS);
    });

    it('should send the photo itself when the server accepts it', async () => {
      const file = await photo(400, 300);

      expect(await service.prepareSolveUpload(file)).toBe(file);
    });

    it('should send the photo itself when it sits exactly on the limits', async () => {
      const file = reportingSize(await photo(2600, 100), LIMITS.maxBytes);

      expect(await service.prepareSolveUpload(file)).toBe(file);
    });

    it('should send a file it cannot read as it is, so the server gives the reason', async () => {
      const broken = new File(['these bytes are not a picture'], 'broken.png', { type: 'image/png' });

      expect(await service.prepareSolveUpload(broken)).toBe(broken);
    });

    it("should send a smaller PNG copy of a photo over the server's largest side", async () => {
      const file = await photo(3200, 1600);

      const copy = await service.prepareSolveUpload(file);

      expect(copy).not.toBe(file);
      expect(copy.name).toBe('m31-solve.png');
      expect(copy.type).toBe('image/png');
      expect(copy.size).toBeLessThanOrEqual(LIMITS.maxBytes);
      // Long side at the solve copy size, same shape as the photo.
      expect(SOLVE_COPY_LONG_SIDE_PX).toBe(2500);
      expect(await pixelSize(copy)).toEqual({ width: 2500, height: 1250 });
    });

    it('should leave the photo itself untouched', async () => {
      const file = await photo(3200, 1600);

      await service.prepareSolveUpload(file);

      expect(await pixelSize(file)).toEqual({ width: 3200, height: 1600 });
    });

    it("should send a smaller copy of a photo over the server's byte limit, even when its sides fit", async () => {
      const heavy = reportingSize(await photo(2600, 1300), LIMITS.maxBytes + 1);

      const copy = await service.prepareSolveUpload(heavy);

      expect(copy).not.toBe(heavy);
      expect(copy.name).toBe('m31-solve.png');
      expect(await pixelSize(copy)).toEqual({ width: 2500, height: 1250 });
    });

    it('should size the copy of a portrait photo by its height', async () => {
      const copy = await service.prepareSolveUpload(await photo(1600, 3200));

      expect(await pixelSize(copy)).toEqual({ width: 1250, height: 2500 });
    });

    it('should name the copy after the photo, whatever dots its name has', async () => {
      const dotted = await service.prepareSolveUpload(await photo(3200, 1600, 'm31.final.v2.png'));
      const bare = await service.prepareSolveUpload(await photo(3200, 1600, '.png'));

      expect(dotted.name).toBe('m31.final.v2-solve.png');
      expect(bare.name).toBe('photo-solve.png');
    });

    describe('when the PNG copy is over the byte limit', () => {
      /** Makes the browser encode a PNG and a JPEG of the given sizes in bytes. */
      function encodeAs(
        pngBytes: number,
        jpegBytes: number,
      ): jasmine.Spy<HTMLCanvasElement['toBlob']> {
        return spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake(
          (callback: BlobCallback, type?: string) =>
            callback(
              new Blob([new Uint8Array(type === 'image/png' ? pngBytes : jpegBytes)], { type }),
            ),
        );
      }

      it('should send a JPEG copy instead', async () => {
        const file = await photo(3200, 1600);
        encodeAs(LIMITS.maxBytes + 1, 1 * MB);

        const copy = await service.prepareSolveUpload(file);

        expect(copy.name).toBe('m31-solve.jpg');
        expect(copy.type).toBe('image/jpeg');
        expect(copy.size).toBe(1 * MB);
      });

      it('should encode that JPEG at the solve copy quality', async () => {
        const file = await photo(3200, 1600);
        const encoder = encodeAs(LIMITS.maxBytes + 1, 1 * MB);

        await service.prepareSolveUpload(file);

        const [, type, quality] = encoder.calls.mostRecent().args;
        expect(type).toBe('image/jpeg');
        expect(quality).toBe(SOLVE_COPY_JPEG_QUALITY);
      });

      it('should keep the PNG when it is exactly on the byte limit', async () => {
        const file = await photo(3200, 1600);
        encodeAs(LIMITS.maxBytes, 1 * MB);

        const copy = await service.prepareSolveUpload(file);

        expect(copy.type).toBe('image/png');
      });

      it('should fail with advice when the JPEG copy is over the limit too', async () => {
        const file = await photo(3200, 1600);
        encodeAs(LIMITS.maxBytes + 1, LIMITS.maxBytes + 1);

        await expectAsync(service.prepareSolveUpload(file)).toBeRejectedWithError(
          AstrosolveError,
          'This photo could not be prepared for solving (no copy fits the server limits). Try a copy under 2600 px and 4 MB.',
        );
      });
    });

    it("should fail with advice when the copy itself would be over the server's largest side", async () => {
      // A strip: the short side of the copy cannot go under 100 px, which leaves it 2909 px long.
      const strip = await photo(3200, 110);

      await expectAsync(service.prepareSolveUpload(strip)).toBeRejectedWithError(
        AstrosolveError,
        'This photo could not be prepared for solving (no copy fits the server limits). Try a copy under 2600 px and 4 MB.',
      );
    });

    it('should give the reason when the copy cannot be made', async () => {
      const file = await photo(3200, 1600);
      spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake((callback: BlobCallback) =>
        callback(null),
      );

      await expectAsync(service.prepareSolveUpload(file)).toBeRejectedWithError(
        AstrosolveError,
        'This photo could not be prepared for solving (The image could not be encoded). Try a copy under 2600 px and 4 MB.',
      );
    });
  });
});
