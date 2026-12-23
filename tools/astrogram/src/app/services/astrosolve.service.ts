import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { STORAGE_SERVICE_TOKEN } from '@db-astro-suite/ui';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import type { ImageSize } from '../models/image-size.model';
import { readImageDimensions } from '../utils/image-dimensions.util';
import { resizeImage } from '../utils/image-resize.util';
import { resolveSolveCopySize } from '../utils/solve-copy-size.util';
import {
  ACCESS_KEY_STORAGE_KEY,
  FALLBACK_UPLOAD_LIMITS,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_SIDE_PX,
  SOFT_SIZE_RATIO,
  SOLVE_COPY_JPEG_QUALITY,
} from './astrosolve.constants';
import { AccessKeyError } from './models/access-key.error';
import { AstrosolveError } from './models/astrosolve.error';
import { AstroSolveApiResponse, AstroSolveResponse } from './models/astrosolve.response';
import { FovPreset } from './models/fov-preset.enum';
import { UploadLimits, UploadValidation } from './models/upload-limits.model';

/**
 * Client for the Astrosolve plate-solving backend. Persists the user's
 * access key to browser storage (via the injected storage service) and
 * attaches it as the `x-access-key` header on outgoing solve requests.
 */
@Injectable({
  providedIn: 'root',
})
export class AstrosolveService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(STORAGE_SERVICE_TOKEN);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/v1`;

  // Cached for the session — limits change rarely (env-tunable on the
  // server) and the payload is tiny. In-flight requests share a single
  // promise so concurrent callers don't fan out into duplicate HTTP hits.
  private limitsCache: UploadLimits | null = null;
  private limitsInflight: Promise<UploadLimits> | null = null;

  /** True when an access key is currently persisted in browser storage. */
  hasAccessKey(): boolean {
    return this.storage.getItem(ACCESS_KEY_STORAGE_KEY) !== null;
  }

  /**
   * Loads upload limits from the server, caching the result for the
   * remainder of the session. Falls back to baked-in defaults if the
   * endpoint cannot be reached so the UI hint and pre-upload validation
   * still work offline / during a network blip.
   */
  async loadLimits(): Promise<UploadLimits> {
    if (this.limitsCache) return this.limitsCache;
    if (this.limitsInflight) return this.limitsInflight;
    this.limitsInflight = firstValueFrom(this.http.get<UploadLimits>(`${this.baseUrl}/limits`))
      .then((limits) => {
        this.limitsCache = limits;
        return limits;
      })
      .catch(() => {
        this.limitsCache = FALLBACK_UPLOAD_LIMITS;
        return FALLBACK_UPLOAD_LIMITS;
      })
      .finally(() => {
        this.limitsInflight = null;
      });
    return this.limitsInflight;
  }

  /**
   * Returns a human-readable summary of the photos the app accepts, suitable
   * for placing under the file picker as a hint line. The largest size is the
   * app's own: a photo over the server's limits is solved from a smaller copy.
   */
  formatLimitsHint(limits: UploadLimits): string {
    const maxMb = Math.round(PHOTO_MAX_BYTES / (1024 * 1024));
    const exts = limits.allowedExtensions.map((e) => e.replace(/^\./, '').toUpperCase()).join('/');
    return `${exts} · max ${maxMb} MB · ${limits.minDimension}×${limits.minDimension} to ${PHOTO_MAX_SIDE_PX}×${PHOTO_MAX_SIDE_PX}`;
  }

  /**
   * Checks a picked photo before anything is uploaded, so the user gets
   * instant feedback. The server's type and minimum size rules apply as
   * they are; the largest photo is the app's own limit, because a photo
   * over the server's limits is solved from a smaller copy (see
   * `prepareSolveUpload`). Returns `{ ok: true }` (with an optional soft
   * warning) or a structured failure describing what to surface in the UI.
   */
  async validateForUpload(file: File): Promise<UploadValidation> {
    const limits = await this.loadLimits();

    const lowerName = file.name.toLowerCase();
    const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';
    if (!limits.allowedExtensions.includes(ext)) {
      return {
        ok: false,
        kind: 'format',
        reason: `Only ${limits.allowedExtensions.join(', ')} files are accepted.`,
      };
    }

    if (file.size > PHOTO_MAX_BYTES) {
      const maxMb = Math.round(PHOTO_MAX_BYTES / (1024 * 1024));
      return {
        ok: false,
        kind: 'size',
        reason: `File is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Maximum allowed is ${maxMb} MB.`,
      };
    }

    const dimensions = await readImageDimensions(file).catch(() => null);
    if (!dimensions) {
      return {
        ok: false,
        kind: 'format',
        reason: 'Could not read image dimensions. The file may be corrupted.',
      };
    }
    const { width, height } = dimensions;
    if (width < limits.minDimension || height < limits.minDimension) {
      return {
        ok: false,
        kind: 'dimension',
        reason: `Image is ${width}×${height}. Minimum ${limits.minDimension}×${limits.minDimension} required for a reliable plate solve.`,
      };
    }
    if (width > PHOTO_MAX_SIDE_PX || height > PHOTO_MAX_SIDE_PX) {
      return {
        ok: false,
        kind: 'dimension',
        reason: `Image is ${width}×${height}. Maximum ${PHOTO_MAX_SIDE_PX}×${PHOTO_MAX_SIDE_PX} allowed.`,
      };
    }

    const isSentAsIs = resolveSolveCopySize(dimensions, file.size, limits) === null;
    if (isSentAsIs && file.size > limits.maxBytes * SOFT_SIZE_RATIO) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      return {
        ok: true,
        softWarning: `This is a large file (${sizeMb} MB). The plate solve may take a while.`,
      };
    }

    return { ok: true };
  }

  /**
   * The file to send for plate solving: the photo itself whenever the server
   * accepts it, else a copy with its long side at `SOLVE_COPY_LONG_SIDE_PX`,
   * as PNG (or JPEG when the PNG is still over the byte limit). Positions
   * come back as fractions of the solved image, and the WCS projection is
   * scaled to the photo, so the labels land on the photo either way.
   *
   * @param file A photo that passed `validateForUpload`.
   * @throws AstrosolveError when the photo is over the server's limits and no
   *   copy it accepts can be made.
   */
  async prepareSolveUpload(file: File): Promise<File> {
    const limits = await this.loadLimits();
    // An unreadable photo is sent as it is: the server gives the reason.
    const photo = await readImageDimensions(file).catch(() => null);
    const copySize = photo ? resolveSolveCopySize(photo, file.size, limits) : null;
    if (!copySize) {
      return file;
    }
    let reason = 'no copy fits the server limits';
    try {
      const copy = await this.encodeSolveCopy(file, copySize, limits);
      if (copy) {
        return copy;
      }
    } catch (error: unknown) {
      reason = error instanceof Error ? error.message : String(error);
    }
    const maxMb = Math.round(limits.maxBytes / (1024 * 1024));
    throw new AstrosolveError(
      `This photo could not be prepared for solving (${reason}). Try a copy under ${limits.maxDimension} px and ${maxMb} MB.`,
    );
  }

  /**
   * The copy of a photo at the given size: PNG, else JPEG when the PNG is
   * over the server's byte limit, or `null` when the server would refuse both.
   *
   * @param file The photo.
   * @param size Size of the copy, in pixels.
   * @param limits The server's upload limits.
   */
  private async encodeSolveCopy(file: File, size: ImageSize, limits: UploadLimits): Promise<File | null> {
    if (Math.max(size.width, size.height) > limits.maxDimension) {
      return null;
    }
    const baseName = file.name.replace(/\.[^.]*$/, '') || 'photo';
    const png = await resizeImage(file, size, 'image/png');
    if (png.size <= limits.maxBytes) {
      return new File([png], `${baseName}-solve.png`, { type: 'image/png' });
    }
    const jpeg = await resizeImage(file, size, 'image/jpeg', SOLVE_COPY_JPEG_QUALITY);
    return jpeg.size <= limits.maxBytes
      ? new File([jpeg], `${baseName}-solve.jpg`, { type: 'image/jpeg' })
      : null;
  }

  /** Persists the supplied access key to browser storage. */
  saveAccessKey(key: string): void {
    this.storage.setItem(ACCESS_KEY_STORAGE_KEY, key);
  }

  /** Removes any persisted access key from browser storage. */
  clearAccessKey(): void {
    this.storage.removeItem(ACCESS_KEY_STORAGE_KEY);
  }

  /**
   * Upload an image to the local Astrosolve API for fast plate solving.
   * Maps the raw API response to the `AstroSolveResponse` domain model before returning.
   *
   * @param file The background image file (must be >= 1080x1080)
   * @param hints The hints required/optional for Astrometry.net to solve the image
   */
  async solveImage(
    file: File,
    hints: {
      types?: string[];
      fovPreset?: FovPreset;
    },
    onProgress?: (msg: string) => void,
    accessKey?: string,
  ): Promise<AstroSolveResponse> {
    onProgress?.('Preparing upload for plate solving...');

    const formData = new FormData();

    if (hints.types && hints.types.length > 0) {
      formData.append('types', hints.types.join(','));
    }

    // Omit when Auto so the server's default blind range applies; sending it
    // explicitly is harmless but the absent case is the common one.
    if (hints.fovPreset && hints.fovPreset !== FovPreset.Auto) {
      formData.append('fov_preset', hints.fovPreset);
    }

    formData.append('image', file);

    onProgress?.('Solving your image...');

    const keyToUse = accessKey ?? this.storage.getItem(ACCESS_KEY_STORAGE_KEY);
    const headers = new HttpHeaders(keyToUse ? { 'x-access-key': keyToUse } : {});

    try {
      const response = await firstValueFrom(
        this.http.post<AstroSolveApiResponse>(`${this.baseUrl}/solve`, formData, { headers }),
      );

      onProgress?.('Solve successful! Identifying objects...');
      return response.details;
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        throw new AccessKeyError();
      }
      const httpError = error instanceof HttpErrorResponse ? error : null;
      const errorMsg =
        httpError?.error?.message ||
        (error instanceof Error ? error.message : undefined) ||
        'Unknown error occurred';
      throw new AstrosolveError(`Astrosolve failed: ${errorMsg}`);
    }
  }
}
