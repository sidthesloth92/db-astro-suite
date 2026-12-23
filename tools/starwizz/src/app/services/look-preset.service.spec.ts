import { TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import {
  SCENE_2D_PRESETS,
  SCENE_3D_PRESETS,
  STARS_2D_PRESETS,
  STARS_3D_PRESETS,
} from '../constants/look-preset.constant';
import { LookPresetService } from './look-preset.service';
import { Scene3dService } from './scene3d.service';
import { SimulationService } from './simulation.service';

describe('LookPresetService', () => {
  let service: LookPresetService;
  let simService: SimulationService;
  let scene3d: Scene3dService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AnalyticsService, useValue: {} }],
    });
    service = TestBed.inject(LookPresetService);
    simService = TestBed.inject(SimulationService);
    scene3d = TestBed.inject(Scene3dService);
  });

  it('should show the default look as Cruise and Classic on a fresh start, not Custom', () => {
    expect(service.activeSceneId()).toBe('cruise');
    expect(service.activeStarId()).toBe('classic');

    simService.setRenderMode('3d');
    expect(service.activeSceneId()).toBe('cruise');
    expect(service.activeStarId()).toBe('classic');
  });

  it('should offer the 2D presets in 2D and the 3D presets in 3D', () => {
    expect(service.sceneOptions()).toEqual(SCENE_2D_PRESETS);
    expect(service.starOptions()).toEqual(STARS_2D_PRESETS);

    simService.setRenderMode('3d');
    expect(service.sceneOptions()).toEqual(SCENE_3D_PRESETS);
    expect(service.starOptions()).toEqual(STARS_3D_PRESETS);
  });

  it('should apply a 2D preset to the sliders and then show it as selected', () => {
    service.apply('scene', 'warp');
    expect(simService.getControlValue('zoomRate')).toBe(15);
    expect(simService.getControlValue('rotationRate')).toBe(0);
    expect(service.activeSceneId()).toBe('warp');
  });

  it('should apply a 3D Stars preset to the 3D sliders', () => {
    simService.setRenderMode('3d');
    service.apply('stars', 'dense');
    expect(scene3d.controls.starAmount()).toBe(280);
    expect(scene3d.controls.spikes()).toBe(5);
    expect(service.activeStarId()).toBe('dense');
  });

  it('should show Custom once a slider is moved away from every preset', () => {
    simService.updateControl('zoomRate', 7);
    expect(service.activeSceneId()).toBeNull();
  });

  it('should ignore an unknown preset', () => {
    service.apply('scene', 'nope');
    expect(service.activeSceneId()).toBe('cruise');
  });

  it('should give each preset card its own preview', () => {
    expect(service.glyphFor('scene', 'warp')).toBe('warp');
    expect(service.glyphFor('stars', 'spiky')).toBe('spiky');
  });
});
