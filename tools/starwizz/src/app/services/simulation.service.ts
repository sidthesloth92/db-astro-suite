import {
  computed,
  effect,
  inject,
  Injectable,
  OnDestroy,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import {
  ASSUMED_FPS,
  CONTROLS,
  DEFAULT_FORMAT,
  DEFAULT_IMAGE_BY_MODE,
  DIRECTION_STAR_DEFAULTS,
  FORMATS,
  FormatKey,
  MAX_ZOOM,
  MIN_SCALE,
  PATH_DURATION_MAX,
  PATH_DURATION_MIN,
  PATH_SCALE_DISTANCE_WEIGHT,
  PATH_SPEED_DEFAULT,
  PATH_STAR_SPEED_FACTOR,
  DIRECTION_VECTORS,
  FREEZE_EASE_DURATION_SECONDS,
} from '../constants/simulation.constant';
import {
  DEFAULT_FREEZE_AT_SECONDS,
  DEFAULT_FREEZE_HOLD_SECONDS,
  DEFAULT_RECORDING_DURATION_SECONDS,
  DEFAULT_RECORDING_PRESET,
  MAX_RECORDING_SECONDS,
  PATH_RECORDING_SAFETY_CAP_SECONDS,
  RECORDING_ERROR_EMPTY,
  RECORDING_ERROR_SHARE,
  RECORDING_ERROR_UNSUPPORTED,
  RECORDING_PRESETS,
  RECORDING_QUALITY_WARNING_SECONDS,
  RECORDING_REQUEST_DATA_NUDGE_MS,
  RECORDING_WATCHDOG_MS,
} from '../constants/recording.constant';
import { ShootingStar } from '../models/shooting-star.model';
import { RecordingPreset } from '../models/recording.model';
import { RenderMode } from '../models/render-mode.model';
import { ClipKind } from '../models/clip-kind.model';
import { planArrive } from '../utils/camera-path.util';
import { isImageReady } from '../utils/image-ready.util';
import { RecordingResult } from '../models/recording-result.model';
import {
  CameraKeyframe,
  ControlKey,
  PanelSection,
  RecordingState,
  StarDepth,
  TravelDirection,
} from '../models/simulation.model';
import { Star } from '../models/star.model';
import { repairMp4BlobDuration } from '../utils/mp4-duration.util';
import { flattenMp4Blob } from '../utils/mp4-flatten.util';
import { videoSettings2d, videoSettings3d } from '../utils/video-settings.util';
import { Scene3dService } from './scene3d.service';
import { buildRecordingMimeLadder, toContainerMimeType } from '../utils/recording-mime.util';
import { computeRecordingBitsPerSecond } from '../utils/recording-size.util';
import { AnalyticsService, SharePromptService, VideoSettings } from '@db-astro-suite/ui';

/** Size of the shooting star object pool for reuse */
const NUM_SHOOTING_STARS = 10;

/**
 * @class SimulationService
 * @description
 * Central state management service for the Starwizz simulation application.
 * This service acts as the single source of truth for all simulation state,
 * including control parameters, image management, star generation, and video recording.
 *
 * The service uses Angular signals for reactive state management, allowing
 * components to automatically respond to state changes without manual subscriptions.
 *
 * @responsibilities
 * - Manage simulation control parameters (zoom, rotation, star speeds, etc.)
 * - Handle image loading (default scene and user uploads)
 * - Generate and manage star collections (stars and shooting stars)
 * - Control video recording lifecycle (start, stop, download)
 * - Track UI state (loading progress, recording duration)
 *
 * @example
 * ```typescript
 * // Inject the service
 * constructor(private simService: SimulationService) {}
 *
 * // Access control values reactively
 * const zoomRate = this.simService.controls.zoomRate();
 *
 * // Update a control
 * this.simService.updateControl('zoomRate', 0.005);
 *
 * // Start recording
 * this.simService.startRecording(canvasElement);
 * ```
 */
@Injectable({
  providedIn: 'root',
})
export class SimulationService implements OnDestroy {
  private analyticsService = inject(AnalyticsService);
  private readonly sharePrompt = inject(SharePromptService);
  private readonly scene3d = inject(Scene3dService);

  // ==================== Control Signals ====================

  /**
   * Config-driven simulation control signals.
   * Each control is a WritableSignal initialized from the CONTROLS constant.
   * Controls include: zoomRate, rotationRate, shootingStarSpeed, starSpeed, baseStarSize
   */
  public readonly controls: Record<ControlKey, WritableSignal<number>> = {
    zoomRate: signal(CONTROLS['zoomRate'].initial),
    rotationRate: signal(CONTROLS['rotationRate'].initial),
    shootingStarSpeed: signal(CONTROLS['shootingStarSpeed'].initial),
    starSpeed: signal(CONTROLS['starSpeed'].initial),
    baseStarSize: signal(CONTROLS['baseStarSize'].initial),
    starCount: signal(CONTROLS['starCount'].initial),
    starColorIntensity: signal(CONTROLS['starColorIntensity'].initial),
    colorfulStarRatio: signal(CONTROLS['colorfulStarRatio'].initial),
    twinkleStrength: signal(CONTROLS['twinkleStrength'].initial),
    spikeAmount: signal(CONTROLS['spikeAmount'].initial),
  };

  /**
   * Direction the camera travels through the starfield. Read by the `Star`
   * model (per-frame motion) and the `Simulator` (galaxy zoom/pan direction).
   */
  public readonly travelDirection = signal<TravelDirection>('forward');

  /**
   * Which renderer drives the preview: the classic 2D starfield or the 3D scene. Shared here
   * because the format, the image and the recorder serve both.
   */
  public readonly renderMode = signal<RenderMode>('2d');

  /** True when the 3D scene is showing. */
  public readonly is3dMode = computed(() => this.renderMode() === '3d');

  // ==================== Custom Path (A→B) State ====================

  /** True when the active mode is the cinematic Custom Path (A→B). */
  public readonly isPathMode = computed(() => this.travelDirection() === 'path');

  /**
   * True for the sideways directions (Left, Right, Up, Down): the backdrop glides instead of
   * zooming and spinning, so Zoom speed and Rotation do nothing and Star Speed sets the pace.
   */
  public readonly isLateralDirection = computed(() => {
    const vector = DIRECTION_VECTORS[this.travelDirection()];
    return vector.z === 0 && (vector.x !== 0 || vector.y !== 0);
  });

  /**
   * The framing the user is currently composing in the preview (pan + zoom).
   * Captured into {@link cameraStart} / {@link cameraEnd} and animated during playback.
   */
  public readonly liveCamera = signal<CameraKeyframe>({ panX: 0, panY: 0, scale: 1 });

  /** Captured Start (A) framing of the path, or null until set. */
  public readonly cameraStart = signal<CameraKeyframe | null>(null);

  /** Captured End (B) framing of the path, or null until set. */
  public readonly cameraEnd = signal<CameraKeyframe | null>(null);

  /** True while the camera is gliding A→B. */
  public readonly pathPlaying = signal<boolean>(false);

  /**
   * True once the user has fixed the path (locked A & B). While finalized the
   * preview is non-interactive and the path plays once from A to B.
   */
  public readonly pathFinalized = signal<boolean>(false);

  /** A→B travel speed, in world px per second (primary stored timing value). */
  public readonly pathSpeed = signal<number>(PATH_SPEED_DEFAULT);

  // ==================== Star Direction State ====================

  /**
   * Lateral star-drift angle in degrees (0 = right, 90 = up, 180 = left,
   * 270 = down). Only applied when {@link starLateralOn} is true.
   */
  public readonly starDirectionDeg = signal<number>(DIRECTION_STAR_DEFAULTS.forward.angleDeg);

  /** Radial depth component of the star motion (derived from A→B / the preset). */
  public readonly starDepth = signal<StarDepth>(DIRECTION_STAR_DEFAULTS.forward.depth);

  /** Whether lateral drift along {@link starDirectionDeg} is active (derived). */
  public readonly starLateralOn = signal<boolean>(DIRECTION_STAR_DEFAULTS.forward.lateralOn);

  /** True when the stars have any motion at all — gates shooting-star spawning. */
  public readonly hasStarMotion = computed(
    () => this.starDepth() !== 'none' || this.starLateralOn(),
  );

  /** True only when both Start and End framings have been captured. */
  public readonly canPlayPath = computed(() => !!this.cameraStart() && !!this.cameraEnd());

  /**
   * Straight-line A→B "distance" combining pan delta (world px) and a weighted
   * zoom delta, so the linked Speed ⇄ Duration fields stay sensible for pure
   * pans, pure zooms, and combinations. Zero until both keyframes are set.
   */
  public readonly pathDistance = computed(() => {
    const a = this.cameraStart();
    const b = this.cameraEnd();
    if (!a || !b) {
      return 0;
    }
    const dx = b.panX - a.panX;
    const dy = b.panY - a.panY;
    const dScale = (b.scale - a.scale) * PATH_SCALE_DISTANCE_WEIGHT;
    return Math.hypot(dx, dy, dScale);
  });

  /** A→B duration (seconds) derived from {@link pathDistance} and {@link pathSpeed}. */
  public readonly pathDurationSeconds = computed(() => {
    const speed = this.pathSpeed();
    if (speed <= 0) {
      return 0;
    }
    return this.pathDistance() / speed;
  });

  // ==================== UI State Signals ====================

  /**
   * Current state of video recording.
   * Possible values: 'idle' | 'recording'
   */
  recordingState = signal<RecordingState>('idle');

  /**
   * Human-readable loading progress message displayed in the UI.
   * Updates during initialization, star generation, and image loading.
   */
  loadingProgress = signal<string>('Initializing...');

  // ==================== Image State Signals ====================

  /**
   * Indicates whether any image (default or user-uploaded) is currently loaded.
   * When true, the simulation animation is active.
   */
  isImageLoaded = signal<boolean>(false);

  /**
   * Indicates whether the currently loaded image is the default galaxy image.
   * Used to differentiate between demo mode and user content.
   */
  isDefaultImage = signal<boolean>(false);

  /**
   * Indicates whether the default image is currently being loaded.
   * Used to prevent showing the upload dialog during initial load.
   */
  isLoadingDefaultImage = signal<boolean>(false);

  /**
   * Each mode's default photo, kept once requested so switching modes never downloads it again
   * and the 3D scene, which only re-lifts stars for a new photo, can reuse its work.
   */
  private defaultPhotos: Partial<Record<RenderMode, HTMLImageElement>> = {};

  /**
   * Base64 data URL of the user-uploaded image.
   * Null when no user image is loaded.
   */
  userImage = signal<string | null>(null);

  /**
   * Current recording duration in seconds.
   * Increments every second while recording is active.
   */
  recordingDuration = signal<number>(0);

  /**
   * Active control-panel tab, shared between the desktop panel's segmented
   * tabs and the mobile sheet's bottom navigation.
   */
  activePanelSection = signal<PanelSection>('scene');

  /**
   * Whether to reset animation to the beginning before recording.
   * Controlled by the 'From Beginning' checkbox in the control panel.
   */
  recordFromBeginning = signal<boolean>(false);

  /**
   * Whether the animation restarts from its starting state when the clip ends
   * (seamlessly loopable video). When off, the animation stops on the final
   * frame instead and the scene stays held until restarted.
   */
  loopEnabled = signal<boolean>(true);

  /** Whether a custom total recording duration is active (regular modes only). */
  durationEnabled = signal<boolean>(false);

  /** Custom total recording duration in seconds (regular modes only). */
  recordingDurationSeconds = signal<number>(DEFAULT_RECORDING_DURATION_SECONDS);

  /**
   * Whether the Freeze frame option is active: a mid-clip pause in regular
   * modes, or an end-of-pass hold in Custom Path mode.
   */
  freezeFrameEnabled = signal<boolean>(false);

  /** Seconds into the clip at which the animation freezes (regular modes only). */
  freezeAtSeconds = signal<number>(DEFAULT_FREEZE_AT_SECONDS);

  /**
   * Seconds the frozen frame is held: mid-clip in regular modes (the
   * animation resumes afterwards), or at the end of the pass in path mode.
   */
  freezeHoldSeconds = signal<number>(DEFAULT_FREEZE_HOLD_SECONDS);

  /**
   * Whether the scene is currently frozen: the simulator keeps rendering (so
   * an active recording keeps capturing) but skips all motion updates.
   */
  sceneFrozen = signal<boolean>(false);

  /**
   * Whether a preview clip timeline is running: after a restart the animation
   * plays exactly as a recording would (freeze, hold, duration end, loop),
   * so the user can visualise the clip without recording it.
   */
  previewActive = signal<boolean>(false);

  /** Elapsed seconds of the active preview timeline. */
  previewElapsedSeconds = signal<number>(0);

  /** Whether the on-canvas clip timer should be shown. */
  isClipTimerVisible = computed<boolean>(
    () => this.recordingState() === 'recording' || this.previewActive(),
  );

  /**
   * On-canvas clip timer text: elapsed vs. the clip's planned length. Path
   * clips show the derived pass length (plus any end hold) as an estimate.
   */
  clipTimerLabel = computed<string>(() => {
    const elapsed =
      this.recordingState() === 'recording'
        ? this.recordingDuration()
        : this.previewElapsedSeconds();
    if (this.isPassClip()) {
      const hold = this.freezeFrameEnabled() ? this.freezeHoldSeconds() : 0;
      const total = Math.round(this.passSeconds() + hold);
      return `${elapsed}s / ~${total}s`;
    }
    return `${elapsed}s / ${this.recordingTargetSeconds()}s`;
  });

  /** Whether the clip is a finalised 2D Custom Path pass (ends when the camera reaches B). */
  isPathClip = computed<boolean>(
    () => !this.is3dMode() && this.isPathMode() && this.pathFinalized(),
  );

  /** Whether the clip is a 3D Arrive shot (ends when the camera settles on the object). */
  isArriveClip = computed<boolean>(() => this.is3dMode() && this.scene3d.style() === 'arrive');

  /**
   * Whether the clip is a single camera move that ends on its own (Custom
   * Path or Arrive): the move sets the length, and Freeze becomes a hold at
   * the end instead of a mid-clip pause.
   */
  isPassClip = computed<boolean>(() => this.isPathClip() || this.isArriveClip());

  /**
   * What the next clip would be: a pass (set Custom Path, Arrive), a timed clip, or nothing yet
   * because a Custom Path is still being framed.
   */
  private readonly clipKind = computed<ClipKind>(() => {
    if (this.isPassClip()) return 'pass';
    return this.isPathMode() && !this.is3dMode() ? 'framing' : 'timed';
  });

  /** {@link clipKind} as of the last check, so the effect below only acts on a change. */
  private lastClipKind: ClipKind | null = null;

  /**
   * Effect: keep the clip preview in step with the kind of clip. While a Custom Path is being
   * framed there is no clip to preview, so the preview (and its timer) stops. Switching between a
   * pass and a timed clip starts the preview afresh: a pass preview arms no end timer, so a timed
   * preview carried over from it would count past its length, and the reverse would end mid-pass.
   */
  private readonly _clipKindEffect = effect(() => {
    const kind = this.clipKind();
    untracked(() => {
      const previous = this.lastClipKind;
      this.lastClipKind = kind;
      if (previous === null || previous === kind || this.recordingState() !== 'idle') return;
      if (kind === 'framing') {
        this.stopClipPreview();
        this.sceneFrozen.set(false);
      } else if (previous === 'framing' || this.previewActive()) {
        this.startClipPreview();
      }
    });
  });

  /**
   * Whether the panel shows the pass-style options (no Duration, "Hold at
   * end" instead of a mid-clip freeze). Unlike {@link isPassClip} this is
   * already true while a Custom Path is still being framed.
   */
  isPassMode = computed<boolean>(
    () => (!this.is3dMode() && this.isPathMode()) || this.isArriveClip(),
  );

  /** Seconds the camera move of a pass clip takes, before any hold at the end. */
  passSeconds = computed<number>(() => {
    if (!this.isArriveClip()) return this.pathDurationSeconds();
    // The arrival plus its settle, when "Stars return at end" fades the photo's stars back in.
    const plan = planArrive(this.scene3d.settings());
    return plan.duration + plan.hold;
  });

  /**
   * Whether the current pass will come to rest at its end (a hold at the end
   * while a clip or preview runs, or Loop off) rather than jumping straight
   * back to the start. Only then does the camera glide into the final frame.
   */
  passEndsInStop(): boolean {
    const isClipRunning = this.isRecording() || this.previewActive();
    const holds = this.freezeFrameEnabled() && this.freezeHoldSeconds() > 0;
    return (isClipRunning && holds) || !this.loopEnabled();
  }

  /**
   * Effective total clip length in seconds for regular (non-path) modes: the
   * custom duration when enabled, otherwise the default recording cap.
   */
  recordingTargetSeconds = computed<number>(() =>
    this.durationEnabled() ? this.recordingDurationSeconds() : MAX_RECORDING_SECONDS,
  );

  /**
   * Expected length in seconds of the next clip, for size estimates: the pass plus its hold for
   * Custom Path and Arrive, otherwise {@link recordingTargetSeconds}.
   */
  estimatedClipSeconds = computed<number>(() => {
    if (!this.isPassClip()) return this.recordingTargetSeconds();
    const hold = this.freezeFrameEnabled() ? this.freezeHoldSeconds() : 0;
    return Math.max(1, Math.round(this.passSeconds() + hold));
  });

  /**
   * Whether the configured clip length is long enough that social platforms
   * are likely to recompress it noticeably (drives the panel hint).
   */
  isLongClipWarning = computed<boolean>(
    () => !this.isPassMode() && this.recordingTargetSeconds() > RECORDING_QUALITY_WARNING_SECONDS,
  );

  /**
   * Signal to request animation reset before recording.
   * When set to true, the simulator will reset its animation state
   * and then start recording. This is set back to false after handling.
   */
  resetAndRecordRequested = signal<boolean>(false);

  /**
   * Signal to request animation restart without starting recording.
   * When set to true, the simulator will reset its animation state to beginning.
   * This is set back to false after handling.
   */
  restartAnimationRequested = signal<boolean>(false);

  /**
   * The HTMLImageElement containing the loaded galaxy/background image.
   * Used by the Simulator component for canvas rendering.
   */
  galaxyImage = signal<HTMLImageElement | null>(null);

  // ==================== Format State ====================

  /**
   * Currently selected output format for the simulation canvas.
   * Affects canvas dimensions and output video size.
   */
  currentFormat = signal<FormatKey>(DEFAULT_FORMAT);

  /**
   * Toggles the recording state machine — idle ↔ recording. Centralised here
   * so multiple UI surfaces (desktop control panel, mobile sheet header) can
   * trigger recording without duplicating the logic. Byte-identical behaviour
   * to the previous ControlPanel implementation.
   */
  toggleRecording(): void {
    const currentState = this.recordingState();
    if (currentState === 'idle') {
      // A pass clip (Custom Path, Arrive) is one whole camera move, so it always records from
      // the start of the move: started mid-rest or after the pass it would end at once or never.
      if (this.recordFromBeginning() || this.isPassClip()) {
        this.resetAndRecordRequested.set(true);
      } else {
        this.recordingState.set('recording');
      }
    } else if (currentState === 'recording') {
      this.recordingState.set('idle');
      // Stopping by hand mid-freeze must not leave the scene held.
      this.sceneFrozen.set(false);
    }
  }

  /**
   * Computed canvas dimensions based on the selected format.
   * Returns an object with width and height properties.
   */
  canvasDimensions = computed(() => {
    const format = this.currentFormat();
    return FORMATS[format];
  });

  /**
   * Recording quality preset chosen from the record split-button menu.
   * Bundles the capture frame rate and the encoder bitrate budget.
   */
  recordingPreset = signal<RecordingPreset>(DEFAULT_RECORDING_PRESET);

  /**
   * Encoder bitrate (bits per second) for the active preset at the selected
   * format's resolution — passed to MediaRecorder as `videoBitsPerSecond`.
   */
  recordingBitsPerSecond = computed(() => {
    const { width, height } = this.canvasDimensions();
    return computeRecordingBitsPerSecond(width, height, RECORDING_PRESETS[this.recordingPreset()]);
  });

  /**
   * User-facing recording error, or null when healthy. Set when every codec
   * fell back without producing data, when a finished recording is empty, or
   * when sharing fails. Cleared on the next recording attempt.
   */
  recordingError = signal<string | null>(null);

  /**
   * The most recent successfully finished recording, retained so the user can
   * re-save (or share) it if the browser's automatic download failed. Replaced
   * on each new recording; cleared on a full reset (image clear).
   */
  lastRecording = signal<RecordingResult | null>(null);

  /**
   * Whether the browser can hand {@link lastRecording} to the native share
   * sheet (Web Share API Level 2 with file support).
   */
  canShareLastRecording = computed<boolean>(() => {
    const recording = this.lastRecording();
    if (!recording || typeof navigator === 'undefined' || !navigator.canShare) {
      return false;
    }
    return navigator.canShare({ files: [this.toFile(recording)] });
  });

  // ==================== Star Collection Signals ====================

  /**
   * Collection of (background) stars.
   * These are slow-moving stars that create depth in the simulation.
   */
  stars = signal<Star[]>([]);

  /**
   * Pool of shooting stars available for spawning.
   * Stars are reused (object pooling) to avoid garbage collection during animation.
   */
  shootingStars = signal<ShootingStar[]>([]);

  /**
   * Whether shooting stars are rendered. When false they neither spawn nor draw,
   * and any in-flight streaks are cleared. Restored to true on a full reset.
   */
  shootingStarsEnabled = signal<boolean>(true);

  /**
   * Master switch for the whole starfield. When false the background stars and
   * shooting stars neither update nor draw — only the animated galaxy backdrop
   * remains — and all star controls are hidden. Restored to true on a full reset.
   */
  starsEnabled = signal<boolean>(true);

  // ==================== Private Recording State ====================

  /** MediaRecorder instance for capturing canvas stream */
  private mediaRecorder: MediaRecorder | null = null;

  /** Collected video data chunks during recording */
  private videoChunks: Blob[] = [];

  /** Timeout handle for auto-stopping recording at max duration */
  private recordingTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Interval handle for updating recording duration counter */
  private timerInterval: ReturnType<typeof setInterval> | null = null;

  /** Timeout handle that freezes the scene mid-clip (regular modes). */
  private freezeTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Timeout handle that resumes motion after a mid-clip hold (regular modes). */
  private freezeResumeTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Timeout handle that ends the clip after a path-end hold (path mode). */
  private pathHoldTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Timeout handles driving the preview clip timeline (freeze/resume/end). */
  private previewTimeouts: ReturnType<typeof setTimeout>[] = [];
  /** Whether the current pass clip's end has already been handled (renderers report it every frame). */
  private passCompleteHandled = false;

  /** Interval handle ticking the preview elapsed-seconds counter. */
  private previewInterval: ReturnType<typeof setInterval> | null = null;

  /** Canvas being recorded — retained so a codec fallback can re-capture it. */
  private recordingCanvas: HTMLCanvasElement | null = null;

  /** MIME type of the in-flight recording attempt. */
  private activeMimeType: string | null = null;

  /**
   * Codecs that accepted `isTypeSupported` but failed to produce data at
   * runtime this session. Keys embed profile+level, so a blacklisted 1080p
   * rung never poisons the 4K rungs (different level byte → different key).
   */
  private readonly failedMimeTypes = new Set<string>();

  /** Watchdog handle — fires when no data chunk arrived in time. */
  private watchdogTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Handle for the repeating `requestData()` nudge that proves the encoder is alive. */
  private requestDataInterval: ReturnType<typeof setInterval> | null = null;

  /**
   * Object URL of the last downloaded recording. Deliberately NOT revoked at
   * download time — Chrome-Android resolves blob downloads asynchronously and
   * an immediate revoke races (and kills) the download (crbug 827932).
   * Revoked when the next recording starts or the service is destroyed.
   */
  private pendingObjectUrl: string | null = null;

  /**
   * Unique ID for the current star generation batch.
   * Used to abort previous generation if a new one starts (race condition prevention).
   */
  private currentGenerationId = 0;

  /**
   * True once the initial async star field has finished generating. Together with
   * {@link isLoadingDefaultImage} this gates the 'Ready' state so the loading
   * overlay stays up until BOTH the stars and the default scene image have settled.
   */
  private starsReady = false;

  // ==================== Control Methods ====================

  /**
   * Gets the current value of a simulation control.
   * @param control - The control key to retrieve
   * @returns The current numeric value of the control
   */
  getControlValue(control: ControlKey): number {
    return this.controls[control]();
  }

  /**
   * Gets the internal (scaled) value of a simulation control.
   * Applies the internalMultiplier from control metadata if defined.
   * @param control - The control key to retrieve
   * @returns The internal numeric value used for simulation calculations
   */
  getInternalValue(control: ControlKey): number {
    const uiValue = this.controls[control]();
    const multiplier = CONTROLS[control].internalMultiplier ?? 1;
    return uiValue * multiplier;
  }

  /**
   * Per-frame motion speed (internal units) for the background star field, read
   * by the `Star` model each frame. In a fixed Custom Path the field tracks the
   * camera's path pace — so the stars drift with the glide instead of stalling at
   * the (camera-independent) Star Speed rate — with the Star Speed slider acting
   * as a relative multiplier around its default. Every other mode uses the
   * slider's absolute internal value. (Shooting stars deliberately keep their own
   * slider-based speed for a steady, visible streak rate.)
   */
  getStarMotionSpeed(): number {
    if (!this.isPathMode() || !this.pathFinalized()) {
      return this.getInternalValue('starSpeed');
    }
    const cameraPacePerFrame = this.pathSpeed() / ASSUMED_FPS;
    const sliderFactor = this.controls.starSpeed() / CONTROLS['starSpeed'].initial;
    return cameraPacePerFrame * PATH_STAR_SPEED_FACTOR * sliderFactor;
  }

  /**
   * Updates a simulation control to a new value.
   * @param control - The control key to update
   * @param value - The new numeric value to set
   */
  updateControl(control: ControlKey, value: number) {
    this.controls[control].set(value);
  }

  /**
   * Updates the camera travel direction through the starfield. Leaving path
   * mode stops any in-progress glide. Shooting stars already in flight are
   * cleared: each one keeps the motion it captured at spawn, so it would
   * otherwise keep streaking the previous way alongside the new field.
   * @param direction - The new travel direction
   */
  updateDirection(direction: TravelDirection): void {
    this.travelDirection.set(direction);
    if (direction === 'path') {
      this.applyPathStarDefaults();
    } else {
      this.stopPath();
      this.pathFinalized.set(false);
      this.applyStarDefaults(direction);
    }
    this.deactivateShootingStars();
    this.replayIfHeld();
  }

  /**
   * A held frame (a Loop-off clip end) belongs to the shot that made it. After a new direction
   * or mode, play the new shot from its start instead of leaving the scene still.
   */
  private replayIfHeld(): void {
    if (this.sceneFrozen() && this.recordingState() === 'idle') {
      this.restartAnimationRequested.set(true);
    }
  }

  /** Sets the star depth + angle + lateral flag from a preset's defaults. */
  private applyStarDefaults(direction: TravelDirection): void {
    const defaults = DIRECTION_STAR_DEFAULTS[direction];
    this.starDepth.set(defaults.depth);
    this.starDirectionDeg.set(defaults.angleDeg);
    this.starLateralOn.set(defaults.lateralOn);
  }

  /**
   * The A→B pan angle in degrees (screen convention `vy = -sin θ`), or null when
   * there is no pan (or a keyframe is missing).
   */
  private pathPanAngle(): number | null {
    const a = this.cameraStart();
    const b = this.cameraEnd();
    if (!a || !b) {
      return null;
    }
    const dx = b.panX - a.panX;
    const dy = b.panY - a.panY;
    if (Math.hypot(dx, dy) <= 0.001) {
      return null;
    }
    let deg = (Math.atan2(-dy, dx) * 180) / Math.PI;
    if (deg < 0) {
      deg += 360;
    }
    return Math.round(deg);
  }

  /**
   * Derives the star motion from the captured A→B framing, combining two
   * independent components: **depth** from the zoom change (out = zoom-in,
   * in = zoom-out, none = same zoom) **and** a **lateral drift** along the A→B
   * line whenever there's a pan. A diagonal zoom path therefore warps in/out
   * and drifts along the line at once. Falls back to the `path` defaults until
   * both points exist.
   */
  private applyPathStarDefaults(): void {
    const a = this.cameraStart();
    const b = this.cameraEnd();
    if (!a || !b) {
      this.applyStarDefaults('path');
      return;
    }
    // Depth from the zoom change (out = zoom-in, in = zoom-out, none = same zoom).
    const dScale = b.scale - a.scale;
    this.starDepth.set(dScale > 0.001 ? 'out' : dScale < -0.001 ? 'in' : 'none');

    // Lateral drift along the A→B line whenever there's a pan — combined with the
    // depth above, so a diagonal zoom path warps in/out AND drifts along the line.
    const angle = this.pathPanAngle();
    if (angle === null) {
      this.starLateralOn.set(false);
    } else {
      this.starDirectionDeg.set(angle);
      this.starLateralOn.set(true);
    }
  }

  // ==================== Custom Path (A→B) Methods ====================

  /**
   * Merges a partial framing into the live camera (immutably). Ignored while a
   * glide is playing so user input can't fight the animation.
   * @param patch - Partial pan/zoom to apply to the live framing
   */
  updateLiveCamera(patch: Partial<CameraKeyframe>): void {
    if (this.pathPlaying()) {
      return;
    }
    this.liveCamera.update((cam) => {
      const next = { ...cam, ...patch };
      next.scale = Math.min(MAX_ZOOM, Math.max(MIN_SCALE, next.scale));
      return this.clampCameraPan(next);
    });
  }

  /** Sets the live framing directly (used by playback interpolation). */
  setLiveCamera(camera: CameraKeyframe): void {
    this.liveCamera.set(this.clampCameraPan({ ...camera }));
  }

  /**
   * Clamps a framing's pan to the galaxy overscan at its zoom so the backdrop
   * never exposes an uncovered edge — keeping the preview WYSIWYG and captured
   * keyframes consistent with what the simulator renders.
   */
  private clampCameraPan(camera: CameraKeyframe): CameraKeyframe {
    const image = this.galaxyImage();
    if (!image || image.naturalWidth === 0) {
      return camera;
    }
    const { width, height } = this.canvasDimensions();
    const scaleFactor = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scaleFactor;
    const drawHeight = image.naturalHeight * scaleFactor;
    const limitX = Math.max(0, drawWidth / 2 - width / 2 / camera.scale);
    const limitY = Math.max(0, drawHeight / 2 - height / 2 / camera.scale);
    return {
      scale: camera.scale,
      panX: Math.max(-limitX, Math.min(limitX, camera.panX)),
      panY: Math.max(-limitY, Math.min(limitY, camera.panY)),
    };
  }

  /**
   * Toggles the optional lateral (sideways) star drift. Turning it on with no
   * angle yet seeds the angle from the A→B pan, when there is one. Clears
   * in-flight shooting stars so none keeps the previous drift.
   * @param on - Whether lateral drift is active
   */
  setStarLateral(on: boolean): void {
    if (on && this.starDirectionDeg() === 0) {
      const angle = this.pathPanAngle();
      if (angle !== null) {
        this.starDirectionDeg.set(angle);
      }
    }
    this.starLateralOn.set(on);
    this.deactivateShootingStars();
  }

  /**
   * Sets the lateral star-drift angle (degrees) and engages the lateral drift.
   * Clears in-flight shooting stars so none keeps the previous angle.
   * @param degrees - The drift angle (0 = right, 90 = up, 180 = left, 270 = down)
   */
  updateStarDirection(degrees: number): void {
    this.starDirectionDeg.set(degrees);
    this.starLateralOn.set(true);
    this.deactivateShootingStars();
  }

  /** Captures the current live framing as the path Start (A). */
  setCameraStart(): void {
    this.cameraStart.set({ ...this.liveCamera() });
  }

  /** Captures the current live framing as the path End (B). */
  setCameraEnd(): void {
    this.cameraEnd.set({ ...this.liveCamera() });
  }

  /** Begins the A→B glide if both framings are set; snaps the live camera to A. */
  playPath(): void {
    const start = this.cameraStart();
    if (!start || !this.cameraEnd()) {
      return;
    }
    this.setLiveCamera(start);
    this.pathPlaying.set(true);
  }

  /** Stops any in-progress glide. */
  stopPath(): void {
    if (this.pathPlaying()) {
      this.pathPlaying.set(false);
    }
  }

  /**
   * Fixes the path: locks A & B, then plays once from A to B (holds at B).
   * No-ops until both framings are captured.
   */
  finalizePath(): void {
    if (!this.canPlayPath()) {
      return;
    }
    this.applyPathStarDefaults();
    // Clear any streaks still in flight from the previous direction — they were
    // frozen mid-authoring and would otherwise resume with stale motion (e.g. a
    // radial 'forward' streak) that contradicts the freshly-derived path motion.
    // Fresh ones respawn with the correct depth + lateral drift.
    this.deactivateShootingStars();
    this.pathFinalized.set(true);
    this.sceneFrozen.set(false);
    this.playPath();
  }

  /** Deactivates every in-flight shooting star so the pool can respawn fresh. */
  private deactivateShootingStars(): void {
    for (const star of this.shootingStars()) {
      star.deactivate();
    }
  }

  /** Unlocks the path for re-composition (stops the loop, keeps A & B). */
  editPath(): void {
    this.pathFinalized.set(false);
    this.stopPath();
    this.sceneFrozen.set(false);
  }

  /**
   * Sets the A→B duration by deriving the travel speed (the "edit either" side
   * of the linked Speed ⇄ Duration fields). No-ops when the path has no length.
   * @param seconds - Desired A→B duration in seconds
   */
  setPathDuration(seconds: number): void {
    const distance = this.pathDistance();
    const clamped = Math.min(PATH_DURATION_MAX, Math.max(PATH_DURATION_MIN, seconds));
    if (distance <= 0 || clamped <= 0) {
      return;
    }
    this.pathSpeed.set(distance / clamped);
  }

  /** Clears all path state, zeroes the star motion, and recentres the live framing. */
  resetPath(): void {
    this.stopPath();
    this.sceneFrozen.set(false);
    this.pathFinalized.set(false);
    this.cameraStart.set(null);
    this.cameraEnd.set(null);
    this.pathSpeed.set(PATH_SPEED_DEFAULT);
    this.liveCamera.set({ panX: 0, panY: 0, scale: 1 });
    this.applyStarDefaults('path'); // none / no lateral — no star motion until a new path
  }

  /**
   * Resets all simulation controls to their default initial values.
   * Values are restored from the CONTROLS constant definitions, and the
   * travel direction is restored to 'forward'.
   */
  resetControlsToDefaults(): void {
    for (const key of Object.keys(this.controls) as ControlKey[]) {
      this.controls[key].set(CONTROLS[key].initial);
    }
    this.shootingStarsEnabled.set(true);
    this.starsEnabled.set(true);
    this.resetClipOptions();
    // Clear any custom path, then go through updateDirection so the star
    // direction/depth are reset to the 'forward' preset defaults too (a bare
    // travelDirection.set would leave the stars streaming the old way).
    this.resetPath();
    this.updateDirection('forward');
    // A running preview was armed with the old timing options: start it again with the defaults.
    if (this.previewActive() && this.recordingState() === 'idle') {
      this.startClipPreview();
    }
  }

  /** Restores Loop, Duration and Freeze frame to their defaults, releasing any held frame. */
  private resetClipOptions(): void {
    this.durationEnabled.set(false);
    this.recordingDurationSeconds.set(DEFAULT_RECORDING_DURATION_SECONDS);
    this.freezeFrameEnabled.set(false);
    this.freezeAtSeconds.set(DEFAULT_FREEZE_AT_SECONDS);
    this.freezeHoldSeconds.set(DEFAULT_FREEZE_HOLD_SECONDS);
    this.setLoopEnabled(true);
  }

  // ==================== Image Management ====================

  /**
   * Marks the initial async star field as fully generated, then re-evaluates the
   * loading state. Called by the simulator once {@link loadStarsAsync} completes.
   */
  markStarsReady(): void {
    this.starsReady = true;
    this.settleLoadingState();
  }

  /**
   * Flips loadingProgress to 'Ready' only once BOTH the star field has generated
   * AND the default scene image has settled (loaded or errored). While the stars
   * are done but the image is still in flight, it holds the loading message so the
   * overlay never disappears into a blank preview with no controls — the gap that
   * previously left the user stuck on initial load.
   */
  private settleLoadingState(): void {
    if (this.starsReady && !this.isLoadingDefaultImage()) {
      this.loadingProgress.set('Ready');
    } else {
      this.loadingProgress.set('Loading Default Scene...');
    }
  }

  /**
   * Loads the current mode's default photo to showcase the simulation on startup, so the user
   * sees the animation without uploading anything. If it fails, the loading state still settles
   * so the user can upload their own photo.
   */
  loadDefaultScene(): void {
    // The preview can be created more than once (it is rebuilt when the layout crosses the
    // mobile breakpoint). A photo that is already loaded or loading must not be replaced.
    if (this.isImageLoaded() || this.isLoadingDefaultImage()) {
      this.settleLoadingState();
      return;
    }
    this.showDefaultPhoto(this.renderMode());
  }

  /**
   * Switches the preview between the 2D starfield and the 3D scene. While a default photo is
   * showing (or still loading) it is swapped for the new mode's default; a photo the user
   * uploaded stays, and after Clear the upload prompt stays.
   *
   * @param mode - The mode to show
   */
  setRenderMode(mode: RenderMode): void {
    this.renderMode.set(mode);
    if (this.isDefaultImage() || this.isLoadingDefaultImage()) {
      this.showDefaultPhoto(mode);
    }
    this.replayIfHeld();
  }

  /** Shows a mode's default photo, at once if it has loaded, otherwise once it arrives. */
  private showDefaultPhoto(mode: RenderMode): void {
    const image = this.defaultPhoto(mode);
    if (isImageReady(image)) {
      this.applyDefaultPhoto(image);
      return;
    }
    // Drop the other mode's photo so it is never shown, or lifted into 3D, under this mode.
    this.galaxyImage.set(null);
    this.isImageLoaded.set(false);
    this.isDefaultImage.set(false);
    this.isLoadingDefaultImage.set(true);
    this.loadingProgress.set('Loading Default Scene...');
  }

  /** Puts a loaded default photo on screen and fetches the other mode's in the background. */
  private applyDefaultPhoto(image: HTMLImageElement): void {
    this.galaxyImage.set(image);
    this.isDefaultImage.set(true);
    this.isImageLoaded.set(true);
    this.isLoadingDefaultImage.set(false);
    // Only declare 'Ready' if the star field has also finished; otherwise the star callback
    // (markStarsReady) will, once it completes.
    this.settleLoadingState();
    this.defaultPhoto(this.renderMode() === '2d' ? '3d' : '2d');
  }

  /** True while the preview is waiting for this mode's default photo. */
  private isAwaitingDefaultPhoto(mode: RenderMode): boolean {
    return this.isLoadingDefaultImage() && !this.isImageLoaded() && this.renderMode() === mode;
  }

  /**
   * A mode's default photo, requested on first use and kept afterwards. When it arrives it is
   * shown only if the preview is still waiting for it, so a photo for a mode the user has left,
   * or one that lands after the user uploaded their own, is just kept for later.
   */
  private defaultPhoto(mode: RenderMode): HTMLImageElement {
    const known = this.defaultPhotos[mode];
    if (known) {
      return known;
    }
    const image = new Image();
    image.addEventListener('load', () => {
      if (this.isAwaitingDefaultPhoto(mode)) {
        this.applyDefaultPhoto(image);
      }
    });
    image.addEventListener('error', () => {
      console.error(`Failed to load the default ${mode} photo.`);
      // Forget it so the next switch to this mode tries again.
      this.defaultPhotos = { ...this.defaultPhotos, [mode]: undefined };
      if (this.isAwaitingDefaultPhoto(mode)) {
        this.isLoadingDefaultImage.set(false);
        this.settleLoadingState();
      }
    });
    this.defaultPhotos = { ...this.defaultPhotos, [mode]: image };
    image.src = DEFAULT_IMAGE_BY_MODE[mode];
    return image;
  }

  /**
   * Handles user image upload from a file input element.
   * Converts the uploaded file to a base64 data URL and loads it as the background.
   *
   * @param event - The change event from the file input element
   *
   * @description
   * - Extracts the file from the input event
   * - Uses FileReader to convert to base64 data URL
   * - Creates an Image element to load the data URL
   * - Updates state signals on successful load
   */
  handleImageUpload(event: Event): void {
    // Extract file from input element
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    this.loadingProgress.set('Loading Image...');

    const reader = new FileReader();

    // Process the file once read completes
    reader.onload = (e) => {
      const result = e.target?.result as string;

      // Store the base64 URL for potential future use
      this.userImage.set(result);

      // Create Image element to get dimensions and enable canvas drawing
      const image = new Image();

      image.onload = () => {
        this.galaxyImage.set(image);
        this.isDefaultImage.set(false); // User image, not default
        this.isImageLoaded.set(true);
        // A default photo still on its way must not hold the preview in its loading state.
        this.isLoadingDefaultImage.set(false);
        this.loadingProgress.set('Ready');
      };

      image.onerror = () => {
        console.error('Failed to load user image.');
        this.loadingProgress.set('Error loading image');
      };

      image.src = result;
    };

    // Start reading the file as base64
    reader.readAsDataURL(file);
  }

  /**
   * Clears the currently loaded image and returns the whole simulation to its
   * fresh-page state — image flags, output format, every control, the camera
   * direction, any custom path, and the shooting-star toggle — so the next
   * upload starts exactly as if the page had just loaded.
   * Called when user clicks the "Clear" button.
   */
  clearImage(): void {
    // No photo, no clip: stop the preview timer and release any held frame.
    this.stopClipPreview();
    this.sceneFrozen.set(false);
    this.isDefaultImage.set(false);
    this.isImageLoaded.set(false);
    this.userImage.set(null);
    this.galaxyImage.set(null);
    this.currentFormat.set(DEFAULT_FORMAT);
    this.recordingPreset.set(DEFAULT_RECORDING_PRESET);
    this.recordingError.set(null);
    this.lastRecording.set(null);
    // Restores all sliders, the shooting-star toggle, the custom path, and the
    // forward star defaults (so the re-uploaded field animates immediately).
    this.resetControlsToDefaults();
  }

  // ==================== Star Generation ====================

  /**
   * Asynchronously generates ambient stars in batches to prevent UI blocking.
   * Uses requestAnimationFrame to yield control back to the browser between batches.
   *
   * @param width - Canvas width for star positioning
   * @param height - Canvas height for star positioning
   * @param callback - Function to call when all stars are generated
   *
   * @description
   * - Generates stars in batches of 50 to keep UI responsive
   * - Uses a generation ID to handle race conditions (if called again before completion)
   * - Updates loading progress with percentage during generation
   * - Automatically initializes shooting stars when stars are complete
   */
  loadStarsAsync(width: number, height: number, callback: () => void): void {
    let starsGenerated = 0;
    const BATCH_SIZE = 50;

    // Capture the target count once so a mid-generation slider change can't
    // shift the loop bounds underneath us (the live grow/shrink path is
    // handled separately by adjustStarCount once generation has completed).
    const total = this.controls.starCount();

    // Create unique ID for this generation run
    const generationId = Date.now();
    this.currentGenerationId = generationId;

    // Accumulate stars in local array before setting signal
    const currentStars: Star[] = [];

    const generateBatch = () => {
      // Abort if a newer generation has started (race condition prevention)
      if (this.currentGenerationId !== generationId) return;

      // Generate batch of stars
      const targetCount = Math.min(total, starsGenerated + BATCH_SIZE);
      while (starsGenerated < targetCount) {
        currentStars.push(new Star(width, height, this));
        starsGenerated++;
      }

      // Update progress indicator
      const percentage = Math.floor((starsGenerated / total) * 100);
      this.loadingProgress.set(`Generating Stars: ${percentage}%`);

      if (starsGenerated < total) {
        // More stars needed, schedule next batch on next frame
        requestAnimationFrame(generateBatch);
      } else {
        // All stars generated, update signal and initialize shooting stars
        this.stars.set(currentStars);
        this.initShootingStars(width, height);
        callback();
      }
    };

    // Start the batch generation
    generateBatch();
  }

  /**
   * Initializes the shooting star object pool.
   * Creates a fixed number of shooting stars that will be reused during animation.
   *
   * @param width - Canvas width for star positioning
   * @param height - Canvas height for star positioning
   */
  initShootingStars(width: number, height: number): void {
    const stars: ShootingStar[] = [];
    for (let i = 0; i < NUM_SHOOTING_STARS; i++) {
      stars.push(new ShootingStar(width, height, this));
    }
    this.shootingStars.set(stars);
  }

  /**
   * Grows or shrinks the background star field to match the current
   * `starCount` control, replacing the signal array immutably.
   *
   * No-ops while the field is empty (initial async generation is still in
   * flight or the simulation is between resets) so it never clobbers a
   * pending {@link loadStarsAsync} run. Added stars spawn at random depths
   * (the `Star` constructor randomises depth) so they fade in rather than pop.
   *
   * @param width - Canvas width for new star positioning
   * @param height - Canvas height for new star positioning
   */
  adjustStarCount(width: number, height: number): void {
    const target = this.controls.starCount();
    const current = this.stars();

    if (current.length === 0 || target === current.length) {
      return;
    }

    if (target < current.length) {
      this.stars.set(current.slice(0, target));
      return;
    }

    const additional: Star[] = [];
    for (let i = current.length; i < target; i++) {
      additional.push(new Star(width, height, this));
    }
    this.stars.set([...current, ...additional]);
  }

  /**
   * Clears all star collections.
   * Called when resetting the simulation or changing canvas dimensions.
   */
  resetStars(): void {
    this.stars.set([]);
    this.shootingStars.set([]);
  }

  // ==================== Video Recording ====================

  /**
   * Starts video recording of the canvas simulation.
   *
   * @param canvas - The HTMLCanvasElement to record
   *
   * @description
   * Entry point of the recording state machine. Revokes the previous
   * download's object URL (deferred from the last recording — see
   * {@link pendingObjectUrl}), clears any prior error, then delegates to
   * {@link attemptRecording}, which owns codec selection and runtime
   * fallback when an encoder fails to deliver data.
   */
  startRecording(canvas: HTMLCanvasElement): void {
    if (this.pendingObjectUrl) {
      URL.revokeObjectURL(this.pendingObjectUrl);
      this.pendingObjectUrl = null;
    }
    this.recordingError.set(null);
    this.recordingCanvas = canvas;
    this.attemptRecording();
  }

  /**
   * Starts one recording attempt on the best codec not yet known to be dead.
   *
   * `MediaRecorder.isTypeSupported()` is permissive — on Android it accepts
   * profile/level combinations the device encoder then rejects at runtime —
   * so every attempt is verified by a watchdog: if no data chunk arrives
   * within {@link RECORDING_WATCHDOG_MS} (or the recorder errors), the codec
   * is blacklisted for the session and the next ladder rung is tried.
   */
  private attemptRecording(): void {
    this.videoChunks = [];
    const canvas = this.recordingCanvas;
    let mimeType: string | null = null;
    try {
      mimeType = canvas ? this.nextSupportedMimeType() : null;
    } catch (e) {
      console.error('Error selecting recording codec:', e);
    }
    if (!canvas || mimeType === null) {
      this.failAllMimeTypes();
      return;
    }
    this.activeMimeType = mimeType;

    try {
      const fps = RECORDING_PRESETS[this.recordingPreset()].fps;
      // captureStream() is taken fresh per attempt — broken encoders can
      // leave a previous stream's track in a stale state on some devices.
      const stream = canvas.captureStream(fps);

      // Explicit bitrate — without it the browser default (~2.5 Mbps) badly
      // under-serves high-res/high-fps output.
      this.mediaRecorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: this.recordingBitsPerSecond(),
      });
      this.setupRecorderListeners(this.mediaRecorder, mimeType);

      // No timeslice, deliberately. With one, Chrome's MP4 muxer writes the
      // file header before it knows the length, so the saved file declares
      // a duration of zero: it plays in full, but Google Photos shows
      // "0:01" and Instagram imports only the first second or two. Without
      // one the muxer holds the file until stop() and writes the real
      // duration. Proof of life comes from the requestData() nudges instead.
      this.mediaRecorder.start();

      // (Re)start the visible duration timer and the auto-stop per attempt,
      // so the counter always matches actually-captured footage.
      this.recordingDuration.set(0);
      this.clearRecordingTimers();
      this.stopClipPreview();
      this.sceneFrozen.set(false);
      this.timerInterval = setInterval(() => {
        this.recordingDuration.update((d) => d + 1);
      }, 1000);
      this.armClipEndTimers();
      this.armEncoderWatchdog(this.mediaRecorder);
    } catch (e) {
      console.error('Error starting recording attempt:', e);
      this.handleEncoderFailure(this.mediaRecorder);
    }
  }

  /**
   * Picks the best MIME type for the current format/preset: the resolution-
   * matched ladder (minimum sufficient H.264 level — over-asking breaks
   * budget Android encoders), minus codecs already proven dead this session.
   *
   * @returns The MIME type to try, or null when nothing is left
   */
  private nextSupportedMimeType(): string | null {
    const { width, height } = this.canvasDimensions();
    const fps = RECORDING_PRESETS[this.recordingPreset()].fps;
    const ladder = buildRecordingMimeLadder(width, height, fps, this.recordingBitsPerSecond());
    return (
      ladder
        .filter((type) => !this.failedMimeTypes.has(type))
        .find((type) => MediaRecorder.isTypeSupported(type)) ?? null
    );
  }

  /**
   * Arms the proof-of-life timers for a recording attempt: a repeating
   * `requestData()` nudge (the recorder volunteers no data before stop, so
   * this flushes whatever the encoder has produced so far) and the watchdog
   * that declares the encoder dead when no chunk has arrived in time.
   *
   * @param recorder - The recorder this watchdog belongs to (identity-checked
   *   on fire so a stale timer can never touch a newer attempt)
   */
  private armEncoderWatchdog(recorder: MediaRecorder): void {
    this.disarmEncoderWatchdog();
    this.requestDataInterval = setInterval(() => {
      if (recorder === this.mediaRecorder && recorder.state === 'recording') {
        recorder.requestData();
      }
    }, RECORDING_REQUEST_DATA_NUDGE_MS);

    this.watchdogTimeout = setTimeout(() => {
      if (recorder !== this.mediaRecorder || this.videoChunks.length > 0) {
        return;
      }
      // A hidden tab paints no canvas frames — a healthy encoder legitimately
      // produces nothing. Re-arm instead of falling back.
      if (document.visibilityState === 'hidden') {
        this.armEncoderWatchdog(recorder);
        return;
      }
      this.handleEncoderFailure(recorder);
    }, RECORDING_WATCHDOG_MS);
  }

  /** Stands the proof-of-life timers down (first chunk arrived, or the attempt ended). */
  private disarmEncoderWatchdog(): void {
    if (this.watchdogTimeout) {
      clearTimeout(this.watchdogTimeout);
      this.watchdogTimeout = null;
    }
    if (this.requestDataInterval) {
      clearInterval(this.requestDataInterval);
      this.requestDataInterval = null;
    }
  }

  /**
   * Handles a dead recording attempt (runtime `error` event, watchdog firing
   * with zero chunks, or a throwing start): blacklists the codec for the
   * session and retries on the next ladder rung, or gives up visibly when
   * the ladder is exhausted. `recordingState` stays `'recording'` throughout
   * a fallback so the simulator's recording effect does not re-fire.
   *
   * @param recorder - The recorder that failed (identity-checked)
   */
  private handleEncoderFailure(recorder: MediaRecorder | null): void {
    if (this.recordingState() !== 'recording' || recorder !== this.mediaRecorder) {
      return;
    }
    if (this.activeMimeType !== null) {
      this.failedMimeTypes.add(this.activeMimeType);
    }
    // Detach handlers BEFORE stop() so the dead recorder's onstop never
    // reaches the download path.
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }
    this.clearRecordingTimers();
    this.mediaRecorder = null;
    this.videoChunks = [];

    // Honor "record from beginning" (always on for pass clips) on the retry too.
    if (this.recordFromBeginning() || this.isPassClip()) {
      this.restartAnimationRequested.set(true);
    }

    // Try the next rung; attemptRecording fails-all when nothing is left.
    this.attemptRecording();
  }

  /**
   * Terminal failure: every codec rung is dead. Surface it — never silent.
   * The blacklist is reset so the user's next attempt walks the whole ladder
   * again: a transient stall must not leave recording dead until a reload.
   */
  private failAllMimeTypes(): void {
    console.error('Recording failed: no supported video codec produced data.');
    this.failedMimeTypes.clear();
    this.recordingError.set(RECORDING_ERROR_UNSUPPORTED);
    this.clearRecordingTimers();
    this.mediaRecorder = null;
    this.recordingCanvas = null;
    this.activeMimeType = null;
    this.recordingState.set('idle');
  }

  /**
   * Arms the timers that end the clip at its planned boundary for one
   * recording attempt.
   *
   * Regular modes: the clip always ends at {@link recordingTargetSeconds};
   * when Freeze frame is on (and the freeze point falls inside the clip) the
   * scene freezes at F seconds and resumes at F + hold — unless the hold
   * runs past the clip end, in which case it stays frozen until the finish.
   *
   * Pass clips (Custom Path, Arrive): the clip ends when the camera move
   * completes (the renderer calls {@link onPassComplete}); the timeout armed
   * here is only a runaway safety net.
   */
  private armClipEndTimers(): void {
    this.passCompleteHandled = false;
    if (this.isPassClip()) {
      this.recordingTimeout = setTimeout(
        () => this.finishClip(),
        PATH_RECORDING_SAFETY_CAP_SECONDS * 1000,
      );
      return;
    }

    const target = this.recordingTargetSeconds();
    this.recordingTimeout = setTimeout(() => this.finishClip(), target * 1000);

    const freezeAt = this.freezeAtSeconds();
    if (this.freezeFrameEnabled() && freezeAt < target) {
      this.freezeTimeout = setTimeout(() => this.sceneFrozen.set(true), this.freezeStartSeconds() * 1000);
      const resumeAt = freezeAt + this.freezeHoldSeconds();
      if (resumeAt < target) {
        this.freezeResumeTimeout = setTimeout(
          () => this.sceneFrozen.set(false),
          resumeAt * 1000,
        );
      }
    }
  }

  /**
   * When the scene starts slowing for the freeze frame: one ease before the freeze second, so
   * the picture is completely still from "Freeze at" for the whole "Holds for" time.
   */
  private freezeStartSeconds(): number {
    return Math.max(0, this.freezeAtSeconds() - FREEZE_EASE_DURATION_SECONDS);
  }

  /**
   * Ends the clip at its planned boundary: stops the recorder, then applies
   * the Loop setting — on, the animation restarts from its starting state at
   * this exact moment so the exported video loops seamlessly; off, the scene
   * holds its final frame until the user restarts or records again.
   */
  private finishClip(): void {
    this.stopRecording();
    if (this.restartsAfterClip()) {
      this.sceneFrozen.set(false);
      this.restartAnimationRequested.set(true);
    } else {
      this.sceneFrozen.set(true);
    }
  }

  /**
   * Whether the animation starts again when a clip ends. Arrive has no Loop
   * option: its arrival always plays again, as it does between clips.
   */
  private restartsAfterClip(): boolean {
    return this.isArriveClip() || this.loopEnabled();
  }

  /**
   * Called by a renderer when a pass clip's camera move completes (the 2D
   * Custom Path reaching B, or a 3D Arrive settling) while a recording or a
   * preview timeline is active: optionally holds the final frame for the
   * configured seconds, then ends the clip (or its preview). Repeat calls for
   * the same pass are ignored, since renderers report every frame at the end.
   *
   * @param freezeScene - Whether to stop all motion during the hold. Arrive
   *   keeps it running, so its stars can still fade back in and twinkle.
   */
  onPassComplete(freezeScene: boolean): void {
    if (this.passCompleteHandled) {
      return;
    }
    const isClipRunning = this.isRecording();
    if (!isClipRunning && !this.previewActive()) {
      return;
    }
    this.passCompleteHandled = true;
    const holdSeconds = this.freezeFrameEnabled() ? this.freezeHoldSeconds() : 0;
    const finish = (): void => (isClipRunning ? this.finishClip() : this.finishPreview());
    if (holdSeconds <= 0) {
      finish();
      return;
    }
    if (freezeScene) {
      this.sceneFrozen.set(true);
    }
    if (isClipRunning) {
      this.pathHoldTimeout = setTimeout(finish, holdSeconds * 1000);
    } else {
      this.previewTimeouts.push(setTimeout(finish, holdSeconds * 1000));
    }
  }

  /**
   * Plays the animation exactly as a recording would — same freeze, hold,
   * duration end and Loop behaviour — so the user can visualise the clip
   * without recording. Started on every animation restart; a real recording
   * supersedes it.
   */
  startClipPreview(): void {
    if (this.isRecording()) {
      return;
    }
    // Nothing to preview while a Custom Path is still being framed.
    if (this.clipKind() === 'framing') {
      this.stopClipPreview();
      return;
    }
    this.stopClipPreview();
    this.sceneFrozen.set(false);
    this.passCompleteHandled = false;
    this.previewActive.set(true);
    this.previewElapsedSeconds.set(0);
    this.previewInterval = setInterval(() => {
      this.previewElapsedSeconds.update((s) => s + 1);
    }, 1000);

    // Pass clips end when the camera move completes (onPassComplete drives it).
    if (this.isPassClip()) {
      return;
    }

    const target = this.recordingTargetSeconds();
    const freezeAt = this.freezeAtSeconds();
    if (this.freezeFrameEnabled() && freezeAt < target) {
      this.previewTimeouts.push(
        setTimeout(() => this.sceneFrozen.set(true), this.freezeStartSeconds() * 1000),
      );
      const resumeAt = freezeAt + this.freezeHoldSeconds();
      if (resumeAt < target) {
        this.previewTimeouts.push(
          setTimeout(() => this.sceneFrozen.set(false), resumeAt * 1000),
        );
      }
    }
    this.previewTimeouts.push(setTimeout(() => this.finishPreview(), target * 1000));
  }

  /**
   * Ends the preview at the clip boundary, applying the Loop setting the way
   * a real clip end would: on → restart (which begins the next preview run);
   * off → hold the final frame.
   */
  private finishPreview(): void {
    this.stopClipPreview();
    if (this.restartsAfterClip()) {
      this.sceneFrozen.set(false);
      this.restartAnimationRequested.set(true);
    } else {
      this.sceneFrozen.set(true);
    }
  }

  /** Cancels the preview timeline and its timers (a recording supersedes it). */
  stopClipPreview(): void {
    this.previewActive.set(false);
    for (const timeout of this.previewTimeouts) {
      clearTimeout(timeout);
    }
    this.previewTimeouts = [];
    if (this.previewInterval) {
      clearInterval(this.previewInterval);
      this.previewInterval = null;
    }
  }

  /**
   * Updates the Loop option; switching it on releases a clip-end hold so the
   * scene visibly resumes.
   */
  setLoopEnabled(on: boolean): void {
    this.loopEnabled.set(on);
    if (on) {
      // A held clip end replays from its start, so a Custom Path stopped at B moves again.
      if (this.sceneFrozen() && this.recordingState() === 'idle') {
        this.restartAnimationRequested.set(true);
      }
      this.sceneFrozen.set(false);
    }
  }

  /** Clears the duration interval, auto-stop, freeze, watchdog, and nudge timers. */
  private clearRecordingTimers(): void {
    if (this.recordingTimeout) {
      clearTimeout(this.recordingTimeout);
      this.recordingTimeout = null;
    }
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.freezeTimeout) {
      clearTimeout(this.freezeTimeout);
      this.freezeTimeout = null;
    }
    if (this.freezeResumeTimeout) {
      clearTimeout(this.freezeResumeTimeout);
      this.freezeResumeTimeout = null;
    }
    if (this.pathHoldTimeout) {
      clearTimeout(this.pathHoldTimeout);
      this.pathHoldTimeout = null;
    }
    this.disarmEncoderWatchdog();
  }

  /**
   * Stops the active video recording session.
   * Clears timers and triggers the MediaRecorder to finalize.
   */
  stopRecording(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      // Stop the recorder (will trigger onstop event)
      this.mediaRecorder.stop();
      this.clearRecordingTimers();
    }
  }

  /**
   * Re-saves the retained last recording via a fresh user-gesture download.
   * Recovery path for failed automatic downloads — anchor downloads give the
   * page no success/failure feedback, so the user is the only one who knows.
   */
  saveLastRecording(): void {
    const recording = this.lastRecording();
    if (!recording) {
      return;
    }
    if (this.pendingObjectUrl) {
      URL.revokeObjectURL(this.pendingObjectUrl);
    }
    this.pendingObjectUrl = URL.createObjectURL(recording.blob);
    this.triggerDownload(this.pendingObjectUrl, recording.filename);
  }

  /**
   * Hands the retained last recording to the native share sheet (save to
   * gallery / share straight to social apps). Closing the sheet is not an
   * error; real share failures surface via {@link recordingError}.
   */
  async shareLastRecording(): Promise<void> {
    const recording = this.lastRecording();
    if (!recording || !this.canShareLastRecording()) {
      return;
    }
    try {
      await navigator.share({ files: [this.toFile(recording)] });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        return; // User dismissed the share sheet.
      }
      console.error('Error sharing recording:', e);
      this.recordingError.set(RECORDING_ERROR_SHARE);
    }
  }

  /** Releases the deferred object URL and all recording timers on teardown. */
  ngOnDestroy(): void {
    if (this.pendingObjectUrl) {
      URL.revokeObjectURL(this.pendingObjectUrl);
      this.pendingObjectUrl = null;
    }
    this.clearRecordingTimers();
    this.stopClipPreview();
  }

  /**
   * Sets up event listeners for a MediaRecorder attempt: chunk collection
   * (the first chunk also disarms the watchdog), runtime-error fallback,
   * and finalization.
   *
   * @param recorder - The recorder to wire up
   * @param mimeType - The video MIME type for blob creation
   */
  private setupRecorderListeners(recorder: MediaRecorder, mimeType: string): void {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.videoChunks.push(e.data);
        // Proof of life — the encoder works; stand the watchdog down.
        this.disarmEncoderWatchdog();
      }
    };

    // Runtime encoder rejection (the permissive-isTypeSupported case) —
    // previously unhandled, which silently produced 0-byte downloads.
    recorder.onerror = () => {
      this.handleEncoderFailure(recorder);
    };

    // Handle recording completion
    recorder.onstop = () => this.handleRecordingStop(mimeType);
  }

  /**
   * Processes the recorded video and triggers a file download.
   * Called when the MediaRecorder stops.
   *
   * @param mimeType - The video MIME type for file extension detection
   *
   * @description
   * - Guards against empty recordings (surfaces an error instead of a dead download)
   * - Corrects the MP4's track duration, which Chrome writes in the wrong unit
   * - Retains the result in {@link lastRecording} for user-driven re-save/share
   * - Downloads via a DOM-attached anchor; the object URL is deliberately NOT
   *   revoked here — deferred to the next recording (see {@link pendingObjectUrl})
   */
  private async handleRecordingStop(mimeType: string): Promise<void> {
    // Combine all chunks into a single video blob, then drop the chunk
    // array immediately to halve peak memory. The file carries the bare
    // container type — the recorder's `codecs` parameter makes Android
    // Chrome's share sheet reject it.
    const containerMimeType = toContainerMimeType(mimeType);
    const recordedBlob = new Blob(this.videoChunks, { type: containerMimeType });
    this.videoChunks = [];
    this.recordingState.set('idle');
    this.mediaRecorder = null;
    this.recordingCanvas = null;
    this.activeMimeType = null;

    if (recordedBlob.size === 0) {
      // Nothing was captured — a dead download would just confuse the user.
      console.error('Recording finished with no data.');
      this.recordingError.set(RECORDING_ERROR_EMPTY);
      return;
    }

    const blob = await this.withRepairedDuration(recordedBlob, containerMimeType);

    // Determine file extension based on format
    const extension = mimeType.includes('mp4') ? '.mp4' : '.webm';

    // Compose filename as `starfield_starwizz_<aspect>_<w>_<h>.<ext>` so the
    // saved file carries both a human-readable basename and the aspect /
    // resolution the recording was rendered at.
    const { width, height } = this.canvasDimensions();
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const g = gcd(width, height) || 1;
    const aspectSlug = `${width / g}_${height / g}`;
    const filename = `starfield_starwizz_${aspectSlug}_${width}_${height}${extension}`;

    // Retain the result so the user can re-save/share if the automatic
    // download fails (the page gets no feedback from anchor downloads).
    this.lastRecording.set({
      blob,
      filename,
      mimeType: containerMimeType,
      sizeMb: Math.round(blob.size / 1_000_000),
    });

    this.pendingObjectUrl = URL.createObjectURL(blob);
    this.triggerDownload(this.pendingObjectUrl, filename);

    // Track video generation event, with the settings the clip was made with.
    const videoFormat = extension.substring(1); // Remove leading dot
    this.analyticsService.trackVideoGeneration(videoFormat, this.videoSettings());
    this.sharePrompt.notifyExportSucceeded();
  }

  /**
   * The settings the current clip is made with, for the video analytics event: the 3D
   * settings in 3D, the 2D ones otherwise.
   */
  private videoSettings(): VideoSettings {
    if (this.is3dMode()) {
      return videoSettings3d(this.scene3d.settings());
    }
    return videoSettings2d({
      direction: this.travelDirection(),
      rotation: this.controls.rotationRate(),
      hasStars: this.starsEnabled(),
      hasShootingStars: this.shootingStarsEnabled(),
    });
  }

  /**
   * Makes an MP4 recording state its real length to every app. Browsers
   * record MP4 in fragments, which Apple and Android software time
   * differently, so the recording is rewritten as an ordinary MP4. If that
   * is not possible the duration headers are corrected instead. A failure
   * must never cost the user their recording, so the untouched blob is the
   * last resort.
   *
   * @param blob - The assembled recording
   * @param containerMimeType - The recording's bare container type
   * @returns The rewritten blob, or the original when nothing applied
   */
  private async withRepairedDuration(blob: Blob, containerMimeType: string): Promise<Blob> {
    if (containerMimeType !== 'video/mp4') {
      return blob;
    }
    try {
      return (await flattenMp4Blob(blob)) ?? (await repairMp4BlobDuration(blob));
    } catch (e) {
      console.error('Could not finalise the recording; saving it unmodified:', e);
      return blob;
    }
  }

  /**
   * Clicks a DOM-attached download anchor for the given object URL. The URL
   * is NOT revoked here — Chrome-Android resolves blob downloads
   * asynchronously and revoking immediately races (and kills) the download
   * (crbug 827932).
   *
   * @param url - Object URL to download
   * @param filename - Suggested filename
   */
  private triggerDownload(url: string, filename: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /**
   * Wraps a retained recording's blob as a File for the Web Share API.
   * @param recording - The retained recording
   */
  private toFile(recording: RecordingResult): File {
    return new File([recording.blob], recording.filename, { type: recording.mimeType });
  }

  /**
   * Checks if video recording is currently active.
   * @returns True if MediaRecorder is in 'recording' state
   */
  isRecording(): boolean {
    return this.mediaRecorder?.state === 'recording';
  }
}
