import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { STORAGE_SERVICE_TOKEN, type StorageService } from '@db-astro-suite/ui';
import { environment } from '../../environments/environment';
import type { MeasurementSummary } from '../models/measurement-summary.model';
import { AstrosolveService } from './astrosolve.service';
import type {
  AstroSolveApiResponse,
  AstroSolveResponse,
  CatalogObject,
  SolveMetadata,
} from './models/astrosolve.response';
import { FovPreset } from './models/fov-preset.enum';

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
