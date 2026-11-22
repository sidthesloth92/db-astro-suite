import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import { AnnotationPaletteService } from '../../services/annotation-palette.service';
import { CardDataService } from '../../services/card-data.service';
import type { ImageAnnotation } from '../../models/annotation.models';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { ANONYMOUS_STAR_RADIUS_SCALE } from '../../utils/annotation-star.constants';
import { AnnotationSelectedPanelComponent } from './annotation-selected-panel.component';

/** Test palette: a known colour per kind, standing in for the theme tokens. */
const PALETTE: Record<ColoredAnnotationKind, string> = {
  galaxy: '#000001',
  'open-cluster': '#000002',
  'globular-cluster': '#000003',
  'planetary-nebula': '#000004',
  nebula: '#000005',
  quasar: '#000006',
  star: '#000007',
  'galaxy-cluster': '#000008',
};

function makeAnalyticsStub(): Record<string, jasmine.Spy> {
  return new Proxy({} as Record<string, jasmine.Spy>, {
    get(target, prop: string) {
      if (!target[prop]) {
        target[prop] = jasmine.createSpy(prop);
      }
      return target[prop];
    },
  });
}

describe('AnnotationSelectedPanelComponent', () => {
  let svc: CardDataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnnotationSelectedPanelComponent],
      providers: [
        { provide: AnalyticsService, useValue: makeAnalyticsStub() },
        {
          provide: AnnotationPaletteService,
          useValue: {
            kindStyles: () =>
              buildKindStyles((kind) => ({ color: PALETTE[kind], labelColor: PALETTE[kind] })),
          },
        },
      ],
    }).compileComponents();
    svc = TestBed.inject(CardDataService);
  });

  it('shows an empty state when no annotation is selected', () => {
    const fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
    fixture.detectChanges();
    const empty = fixture.nativeElement.querySelector('.empty');
    expect(empty).toBeTruthy();
  });

  it('renders the selected annotation label in the Label input', () => {
    const ann: ImageAnnotation = {
      id: 'a',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'NGC 1234',
      visible: true,
      source: 'custom',
    };
    svc.addAnnotation(ann);
    const fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
    fixture.detectChanges();
    const labelInput = fixture.nativeElement.querySelector('.label-input') as HTMLInputElement;
    expect(labelInput?.value).toBe('NGC 1234');
  });

  it('reverts every per-annotation override on revertOverrides()', () => {
    const ann: ImageAnnotation = {
      id: 'a',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'Tmp',
      visible: true,
      source: 'custom',
      style: { color: '#ff0000', thickness: 4, customLabel: 'Custom' },
    };
    svc.addAnnotation(ann);
    const fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.revertOverrides();
    const updated = svc.stellarMapData().annotations.find((a) => a.id === 'a');
    expect(updated?.style).toBeUndefined();
  });

  it('clears a single field on clearField()', () => {
    const ann: ImageAnnotation = {
      id: 'a',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'Tmp',
      visible: true,
      source: 'custom',
      style: { color: '#ff0000', thickness: 4 },
    };
    svc.addAnnotation(ann);
    const fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.clearField('color');
    const updated = svc.stellarMapData().annotations.find((a) => a.id === 'a');
    expect(updated?.style?.color).toBeUndefined();
    expect(updated?.style?.thickness).toBe(4);
  });

  describe('type colours', () => {
    /** Global colours for these cases: test values, not palette colours. */
    const GLOBAL_RING = '#0000aa';
    const GLOBAL_TEXT = '#0000bb';

    const galaxy: ImageAnnotation = {
      id: 'm81',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'M 81',
      name: 'M 81',
      visible: true,
      source: 'local',
      catalog: 'M',
      type: 'G',
    };
    const otherGalaxy: ImageAnnotation = { ...galaxy, id: 'm82', label: 'M 82', name: 'M 82' };
    const customCircle: ImageAnnotation = {
      id: 'custom-1',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'Custom',
      visible: true,
      source: 'custom',
    };

    let fixture: ComponentFixture<AnnotationSelectedPanelComponent>;
    let root: HTMLElement;

    /** Adds the annotations, selects the first one and renders the panel. */
    function mount(...annotations: ImageAnnotation[]): void {
      svc.updateGlobalAnnotationSettings({ color: GLOBAL_RING, labelColor: GLOBAL_TEXT });
      for (const annotation of annotations) {
        svc.addAnnotation(annotation);
      }
      svc.selectAnnotation(annotations[0].id);
      fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    }

    /** The native colour input of a picker, found by its accessible name. */
    function picker(name: 'Circle color' | 'Label color'): HTMLInputElement {
      const input = root.querySelector<HTMLInputElement>(
        `input[type="color"][aria-label="${name}"]`,
      );
      if (!input) {
        throw new Error(`No picker labelled "${name}"`);
      }
      return input;
    }

    /** Picks a colour, as the native picker would. */
    function pick(name: 'Circle color' | 'Label color', hex: string): void {
      const input = picker(name);
      input.value = hex;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    /** The "Apply to all <type>" actions currently offered, in document order. */
    function applyButtons(): HTMLButtonElement[] {
      return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter((button) =>
        button.textContent?.trim().startsWith('Apply to all'),
      );
    }

    /** Titles of the revert chips that sit next to a colour field. */
    function colorChipTitles(): string[] {
      return Array.from(root.querySelectorAll<HTMLButtonElement>('button.use-global-chip'))
        .map((chip) => chip.title)
        .filter((title) => title.toLowerCase().includes('color'));
    }

    function stored(id: string): ImageAnnotation | undefined {
      return svc.stellarMapData().annotations.find((a) => a.id === id);
    }

    it('should show the type colour for an object that has no colour of its own', () => {
      mount(galaxy);

      expect(picker('Circle color').value).toBe(PALETTE.galaxy);
      expect(picker('Label color').value).toBe(PALETTE.galaxy);
    });

    it('should show the ring and the label colour of the type separately', () => {
      mount(galaxy);
      svc.updateKindColorField('galaxy', 'labelColor', '#112233');
      fixture.detectChanges();

      expect(picker('Circle color').value).toBe(PALETTE.galaxy);
      expect(picker('Label color').value).toBe('#112233');
    });

    it('should show the global colour for a custom circle, which has no type colour', () => {
      mount(customCircle);

      expect(picker('Circle color').value).toBe(GLOBAL_RING);
      expect(picker('Label color').value).toBe(GLOBAL_TEXT);
    });

    it("should show the object's own colour when it has one", () => {
      mount({ ...galaxy, style: { color: '#123456', labelColor: '#654321' } });

      expect(picker('Circle color').value).toBe('#123456');
      expect(picker('Label color').value).toBe('#654321');
    });

    it('should change only the selected object when a colour is picked', () => {
      mount(galaxy, otherGalaxy);
      const kindStylesBefore = svc.stellarMapData().kindStyles;

      pick('Circle color', '#123456');

      expect(stored('m81')?.style?.color).toBe('#123456');
      expect(stored('m82')?.style).toBeUndefined();
      expect(svc.stellarMapData().kindStyles).toEqual(kindStylesBefore);
      expect(svc.stellarMapData().globalAnnotationSettings.color).toBe(GLOBAL_RING);
    });

    it('should not offer "Apply to all" while the object follows its type colour', () => {
      mount(galaxy);

      expect(applyButtons()).toEqual([]);
    });

    it('should offer "Apply to all galaxies" once the circle colour is overridden', () => {
      mount(galaxy);

      pick('Circle color', '#123456');

      const buttons = applyButtons();
      expect(buttons.length).toBe(1);
      expect(buttons[0].textContent?.trim()).toBe('Apply to all galaxies');
      expect(buttons[0].type).toBe('button');
    });

    it('should offer the action for the label colour only when the label colour is overridden', () => {
      mount(galaxy);

      pick('Label color', '#654321');

      const buttons = applyButtons();
      expect(buttons.length).toBe(1);
      expect(buttons[0].closest('dba-ui-inspector-section')?.textContent).toContain('Text plate');
    });

    it('should name the type of the selected object in the action', () => {
      mount({
        ...galaxy,
        id: 'vega',
        type: 'Star',
        commonName: 'Vega',
        style: { color: '#123456' },
      });
      expect(applyButtons()[0].textContent?.trim()).toBe('Apply to all stars');

      svc.addAnnotation({ ...galaxy, id: 'm57', type: 'PN', style: { color: '#123456' } });
      fixture.detectChanges();
      expect(applyButtons()[0].textContent?.trim()).toBe('Apply to all planetary nebulae');
    });

    it('should not offer the action for a custom circle, even with its own colour', () => {
      mount({ ...customCircle, style: { color: '#123456', labelColor: '#654321' } });

      expect(applyButtons()).toEqual([]);
    });

    it('should give the type the circle colour and clear the object override when applied', () => {
      mount(galaxy);
      pick('Circle color', '#123456');

      applyButtons()[0].click();
      fixture.detectChanges();

      expect(svc.stellarMapData().kindStyles.galaxy).toEqual({
        color: '#123456',
        labelColor: PALETTE.galaxy,
      });
      expect(stored('m81')?.style?.color).toBeUndefined();
      expect(picker('Circle color').value).toBe('#123456');
      expect(applyButtons()).toEqual([]);
      expect(colorChipTitles()).toEqual([]);
    });

    it('should give the type the label colour only when the label action is applied', () => {
      mount(galaxy);
      pick('Label color', '#654321');

      applyButtons()[0].click();
      fixture.detectChanges();

      expect(svc.stellarMapData().kindStyles.galaxy).toEqual({
        color: PALETTE.galaxy,
        labelColor: '#654321',
      });
      expect(stored('m81')?.style?.labelColor).toBeUndefined();
      expect(picker('Label color').value).toBe('#654321');
    });

    it('should keep the other overrides of the object when one colour is applied to its type', () => {
      mount({ ...galaxy, style: { color: '#123456', labelColor: '#654321', thickness: 4 } });

      applyButtons()[0].click();
      fixture.detectChanges();

      expect(stored('m81')?.style).toEqual({ labelColor: '#654321', thickness: 4 });
      expect(applyButtons().length).toBe(1);
    });

    it("should leave other objects' own colours and other types alone when applied", () => {
      mount(galaxy, { ...otherGalaxy, style: { color: '#00ff00' } });
      pick('Circle color', '#123456');

      applyButtons()[0].click();

      expect(stored('m82')?.style?.color).toBe('#00ff00');
      const styles = svc.stellarMapData().kindStyles;
      expect(styles.nebula.color).toBe(PALETTE.nebula);
      expect(styles.star.color).toBe(PALETTE.star);
      expect(svc.stellarMapData().globalAnnotationSettings.color).toBe(GLOBAL_RING);
    });

    it('should title the revert chips "Use type color" for an object that has a type', () => {
      mount({ ...galaxy, style: { color: '#123456', labelColor: '#654321' } });

      expect(colorChipTitles()).toEqual(['Use type color', 'Use type color']);
    });

    it('should keep the global wording on the revert chips of a custom circle', () => {
      mount({ ...customCircle, style: { color: '#123456', labelColor: '#654321' } });

      expect(colorChipTitles()).toEqual(['Use global circle color', 'Use global label color']);
    });

    it('should fall back to the type colour when the override is reverted with the chip', () => {
      mount({ ...galaxy, style: { color: '#123456' } });
      const chip = root.querySelector<HTMLButtonElement>(
        'button.use-global-chip[title="Use type color"]',
      );
      if (!chip) {
        throw new Error('No "Use type color" chip');
      }

      chip.click();
      fixture.detectChanges();

      expect(stored('m81')?.style).toBeUndefined();
      expect(picker('Circle color').value).toBe(PALETTE.galaxy);
    });

    it('should show the size an anonymous star is drawn at, smaller than its catalogue radius', () => {
      mount({
        id: 'gaia',
        xPercent: 50,
        yPercent: 50,
        radiusDb: 8,
        label: 'Gaia DR3 1',
        name: 'Gaia DR3 1',
        visible: true,
        source: 'local',
        type: 'Star',
      });

      expect(fixture.componentInstance.effectiveRadius()).toBe(8 * ANONYMOUS_STAR_RADIUS_SCALE);
    });
  });

  describe('show-label switch', () => {
    /** An anonymous survey star: neither named nor HD catalogued. */
    const fieldStar: ImageAnnotation = {
      id: 'gaia',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 8,
      label: 'Gaia DR3 1',
      name: 'Gaia DR3 1',
      visible: true,
      source: 'local',
      type: 'Star',
    };
    const namedStar: ImageAnnotation = {
      ...fieldStar,
      id: 'vega',
      label: 'Vega',
      name: '* alf Lyr',
      commonName: 'Vega',
    };
    const galaxy: ImageAnnotation = {
      ...fieldStar,
      id: 'm81',
      label: 'M 81',
      name: 'M 81',
      catalog: 'M',
      type: 'G',
    };

    let fixture: ComponentFixture<AnnotationSelectedPanelComponent>;
    let root: HTMLElement;

    /** Sets the global show-labels toggle, adds the annotation (which selects it) and renders the panel. */
    function mount(annotation: ImageAnnotation, isGlobalOn = true): void {
      svc.updateGlobalAnnotationSettings({ showLabels: isGlobalOn });
      svc.addAnnotation(annotation);
      fixture = TestBed.createComponent(AnnotationSelectedPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    }

    /** The "Show label" switch, found by its role and accessible name. */
    function showLabelSwitch(): HTMLButtonElement {
      const button = root.querySelector<HTMLButtonElement>(
        'button[role="switch"][aria-label="Show label"]',
      );
      if (!button) {
        throw new Error('No "Show label" switch');
      }
      return button;
    }

    /** The state the switch announces. */
    function isSwitchOn(): boolean {
      return showLabelSwitch().getAttribute('aria-checked') === 'true';
    }

    /** Toggles the switch, as a click would. */
    function toggle(): void {
      showLabelSwitch().click();
      fixture.detectChanges();
    }

    /** The revert chip of the Show label field, shown only while the field is overridden. */
    function revertChip(): HTMLButtonElement | null {
      return root.querySelector<HTMLButtonElement>(
        'button.use-global-chip[title="Use global show-labels"]',
      );
    }

    function storedShowLabel(id: string): boolean | undefined {
      return svc.stellarMapData().annotations.find((a) => a.id === id)?.style?.showLabel;
    }

    it('should read off for a selected anonymous star that has no override', () => {
      mount(fieldStar);

      expect(svc.selectedAnnotationId()).toBe('gaia');
      expect(isSwitchOn()).toBeFalse();
      expect(revertChip()).toBeNull();
    });

    it('should pin the label of an anonymous star with a single toggle', () => {
      mount(fieldStar);

      toggle();

      expect(storedShowLabel('gaia')).toBeTrue();
      expect(isSwitchOn()).toBeTrue();
      expect(revertChip()).not.toBeNull();
    });

    it('should keep an anonymous star off while labels are globally off, and still pin it with one toggle', () => {
      mount(fieldStar, false);
      expect(isSwitchOn()).toBeFalse();

      toggle();

      expect(storedShowLabel('gaia')).toBeTrue();
      expect(isSwitchOn()).toBeTrue();
    });

    for (const annotation of [namedStar, galaxy]) {
      it(`should follow the global setting for ${annotation.label}`, () => {
        mount(annotation);
        expect(isSwitchOn()).toBeTrue();
        expect(revertChip()).toBeNull();

        svc.updateGlobalAnnotationSettings({ showLabels: false });
        fixture.detectChanges();

        expect(isSwitchOn()).toBeFalse();
        expect(storedShowLabel(annotation.id)).toBeUndefined();
      });

      it(`should hide the label of ${annotation.label} with a single toggle`, () => {
        mount(annotation);

        toggle();

        expect(storedShowLabel(annotation.id)).toBeFalse();
        expect(isSwitchOn()).toBeFalse();
      });
    }

    it('should let an explicit override win over the anonymous-star rule', () => {
      mount({ ...fieldStar, style: { showLabel: true } }, false);

      expect(isSwitchOn()).toBeTrue();
    });

    it('should let an explicit override win over the global setting', () => {
      mount({ ...galaxy, style: { showLabel: false } });
      expect(isSwitchOn()).toBeFalse();

      svc.updateAnnotationStyle('m81', { showLabel: true });
      svc.updateGlobalAnnotationSettings({ showLabels: false });
      fixture.detectChanges();

      expect(isSwitchOn()).toBeTrue();
    });

    it('should return an anonymous star to its unpinned state when the override is cleared with the chip', () => {
      mount({ ...fieldStar, style: { showLabel: true } });
      const chip = revertChip();
      if (!chip) {
        throw new Error('No revert chip on the Show label field');
      }

      chip.click();
      fixture.detectChanges();

      expect(storedShowLabel('gaia')).toBeUndefined();
      expect(isSwitchOn()).toBeFalse();
      expect(revertChip()).toBeNull();
    });
  });
});
