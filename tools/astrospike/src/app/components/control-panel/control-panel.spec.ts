import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import { CONTROLS } from '../../constants/controls.constants';
import { DetectedStar } from '../../models/detected-star.model';
import { CustomPresetService } from '../../services/custom-preset.service';
import { ImageLoadService } from '../../services/image-load.service';
import { SpikeEditorService } from '../../services/spike-editor.service';
import { SpikeExportService } from '../../services/spike-export.service';
import { StarDetectionService } from '../../services/star-detection.service';
import { ControlPanel } from './control-panel';

/** Builds a small real ImageBitmap to drive the editor's hasImage state. */
async function buildBitmap(width: number, height: number): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('spec canvas has no 2d context');
  }
  ctx.fillStyle = '#0a1020';
  ctx.fillRect(0, 0, width, height);
  return createImageBitmap(canvas);
}

/** Builds `count` placeholder detected stars for the star-count readout. */
function buildStars(count: number): readonly DetectedStar[] {
  return Array.from({ length: count }, (_unused, index) => ({
    id: index,
    x: index,
    y: index,
    flux: count - index,
    peak: 255,
    area: 4,
    elongation: 1,
    color: { r: 255, g: 255, b: 255 },
    haloColor: { r: 255, g: 255, b: 255 },
  }));
}

describe('ControlPanel', () => {
  let fixture: ComponentFixture<ControlPanel>;
  let editor: SpikeEditorService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ControlPanel],
      providers: [
        {
          provide: ImageLoadService,
          useValue: jasmine.createSpyObj<ImageLoadService>('ImageLoadService', ['loadImageFile']),
        },
        {
          provide: StarDetectionService,
          useValue: jasmine.createSpyObj<StarDetectionService>('StarDetectionService', ['detect']),
        },
        {
          provide: SpikeExportService,
          useValue: jasmine.createSpyObj<SpikeExportService>('SpikeExportService', ['exportImage']),
        },
        {
          provide: AnalyticsService,
          useValue: jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackEvent']),
        },
      ],
    });
    await TestBed.compileComponents();
    editor = TestBed.inject(SpikeEditorService);
    fixture = TestBed.createComponent(ControlPanel);
    fixture.detectChanges();
  });

  /** The editor sliders, in rendered order (PNG hides the quality slider). */
  function sliders(): HTMLInputElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('input[type="range"]'));
  }

  function dragSlider(index: number, value: string): void {
    const slider = sliders()[index];
    slider.value = value;
    slider.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function sliderLabels(): string[] {
    const rows: NodeListOf<HTMLElement> =
      fixture.nativeElement.querySelectorAll('.slider-row .row-label');
    return Array.from(rows).map((row) => row.textContent?.trim() ?? '');
  }

  /** Drags the slider that sits under the given visible label. */
  function dragSliderLabelled(label: string, value: string): void {
    const index = sliderLabels().indexOf(label);
    if (index === -1) {
      throw new Error(`slider "${label}" not rendered`);
    }
    dragSlider(index, value);
  }

  /** Expands the preset dropdown and returns the option with this label. */
  function presetCard(label: string): HTMLButtonElement {
    if (fixture.nativeElement.querySelector('.preset-menu') === null) {
      (fixture.nativeElement.querySelector('button.preset-trigger') as HTMLButtonElement).click();
      fixture.detectChanges();
    }
    const options: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('button[role="option"]');
    const match = Array.from(options).find((option) => option.textContent?.includes(label));
    if (match === undefined) {
      throw new Error(`preset option "${label}" not rendered`);
    }
    return match;
  }

  function spikeCountTab(label: string): HTMLButtonElement {
    const tabs: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('button[role="tab"]');
    const match = Array.from(tabs).find((tab) => tab.textContent?.includes(label));
    if (match === undefined) {
      throw new Error(`spike count tab "${label}" not rendered`);
    }
    return match;
  }

  it('should render the controls landmark', () => {
    const section: HTMLElement | null = fixture.nativeElement.querySelector(
      'section[aria-label="AstroSpike controls"]',
    );
    expect(section).toBeTruthy();
  });

  it('should not repeat the image name, size, or star count already shown elsewhere', async () => {
    editor.sourceImage.set(await buildBitmap(6, 4));
    editor.imageMeta.set({ fileName: 'm42.png', width: 6, height: 4 });
    editor.allStars.set(buildStars(3));
    fixture.detectChanges();

    // The stage pill carries the star count and the export row the dimensions.
    const text: string = fixture.nativeElement.textContent;
    expect(text).not.toContain('m42.png');
    expect(text).not.toContain('3 stars detected');
  });

  it('should keep the global controls visible while a star is being tuned', () => {
    // The per-star bar lives under the stage now, so opening a star must leave
    // this pane exactly as it was rather than swapping its contents out.
    editor.allStars.set(buildStars(4));
    fixture.detectChanges();
    const before = sliderLabels();

    editor.openStarControls(2);
    fixture.detectChanges();

    expect(sliderLabels()).toEqual(before);
    expect(fixture.nativeElement.querySelector('section.star-bar')).toBeNull();
  });

  it('should render the six editor sliders in order', () => {
    expect(sliderLabels()).toEqual([
      'Star magnitude',
      'Length',
      'Chroma',
      'Glow',
      'Brightness',
      'Rotation',
    ]);
    expect(sliders().length).toBe(6);
  });

  it('should keep Mist out of the pane on a spike preset, since it is the Diffusion mode\'s own pass', () => {
    expect(sliderLabels()).not.toContain('Mist');
  });

  it('should separate the arm colour when the chroma slider is dragged', () => {
    dragSlider(2, '0.8');

    expect(editor.controls.chroma()).toBe(0.8);
    expect(fixture.nativeElement.textContent).toContain('0.8');
  });

  it('should halo the stars when the Glow slider is dragged', () => {
    dragSliderLabelled('Glow', '0.6');

    expect(editor.controls.glow()).toBe(0.6);
    expect(fixture.nativeElement.textContent).toContain('0.6');
  });

  it('should mist the frame when the Mist slider is dragged in Diffusion mode', () => {
    editor.applyPreset('diffusion');
    fixture.detectChanges();

    dragSliderLabelled('Mist', '0.45');

    expect(editor.controls.mist()).toBe(0.45);
    expect(fixture.nativeElement.textContent).toContain('0.45');
  });

  it('should show the resolved star count as the stars readout', () => {
    editor.allStars.set(buildStars(68));
    dragSlider(0, '1');

    expect(fixture.nativeElement.textContent).toContain('68 of 68');
  });

  it('should update the length control and its readout when its slider is dragged', () => {
    dragSlider(1, '1.4');

    expect(editor.controls.length()).toBe(1.4);
    expect(fixture.nativeElement.textContent).toContain('1.4×');
  });

  it('should update the brightness control when its slider is dragged', () => {
    dragSliderLabelled('Brightness', '1.5');

    expect(editor.controls.brightness()).toBe(1.5);
    expect(fixture.nativeElement.textContent).toContain('1.5×');
  });

  it('should update the rotation control in degrees when its slider is dragged', () => {
    dragSliderLabelled('Rotation', '15');

    expect(editor.controls.rotation()).toBe(15);
    expect(fixture.nativeElement.textContent).toContain('15°');
  });

  it('should apply the preset behind a clicked card, including its default arm count', () => {
    presetCard('JWST').click();
    fixture.detectChanges();

    expect(editor.presetId()).toBe('jwst');
    expect(editor.spikeCount()).toBe(6);
    expect(presetCard('JWST').getAttribute('aria-selected')).toBe('true');
  });

  it('should set the arm count from the segmented toggle', () => {
    presetCard('JWST').click();
    fixture.detectChanges();

    spikeCountTab('4 spikes').click();
    fixture.detectChanges();

    expect(editor.spikeCount()).toBe(4);
    expect(spikeCountTab('4 spikes').getAttribute('aria-selected')).toBe('true');
  });

  it('should keep a manual arm-count override when other sliders change afterwards', () => {
    presetCard('JWST').click();
    fixture.detectChanges();
    spikeCountTab('4 spikes').click();
    fixture.detectChanges();

    dragSliderLabelled('Length', '2');
    dragSliderLabelled('Rotation', '30');

    expect(editor.spikeCount()).toBe(4);
    expect(editor.presetId()).toBe('jwst');
    expect(spikeCountTab('4 spikes').getAttribute('aria-selected')).toBe('true');
  });

  it('should surface the export error inside the panel', () => {
    editor.exportError.set('The export failed. Please try again.');
    fixture.detectChanges();

    const error: HTMLElement | null = fixture.nativeElement.querySelector('[role="alert"]');
    expect(error?.textContent).toContain('The export failed. Please try again.');
  });

  describe('diffusion mode', () => {
    it('should trim the pane to the halo and mist controls while the Diffusion preset is active', () => {
      editor.applyPreset('diffusion');
      fixture.detectChanges();

      expect(sliderLabels()).toEqual(['Star magnitude', 'Glow', 'Mist', 'Brightness']);
      expect(fixture.nativeElement.querySelector('.arms-row')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Shape the halos and haze');
    });

    it('should bring the spike controls and the Arms row back when a spike preset returns', () => {
      editor.applyPreset('diffusion');
      fixture.detectChanges();
      editor.applyPreset('classic');
      fixture.detectChanges();

      expect(sliderLabels()).toEqual([
        'Star magnitude',
        'Length',
        'Chroma',
        'Glow',
        'Brightness',
        'Rotation',
      ]);
      expect(fixture.nativeElement.querySelector('.arms-row')).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain('Shape the spike pattern');
    });
  });

  describe('saved looks and the Edited tag', () => {
    let presets: CustomPresetService;

    beforeEach(() => {
      presets = TestBed.inject(CustomPresetService);
    });

    /** The preset picker's trigger row. */
    function pickerTrigger(): HTMLButtonElement {
      const trigger: HTMLButtonElement | null =
        fixture.nativeElement.querySelector('button.preset-trigger');
      if (trigger === null) {
        throw new Error('preset trigger not rendered');
      }
      return trigger;
    }

    /** True while the preset picker shows its Edited tag. */
    function isEditedShown(): boolean {
      return pickerTrigger().textContent?.includes('Edited') ?? false;
    }

    /** The picker footer button whose label is exactly this text. */
    function footerButton(label: string): HTMLButtonElement {
      const buttons: NodeListOf<HTMLButtonElement> =
        fixture.nativeElement.querySelectorAll('.preset-footer button');
      const match = Array.from(buttons).find((button) => button.textContent?.trim() === label);
      if (match === undefined) {
        throw new Error(`picker footer button "${label}" not rendered`);
      }
      return match;
    }

    /** Names the look in the picker footer and presses Enter. */
    function saveAs(startLabel: string, name: string): void {
      footerButton(startLabel).click();
      fixture.detectChanges();
      const field: HTMLInputElement | null =
        fixture.nativeElement.querySelector('input[aria-label="Preset name"]');
      if (field === null) {
        throw new Error('preset name field not rendered');
      }
      field.value = name;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
    }

    /** Opens the picker menu and returns the saved-look row with this name. */
    function savedRow(name: string): HTMLLIElement {
      presetCard('JWST'); // opens the menu
      const rows: NodeListOf<HTMLLIElement> =
        fixture.nativeElement.querySelectorAll('.preset-custom-row');
      const match = Array.from(rows).find((row) => row.textContent?.includes(name));
      if (match === undefined) {
        throw new Error(`saved look "${name}" not listed`);
      }
      return match;
    }

    it('should not mark the default look as edited', () => {
      expect(isEditedShown()).toBeFalse();
      expect(fixture.nativeElement.querySelector('.preset-footer')).toBeNull();
    });

    it('should mark a built-in as edited once a slider moves, and clear it when moved back', () => {
      dragSliderLabelled('Length', '2');
      expect(isEditedShown()).toBeTrue();

      dragSliderLabelled('Length', String(CONTROLS.length.initial));
      expect(isEditedShown()).toBeFalse();
    });

    it('should not mark a freshly picked built-in as edited', () => {
      presetCard('JWST').click();
      fixture.detectChanges();

      expect(isEditedShown()).toBeFalse();
    });

    it('should mark a built-in as edited when its arm count changes', () => {
      presetCard('JWST').click();
      fixture.detectChanges();

      spikeCountTab('4 spikes').click();
      fixture.detectChanges();

      expect(isEditedShown()).toBeTrue();
    });

    it('should save the look on screen through the custom preset service', () => {
      const saveSpy = spyOn(presets, 'save').and.callThrough();
      dragSliderLabelled('Length', '2');
      const look = editor.look();

      saveAs('Save as new look', 'Long arms');

      expect(saveSpy).toHaveBeenCalledOnceWith('Long arms', look);
      const saved = presets.findByName('Long arms');
      expect(saved).not.toBeNull();
      expect(editor.customPresetId()).toBe(saved?.id ?? 'missing');
      expect(isEditedShown()).toBeFalse();
      expect(pickerTrigger().textContent).toContain('Long arms');
    });

    it('should mark a saved look as edited after a change, and clear it after Update', () => {
      dragSliderLabelled('Length', '2');
      saveAs('Save as new look', 'Long arms');
      const updateSpy = spyOn(presets, 'update').and.callThrough();

      dragSliderLabelled('Rotation', '30');
      expect(isEditedShown()).toBeTrue();
      const id = editor.customPresetId();
      const look = editor.look();

      footerButton('Update').click();
      fixture.detectChanges();

      expect(updateSpy).toHaveBeenCalledOnceWith(id ?? 'missing', look);
      expect(presets.find(id)?.look.controls.rotation).toBe(30);
      expect(isEditedShown()).toBeFalse();
    });

    it('should apply a saved look picked from the menu without marking it edited', () => {
      dragSliderLabelled('Length', '2');
      saveAs('Save as new look', 'Long arms');
      dragSliderLabelled('Length', String(CONTROLS.length.initial));
      expect(isEditedShown()).toBeTrue();

      savedRow('Long arms').querySelector<HTMLButtonElement>('button.preset-option')?.click();
      fixture.detectChanges();

      expect(editor.controls.length()).toBe(2);
      expect(isEditedShown()).toBeFalse();
    });

    it('should delete a saved look through the service and keep the look on screen', () => {
      dragSliderLabelled('Length', '2');
      saveAs('Save as new look', 'Long arms');
      const id = editor.customPresetId();
      const removeSpy = spyOn(presets, 'remove').and.callThrough();

      savedRow('Long arms').querySelector<HTMLButtonElement>('button.preset-delete')?.click();
      fixture.detectChanges();
      savedRow('Long arms').querySelector<HTMLButtonElement>('button.preset-delete')?.click();
      fixture.detectChanges();

      expect(removeSpy).toHaveBeenCalledOnceWith(id ?? 'missing');
      expect(presets.presets()).toEqual([]);
      expect(editor.customPresetId()).toBeNull();
      expect(editor.controls.length()).toBe(2);
    });
  });
});
