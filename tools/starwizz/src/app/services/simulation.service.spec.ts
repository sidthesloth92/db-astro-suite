import { discardPeriodicTasks, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { AnalyticsService, SharePromptService } from '@db-astro-suite/ui';
import {
  RECORDING_ERROR_SHARE,
  RECORDING_REQUEST_DATA_NUDGE_MS,
  RECORDING_WATCHDOG_MS,
} from '../constants/recording.constant';

import { FIXTURE_TIMESCALE, fragmentedMp4, readPlainMp4 } from '../../testing/mp4-fixture.util';
import { FakeImages } from '../../testing/fake-image.util';
import { ShootingStar } from '../models/shooting-star.model';
import { Scene3dService } from './scene3d.service';
import { planArrive } from '../utils/camera-path.util';
import { Star } from '../models/star.model';
import { SimulationService } from './simulation.service';

const WIDTH = 1000;
const HEIGHT = 2000;

describe('SimulationService', () => {
  let service: SimulationService;
  let trackVideoGeneration: jasmine.Spy;

  beforeEach(() => {
    trackVideoGeneration = jasmine.createSpy('trackVideoGeneration');
    TestBed.configureTestingModule({
      providers: [{ provide: AnalyticsService, useValue: { trackVideoGeneration } }],
    });
    service = TestBed.inject(SimulationService);
  });

  function seedStars(count: number): Star[] {
    const stars = Array.from({ length: count }, () => new Star(WIDTH, HEIGHT, service));
    service.stars.set(stars);
    return stars;
  }

  /** Puts one shooting star in flight, spawned under the current star motion. */
  function seedActiveStreak(): ShootingStar {
    const streak = new ShootingStar(WIDTH, HEIGHT, service);
    streak.spawn();
    service.shootingStars.set([streak]);
    return streak;
  }

  describe('render mode', () => {
    it('should start in 2D', () => {
      expect(service.renderMode()).toBe('2d');
      expect(service.is3dMode()).toBeFalse();
    });

    it('should report 3D once the mode is switched', () => {
      service.renderMode.set('3d');
      expect(service.is3dMode()).toBeTrue();
    });
  });

  describe('loadDefaultScene', () => {
    it('should not replace a photo that is already loaded when the preview is rebuilt', () => {
      const uploaded = new Image();
      service.galaxyImage.set(uploaded);
      service.isImageLoaded.set(true);
      service.isDefaultImage.set(false);

      service.loadDefaultScene();

      expect(service.galaxyImage()).toBe(uploaded);
      expect(service.isDefaultImage()).toBeFalse();
      expect(service.isLoadingDefaultImage()).toBeFalse();
    });

    it('should start loading the default scene when there is no photo yet', () => {
      spyOn(window, 'Image').and.callFake(new FakeImages().imageConstructor());
      service.loadDefaultScene();
      expect(service.isLoadingDefaultImage()).toBeTrue();
    });
  });

  describe('default photo for each mode', () => {
    let images: FakeImages;

    beforeEach(() => {
      images = new FakeImages();
      spyOn(window, 'Image').and.callFake(images.imageConstructor());
      // The star field is ready, so only the photo decides when the preview is 'Ready'.
      service.markStarsReady();
    });

    it('should open 2D on the Horsehead', () => {
      service.loadDefaultScene();
      const horsehead = images.withSource('default-2d-horsehead.jpg');

      images.load(horsehead);

      expect(service.galaxyImage()).toBe(horsehead);
      expect(service.isDefaultImage()).toBeTrue();
      expect(service.isLoadingDefaultImage()).toBeFalse();
      expect(service.loadingProgress()).toBe('Ready');
    });

    it('should fetch the 3D photo in the background once 2D is showing', () => {
      service.loadDefaultScene();
      expect(() => images.withSource('default-3d-pleiades.jpg')).toThrow();

      images.load(images.withSource('default-2d-horsehead.jpg'));

      expect(images.withSource('default-3d-pleiades.jpg')).toBeTruthy();
    });

    it('should show the Pleiades at once when switching to 3D after it has arrived', () => {
      service.loadDefaultScene();
      images.load(images.withSource('default-2d-horsehead.jpg'));
      const pleiades = images.withSource('default-3d-pleiades.jpg');
      images.load(pleiades);

      service.setRenderMode('3d');

      expect(service.galaxyImage()).toBe(pleiades);
      expect(service.isDefaultImage()).toBeTrue();
      expect(service.loadingProgress()).toBe('Ready');
    });

    it('should wait for the Pleiades without showing the Horsehead in 3D', () => {
      service.loadDefaultScene();
      images.load(images.withSource('default-2d-horsehead.jpg'));

      service.setRenderMode('3d');

      expect(service.galaxyImage()).toBeNull();
      expect(service.isLoadingDefaultImage()).toBeTrue();
      expect(service.loadingProgress()).toBe('Loading Default Scene...');

      const pleiades = images.withSource('default-3d-pleiades.jpg');
      images.load(pleiades);

      expect(service.galaxyImage()).toBe(pleiades);
      expect(service.loadingProgress()).toBe('Ready');
    });

    it('should reuse each photo when switching back and forth', () => {
      service.loadDefaultScene();
      const horsehead = images.withSource('default-2d-horsehead.jpg');
      images.load(horsehead);
      images.load(images.withSource('default-3d-pleiades.jpg'));

      service.setRenderMode('3d');
      service.setRenderMode('2d');

      expect(service.galaxyImage()).toBe(horsehead);
      expect(images.created.length).toBe(2);
    });

    it('should ignore the 2D photo arriving after the user already switched to 3D', () => {
      service.loadDefaultScene();
      service.setRenderMode('3d');
      const pleiades = images.withSource('default-3d-pleiades.jpg');

      images.load(images.withSource('default-2d-horsehead.jpg'));
      expect(service.galaxyImage()).toBeNull();

      images.load(pleiades);
      expect(service.galaxyImage()).toBe(pleiades);
    });

    it('should keep a photo the user uploaded when switching modes', () => {
      const uploaded = document.createElement('img');
      service.galaxyImage.set(uploaded);
      service.isImageLoaded.set(true);
      service.isDefaultImage.set(false);

      service.setRenderMode('3d');

      expect(service.galaxyImage()).toBe(uploaded);
      expect(images.created.length).toBe(0);
    });

    it('should keep the upload prompt after Clear when switching modes', () => {
      service.loadDefaultScene();
      images.load(images.withSource('default-2d-horsehead.jpg'));
      service.clearImage();

      service.setRenderMode('3d');

      expect(service.galaxyImage()).toBeNull();
      expect(service.isImageLoaded()).toBeFalse();
      expect(service.isLoadingDefaultImage()).toBeFalse();
    });

    it('should let the user upload when a default photo fails, and try it again later', () => {
      spyOn(console, 'error');
      service.loadDefaultScene();
      images.fail(images.withSource('default-2d-horsehead.jpg'));

      expect(service.isLoadingDefaultImage()).toBeFalse();
      expect(service.loadingProgress()).toBe('Ready');
      expect(service.isImageLoaded()).toBeFalse();

      // The preview is rebuilt (for example on crossing the mobile breakpoint).
      service.loadDefaultScene();
      const requests = images.created.filter((image) =>
        images.sourceOf(image).endsWith('default-2d-horsehead.jpg'),
      );
      expect(requests.length).toBe(2);
    });
  });

  describe('adjustStarCount', () => {
    it('should grow the field to the target count, replacing the array immutably', () => {
      const initial = seedStars(500);
      service.controls.starCount.set(800);

      service.adjustStarCount(WIDTH, HEIGHT);

      expect(service.stars().length).toBe(800);
      expect(service.stars()).not.toBe(initial);
    });

    it('should shrink the field to the target count', () => {
      seedStars(1200);
      service.controls.starCount.set(600);

      service.adjustStarCount(WIDTH, HEIGHT);

      expect(service.stars().length).toBe(600);
    });

    it('should no-op while the field is empty so it never clobbers a pending generation', () => {
      service.controls.starCount.set(1500);

      service.adjustStarCount(WIDTH, HEIGHT);

      expect(service.stars().length).toBe(0);
    });
  });

  describe('resetControlsToDefaults', () => {
    it('should restore the travel direction and star defaults to forward', () => {
      service.updateDirection('right');

      service.resetControlsToDefaults();

      expect(service.travelDirection()).toBe('forward');
      expect(service.starDepth()).toBe('out');
      expect(service.starLateralOn()).toBe(false);
    });

    it('should clear a custom path on reset', () => {
      service.updateDirection('path');
      service.setCameraStart();
      service.setCameraEnd();
      service.finalizePath();

      service.resetControlsToDefaults();

      expect(service.cameraStart()).toBeNull();
      expect(service.cameraEnd()).toBeNull();
      expect(service.pathFinalized()).toBe(false);
    });

    it('should re-enable shooting stars on reset', () => {
      service.shootingStarsEnabled.set(false);

      service.resetControlsToDefaults();

      expect(service.shootingStarsEnabled()).toBe(true);
    });

    it('should re-enable the starfield on reset', () => {
      service.starsEnabled.set(false);

      service.resetControlsToDefaults();

      expect(service.starsEnabled()).toBe(true);
    });
  });

  describe('starsEnabled', () => {
    it('should default to true so the starfield renders on first load', () => {
      expect(service.starsEnabled()).toBe(true);
    });
  });

  describe('loading state coordination', () => {
    it('should hold the loading message when the stars finish before the default image settles', () => {
      // Default scene image still fetching over the network.
      service.isLoadingDefaultImage.set(true);

      service.markStarsReady();

      // Must NOT be 'Ready' — otherwise the overlay clears into a blank, control-less
      // preview while the image is still loading (the bug this fix addresses).
      expect(service.loadingProgress()).toBe('Loading Default Scene...');
    });

    it('should reach Ready once the image settles after the stars are already ready', () => {
      service.isLoadingDefaultImage.set(true);
      service.markStarsReady();

      // Image finishes loading: its handler clears the flag and re-settles the state.
      service.isLoadingDefaultImage.set(false);
      service.markStarsReady();

      expect(service.loadingProgress()).toBe('Ready');
    });

    it('should reach Ready when the image already settled before the stars finish', () => {
      // Image loaded first (or errored): no longer in flight.
      service.isLoadingDefaultImage.set(false);

      service.markStarsReady();

      expect(service.loadingProgress()).toBe('Ready');
    });
  });

  describe('clearImage', () => {
    it('should return the whole simulation to its fresh-page state', () => {
      // Drive the simulation well away from defaults first.
      service.isImageLoaded.set(true);
      service.isDefaultImage.set(true);
      service.userImage.set('data:image/png;base64,abc');
      service.currentFormat.set('youtube-4k');
      service.controls.starCount.set(500);
      service.shootingStarsEnabled.set(false);
      service.updateDirection('path');
      service.setCameraStart();
      service.setCameraEnd();
      service.finalizePath();

      service.clearImage();

      // Image flags cleared.
      expect(service.isImageLoaded()).toBe(false);
      expect(service.isDefaultImage()).toBe(false);
      expect(service.userImage()).toBeNull();
      expect(service.galaxyImage()).toBeNull();
      // Output format back to the default.
      expect(service.currentFormat()).toBe('reels');
      // Controls + shooting-star toggle back to defaults.
      expect(service.controls.starCount()).toBe(1700);
      expect(service.shootingStarsEnabled()).toBe(true);
      // Forward star motion restored so the next upload animates immediately.
      expect(service.travelDirection()).toBe('forward');
      expect(service.starDepth()).toBe('out');
      expect(service.starLateralOn()).toBe(false);
      expect(service.hasStarMotion()).toBe(true);
      // Custom path cleared.
      expect(service.cameraStart()).toBeNull();
      expect(service.cameraEnd()).toBeNull();
      expect(service.pathFinalized()).toBe(false);
    });
  });

  describe('Custom Path (A→B)', () => {
    it('should report path mode only for the path direction', () => {
      service.updateDirection('forward');
      expect(service.isPathMode()).toBe(false);

      service.updateDirection('path');
      expect(service.isPathMode()).toBe(true);
    });

    it('should clear in-flight shooting stars when the path is finalized', () => {
      // A streak captured under the previous direction, still in flight.
      const streak = new ShootingStar(WIDTH, HEIGHT, service);
      streak.spawn();
      service.shootingStars.set([streak]);
      expect(streak.isActive).toBe(true);

      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 200, panY: 0, scale: 2 });
      service.setCameraEnd();
      service.finalizePath();

      // Cleared so it respawns with the freshly-derived path motion.
      expect(streak.isActive).toBe(false);
    });

    it('should capture the live framing into Start and End', () => {
      service.updateLiveCamera({ panX: 100, panY: -40, scale: 2 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: -60, panY: 20, scale: 1.2 });
      service.setCameraEnd();

      expect(service.cameraStart()).toEqual({ panX: 100, panY: -40, scale: 2 });
      expect(service.cameraEnd()).toEqual({ panX: -60, panY: 20, scale: 1.2 });
    });

    it('should allow play only once both Start and End are set', () => {
      expect(service.canPlayPath()).toBe(false);
      service.setCameraStart();
      expect(service.canPlayPath()).toBe(false);
      service.setCameraEnd();
      expect(service.canPlayPath()).toBe(true);
    });

    it('should clamp the live zoom within bounds', () => {
      service.updateLiveCamera({ scale: 99 });
      expect(service.liveCamera().scale).toBe(5); // MAX_ZOOM
      service.updateLiveCamera({ scale: 0.1 });
      expect(service.liveCamera().scale).toBe(1); // MIN_SCALE
    });

    it('should keep Speed and Duration consistent (the linked pair)', () => {
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 300, panY: 400, scale: 1 });
      service.setCameraEnd();
      // pan distance = hypot(300,400) = 500
      service.setPathDuration(5);
      expect(service.pathSpeed()).toBeCloseTo(100, 5); // 500 / 5
      expect(service.pathDurationSeconds()).toBeCloseTo(5, 5);
    });

    it('should ignore live-camera edits while a glide is playing', () => {
      service.setCameraStart();
      service.setCameraEnd();
      service.playPath();
      const frozen = service.liveCamera();

      service.updateLiveCamera({ panX: 999 });

      expect(service.liveCamera()).toEqual(frozen);
    });

    it('should stop playback and apply preset star defaults when leaving path mode', () => {
      service.updateDirection('path');
      service.setCameraStart();
      service.setCameraEnd();
      service.playPath();
      expect(service.pathPlaying()).toBe(true);

      service.updateDirection('forward');

      expect(service.pathPlaying()).toBe(false);
      expect(service.starDepth()).toBe('out');
      expect(service.starLateralOn()).toBe(false);
    });

    it('should clear all path state on resetPath', () => {
      service.setCameraStart();
      service.setCameraEnd();
      service.updateLiveCamera({ panX: 50 });

      service.resetPath();

      expect(service.cameraStart()).toBeNull();
      expect(service.cameraEnd()).toBeNull();
      expect(service.pathFinalized()).toBe(false);
      expect(service.liveCamera()).toEqual({ panX: 0, panY: 0, scale: 1 });
    });

    it('should fix the path, lock it, and play once', () => {
      service.setCameraStart();
      service.setCameraEnd();

      service.finalizePath();

      expect(service.pathFinalized()).toBe(true);
      expect(service.pathPlaying()).toBe(true);
    });

    it('should not fix the path until both points are set', () => {
      service.setCameraStart();

      service.finalizePath();

      expect(service.pathFinalized()).toBe(false);
      expect(service.pathPlaying()).toBe(false);
    });

    it('should unlock and stop the loop on editPath', () => {
      service.setCameraStart();
      service.setCameraEnd();
      service.finalizePath();

      service.editPath();

      expect(service.pathFinalized()).toBe(false);
      expect(service.pathPlaying()).toBe(false);
    });
  });

  describe('getStarMotionSpeed', () => {
    function finalizePanPath(): void {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 300, panY: 0, scale: 1 });
      service.setCameraEnd();
      service.pathSpeed.set(150);
      service.finalizePath();
    }

    it('uses the absolute Star Speed value outside a fixed Custom Path', () => {
      service.updateDirection('forward');

      expect(service.getStarMotionSpeed()).toBeCloseTo(service.getInternalValue('starSpeed'), 5);
    });

    it('tracks the camera path pace once a Custom Path is finalized', () => {
      finalizePanPath();

      // pathSpeed / ASSUMED_FPS * PATH_STAR_SPEED_FACTOR * (slider / default)
      // = 150 / 60 * 0.6 * (4 / 4) = 1.5
      expect(service.getStarMotionSpeed()).toBeCloseTo(1.5, 5);
    });

    it('treats the Star Speed slider as a relative multiplier in a Custom Path', () => {
      finalizePanPath();
      service.updateControl('starSpeed', 8); // 2× the default slider

      expect(service.getStarMotionSpeed()).toBeCloseTo(3.0, 5);
    });

    it('scales with the chosen path speed so faster glides drive faster stars', () => {
      finalizePanPath();
      service.pathSpeed.set(300); // double the glide speed

      expect(service.getStarMotionSpeed()).toBeCloseTo(3.0, 5);
    });
  });

  describe('Star Direction (derived from A→B)', () => {
    it('sets outward depth, no lateral, for the Forward preset', () => {
      service.updateDirection('forward');

      expect(service.starDepth()).toBe('out');
      expect(service.starLateralOn()).toBe(false);
    });

    it('sets pure lateral drift at 0° for the Right preset', () => {
      service.updateDirection('right');

      expect(service.starDepth()).toBe('none');
      expect(service.starLateralOn()).toBe(true);
      expect(service.starDirectionDeg()).toBe(0);
    });

    it('derives outward depth AND lateral drift from a zoom-in pan path', () => {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 100, panY: 0, scale: 2 });
      service.setCameraEnd();

      service.finalizePath();

      expect(service.starDepth()).toBe('out'); // zoom-in
      expect(service.starLateralOn()).toBe(true); // combined with the pan
      expect(service.starDirectionDeg()).toBe(0); // +x ⇒ 0°
    });

    it('derives inward depth AND lateral drift from a zoom-out pan path', () => {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 2 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 0, panY: 100, scale: 1 });
      service.setCameraEnd();

      service.finalizePath();

      expect(service.starDepth()).toBe('in'); // zoom-out
      expect(service.starLateralOn()).toBe(true); // combined with the pan
    });

    it('derives pure lateral for a same-zoom pan path', () => {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1.5 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 200, panY: 0, scale: 1.5 });
      service.setCameraEnd();

      service.finalizePath();

      expect(service.starDepth()).toBe('none');
      expect(service.starLateralOn()).toBe(true);
      expect(service.starDirectionDeg()).toBe(0);
    });

    it('derives pure depth (no lateral) for a pure-zoom path', () => {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 2 });
      service.setCameraEnd();

      service.finalizePath();

      expect(service.starDepth()).toBe('out');
      expect(service.starLateralOn()).toBe(false);
    });

    it('reports hasStarMotion correctly', () => {
      service.updateDirection('forward');
      expect(service.hasStarMotion()).toBe(true);

      service.updateDirection('path'); // no A/B ⇒ none + lateral off
      expect(service.hasStarMotion()).toBe(false);
    });

    it('engages lateral drift via setStarLateral and updateStarDirection', () => {
      service.updateDirection('path');
      expect(service.starLateralOn()).toBe(false);

      service.setStarLateral(true);
      expect(service.starLateralOn()).toBe(true);

      service.updateStarDirection(45);
      expect(service.starDirectionDeg()).toBe(45);
      expect(service.starLateralOn()).toBe(true);
    });

    it('should clear in-flight shooting stars when the travel direction changes', () => {
      service.updateDirection('left');
      const streak = seedActiveStreak();
      expect(streak.isActive).toBe(true);

      service.updateDirection('right');

      // Otherwise it would keep streaking left through the right-moving field.
      expect(streak.isActive).toBe(false);
    });

    it('should send respawned shooting stars the new way after a direction change', () => {
      service.updateDirection('left');
      const streak = seedActiveStreak();
      const leftStartX = streak.x;
      streak.update();
      expect(streak.x).toBeLessThan(leftStartX);

      service.updateDirection('right');
      streak.spawn();
      const rightStartX = streak.x;
      streak.update();

      expect(streak.x).toBeGreaterThan(rightStartX);
    });

    it('should clear in-flight shooting stars when the sideways drift is toggled', () => {
      service.updateDirection('forward');
      const streak = seedActiveStreak();

      service.setStarLateral(true);

      expect(streak.isActive).toBe(false);
    });

    it('should clear in-flight shooting stars when the drift angle changes', () => {
      service.updateDirection('right');
      const streak = seedActiveStreak();

      service.updateStarDirection(90);

      expect(streak.isActive).toBe(false);
    });

    it('clears points and zeroes star motion on resetPath', () => {
      service.updateDirection('path');
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 1 });
      service.setCameraStart();
      service.updateLiveCamera({ panX: 0, panY: 0, scale: 2 });
      service.setCameraEnd();
      service.finalizePath();
      expect(service.starDepth()).toBe('out');

      service.resetPath();

      expect(service.cameraStart()).toBeNull();
      expect(service.cameraEnd()).toBeNull();
      expect(service.starDepth()).toBe('none');
      expect(service.starLateralOn()).toBe(false);
      expect(service.hasStarMotion()).toBe(false);
    });
  });

  describe('Recording quality presets', () => {
    it('should default to the Social Media preset', () => {
      expect(service.recordingPreset()).toBe('social');
    });

    it('should derive the encoder bitrate from the format, fps and preset budget', () => {
      // Default reels format (1080×1920), social: 60 fps × 0.10 bpp.
      expect(service.recordingBitsPerSecond()).toBe(12_441_600);

      service.recordingPreset.set('maximum');
      expect(service.recordingBitsPerSecond()).toBe(18_662_400);

      service.recordingPreset.set('compact');
      expect(service.recordingBitsPerSecond()).toBe(4_354_560);

      service.recordingPreset.set('social');
      service.currentFormat.set('youtube-4k');
      expect(service.recordingBitsPerSecond()).toBe(49_766_400);
    });

    it('should clamp small formats up to the minimum bitrate', () => {
      service.currentFormat.set('youtube-720p');
      service.recordingPreset.set('compact');

      expect(service.recordingBitsPerSecond()).toBe(4_000_000);
    });

    it('should restore the default preset on clearImage', () => {
      service.recordingPreset.set('maximum');

      service.clearImage();

      expect(service.recordingPreset()).toBe('social');
    });
  });

  describe('clip preview timeline', () => {
    it('should mirror the freeze and resume schedule of a recording', fakeAsync(() => {
      service.durationEnabled.set(true);
      service.recordingDurationSeconds.set(10);
      service.freezeFrameEnabled.set(true);
      service.freezeAtSeconds.set(2);
      service.freezeHoldSeconds.set(3);

      service.startClipPreview();
      expect(service.previewActive()).toBe(true);

      tick(2000);
      expect(service.sceneFrozen()).toBe(true);
      tick(3000);
      expect(service.sceneFrozen()).toBe(false);
      expect(service.previewElapsedSeconds()).toBe(5);
      tick(5000);
      // Loop on: the preview requests a restart at the clip end.
      expect(service.restartAnimationRequested()).toBe(true);
      expect(service.previewActive()).toBe(false);
      discardPeriodicTasks();
    }));

    it('should hold the final frame at the preview end when Loop is off', fakeAsync(() => {
      service.setLoopEnabled(false);
      service.durationEnabled.set(true);
      service.recordingDurationSeconds.set(4);
      service.startClipPreview();

      tick(4000);

      expect(service.sceneFrozen()).toBe(true);
      expect(service.restartAnimationRequested()).toBe(false);
      discardPeriodicTasks();
    }));

    it('should end a path preview with the configured hold after the pass', fakeAsync(() => {
      service.updateDirection('path');
      service.setCameraStart();
      service.setCameraEnd();
      service.finalizePath();
      service.freezeFrameEnabled.set(true);
      service.freezeHoldSeconds.set(2);
      service.startClipPreview();

      service.onPassComplete(true);

      expect(service.sceneFrozen()).toBe(true);
      tick(2000);
      expect(service.restartAnimationRequested()).toBe(true);
      discardPeriodicTasks();
    }));

    it('should hold a 3D Arrive at the end without freezing it, then replay the arrival', fakeAsync(() => {
      const scene3d = TestBed.inject(Scene3dService);
      service.setRenderMode('3d');
      scene3d.style.set('arrive');
      // Arrive always replays after its clip, even with Loop off.
      service.setLoopEnabled(false);
      service.freezeFrameEnabled.set(true);
      service.freezeHoldSeconds.set(2);
      service.startClipPreview();

      service.onPassComplete(false);
      // Repeat reports from the renderer for the same arrival are ignored.
      service.onPassComplete(false);

      expect(service.sceneFrozen()).toBe(false);
      expect(service.restartAnimationRequested()).toBe(false);
      tick(2000);
      expect(service.restartAnimationRequested()).toBe(true);
      discardPeriodicTasks();
    }));

    it('should time a 3D Arrive clip by its arrival rather than the Duration setting', () => {
      const scene3d = TestBed.inject(Scene3dService);
      service.setRenderMode('3d');
      scene3d.style.set('arrive');

      expect(service.isArriveClip()).toBeTrue();
      expect(service.isPassClip()).toBeTrue();
      // The arrival plus its settle, when the photo's stars fade back in (as on the live site).
      const plan = planArrive(scene3d.settings());
      expect(service.passSeconds()).toBeCloseTo(plan.duration + plan.hold, 6);
    });
  });

  describe('pre-release fixes', () => {
    it('should record a Custom Path from the start of its pass even with From beginning off', () => {
      service.updateDirection('path');
      service.setCameraStart();
      service.setCameraEnd();
      service.finalizePath();
      service.recordFromBeginning.set(false);

      service.toggleRecording();

      expect(service.resetAndRecordRequested()).toBeTrue();
    });

    it('should still start a timed clip where the animation is when From beginning is off', () => {
      service.recordFromBeginning.set(false);

      service.toggleRecording();

      expect(service.resetAndRecordRequested()).toBeFalse();
      expect(service.recordingState()).toBe('recording');
    });

    it('should release a freeze when the recording is stopped by hand', () => {
      service.recordingState.set('recording');
      service.sceneFrozen.set(true);

      service.toggleRecording();

      expect(service.sceneFrozen()).toBeFalse();
    });

    it('should be completely still for the whole hold, slowing down just before Freeze at', fakeAsync(() => {
      service.durationEnabled.set(true);
      service.recordingDurationSeconds.set(10);
      service.freezeFrameEnabled.set(true);
      service.freezeAtSeconds.set(3);
      service.freezeHoldSeconds.set(2);
      service.startClipPreview();

      tick(1900);
      expect(service.sceneFrozen()).withContext('still moving before the slow-down').toBeFalse();
      tick(200); // 2.1 s: slowing down, one ease before 3 s
      expect(service.sceneFrozen()).toBeTrue();
      tick(2800); // 4.9 s: still inside the 3 s to 5 s hold
      expect(service.sceneFrozen()).toBeTrue();
      tick(200); // 5.1 s
      expect(service.sceneFrozen()).toBeFalse();
      discardPeriodicTasks();
    }));

    it('should stop the clip preview and release a held frame when the photo is cleared', () => {
      service.startClipPreview();
      service.sceneFrozen.set(true);

      service.clearImage();

      expect(service.previewActive()).toBeFalse();
      expect(service.sceneFrozen()).toBeFalse();
    });

    it('should restore Loop, Duration and Freeze frame on Reset Params', () => {
      service.setLoopEnabled(false);
      service.durationEnabled.set(true);
      service.recordingDurationSeconds.set(12);
      service.freezeFrameEnabled.set(true);
      service.freezeAtSeconds.set(9);
      service.freezeHoldSeconds.set(7);
      service.sceneFrozen.set(true);

      service.resetControlsToDefaults();

      expect(service.loopEnabled()).toBeTrue();
      expect(service.durationEnabled()).toBeFalse();
      expect(service.recordingDurationSeconds()).toBe(30);
      expect(service.freezeFrameEnabled()).toBeFalse();
      expect(service.freezeAtSeconds()).toBe(5);
      expect(service.freezeHoldSeconds()).toBe(3);
      expect(service.sceneFrozen()).toBeFalse();
    });

    it('should replay a held scene when the direction or mode changes', () => {
      service.sceneFrozen.set(true);
      service.updateDirection('left');
      expect(service.restartAnimationRequested()).toBeTrue();

      service.restartAnimationRequested.set(false);
      service.setRenderMode('3d');
      expect(service.restartAnimationRequested()).toBeTrue();
    });

    it('should not restart a moving scene just because the direction changes', () => {
      service.updateDirection('left');
      expect(service.restartAnimationRequested()).toBeFalse();
    });

    it('should restart the preview timer when switching between a timed clip and a Custom Path', fakeAsync(() => {
      // Run the service's effects once, as the app does on start-up.
      TestBed.tick();
      service.startClipPreview();
      tick(10000);
      expect(service.previewElapsedSeconds()).toBe(10);

      service.updateDirection('path');
      service.setCameraStart();
      service.updateLiveCamera({ panX: 200, panY: 0, scale: 1 });
      service.setCameraEnd();
      service.finalizePath();
      TestBed.tick();
      expect(service.previewElapsedSeconds()).toBe(0);
      // The old 30 s timed end must not cut the path preview short.
      tick(25000);
      expect(service.restartAnimationRequested()).toBeFalse();

      service.updateDirection('forward');
      TestBed.tick();
      expect(service.previewElapsedSeconds()).toBe(0);
      tick(30000);
      // Back to a timed clip: the preview ends at 30 s instead of counting on.
      expect(service.restartAnimationRequested()).toBeTrue();
      discardPeriodicTasks();
    }));

    it('should stop the clip preview while a Custom Path is being framed', fakeAsync(() => {
      TestBed.tick();
      service.startClipPreview();
      service.updateDirection('path');
      TestBed.tick();
      expect(service.previewActive()).toBeFalse();
      service.startClipPreview();
      expect(service.previewActive()).withContext('no preview while framing').toBeFalse();
      discardPeriodicTasks();
    }));

    it('should release a held frame when a Custom Path is set, edited or reset', () => {
      service.updateDirection('path');
      service.setCameraStart();
      service.updateLiveCamera({ panX: 200, panY: 0, scale: 1 });
      service.setCameraEnd();
      service.sceneFrozen.set(true);
      service.finalizePath();
      expect(service.sceneFrozen()).toBeFalse();
      service.sceneFrozen.set(true);
      service.editPath();
      expect(service.sceneFrozen()).toBeFalse();
      service.sceneFrozen.set(true);
      service.resetPath();
      expect(service.sceneFrozen()).toBeFalse();
    });

    it('should replay a held clip end when Loop is switched back on', () => {
      service.setLoopEnabled(false);
      service.sceneFrozen.set(true);
      service.setLoopEnabled(true);
      expect(service.sceneFrozen()).toBeFalse();
      expect(service.restartAnimationRequested()).toBeTrue();
    });

    it('should start a running preview again with the default timing after Reset Params', fakeAsync(() => {
      service.durationEnabled.set(true);
      service.recordingDurationSeconds.set(60);
      service.startClipPreview();
      tick(45000);
      service.resetControlsToDefaults();
      expect(service.previewElapsedSeconds()).toBe(0);
      tick(30000);
      expect(service.restartAnimationRequested()).toBeTrue();
      discardPeriodicTasks();
    }));

    it('should estimate a Custom Path clip by its pass and hold, not the 30 s default', () => {
      service.updateDirection('path');
      service.setCameraStart();
      service.updateLiveCamera({ panX: 200, panY: 0, scale: 1 });
      service.setCameraEnd();
      service.finalizePath();
      service.setPathDuration(6);
      service.freezeFrameEnabled.set(true);
      service.freezeHoldSeconds.set(2);

      expect(service.estimatedClipSeconds()).toBe(8);
    });
  });

  describe('sideways directions', () => {
    it('should treat Left, Right, Up and Down as sideways travel, and nothing else', () => {
      for (const direction of ['left', 'right', 'up', 'down'] as const) {
        service.updateDirection(direction);
        expect(service.isLateralDirection()).withContext(direction).toBeTrue();
      }
      for (const direction of ['forward', 'backward', 'path'] as const) {
        service.updateDirection(direction);
        expect(service.isLateralDirection()).withContext(direction).toBeFalse();
      }
    });
  });

  describe('startRecording', () => {
    /** Recorder instances created by the test double, in construction order. */
    let recorders: FakeMediaRecorder[];
    /** Per-test predicate backing the static isTypeSupported double. */
    let isTypeSupported: (type: string) => boolean;
    let originalMediaRecorder: typeof MediaRecorder;
    let canvas: HTMLCanvasElement;
    /** Stand-in for the download link's click, so no spec saves a real file. */
    let anchorClick: jasmine.Spy<() => void>;

    /** Alias for the native MediaRecorder state union (distinct from the app's RecordingState). */
    type RecordingStateNative = 'inactive' | 'recording' | 'paused';

    class FakeMediaRecorder {
      static isTypeSupported(type: string): boolean {
        return isTypeSupported(type);
      }
      state: RecordingStateNative = 'inactive';
      ondataavailable: ((e: BlobEvent) => void) | null = null;
      onstop: (() => unknown) | null = null;
      onerror: ((e: Event) => void) | null = null;
      timeslice: number | undefined;
      requestDataCalls = 0;
      constructor(
        public stream: MediaStream,
        public options?: MediaRecorderOptions,
      ) {
        recorders.push(this);
      }
      start(timeslice?: number): void {
        this.timeslice = timeslice;
        this.state = 'recording';
      }
      stop(): void {
        this.state = 'inactive';
      }
      requestData(): void {
        this.requestDataCalls += 1;
      }
      /** Delivers a data chunk to the service: that many empty bytes, or the given bytes. */
      emitChunk(bytes: number | Uint8Array<ArrayBuffer>): void {
        const data = new Blob([typeof bytes === 'number' ? new Uint8Array(bytes) : bytes]);
        // Structural cast: the service only reads `data` off the event.
        this.ondataavailable?.({ data } as BlobEvent);
      }
      /** Fires the runtime encoder-failure event. */
      emitError(): void {
        this.onerror?.(new Event('error'));
      }
      /**
       * Fires the finalization event (as the browser does after stop()).
       * Resolves once the service has finished processing the recording.
       */
      async emitStop(): Promise<void> {
        await this.onstop?.();
      }
    }

    /** Starts a recording the way production does: state first, then start. */
    function startRecordingAsApp(): void {
      service.recordingState.set('recording');
      service.startRecording(canvas);
    }

    beforeEach(() => {
      recorders = [];
      isTypeSupported = () => true;
      originalMediaRecorder = window.MediaRecorder;
      // Test double swap: the fake matches the constructor/static surface the
      // service touches, so the structural cast is safe here.
      window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;
      canvas = document.createElement('canvas');
      spyOn(canvas, 'captureStream').and.returnValue(new MediaStream());
      // A finished recording is saved by clicking a download link. Left unstubbed, every run
      // of these specs drops a file into the Downloads folder of whoever runs them.
      anchorClick = spyOn(HTMLAnchorElement.prototype, 'click');
    });

    afterEach(() => {
      // Stops the fake recorder and clears all recording timers.
      service.stopRecording();
      service.ngOnDestroy();
      window.MediaRecorder = originalMediaRecorder;
    });

    it('should request the minimum sufficient H.264 level for the format (L4.2 for reels@60)', () => {
      service.startRecording(canvas);

      expect(recorders[0].options?.mimeType).toBe('video/mp4;codecs=avc1.64002A');
    });

    it('should request Level 5.2 only for 4K@60 output', () => {
      service.currentFormat.set('youtube-4k');

      service.startRecording(canvas);

      expect(recorders[0].options?.mimeType).toBe('video/mp4;codecs=avc1.640034');
    });

    it('should walk the codec ladder down to VP9 WebM when MP4 is unavailable', () => {
      isTypeSupported = (type) => type === 'video/webm;codecs=vp9';

      service.startRecording(canvas);

      expect(recorders[0].options?.mimeType).toBe('video/webm;codecs=vp9');
    });

    it('should surface an error instead of recording when nothing is supported', () => {
      spyOn(console, 'error');
      isTypeSupported = () => false;
      service.recordingState.set('recording');

      service.startRecording(canvas);

      expect(recorders.length).toBe(0);
      expect(service.recordingState()).toBe('idle');
      expect(service.recordingError()).not.toBeNull();
    });

    it('should pass the preset bitrate to the recorder', () => {
      service.startRecording(canvas);

      expect(recorders[0].options?.videoBitsPerSecond).toBe(service.recordingBitsPerSecond());
      expect(recorders[0].options?.videoBitsPerSecond).toBe(12_441_600);
    });

    it('should record without a timeslice so the saved file carries its full duration', () => {
      // A timeslice makes Chrome write the MP4 header before the length is
      // known; the file then reports ~1 s and Instagram imports only that.
      service.startRecording(canvas);

      expect(recorders[0].timeslice).toBeUndefined();
    });

    it('should capture the canvas at the preset frame rate', () => {
      service.startRecording(canvas);
      expect(canvas.captureStream).toHaveBeenCalledWith(60);

      service.stopRecording();
      service.recordingPreset.set('compact');
      service.startRecording(canvas);
      expect(canvas.captureStream).toHaveBeenCalledWith(30);
    });

    it('should surface an error and go idle when codec detection throws', () => {
      spyOn(console, 'error');
      isTypeSupported = () => {
        throw new Error('boom');
      };
      service.recordingState.set('recording');

      service.startRecording(canvas);

      expect(service.recordingState()).toBe('idle');
      expect(service.recordingError()).not.toBeNull();
      expect(console.error).toHaveBeenCalled();
    });

    describe('runtime codec fallback', () => {
      it('should retry on the next rung when the encoder errors at runtime', () => {
        startRecordingAsApp();
        expect(recorders.length).toBe(1);

        recorders[0].emitError();

        expect(recorders.length).toBe(2);
        expect(recorders[1].options?.mimeType).toBe('video/mp4;codecs=avc1.4D402A');
        expect(service.recordingState()).toBe('recording');
      });

      it('should blacklist a failed codec for subsequent recordings', async () => {
        startRecordingAsApp();
        recorders[0].emitError();

        // Finish the fallback recording cleanly.
        recorders[1].emitChunk(64);
        service.stopRecording();
        await recorders[1].emitStop();

        // The next recording skips the blacklisted High-profile rung entirely.
        startRecordingAsApp();
        expect(recorders[2].options?.mimeType).toBe('video/mp4;codecs=avc1.4D402A');
      });

      it('should fall back via the watchdog when no data ever arrives', fakeAsync(() => {
        startRecordingAsApp();

        tick(RECORDING_WATCHDOG_MS);

        expect(recorders.length).toBe(2);
        expect(service.recordingState()).toBe('recording');
        service.stopRecording(); // cancel the fallback attempt's pending timers
        discardPeriodicTasks();
      }));

      it('should NOT fall back when a chunk arrived before the watchdog', fakeAsync(() => {
        startRecordingAsApp();
        recorders[0].emitChunk(64);

        tick(RECORDING_WATCHDOG_MS);

        expect(recorders.length).toBe(1);
        service.stopRecording();
        discardPeriodicTasks();
      }));

      it('should nudge the recorder with requestData before the watchdog fires', fakeAsync(() => {
        startRecordingAsApp();

        tick(RECORDING_REQUEST_DATA_NUDGE_MS);

        expect(recorders[0].requestDataCalls).toBe(1);
        service.stopRecording(); // cancel the watchdog + auto-stop before leaving fakeAsync
        discardPeriodicTasks();
      }));

      it('should keep nudging a slow-starting encoder and keep it once its first chunk arrives', fakeAsync(() => {
        startRecordingAsApp();

        // Slower than the old 2.5 s deadline, as measured on Android Chrome.
        tick(RECORDING_REQUEST_DATA_NUDGE_MS * 3);
        expect(recorders[0].requestDataCalls).toBe(3);
        recorders[0].emitChunk(64);

        tick(RECORDING_WATCHDOG_MS);

        expect(recorders.length).toBe(1);
        expect(recorders[0].requestDataCalls).toBe(3); // nudging stops at proof of life
        service.stopRecording();
        discardPeriodicTasks();
      }));

      it('should walk the whole ladder again on the next attempt after every rung failed', () => {
        spyOn(console, 'error');
        startRecordingAsApp();
        for (let i = 0; i < 6; i++) {
          recorders[i].emitError();
        }

        startRecordingAsApp();

        expect(recorders.length).toBe(7);
        expect(recorders[6].options?.mimeType).toBe('video/mp4;codecs=avc1.64002A');
        expect(service.recordingError()).toBeNull();
      });

      it('should give up visibly when every rung fails', () => {
        spyOn(console, 'error');
        startRecordingAsApp();
        // Exhaust the whole 6-rung ladder.
        for (let i = 0; i < 6; i++) {
          recorders[i].emitError();
        }

        expect(recorders.length).toBe(6);
        expect(service.recordingState()).toBe('idle');
        expect(service.recordingError()).not.toBeNull();
      });

      it('should not fall back after the user stopped the recording', fakeAsync(() => {
        startRecordingAsApp();
        service.recordingState.set('idle');
        service.stopRecording();

        tick(RECORDING_WATCHDOG_MS);

        expect(recorders.length).toBe(1);
      }));

      it('should request an animation restart on fallback when recording from beginning', () => {
        service.recordFromBeginning.set(true);
        startRecordingAsApp();
        service.restartAnimationRequested.set(false);

        recorders[0].emitError();

        expect(service.restartAnimationRequested()).toBe(true);
      });
    });

    describe('clip-end behavior (loop / duration / freeze)', () => {
      it('should auto-stop at the custom duration and restart the animation when Loop is on', fakeAsync(() => {
        service.durationEnabled.set(true);
        service.recordingDurationSeconds.set(5);
        startRecordingAsApp();
        recorders[0].emitChunk(1000);

        tick(4999);
        expect(recorders[0].state).toBe('recording');
        tick(1);
        expect(recorders[0].state).toBe('inactive');
        expect(service.restartAnimationRequested()).toBe(true);
        expect(service.sceneFrozen()).toBe(false);
        discardPeriodicTasks();
      }));

      it('should hold the final frame at the clip end when Loop is off', fakeAsync(() => {
        service.setLoopEnabled(false);
        service.durationEnabled.set(true);
        service.recordingDurationSeconds.set(3);
        startRecordingAsApp();
        recorders[0].emitChunk(1000);

        tick(3000);

        expect(recorders[0].state).toBe('inactive');
        expect(service.sceneFrozen()).toBe(true);
        expect(service.restartAnimationRequested()).toBe(false);
        discardPeriodicTasks();
      }));

      it('should keep the default 30s cap when no custom duration is set', fakeAsync(() => {
        startRecordingAsApp();
        recorders[0].emitChunk(1000);

        tick(29_999);
        expect(recorders[0].state).toBe('recording');
        tick(1);
        expect(recorders[0].state).toBe('inactive');
        discardPeriodicTasks();
      }));

      it('should freeze mid-clip and resume motion after the hold', fakeAsync(() => {
        service.durationEnabled.set(true);
        service.recordingDurationSeconds.set(10);
        service.freezeFrameEnabled.set(true);
        service.freezeAtSeconds.set(3);
        service.freezeHoldSeconds.set(4);
        startRecordingAsApp();
        recorders[0].emitChunk(1000);

        tick(3000);
        expect(service.sceneFrozen()).toBe(true);
        tick(4000);
        expect(service.sceneFrozen()).toBe(false);
        expect(recorders[0].state).toBe('recording');
        tick(3000);
        expect(recorders[0].state).toBe('inactive');
        discardPeriodicTasks();
      }));

      it('should stay frozen to the clip end when the hold overruns the duration', fakeAsync(() => {
        service.setLoopEnabled(false);
        service.durationEnabled.set(true);
        service.recordingDurationSeconds.set(5);
        service.freezeFrameEnabled.set(true);
        service.freezeAtSeconds.set(2);
        service.freezeHoldSeconds.set(30);
        startRecordingAsApp();
        recorders[0].emitChunk(1000);

        tick(2000);
        expect(service.sceneFrozen()).toBe(true);
        tick(3000);
        expect(recorders[0].state).toBe('inactive');
        expect(service.sceneFrozen()).toBe(true);
        discardPeriodicTasks();
      }));

      it('should end a path clip after the end-of-pass hold when freeze is on', fakeAsync(() => {
        service.updateDirection('path');
        service.setCameraStart();
        service.setCameraEnd();
        service.finalizePath();
        service.freezeFrameEnabled.set(true);
        service.freezeHoldSeconds.set(2);
        startRecordingAsApp();

        service.onPassComplete(true);

        expect(service.sceneFrozen()).toBe(true);
        expect(recorders[0].state).toBe('recording');
        tick(2000);
        expect(recorders[0].state).toBe('inactive');
        discardPeriodicTasks();
      }));

      it('should end a path clip immediately at pass end when freeze is off', fakeAsync(() => {
        service.updateDirection('path');
        service.setCameraStart();
        service.setCameraEnd();
        service.finalizePath();
        startRecordingAsApp();

        service.onPassComplete(true);

        expect(recorders[0].state).toBe('inactive');
        expect(service.restartAnimationRequested()).toBe(true);
        discardPeriodicTasks();
      }));

      it('should ignore a pass completion when nothing is recording', () => {
        service.onPassComplete(true);

        expect(service.sceneFrozen()).toBe(false);
      });

      it('should release a held frame when Loop is switched back on', () => {
        service.sceneFrozen.set(true);

        service.setLoopEnabled(true);

        expect(service.sceneFrozen()).toBe(false);
      });
    });

    describe('finalization and download', () => {
      let createdUrls: string[];
      let revokedUrls: string[];
      let clickedAnchors: HTMLAnchorElement[];

      beforeEach(() => {
        createdUrls = [];
        revokedUrls = [];
        clickedAnchors = [];
        spyOn(URL, 'createObjectURL').and.callFake(() => {
          const url = `blob:fake-${createdUrls.length}`;
          createdUrls.push(url);
          return url;
        });
        spyOn(URL, 'revokeObjectURL').and.callFake((url: string) => {
          revokedUrls.push(url);
        });
        anchorClick.and.callFake(function (this: HTMLAnchorElement) {
          clickedAnchors.push(this);
        });
      });

      async function recordOnce(bytes: number | Uint8Array<ArrayBuffer>): Promise<void> {
        startRecordingAsApp();
        const recorder = recorders[recorders.length - 1];
        if (typeof bytes !== 'number' || bytes > 0) {
          recorder.emitChunk(bytes);
        }
        service.stopRecording();
        await recorder.emitStop();
      }

      it('should download via a DOM-attached anchor without revoking the URL', async () => {
        await recordOnce(2_000_000);

        expect(createdUrls.length).toBe(1);
        expect(clickedAnchors.length).toBe(1);
        expect(revokedUrls.length).toBe(0); // deferred — crbug 827932
        expect(service.recordingState()).toBe('idle');
      });

      it('should revoke the previous download URL when the next recording starts', async () => {
        await recordOnce(2_000_000);

        startRecordingAsApp();

        expect(revokedUrls).toEqual(['blob:fake-0']);
      });

      it('should revoke the pending URL on service destroy', async () => {
        await recordOnce(2_000_000);

        service.ngOnDestroy();

        expect(revokedUrls).toEqual(['blob:fake-0']);
      });

      it('should retain the finished recording for re-saving', async () => {
        await recordOnce(2_000_000);

        const last = service.lastRecording();
        expect(last).not.toBeNull();
        expect(last?.filename).toBe('starfield_starwizz_9_16_1080_1920.mp4');
        expect(last?.sizeMb).toBe(2);
      });

      it('should type the saved file with the bare container type, not the recorder codec string', async () => {
        await recordOnce(2_000_000);

        expect(recorders[0].options?.mimeType).toBe('video/mp4;codecs=avc1.64002A');
        expect(service.lastRecording()?.mimeType).toBe('video/mp4');
        expect(service.lastRecording()?.blob.type).toBe('video/mp4');
      });

      it('should save a fragmented MP4 recording as an ordinary MP4 that states its length once', async () => {
        const fragments = [0, 2000].map((decodeTime) => ({
          decodeTime,
          samples: [
            { size: 300, duration: 1000 },
            { size: 40, duration: 1000 },
          ],
        }));
        // The header a browser writes, corrected the old way: it already states the full length.
        const recording = fragmentedMp4(fragments, { movieDuration: 133, mediaDuration: 4000 });

        await recordOnce(recording.bytes);

        const saved = service.lastRecording()?.blob;
        const plain = readPlainMp4(new Uint8Array((await saved?.arrayBuffer()) ?? new ArrayBuffer(0)));
        expect(plain.boxTypes).toEqual(['ftyp', 'moov', 'mdat']);
        expect(plain.mediaSeconds).toBeCloseTo(4000 / FIXTURE_TIMESCALE, 4);
        expect(plain.frames).toEqual(recording.frames);
      });

      it('should still save a recording it cannot rewrite', async () => {
        await recordOnce(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));

        const saved = service.lastRecording()?.blob;
        expect(new Uint8Array((await saved?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
          new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
        );
      });

      describe('sharing', () => {
        let share: jasmine.Spy<(data?: ShareData) => Promise<void>>;

        beforeEach(() => {
          // Web Share is absent in headless Chrome — install it for the test.
          share = jasmine.createSpy('share').and.resolveTo();
          Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
          Object.defineProperty(navigator, 'share', { configurable: true, value: share });
        });

        afterEach(() => {
          Reflect.deleteProperty(navigator, 'canShare');
          Reflect.deleteProperty(navigator, 'share');
        });

        it('should share the recording as a plain video/mp4 file', async () => {
          await recordOnce(2_000_000);

          await service.shareLastRecording();

          const file = share.calls.mostRecent().args[0]?.files?.[0];
          expect(file?.name).toBe('starfield_starwizz_9_16_1080_1920.mp4');
          expect(file?.type).toBe('video/mp4');
        });

        it('should stay quiet when the user dismisses the share sheet', async () => {
          share.and.rejectWith(new DOMException('dismissed', 'AbortError'));
          await recordOnce(2_000_000);

          await service.shareLastRecording();

          expect(service.recordingError()).toBeNull();
        });

        it('should surface an error when sharing fails', async () => {
          spyOn(console, 'error');
          share.and.rejectWith(new DOMException('denied', 'NotAllowedError'));
          await recordOnce(2_000_000);

          await service.shareLastRecording();

          expect(service.recordingError()).toBe(RECORDING_ERROR_SHARE);
        });
      });

      it('should invite the user to share once a recording is saved', async () => {
        const notify = spyOn(TestBed.inject(SharePromptService), 'notifyExportSucceeded');

        await recordOnce(2_000_000);

        expect(notify).toHaveBeenCalledTimes(1);
      });

      it('should not invite the user to share after an empty recording', async () => {
        spyOn(console, 'error');
        const notify = spyOn(TestBed.inject(SharePromptService), 'notifyExportSucceeded');

        await recordOnce(0);

        expect(notify).not.toHaveBeenCalled();
      });

      it('should surface an error and skip the download for an empty recording', async () => {
        spyOn(console, 'error');

        await recordOnce(0);

        expect(createdUrls.length).toBe(0);
        expect(clickedAnchors.length).toBe(0);
        expect(service.recordingError()).not.toBeNull();
        expect(service.lastRecording()).toBeNull();
        expect(trackVideoGeneration).not.toHaveBeenCalled();
      });

      it('should track the video format and the 2D settings without a shared user id', async () => {
        service.updateControl('rotationRate', -5);

        await recordOnce(2_000_000);

        expect(trackVideoGeneration).toHaveBeenCalledOnceWith('mp4', {
          starwizz_mode: '2d',
          starwizz_direction: 'forward',
          starwizz_rotation: 'anticlockwise',
          starwizz_stars: 'on',
          starwizz_shooting_stars: 'on',
        });
      });

      it('should track a clip recorded in 3D with the 3D settings it was made with', async () => {
        const scene3d = TestBed.inject(Scene3dService);
        service.renderMode.set('3d');
        scene3d.style.set('arrive');
        scene3d.zoomIn.set(false);

        await recordOnce(2_000_000);

        expect(trackVideoGeneration).toHaveBeenCalledOnceWith(
          'mp4',
          jasmine.objectContaining({ starwizz_mode: '3d', starwizz_style: 'arrive', starwizz_zoom_in: 'off' }),
        );
      });

      it('should re-download the retained recording on saveLastRecording', async () => {
        await recordOnce(2_000_000);

        service.saveLastRecording();

        expect(createdUrls.length).toBe(2);
        expect(clickedAnchors.length).toBe(2);
        // The first (pending) URL is released when the re-save mints a new one.
        expect(revokedUrls).toEqual(['blob:fake-0']);
      });

      it('should clear the retained recording on clearImage', async () => {
        await recordOnce(2_000_000);

        service.clearImage();

        expect(service.lastRecording()).toBeNull();
      });
    });
  });
});
