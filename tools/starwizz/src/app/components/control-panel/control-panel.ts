import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
} from '@angular/core';
import {
  BreakpointService,
  ControlGroupComponent,
  HelpIconComponent,
  IconComponent,
  MicroInputComponent,
  OptionCardComponent,
  PresetPickerComponent,
  SegmentedTabsComponent,
  SelectComponent,
  SliderRowComponent,
  SplitButtonComponent,
  SwitchRowComponent,
  TextButtonComponent,
  TooltipDirective,
  playCircleIcon,
  rotateCcwIcon,
  triangleAlertIcon,
  type SegmentedTabOption,
  type SelectItem,
  type SplitButtonMenuItem,
} from '@db-astro-suite/ui';
import {
  DEFAULT_FREEZE_AT_SECONDS,
  DEFAULT_FREEZE_HOLD_SECONDS,
  DEFAULT_RECORDING_DURATION_SECONDS,
  MAX_RECORDING_DURATION_SECONDS,
  MIN_RECORDING_DURATION_SECONDS,
  RECORDING_PRESETS,
  RECORDING_PRESET_ORDER,
} from '../../constants/recording.constant';
import {
  CAMERA_CONTROL_KEYS,
  CONTROLS,
  DIRECTION_OPTIONS,
  FORMATS,
  FORMAT_GROUPS,
  FormatKey,
  MAX_ZOOM,
  MIN_SCALE,
  PANEL_SECTION_TABS,
  PATH_DURATION_MAX,
  PATH_DURATION_MIN,
  PATH_SPEED_MAX,
  PATH_SPEED_MIN,
  PATH_SPEED_STEP,
  STAR_ANGLE_MAX,
  STAR_ANGLE_MIN,
  STAR_ANGLE_STEP,
  STAR_FIELD_GROUPS,
} from '../../constants/simulation.constant';
import {
  RENDER_MODE_OPTIONS,
  SCENE3D_CONTROLS,
  SCENE3D_DIRECTION_OPTIONS,
  SCENE3D_STYLE_OPTIONS,
} from '../../constants/scene3d.constant';
import { RecordingPreset } from '../../models/recording.model';
import { RenderMode } from '../../models/render-mode.model';
import {
  Scene3dControlKey,
  Scene3dDirection,
  Scene3dStyle,
} from '../../models/scene3d-settings.model';
import {
  ControlKey,
  ControlMetadata,
  PanelSection,
  TravelDirection,
} from '../../models/simulation.model';
import { LookPresetService } from '../../services/look-preset.service';
import { Scene3dService } from '../../services/scene3d.service';
import { SimulationService } from '../../services/simulation.service';
import { clampSecondsInput } from '../../utils/recording-duration.util';
import {
  computeRecordingBitsPerSecond,
  estimateRecordingSizeMb,
} from '../../utils/recording-size.util';
import { formatSceneControlValue } from '../../utils/scene3d-control.util';
import { formatControlValue } from '../../utils/simulation-control.util';
import { PresetThumb } from '../preset-thumb/preset-thumb';

/** Generic slider controls hidden while the cinematic Custom Path mode is active. */
const PATH_HIDDEN_CONTROLS: ReadonlySet<ControlKey> = new Set<ControlKey>([
  'zoomRate',
  'rotationRate',
  'shootingStarSpeed',
]);

/**
 * Starwizz control panel — sliders, format selector, travel-direction /
 * Custom Path controls, and the recording trigger. Recording wiring (the
 * state machine in `SimulationService`, including `toggleRecording`) is
 * preserved; the Custom Path section is shown only when the `path` direction
 * is selected.
 */
@Component({
  selector: 'dba-sw-control-panel',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ControlGroupComponent,
    HelpIconComponent,
    MicroInputComponent,
    OptionCardComponent,
    PresetPickerComponent,
    PresetThumb,
    SegmentedTabsComponent,
    SelectComponent,
    SliderRowComponent,
    SplitButtonComponent,
    SwitchRowComponent,
    TextButtonComponent,
    IconComponent,
    TooltipDirective,
  ],
  templateUrl: './control-panel.html',
  styleUrl: './control-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlPanel {
  /** Shared simulation state + recording state machine. */
  protected readonly simService = inject(SimulationService);

  /** 3D mode settings and scene status. */
  protected readonly scene3d = inject(Scene3dService);

  /** Preset cards at the top of the Scene and Stars tabs. */
  protected readonly presets = inject(LookPresetService);

  /** Tells the phone and tablet layout apart from the desktop one. */
  private readonly breakpoints = inject(BreakpointService);

  /** Rotate-ccw glyph rendered as leading icon on the reset buttons. */
  protected readonly rotateCcwIcon = rotateCcwIcon;
  /** Warning glyph for the 3D smoothness notice next to the mode switch. */
  protected readonly triangleAlertIcon = triangleAlertIcon;
  /** Play glyph for the "watch the demo" button in the panel header. */
  protected readonly playCircleIcon = playCircleIcon;

  /** Emitted when the user clicks the panel-header "watch the demo" button. */
  readonly demoRequested = output<void>();

  /** Tab definitions for the Scene / Stars panel switcher. */
  protected readonly panelSectionTabs = PANEL_SECTION_TABS;

  /** Applies a tab selection from the segmented switcher. */
  onPanelSectionChange(id: string): void {
    // Narrowing cast: the segmented tabs only emit ids from PANEL_SECTION_TABS.
    this.simService.activePanelSection.set(id as PanelSection);
  }

  /** Tooltip text shown on the help icon next to the format selector. */
  protected readonly formatHelp =
    'Output dimensions for the recorded video. 9:16 vertical is best for stories and reels; 16:9 horizontal is best for YouTube.';
  /** Tooltip text shown on the help icon next to the 2D | 3D mode switch. */
  protected readonly modeHelp =
    '2D moves a starfield over your image. 3D lifts the stars out of your photo and flies a camera through them, so they pass in front of the object with real depth.';
  /** Notice shown on the warning icon next to the mode switch while 3D runs on a phone or tablet. */
  protected readonly smoothnessNotice =
    '3D is heavier to draw. If the preview or your clip stutters, record on a desktop computer for a lag-free result.';
  /** Whether the 3D smoothness notice is shown: only in 3D, and only on the phone and tablet layout. */
  protected readonly isSmoothnessNoticeVisible = computed<boolean>(
    () => this.simService.is3dMode() && this.breakpoints.isMobile(),
  );
  /** Tooltip for the 3D Style select. */
  protected readonly styleHelp =
    'Travel flies steadily through the stars. Arrive flies through them until they clear, then settles on the object.';
  /** Tooltip for the 3D Direction select. */
  protected readonly sceneDirectionHelp =
    'Which way the scene moves. Forward and Backward fly into or away from it; Left, Right, Up and Down drift sideways; Custom flies toward a point you choose on the preview.';
  /** Tooltip for the Arrive "Zoom In" switch. */
  protected readonly zoomInHelp =
    'On: the camera really approaches, so the whole object grows as you arrive. Off: the frame stays put and only the bright cloud comes toward you.';
  /** Tooltip for the Arrive "Stars Return At End" switch. */
  protected readonly starsReturnHelp =
    'After the camera settles, fade the stars of your photo back in so the clip ends on your finished image. Off ends on the clean object.';
  /** Tooltip for the 3D Stars section. */
  protected readonly sceneStarsHelp =
    'The moving stars are the stars of your own photo, lifted off it and spread through depth.';
  /** Tooltip for the 3D "Sharp Stars" switch. */
  protected readonly sharpStarsHelp =
    'Redraws each star as a crisp point, and lets you add spikes. Off keeps the stars exactly as they are in your photo.';
  /** Tooltip text shown on the help icon next to the direction selector. */
  protected readonly directionHelp =
    'How the camera moves. Forward/Backward fly into or away from the scene; Left/Right/Up/Down drift sideways with parallax; Custom Path (A→B) glides between two framings you set.';
  /** Tooltip text shown on the help icon next to the Custom Path section. */
  protected readonly pathHelp =
    'Build a camera move between two framings:\n' +
    '• Frame the start view — drag to pan, scroll/Zoom slider to zoom\n' +
    '• Click "Set Start A" to save it\n' +
    '• Reframe (pan/zoom) for the end view\n' +
    '• Click "Set End B" to save it\n' +
    '• Click "Set Path" — the camera glides A→B and loops\n' +
    '• Tune Camera Speed or Duration to change the pace\n' +
    '• "Reset Points" clears A & B; "Edit Path" re-opens them';
  /** Tooltip for the Custom Path Camera Speed slider. */
  protected readonly cameraSpeedHelp =
    'How fast the camera travels from A to B. Linked to Duration — this is the cinematic move, separate from how fast the stars move (Star Speed).';
  /** Tooltip for the Custom Path Duration slider. */
  protected readonly durationHelp =
    'Total time for the A→B camera move. Linked to Camera Speed.';
  /** Tooltip text shown on the help icon next to the Sideways-drift control. */
  protected readonly starDriftHelp =
    'Stars normally fly in/out when the path zooms, or drift along the path when it pans. Turn this on to make the stars drift sideways at a custom angle instead.';

  /**
   * Whether the Sideways-drift control (toggle + angle slider) is shown. The
   * feature stays fully wired; lateral drift is still derived from the A→B path
   * regardless. Flip to `true` to expose the manual control again.
   */
  protected readonly showSidewaysDrift = false;
  /** Tooltip text shown on the help icon next to the "From beginning" switch. */
  protected readonly fromBeginningHelp =
    'When enabled, the animation resets to its initial position before recording starts.';
  /** Tooltip text shown on the help icon next to the "Loop" switch. */
  protected readonly loopHelp =
    'What happens when the clip ends. On: the animation restarts at that exact moment, so the exported video loops seamlessly. Off: the animation stops and the clip ends on a held frame.';
  /** Tooltip text shown on the help icon next to the "Duration" switch. */
  protected readonly clipDurationHelp =
    'Total length of the recorded clip in seconds. When off, recordings stop after 30 seconds.';
  /** Tooltip text shown on the help icon next to the "Freeze frame" switch. */
  protected readonly freezeHelp =
    'Pauses the animation mid-clip while the recording keeps going: it glides to a stop at the chosen second, holds for the chosen time, then picks up speed again.';
  /** Tooltip text shown on the help icon next to the "Hold at end" switch (Custom Path and Arrive). */
  protected readonly holdHelp =
    'The camera glides to a stop at the end of its move and the clip holds that final frame for the chosen seconds before it ends.';
  /** Tooltip text shown on the help icon next to the "Shooting Stars" switch. */
  protected readonly shootingStarsHelp =
    'Turn the occasional shooting-star streaks on or off. When off, the Shooting Star Speed slider is hidden.';
  /** Tooltip text shown on the help icon next to the master "Stars" switch. */
  protected readonly starsHelp =
    'Turn the whole starfield off to record just the background animation. Hides all star controls and removes both background and shooting stars when off.';

  /** Slider control metadata (label, min/max/step/precision, etc.). */
  readonly controlConfig = CONTROLS;
  /** Format descriptors keyed by FormatKey. */
  readonly formats = FORMATS;
  /** Format groups mapped to <dba-ui-select> optgroups. */
  readonly formatOptions: readonly SelectItem[] = FORMAT_GROUPS.map((group) => ({
    label: group.label,
    options: group.keys.map((key) => ({ label: FORMATS[key].label, value: key })),
  }));
  /** Travel-direction options for the <dba-ui-select>. */
  readonly directionOptions: readonly SelectItem[] = DIRECTION_OPTIONS;
  /** Options of the 2D | 3D mode switch. */
  readonly renderModeOptions: readonly SegmentedTabOption[] = RENDER_MODE_OPTIONS;
  /** 3D Style options. */
  readonly sceneStyleOptions: readonly SelectItem[] = SCENE3D_STYLE_OPTIONS;
  /** 3D Direction options. */
  readonly sceneDirectionOptions: readonly SelectItem[] = SCENE3D_DIRECTION_OPTIONS;

  // Custom Path slider bounds (exposed for template binding).
  /** Zoom slider lower bound (image just covers the frame). */
  readonly zoomMin = MIN_SCALE;
  /** Zoom slider upper bound. */
  readonly zoomMax = MAX_ZOOM;
  /** Zoom slider step. */
  readonly zoomStep = 0.05;
  /** Travel-speed slider bounds/step (world px per second). */
  readonly speedMin = PATH_SPEED_MIN;
  readonly speedMax = PATH_SPEED_MAX;
  readonly speedStep = PATH_SPEED_STEP;
  /** Duration slider bounds/step (seconds). */
  readonly durationMin = PATH_DURATION_MIN;
  readonly durationMax = PATH_DURATION_MAX;
  readonly durationStep = 0.5;
  /** Sideways-drift angle slider bounds/step (degrees). */
  readonly angleMin = STAR_ANGLE_MIN;
  readonly angleMax = STAR_ANGLE_MAX;
  readonly angleStep = STAR_ANGLE_STEP;

  /**
   * Camera/scene slider keys to render (Zoom Speed, Rotation). Hidden in Custom
   * Path mode, where the path section supplies its own zoom/speed controls.
   */
  readonly cameraControlNames = computed<ControlKey[]>(() => {
    const pathMode = this.simService.isPathMode();
    return CAMERA_CONTROL_KEYS.filter((key) => !(pathMode && PATH_HIDDEN_CONTROLS.has(key)));
  });

  /** 2D Stars-tab sliders in their Field, Look and Motion groups. */
  protected readonly starFieldGroups = STAR_FIELD_GROUPS;

  /**
   * Whether the Shooting Star Speed slider is shown — only while shooting stars
   * are enabled and not in Custom Path mode (where it is path-hidden).
   */
  readonly isShootingStarSpeedVisible = computed<boolean>(
    () => this.simService.shootingStarsEnabled() && !this.simService.isPathMode(),
  );

  /** 3D Motion sliders, in order. (Cloud Depth sits in the Arrive group.) */
  readonly sceneMotionControls = computed<Scene3dControlKey[]>(() => ['speed', 'rotation']);

  /**
   * 3D Stars "Field" sliders, in order. Star Depth only applies to Travel (Arrive sets the
   * depth of its star cloud itself). Size and Spikes sit in the "Look" group.
   */
  readonly sceneFieldControls = computed<Scene3dControlKey[]>(() =>
    this.scene3d.style() === 'travel'
      ? ['starAmount', 'starDepth', 'twinkle']
      : ['starAmount', 'twinkle'],
  );

  /** Header summary of the Freeze frame / Hold at end card while it is on. */
  readonly freezeSummary = computed<string>(() => {
    const hold = `${this.simService.freezeHoldSeconds()} s`;
    return this.simService.isPassMode() ? hold : `${this.simService.freezeAtSeconds()} s → ${hold}`;
  });

  /** Tooltip on the record button: where the clip length comes from in the current mode. */
  readonly recordTooltip = computed<string>(() => {
    if (this.simService.isPassMode()) {
      return 'Record the camera move as a video file. The move sets the length, plus any hold at the end';
    }
    return 'Record the animation as a video file. Set the clip length with Duration under Timing';
  });

  /** Label rendered inside the record button — varies with recording state. */
  readonly buttonText = computed<string>(() => {
    const state = this.simService.recordingState();
    const elapsed = this.simService.recordingDuration();
    const isPassClip = this.simService.isPassClip();
    if (state === 'recording') {
      // Pass clips (Custom Path, Arrive) end with the camera move, not at a
      // fixed length, so they count up. All other clips count down to zero.
      if (isPassClip) return `Recording... (${elapsed}s)`;
      const remaining = Math.max(0, this.simService.recordingTargetSeconds() - elapsed);
      return `Recording... ${remaining}s`;
    }
    if (state === 'processing') return 'Processing...';
    const preset = RECORDING_PRESETS[this.simService.recordingPreset()];
    if (this.simService.isPathClip()) return `Start Recording · Path · ${preset.label}`;
    if (isPassClip) return `Start Recording · Arrive · ${preset.label}`;
    return `Start Recording · ${this.simService.recordingTargetSeconds()}s · ${preset.label}`;
  });

  /** True when the record button is disabled (no image, mid-processing). */
  readonly isRecordDisabled = computed<boolean>(
    () =>
      this.simService.recordingState() === 'processing' ||
      !this.simService.isImageLoaded() ||
      // In 3D there is nothing to record until the stars have been lifted off the photo.
      (this.simService.is3dMode() && !this.scene3d.isReady()),
  );

  /** True while a recording session is running or finalising. */
  readonly isRecordingActive = computed<boolean>(
    () => this.simService.recordingState() !== 'idle',
  );

  /**
   * Quality-preset rows for the record split-button menu, with a live file
   * size estimate (full-length clip) for the currently selected format.
   */
  readonly presetMenuItems = computed<readonly SplitButtonMenuItem[]>(() => {
    const { width, height } = this.simService.canvasDimensions();
    const durationSeconds = this.simService.recordingTargetSeconds();
    return RECORDING_PRESET_ORDER.map((key) => {
      const preset = RECORDING_PRESETS[key];
      const bitsPerSecond = computeRecordingBitsPerSecond(width, height, preset);
      const sizeMb = estimateRecordingSizeMb(bitsPerSecond, durationSeconds);
      return {
        value: key,
        label: preset.label,
        description: preset.description,
        detail: `~${sizeMb} MB`,
      };
    });
  });

  /** Current recording state mirrored as a data-attribute-friendly signal. */
  readonly recordingState = computed(() => this.simService.recordingState());

  /** Live zoom of the framing the user is composing. */
  readonly liveZoom = computed<number>(() => this.simService.liveCamera().scale);

  /** Current travel speed (world px/sec), rounded for display. */
  readonly speedValue = computed<number>(() => Math.round(this.simService.pathSpeed()));

  /** Current A→B duration (seconds), derived from speed + distance, for display. */
  readonly durationValue = computed<number>(
    () => Math.round(this.simService.pathDurationSeconds() * 10) / 10,
  );

  /** Updates the selected format after a select change. */
  updateFormat(value: string | number | boolean): void {
    this.simService.currentFormat.set(value as FormatKey);
  }

  /** Switches between the 2D starfield and the 3D scene. */
  updateRenderMode(value: string): void {
    if (value === '2d' || value === '3d') {
      const mode: RenderMode = value;
      this.simService.setRenderMode(mode);
    }
  }

  /** Label of a 2D slider in the compact inline rows. */
  controlLabel(control: ControlKey): string {
    const meta = this.controlConfig[control];
    return meta.shortLabel ?? meta.label;
  }

  /** Label of a 3D slider in the compact inline rows. */
  sceneControlLabel(control: Scene3dControlKey): string {
    const meta = SCENE3D_CONTROLS[control];
    return meta.shortLabel ?? meta.label;
  }

  /** Slider metadata (label, description, range) for a 3D control key. */
  sceneControlMeta(control: Scene3dControlKey): ControlMetadata {
    return SCENE3D_CONTROLS[control];
  }

  /** Current value of a 3D slider control. */
  getSceneControlValue(control: Scene3dControlKey): number {
    return this.scene3d.controls[control]();
  }

  /** Forwards a 3D slider change to the 3D state service. */
  updateSceneControl(control: Scene3dControlKey, value: number): void {
    this.scene3d.updateControl(control, value);
  }

  /** Formatted value shown next to a 3D slider's label. */
  formatSceneControlValue(control: Scene3dControlKey): string {
    return formatSceneControlValue(control, this.scene3d.controls[control]());
  }

  /** Applies a 3D Style chosen from the select. */
  updateSceneStyle(value: string | number | boolean): void {
    if (value === 'travel' || value === 'arrive') {
      const style: Scene3dStyle = value;
      this.scene3d.style.set(style);
    }
  }

  /** Applies a 3D Direction chosen from the select. */
  updateSceneDirection(value: string | number | boolean): void {
    const option = SCENE3D_DIRECTION_OPTIONS.find((item) => 'value' in item && item.value === value);
    if (option !== undefined) {
      // Narrowing is safe: the value was just matched against the direction options.
      this.scene3d.direction.set(value as Scene3dDirection);
    }
  }

  /** Updates the camera travel direction after a select change. */
  updateDirection(value: string | number | boolean): void {
    this.simService.updateDirection(value as TravelDirection);
  }


  /** Forwards a slider change to the simulation service. */
  updateControlValue(control: ControlKey, value: number): void {
    this.simService.updateControl(control, value);
  }

  /** Reads the current value of a slider control. */
  getControlValue(control: ControlKey): number {
    return this.simService.getControlValue(control);
  }

  /** Slider metadata (label/description/min/max/step) for a control key. */
  controlMeta(control: ControlKey): ControlMetadata {
    return this.controlConfig[control];
  }

  /** Formatted value rendered alongside the slider label, respecting per-control precision. */
  formatControlValue(control: ControlKey): string {
    return formatControlValue(control, this.simService.getControlValue(control));
  }

  // ==================== Custom Path controls ====================

  /** Zooms the live framing (path mode). */
  updateZoom(value: number): void {
    this.simService.updateLiveCamera({ scale: value });
  }

  /** Sets the travel speed; the displayed duration recomputes from it. */
  updateSpeed(value: number): void {
    this.simService.pathSpeed.set(value);
  }

  /** Sets the duration; speed is derived (the linked side of the pair). */
  updateDuration(value: number): void {
    this.simService.setPathDuration(value);
  }

  /** Captures the current framing as Start (A). */
  setStart(): void {
    this.simService.setCameraStart();
  }

  /** Captures the current framing as End (B). */
  setEnd(): void {
    this.simService.setCameraEnd();
  }

  /** Fixes the path (locks A & B) and starts the continuous A↔B loop. */
  fixPath(): void {
    this.simService.finalizePath();
  }

  /** Unlocks the path so Start/End can be recaptured. */
  editPath(): void {
    this.simService.editPath();
  }

  /** Clears the path points (A & B) so the user can start over. */
  resetPoints(): void {
    this.simService.resetPath();
  }

  /** Toggles the optional sideways star drift. */
  setStarLateral(on: boolean): void {
    this.simService.setStarLateral(on);
  }

  /** Sets the sideways-drift angle (degrees). */
  updateStarDirection(value: number): void {
    this.simService.updateStarDirection(value);
  }

  /** Applies a clamped Duration seconds value and restarts the clip preview. */
  onDurationSecondsChange(raw: string): void {
    // An emptied box (backspace on the last digit) is still being typed into: wait for a number
    // rather than snapping back to the default.
    if (raw.trim() === '') return;
    this.simService.recordingDurationSeconds.set(
      clampSecondsInput(
        raw,
        MIN_RECORDING_DURATION_SECONDS,
        MAX_RECORDING_DURATION_SECONDS,
        DEFAULT_RECORDING_DURATION_SECONDS,
      ),
    );
    this.restartAnimation();
  }

  /** Toggles the Duration option and restarts the clip preview. */
  onDurationToggle(on: boolean): void {
    this.simService.durationEnabled.set(on);
    this.restartAnimation();
  }

  /** Applies a clamped freeze-at seconds value and restarts the clip preview. */
  onFreezeAtChange(raw: string): void {
    // An emptied box (backspace on the last digit) is still being typed into: wait for a number
    // rather than snapping back to the default.
    if (raw.trim() === '') return;
    this.simService.freezeAtSeconds.set(
      clampSecondsInput(
        raw,
        MIN_RECORDING_DURATION_SECONDS,
        MAX_RECORDING_DURATION_SECONDS,
        DEFAULT_FREEZE_AT_SECONDS,
      ),
    );
    this.restartAnimation();
  }

  /** Applies a clamped freeze-hold seconds value and restarts the clip preview. */
  onFreezeHoldChange(raw: string): void {
    // An emptied box (backspace on the last digit) is still being typed into: wait for a number
    // rather than snapping back to the default.
    if (raw.trim() === '') return;
    this.simService.freezeHoldSeconds.set(
      clampSecondsInput(
        raw,
        MIN_RECORDING_DURATION_SECONDS,
        MAX_RECORDING_DURATION_SECONDS,
        DEFAULT_FREEZE_HOLD_SECONDS,
      ),
    );
    this.restartAnimation();
  }

  /** Toggles the Freeze frame option and restarts the clip preview. */
  onFreezeToggle(on: boolean): void {
    this.simService.freezeFrameEnabled.set(on);
    this.restartAnimation();
  }

  /** Delegates to {@link SimulationService.toggleRecording}. */
  toggleRecording(): void {
    this.simService.toggleRecording();
  }

  /** Re-downloads the retained last recording (recovery for failed downloads). */
  saveLastRecording(): void {
    this.simService.saveLastRecording();
  }

  /** Opens the native share sheet for the retained last recording. */
  shareLastRecording(): void {
    void this.simService.shareLastRecording();
  }

  /** Applies a quality preset chosen from the record split-button menu. */
  selectPreset(value: string): void {
    if (value in RECORDING_PRESETS) {
      // Narrowing is safe: membership in RECORDING_PRESETS proves the key.
      this.simService.recordingPreset.set(value as RecordingPreset);
    }
  }

  /** Restarts the animation without entering a recording session. */
  restartAnimation(): void {
    this.simService.restartAnimationRequested.set(true);
  }

  /** Restores all sliders to their default values. */
  resetParams(): void {
    this.simService.resetControlsToDefaults();
    this.scene3d.resetToDefaults();
  }
}
