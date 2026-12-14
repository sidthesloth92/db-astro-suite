import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsService, BreakpointService, MOBILE_BREAKPOINT_PX } from '@db-astro-suite/ui';

import { Scene3dService } from '../../services/scene3d.service';
import { SimulationService } from '../../services/simulation.service';
import { ControlPanel } from './control-panel';

describe('ControlPanel', () => {
  let component: ControlPanel;
  let fixture: ComponentFixture<ControlPanel>;
  let simService: SimulationService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ControlPanel],
      providers: [{ provide: AnalyticsService, useValue: {} }],
    })
    .compileComponents();

    fixture = TestBed.createComponent(ControlPanel);
    component = fixture.componentInstance;
    simService = TestBed.inject(SimulationService);
    fixture.detectChanges();
  });

  /** The panel's root element. */
  function panel(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }
  /** Accessible names of the sliders currently shown. */
  function sliderNames(): string[] {
    return Array.from(panel().querySelectorAll('input[type="range"]')).map(
      (input) => input.getAttribute('aria-label') ?? '',
    );
  }
  /** The slider with this accessible name, if shown. */
  function slider(name: string): HTMLInputElement | null {
    return panel().querySelector<HTMLInputElement>(`input[type="range"][aria-label="${name}"]`);
  }
  /** The whole inline row of the named slider (label, track and value). */
  function sliderRow(name: string): HTMLElement | null {
    return slider(name)?.closest<HTMLElement>('dba-ui-slider-row') ?? null;
  }
  /** Value of the named slider as shown and spoken (for example "3 ↻" or "Off"). */
  function sliderValue(name: string): string | null {
    return slider(name)?.getAttribute('aria-valuetext') ?? null;
  }
  /** Accessible names of the on/off switches currently shown. */
  function switchNames(): string[] {
    return Array.from(panel().querySelectorAll('[role="switch"]')).map(
      (button) => button.getAttribute('aria-label') ?? '',
    );
  }
  /** Labels of the select and tab rows (Format, Mode, Direction, Style). */
  function fieldLabels(): string[] {
    return Array.from(panel().querySelectorAll('.row-label')).map((label) => label.textContent?.trim() ?? '');
  }
  /** Titles of the setting groups in the active tab (Camera, Motion, Timing...). */
  function groupTitles(): string[] {
    return Array.from(panel().querySelectorAll('dba-ui-control-group section')).map(
      (group) => group.getAttribute('aria-label') ?? '',
    );
  }
  /** Shows the given tab of the panel. */
  function openTab(section: 'scene' | 'stars'): void {
    component.onPanelSectionChange(section);
    fixture.detectChanges();
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should show the Shooting Star Speed slider only while shooting stars are enabled', () => {
    expect(component.isShootingStarSpeedVisible()).toBeTrue();

    simService.shootingStarsEnabled.set(false);

    expect(component.isShootingStarSpeedVisible()).toBeFalse();
  });

  it('should hide the Shooting Star Speed slider in Custom Path mode', () => {
    simService.updateDirection('path');

    expect(component.isShootingStarSpeedVisible()).toBeFalse();
  });

  describe('2D Rotation', () => {
    it('should start on the same gentle clockwise turn the app has always opened with', () => {
      expect(simService.getControlValue('rotationRate')).toBe(3);
      expect(sliderValue('Rotation')).toBe('3 \u21BB');
    });

    it('should mark the middle of the track, where the handle rests when rotation is off', () => {
      expect(sliderRow('Rotation')?.querySelector('.origin')).not.toBeNull();

      component.updateControlValue('rotationRate', 0);
      fixture.detectChanges();

      expect(sliderRow('Rotation')?.querySelector<HTMLElement>('.dot')?.style.left).toBe('50%');
      expect(sliderValue('Rotation')).toBe('Off');
    });

    it('should read an anticlockwise turn when the handle is left of the middle', () => {
      component.updateControlValue('rotationRate', -5);
      fixture.detectChanges();

      expect(simService.getControlValue('rotationRate')).toBe(-5);
      expect(sliderRow('Rotation')?.querySelector<HTMLElement>('.dot')?.style.left).toBe('40%');
      expect(sliderValue('Rotation')).toBe('5 \u21BA');
    });

    it('should leave the other 2D sliders filling from their left end', () => {
      expect(sliderRow('Zoom speed')).not.toBeNull();
      expect(sliderRow('Zoom speed')?.querySelector('.origin')).toBeNull();
    });
  });

  describe('3D mode', () => {
    let scene3d: Scene3dService;

    function host(): HTMLElement {
      return panel();
    }
    /** The Sharp Stars switch on the 3D Stars tab. */
    function sharpSwitch(): HTMLButtonElement {
      // Justification for the non-null assertion: the switch is always rendered on the 3D Stars
      // tab, and every spec that calls this has opened it first.
      return host().querySelector<HTMLButtonElement>('[role="switch"][aria-label="Sharp stars"]')!;
    }
    function enter3d(): void {
      component.updateRenderMode('3d');
      fixture.detectChanges();
    }

    beforeEach(() => {
      scene3d = TestBed.inject(Scene3dService);
    });

    it('should offer a 2D and 3D switch and start in 2D', () => {
      const tabs = Array.from(host().querySelectorAll('[role="tab"]')).map((tab) => tab.textContent?.trim());
      expect(tabs).toContain('2D');
      expect(tabs).toContain('3D');
      expect(simService.renderMode()).toBe('2d');
      expect(sliderNames()).toContain('Zoom speed');
    });

    it('should replace the 2D controls with the 3D ones when 3D is chosen', () => {
      enter3d();
      expect(simService.renderMode()).toBe('3d');
      expect(sliderNames()).not.toContain('Zoom speed');
      expect(fieldLabels()).toContain('Style');

      openTab('stars');
      // The 2D master Stars switch is gone; the 3D star sliders use the 3D ranges.
      expect(switchNames()).not.toContain('Show stars');
      expect(slider('Count')?.max).toBe('300');
      expect(sliderNames()).toContain('Twinkle');
    });

    it('should split the 3D controls across the Scene and Stars tabs, like 2D', () => {
      enter3d();
      expect(groupTitles()).toEqual(['Camera', 'Motion', 'Timing']);
      expect(sliderNames()).toContain('Speed');
      expect(sliderNames()).not.toContain('Count');

      openTab('stars');
      expect(groupTitles()).toEqual(['Field', 'Look']);
      expect(sliderNames()).toContain('Count');
      expect(sliderNames()).not.toContain('Speed');
    });

    describe('smoothness notice', () => {
      function notice(): HTMLElement | null {
        return host().querySelector<HTMLElement>('.notice-icon');
      }
      function useLayout(width: number): void {
        TestBed.inject(BreakpointService).updateFromWidth(width);
        fixture.detectChanges();
      }

      it('should advise recording on a desktop when 3D is chosen on a phone', () => {
        useLayout(MOBILE_BREAKPOINT_PX - 1);
        enter3d();

        expect(notice()?.getAttribute('aria-label')).toContain('record on a desktop computer');
      });

      it('should not show the notice in 2D on a phone', () => {
        useLayout(MOBILE_BREAKPOINT_PX - 1);

        expect(notice()).toBeNull();
      });

      it('should not show the notice in 3D on a desktop', () => {
        useLayout(MOBILE_BREAKPOINT_PX);
        enter3d();

        expect(notice()).toBeNull();
      });
    });

    it('should keep Format, Reset and Record available in 3D', () => {
      enter3d();
      expect(fieldLabels()).toContain('Format');
      expect(host().textContent).toContain('Reset Animation');
      expect(host().querySelector('.record-row')).not.toBeNull();
    });

    it('should ignore an unknown mode', () => {
      component.updateRenderMode('4d');
      expect(simService.renderMode()).toBe('2d');
    });

    it('should show Direction and Star Depth for Travel, but no cloud or arrival controls', () => {
      enter3d();
      expect(fieldLabels()).toContain('Direction');
      expect(sliderNames()).not.toContain('Cloud depth');
      expect(switchNames()).not.toContain('Zoom in');

      openTab('stars');
      expect(sliderNames()).toContain('Depth');
    });

    it('should show Cloud Depth and the two arrival switches for Arrive, and hide Direction and Star Depth', () => {
      enter3d();
      component.updateSceneStyle('arrive');
      fixture.detectChanges();

      expect(sliderNames()).toContain('Cloud depth');
      expect(fieldLabels()).not.toContain('Direction');
      expect(switchNames()).toContain('Zoom in');
      expect(switchNames()).toContain('Stars return at end');

      openTab('stars');
      expect(sliderNames()).not.toContain('Depth');
    });

    it('should offer sharp stars as one switch that is on to begin with, with Spikes', () => {
      enter3d();
      openTab('stars');
      expect(sharpSwitch().getAttribute('aria-checked')).toBe('true');
      expect(scene3d.settings().starStyle).toBe('sharp');
      expect(sliderNames()).toContain('Spikes');
    });

    it("should keep the photo's own stars and hide Spikes when Sharp Stars is switched off", () => {
      enter3d();
      openTab('stars');

      sharpSwitch().click();
      fixture.detectChanges();
      expect(scene3d.settings().starStyle).toBe('original');
      expect(sliderNames()).not.toContain('Spikes');

      sharpSwitch().click();
      fixture.detectChanges();
      expect(scene3d.settings().starStyle).toBe('sharp');
      expect(sliderNames()).toContain('Spikes');
    });

    it('should explain how to aim when the Custom direction is chosen', () => {
      enter3d();
      component.updateSceneDirection('custom');
      fixture.detectChanges();
      expect(scene3d.direction()).toBe('custom');
      expect(host().querySelector('.path-hint')?.textContent).toContain('Drag the marker');
    });

    it('should ignore style and direction values it does not know', () => {
      component.updateSceneStyle('orbit');
      component.updateSceneDirection('sideways');
      expect(scene3d.style()).toBe('travel');
      expect(scene3d.direction()).toBe('left');
    });

    it('should offer Rotation with the camera controls in both 3D styles, off to begin with', () => {
      enter3d();
      expect(sliderNames()).toContain('Rotation');
      expect(component.formatSceneControlValue('rotation')).toBe('Off');

      component.updateSceneStyle('arrive');
      fixture.detectChanges();
      expect(sliderNames()).toContain('Rotation');

      openTab('stars');
      expect(sliderNames()).not.toContain('Rotation');
    });

    it('should rest the Rotation handle in the middle of its track and read which way it turns', () => {
      enter3d();
      expect(sliderRow('Rotation')?.querySelector<HTMLElement>('.dot')?.style.left).toBe('50%');
      expect(sliderRow('Rotation')?.querySelector('.origin')).not.toBeNull();
      expect(sliderValue('Rotation')).toBe('Off');

      component.updateSceneControl('rotation', -5);
      fixture.detectChanges();
      expect(scene3d.controls.rotation()).toBe(-5);
      expect(sliderRow('Rotation')?.querySelector<HTMLElement>('.dot')?.style.left).toBe('25%');
      expect(sliderValue('Rotation')).toBe('5\u00B0/s \u21BA');
    });

    it('should show each 3D slider value and pass changes on', () => {
      enter3d();
      component.updateSceneControl('speed', 7.5);
      fixture.detectChanges();
      expect(scene3d.controls.speed()).toBe(7.5);
      expect(component.formatSceneControlValue('speed')).toBe('7.5');
      expect(component.formatSceneControlValue('starAmount')).toBe('100');
    });

    it('should keep the record button disabled in 3D until the scene is ready', () => {
      simService.isImageLoaded.set(true);
      expect(component.isRecordDisabled()).toBeFalse();

      enter3d();
      expect(component.isRecordDisabled()).toBeTrue();

      scene3d.status.set('ready');
      expect(component.isRecordDisabled()).toBeFalse();
    });

    it('should not let the mode change while a recording is running', () => {
      simService.recordingState.set('recording');
      fixture.detectChanges();
      const tabs = Array.from(host().querySelectorAll<HTMLButtonElement>('[role="tab"]')).filter(
        (tab) => tab.textContent?.trim() === '2D' || tab.textContent?.trim() === '3D',
      );
      expect(tabs.length).toBe(2);
      expect(tabs.every((tab) => tab.disabled)).toBeTrue();
    });

    it('should restore the 3D settings too on Reset Params', () => {
      component.updateSceneStyle('arrive');
      scene3d.setSharpStars(false);
      component.updateSceneControl('twinkle', 8);

      component.resetParams();

      expect(scene3d.style()).toBe('travel');
      expect(scene3d.starStyle()).toBe('sharp');
      expect(scene3d.controls.twinkle()).toBe(0);
    });
  });

  it('should collapse every star control when the starfield is removed', () => {
    openTab('stars');
    // Stars on: the star sliders and the Shooting Stars switch are offered.
    expect(sliderNames().length).toBeGreaterThan(0);
    expect(switchNames()).toContain('Shooting stars');

    simService.starsEnabled.set(false);
    fixture.detectChanges();

    // Stars off: only the master switch stays, so the user can bring the stars back.
    expect(switchNames()).toContain('Show stars');
    expect(sliderNames().length).toBe(0);
    expect(switchNames()).not.toContain('Shooting stars');
  });

  describe('panel tabs (Scene / Stars)', () => {
    it('should default to the Scene tab with scene controls and no star sliders', () => {
      expect(simService.activePanelSection()).toBe('scene');
      expect(groupTitles()).toContain('Timing');
      expect(switchNames()).toContain('Loop');
      expect(sliderNames()).not.toContain('Count');
    });

    it('should swap to star controls when the Stars tab is selected', () => {
      openTab('stars');

      expect(switchNames()).toContain('Show stars');
      expect(sliderNames()).toContain('Count');
      expect(switchNames()).not.toContain('Loop');
    });

    it('should keep the reset buttons and record button visible on both tabs', () => {
      const host = panel();
      expect(host.querySelector('.panel-actions')).not.toBeNull();
      expect(host.querySelector('.record-split')).not.toBeNull();

      simService.activePanelSection.set('stars');
      fixture.detectChanges();

      expect(host.querySelector('.panel-actions')).not.toBeNull();
      expect(host.querySelector('.record-split')).not.toBeNull();
    });

    it('should render the record button as the last control of the panel', () => {
      const recordRow = panel().querySelector('.record-row');

      expect(recordRow?.lastElementChild?.classList.contains('record-split')).toBeTrue();
      // The record row ends the pinned footer, the panel's last visible block.
      expect(recordRow?.nextElementSibling).toBeNull();
    });
  });

  describe('record split-button', () => {
    it('should show the default quality preset in the record button label', () => {
      expect(component.buttonText()).toBe('Start Recording · 30s · Social Media');
    });

    it('should update the preset and label when a menu item is selected', () => {
      component.selectPreset('compact');

      expect(simService.recordingPreset()).toBe('compact');
      expect(component.buttonText()).toBe('Start Recording · 30s · Smaller File');
    });

    it('should ignore unknown preset values', () => {
      component.selectPreset('not-a-preset');

      expect(simService.recordingPreset()).toBe('social');
    });

    it('should list every preset with a live size estimate for the selected format', () => {
      expect(component.presetMenuItems().map((item) => item.detail)).toEqual([
        '~47 MB',
        '~70 MB',
        '~16 MB',
      ]);

      simService.currentFormat.set('youtube-4k');

      expect(component.presetMenuItems().map((item) => item.detail)).toEqual([
        '~187 MB',
        '~280 MB',
        '~65 MB',
      ]);
    });

    it('should disable the preset menu while recording', () => {
      simService.isImageLoaded.set(true);
      fixture.detectChanges();
      const chevron = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '.record-split .segment.chevron',
      );
      expect(chevron?.disabled).toBeFalse();

      simService.recordingState.set('recording');
      fixture.detectChanges();

      expect(chevron?.disabled).toBeTrue();
    });
  });

  describe('clip-end controls (loop / duration / freeze)', () => {
    it('should count down the remaining seconds while recording', () => {
      simService.durationEnabled.set(true);
      simService.recordingDurationSeconds.set(10);
      simService.recordingState.set('recording');
      simService.recordingDuration.set(3);

      expect(component.buttonText()).toBe('Recording... 7s');
    });

    it('should reflect a custom duration in the idle label and the size estimates', () => {
      simService.durationEnabled.set(true);
      simService.recordingDurationSeconds.set(60);

      expect(component.buttonText()).toBe('Start Recording · 60s · Social Media');
      // Double the default 30s clip → double the ~47 MB social estimate.
      expect(component.presetMenuItems()[0].detail).toBe('~93 MB');
    });

    it('should count elapsed seconds (not a countdown) for a finalized path clip', () => {
      simService.updateDirection('path');
      simService.setCameraStart();
      simService.setCameraEnd();
      simService.finalizePath();
      simService.recordingState.set('recording');
      simService.recordingDuration.set(7);

      expect(component.buttonText()).toBe('Recording... (7s)');
    });

    it('should restart the clip preview when a duration or freeze setting changes', () => {
      component.onDurationSecondsChange('12');
      expect(simService.restartAnimationRequested()).toBeTrue();

      simService.restartAnimationRequested.set(false);
      component.onFreezeToggle(true);
      expect(simService.restartAnimationRequested()).toBeTrue();
    });

    it('should clamp typed duration values into the allowed range', () => {
      component.onDurationSecondsChange('9999');
      expect(simService.recordingDurationSeconds()).toBe(300);

      component.onDurationSecondsChange('0');
      expect(simService.recordingDurationSeconds()).toBe(1);

      component.onDurationSecondsChange('nonsense');
      expect(simService.recordingDurationSeconds()).toBe(30);
    });

    it('should render the loop, duration and freeze rows with the seconds inputs', () => {
      simService.durationEnabled.set(true);
      simService.freezeFrameEnabled.set(true);
      fixture.detectChanges();

      expect(switchNames()).toContain('Loop');
      expect(switchNames()).toContain('Duration');
      expect(switchNames()).toContain('Freeze frame');
      // Clip length + freeze starts-at + freeze holds-for inputs.
      expect(panel().querySelectorAll('.panel-scroll input[type="number"]').length).toBe(3);
    });

    it('should hide the duration row and freeze-at input in Custom Path mode', () => {
      simService.updateDirection('path');
      simService.freezeFrameEnabled.set(true);
      fixture.detectChanges();

      expect(switchNames()).not.toContain('Duration');
      // Freeze becomes a hold at the end of the pass, with only its seconds input.
      expect(switchNames()).toContain('Hold at end');
      expect(panel().querySelectorAll('.panel-scroll input[type="number"]').length).toBe(1);
    });

    it('should show the long-clip quality warning only past sixty seconds', () => {
      const host = fixture.nativeElement as HTMLElement;
      simService.durationEnabled.set(true);
      simService.recordingDurationSeconds.set(45);
      fixture.detectChanges();
      expect(host.querySelector('.record-warning')).toBeNull();

      simService.recordingDurationSeconds.set(90);
      fixture.detectChanges();
      expect(host.querySelector('.record-warning')).not.toBeNull();
    });
  });

  describe('pinned footer', () => {
    /** The footer that stays visible below the scrolling controls. */
    function footer(): HTMLElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.panel-footer');
    }

    it('should keep the reset buttons, the From beginning switch and the record button outside the scrolling controls', () => {
      const scroll = (fixture.nativeElement as HTMLElement).querySelector('.panel-scroll');
      const labels = Array.from(footer()?.querySelectorAll('button') ?? []).map((b) =>
        b.textContent?.trim(),
      );

      expect(labels).toContain('Reset Animation');
      expect(labels).toContain('Reset Params');
      expect(
        footer()?.querySelector('[role="switch"][aria-label="From beginning"]'),
      ).not.toBeNull();
      expect(footer()?.querySelector('.record-split')).not.toBeNull();
      expect(scroll?.querySelector('.record-split, [aria-label="From beginning"]')).toBeNull();
    });

    it('should place From beginning above the record button, which comes last', () => {
      simService.recordingError.set('Recording produced no video, please try again.');
      simService.lastRecording.set({
        blob: new Blob([new Uint8Array(8)]),
        filename: 'starfield_starwizz_9_16_1080_1920.mp4',
        mimeType: 'video/mp4',
        sizeMb: 47,
      });
      fixture.detectChanges();

      const order = Array.from(
        footer()?.querySelectorAll(
          '.panel-actions, .record-last, .record-aux, .record-error, .record-split',
        ) ?? [],
      ).map((el) =>
        ['panel-actions', 'record-last', 'record-aux', 'record-error', 'record-split'].find((name) =>
          el.classList.contains(name),
        ),
      );

      expect(order).toEqual([
        'panel-actions',
        'record-last',
        'record-aux',
        'record-error',
        'record-split',
      ]);
    });
  });

  describe('recording error and last-video row', () => {
    it('should show the recording error only when one is set', () => {
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.record-error')).toBeNull();

      simService.recordingError.set('Recording produced no video — please try again.');
      fixture.detectChanges();

      expect(host.querySelector('.record-error')?.textContent).toContain(
        'Recording produced no video',
      );
    });

    it('should show the last-video row with size and a Save action when a recording is retained', () => {
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.record-last')).toBeNull();

      simService.lastRecording.set({
        blob: new Blob([new Uint8Array(8)]),
        filename: 'starfield_starwizz_9_16_1080_1920.mp4',
        mimeType: 'video/mp4',
        sizeMb: 47,
      });
      fixture.detectChanges();

      expect(host.querySelector('.record-last-label')?.textContent).toContain('~47 MB');
      const save = spyOn(simService, 'saveLastRecording');
      host.querySelector<HTMLButtonElement>('.record-last button')?.click();
      expect(save).toHaveBeenCalled();
    });
  });
});
