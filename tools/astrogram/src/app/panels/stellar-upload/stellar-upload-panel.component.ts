import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  OnDestroy,
  OnInit,
  computed,
  createComponent,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AnalyticsService,
  ConstellationLoaderComponent,
  IconComponent,
  SelectComponent,
  sparklesIcon,
  type SelectOption,
} from '@db-astro-suite/ui';
import { PLATE_SOLVE_ERROR_ACCESS_KEY } from '../../constants/analytics.constants';
import { AccessKeyModalComponent } from '../../components/access-key-modal/access-key-modal.component';
import type { StellarMapData } from '../../models/card-data.model';
import { AstrosolveService } from '../../services/astrosolve.service';
import { CardDataService } from '../../services/card-data.service';
import { AccessKeyError } from '../../services/models/access-key.error';
import {
  FOV_PRESET_OPTIONS,
  FovPreset,
} from '../../services/models/fov-preset.enum';
import { WcsService } from '../../services/wcs.service';
import { readImageDataUrl } from '../../utils/image-data-url.util';
import { mapSolveObjectsToAnnotations } from '../../utils/solve-annotation.util';

/**
 * Overlay panel surfaced on the stellar-map preview when no background
 * image is uploaded. Owns the upload card, the Solve CTA, the access
 * key modal mount, and the plate-solve → annotation pipeline. Reuses
 * `AstrosolveService` + `AccessKeyModalComponent` unchanged.
 */
@Component({
  selector: 'dba-ag-stellar-upload-panel',
  standalone: true,
  imports: [ConstellationLoaderComponent, SelectComponent, IconComponent],
  templateUrl: './stellar-upload-panel.component.html',
  styleUrls: ['./stellar-upload-panel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StellarUploadPanelComponent implements OnInit, OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly appRef = inject(ApplicationRef);
  private readonly envInjector = inject(EnvironmentInjector);
  private readonly dataService = inject(CardDataService);
  private readonly astrosolveService = inject(AstrosolveService);
  private readonly wcsService = inject(WcsService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly destroyRef = inject(DestroyRef);

  /** Reactive stellar-map document. */
  readonly mapData = this.dataService.stellarMapData;

  /** True once Solve is in flight, false otherwise. */
  readonly isSolving = signal(false);
  /** Human-readable status line below the upload card. */
  readonly solveStatus = signal('');
  /** Inline pre-upload validation error (e.g. file too large / bad type). */
  readonly uploadError = signal('');
  /** Compact "JPG/PNG · max 100 MB" hint built from /api/v1/limits and the app's own photo limits. */
  readonly uploadLimitsHint = signal('');
  /** Surfaced when limits fail to load — rendered as a subtle hint. */
  readonly loadLimitsError = signal('');
  /** Mirror flag — true while the upload card should be shown. */
  readonly isEmpty = computed(() => this.mapData().backgroundImage === null);
  /**
   * True while a picked photo is being checked, copied for the solve and
   * loaded onto the map. The upload card then reads "Preparing photo..." and
   * takes no other photo.
   */
  readonly isPreparing = signal(false);

  /** Sparkle glyph rendered on the ASTROSOLVE button. */
  protected readonly sparklesIcon = sparklesIcon;

  /** Selectable FOV presets for the dropdown. */
  readonly fovPresetOptions = FOV_PRESET_OPTIONS;
  /** Options mapped to the shared `dba-ui-select` shape. */
  readonly fovSelectOptions: readonly SelectOption[] = FOV_PRESET_OPTIONS.map(
    (o) => ({ label: o.label, value: o.value }),
  );
  /** Currently selected FOV preset; Auto by default. */
  readonly fovPreset = signal<FovPreset>(FovPreset.Auto);
  /** Focal-length helper line for the selected preset. */
  readonly fovPresetHint = computed(
    () =>
      this.fovPresetOptions.find((o) => o.value === this.fovPreset())?.focalLengthHint ?? '',
  );

  private modalRef: ComponentRef<AccessKeyModalComponent> | null = null;

  /**
   * Counts the photos picked and the times the map was cleared. A photo whose
   * count is no longer the latest drops its result, so an older photo can
   * never land on the map after a newer one or after a clear.
   */
  private uploadRun = 0;

  /** Hidden file input — clicked programmatically when the upload card is tapped. */
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  ngOnInit(): void {
    this.astrosolveService
      .loadLimits()
      .then((limits) => {
        this.uploadLimitsHint.set(this.astrosolveService.formatLimitsHint(limits));
      })
      .catch(() => {
        // Service already falls back to baked-in defaults; surface a subtle
        // hint so failures are observable in the UI rather than silenced.
        this.loadLimitsError.set('Could not load latest solve limits. Using defaults.');
      });
  }

  ngOnDestroy(): void {
    this.destroyModal();
  }

  /** Opens the OS file picker by forwarding to the hidden input. */
  pickFile(): void {
    this.fileInput()?.nativeElement.click();
  }

  /** Updates the selected FOV preset from the dropdown change event. */
  onFovPresetChange(value: string | number | boolean): void {
    // Validate against the known options rather than casting a raw value.
    const match = this.fovPresetOptions.find((o) => o.value === value);
    if (match) {
      this.fovPreset.set(match.value);
    }
  }

  /**
   * Checks the picked photo, prepares the file to solve (a smaller copy when
   * the photo is over the server's limits) and loads the photo itself onto
   * the map. For a very large photo that takes seconds, so the card reads
   * "Preparing photo..." meanwhile. A photo picked while another is being
   * prepared is ignored, and a photo whose turn has passed (see `uploadRun`)
   * drops its result. A failure is shown on the card.
   */
  async onImageUpload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || this.isPreparing()) {
      return;
    }
    const run = ++this.uploadRun;
    this.isPreparing.set(true);
    this.uploadError.set('');
    try {
      const validation = await this.astrosolveService.validateForUpload(file);
      if (run !== this.uploadRun) {
        return;
      }
      if (!validation.ok) {
        this.uploadError.set(validation.reason);
        input.value = '';
        return;
      }
      // The map shows the photo itself; the solve may be sent a smaller copy.
      const solveFile = await this.astrosolveService.prepareSolveUpload(file);
      if (run !== this.uploadRun) {
        return;
      }
      const photo = await readImageDataUrl(file);
      if (run !== this.uploadRun) {
        return;
      }
      if (validation.softWarning) {
        this.solveStatus.set(validation.softWarning);
      }
      this.dataService.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: photo.dataUrl,
        rawFile: solveFile,
        naturalWidth: photo.width,
        naturalHeight: photo.height,
      }));
    } catch (err: unknown) {
      if (run === this.uploadRun) {
        this.uploadError.set(
          err instanceof Error ? err.message : 'This photo could not be prepared for solving.',
        );
        input.value = '';
      }
    } finally {
      if (run === this.uploadRun) {
        this.isPreparing.set(false);
      }
    }
  }

  /**
   * Runs plate-solve on the uploaded image. Opens the access-key modal
   * when no key is present; on success, stores the returned objects as map
   * annotations (see `mapSolveObjectsToAnnotations`).
   */
  async triggerPlateSolve(pendingKey?: string): Promise<void> {
    const file = this.mapData().rawFile;
    if (!file) {
      this.solveStatus.set('Error: No image uploaded.');
      return;
    }

    if (!pendingKey && !this.astrosolveService.hasAccessKey()) {
      this.openAccessKeyModal(false);
      return;
    }

    this.analyticsService.trackPlateSolveInitiated(file.size, false);

    this.isSolving.set(true);
    this.dataService.stellarMapData.update((d) => ({ ...d, isSolving: true }));
    this.solveStatus.set('Starting plate solve...');

    try {
      const hints = { fovPreset: this.fovPreset() };
      const result = await this.astrosolveService.solveImage(
        file,
        hints,
        (msg: string) => this.solveStatus.set(msg),
        pendingKey,
      );

      if (pendingKey) {
        this.astrosolveService.saveAccessKey(pendingKey);
      }

      // The solution is for the file sent, which may be a smaller copy:
      // the projection is scaled to the photo on the map.
      const nW = this.mapData().naturalWidth ?? 1080;
      const nH = this.mapData().naturalHeight ?? 1080;
      this.wcsService.initialize(result.metadata.wcs, nW, nH);

      const annotations = mapSolveObjectsToAnnotations(result.objects, {
        skyToPix: (ra, dec) => this.wcsService.skyToPix(ra, dec),
        imageWidth: this.wcsService.getImageWidth() || nW,
        imageHeight: this.wcsService.getImageHeight() || nH,
        arcsecPerPixel: this.wcsService.getArcsecPerPixel(),
      });

      this.dataService.stellarMapData.update((d: StellarMapData) => ({ ...d, annotations }));
      this.solveStatus.set(`Success! Identified ${annotations.length} objects.`);

      const toolsUsed = `plate-solve,wcs-projection,${annotations.length}-objects`;
      this.analyticsService.trackImageGeneration(toolsUsed);
    } catch (err: unknown) {
      if (err instanceof AccessKeyError) {
        this.astrosolveService.clearAccessKey();
        this.analyticsService.trackPlateSolveFailed(PLATE_SOLVE_ERROR_ACCESS_KEY);
        this.solveStatus.set('');
        this.openAccessKeyModal(true);
        return;
      }
      if (pendingKey) {
        this.astrosolveService.saveAccessKey(pendingKey);
      }
      const message = err instanceof Error ? err.message : 'Unknown error occurred';
      this.analyticsService.trackPlateSolveFailed(message);
      this.solveStatus.set(`Error: ${message}`);
    } finally {
      this.isSolving.set(false);
      this.dataService.stellarMapData.update((d) => ({ ...d, isSolving: false }));
      if (!this.solveStatus().startsWith('Error')) {
        const handle = setTimeout(() => this.solveStatus.set(''), 5000);
        this.destroyRef.onDestroy(() => clearTimeout(handle));
      }
    }
  }

  /**
   * Clears the uploaded image and its objects and returns every Stellar map
   * option (filters, display, style, type colours, field of view) to its
   * default, as on a fresh start.
   */
  resetMap(): void {
    // A photo still being prepared must not land on the cleared map.
    this.uploadRun++;
    this.isPreparing.set(false);
    this.dataService.resetStellarMap();
    this.fovPreset.set(FovPreset.Auto);
    this.solveStatus.set('');
    this.uploadError.set('');
    const input = this.fileInput()?.nativeElement;
    if (input) {
      input.value = '';
    }
  }

  private openAccessKeyModal(showError: boolean): void {
    const reason: 'first_time' | 'missing' | 'expired' = showError ? 'missing' : 'first_time';
    this.analyticsService.trackAccessKeyModalOpened(reason);

    if (this.modalRef) {
      this.modalRef.setInput('showError', showError);
      this.modalRef.changeDetectorRef.detectChanges();
      return;
    }
    const ref = createComponent(AccessKeyModalComponent, {
      environmentInjector: this.envInjector,
    });
    ref.setInput('showError', showError);
    ref.instance.submitted.subscribe((key: string) => {
      this.destroyModal();
      this.triggerPlateSolve(key);
    });
    ref.instance.cancelled.subscribe(() => {
      this.destroyModal();
    });
    this.appRef.attachView(ref.hostView);
    this.document.body.appendChild(ref.location.nativeElement);
    ref.changeDetectorRef.detectChanges();
    this.modalRef = ref;
  }

  private destroyModal(): void {
    if (this.modalRef) {
      this.appRef.detachView(this.modalRef.hostView);
      this.modalRef.destroy();
      this.modalRef = null;
    }
  }
}
