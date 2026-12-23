import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DEEP_SKY_MAGNITUDE_ALL } from '../../constants/annotation-magnitude.constants';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import type { AnnotationFilters } from '../../models/card-data.model';
import { AnnotationPaletteService } from '../../services/annotation-palette.service';
import { CardDataService } from '../../services/card-data.service';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { AnnotationFiltersPanelComponent } from './annotation-filters-panel.component';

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
  'supernova-remnant': '#000009',
};

/** Accessible name of the swatch of each kind. */
const SWATCH_LABELS: Record<ColoredAnnotationKind, string> = {
  galaxy: 'Color for galaxies',
  'open-cluster': 'Color for open clusters',
  'globular-cluster': 'Color for globular clusters',
  'planetary-nebula': 'Color for planetary nebulae',
  nebula: 'Color for nebulae',
  quasar: 'Color for quasars',
  star: 'Color for stars',
  'galaxy-cluster': 'Color for galaxy clusters',
  'supernova-remnant': 'Color for supernova remnants',
};

describe('AnnotationFiltersPanelComponent', () => {
  let svc: CardDataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnnotationFiltersPanelComponent],
      providers: [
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
    // A label style that colours by type, so every type starts on its own
    // test palette colour (the default style gives every type one colour).
    svc.setLabelStyle('signal');
  });

  it('toggles a filter when the corresponding checkbox is clicked', () => {
    const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
    fixture.detectChanges();
    const initial = svc.stellarMapData().filters.showMessier;
    fixture.componentInstance.toggle('showMessier');
    expect(svc.stellarMapData().filters.showMessier).toBe(!initial);
  });

  it('updates max magnitude via the slider', () => {
    const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.setMaxMagnitude(11);
    expect(svc.stellarMapData().filters.maxStarMagnitude).toBe(11);
  });

  it('toggles the "named objects only" declutter filter', () => {
    const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
    fixture.detectChanges();
    const initial = svc.stellarMapData().filters.onlyNamed;
    fixture.componentInstance.toggle('onlyNamed');
    expect(svc.stellarMapData().filters.onlyNamed).toBe(!initial);
  });

  it('toggles global label/magnitude/distance visibility via the Display section', () => {
    const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
    fixture.detectChanges();

    const labels = svc.stellarMapData().globalAnnotationSettings.showLabels;
    fixture.componentInstance.toggleGlobal('showLabels');
    expect(svc.stellarMapData().globalAnnotationSettings.showLabels).toBe(!labels);

    const distance = svc.stellarMapData().globalAnnotationSettings.showDistance;
    fixture.componentInstance.toggleGlobal('showDistance');
    expect(svc.stellarMapData().globalAnnotationSettings.showDistance).toBe(!distance);
  });

  describe('toggle tiles', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    function tiles(): HTMLButtonElement[] {
      return Array.from(root.querySelectorAll<HTMLButtonElement>('button.check'));
    }

    function tile(label: string): HTMLButtonElement {
      const found = tiles().find((button) => button.textContent?.trim() === label);
      if (!found) {
        throw new Error(`No tile labelled "${label}"`);
      }
      return found;
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should expose the state of every tile through aria-pressed', () => {
      expect(tiles().length).toBe(22);
      for (const button of tiles()) {
        const label = button.textContent?.trim() ?? '';
        const pressed = button.getAttribute('aria-pressed');
        expect(['true', 'false']).withContext(label).toContain(pressed ?? '');
        expect(pressed).withContext(label).toBe(String(button.classList.contains('is-on')));
      }
    });

    it('should read pressed for the tiles that start on, and not pressed for the ones that start off', () => {
      const pressed = (label: string): string | null => tile(label).getAttribute('aria-pressed');

      expect(pressed('Show labels')).toBe('true');
      expect(pressed('In my image only')).toBe('true');
      expect(pressed('Galaxies')).toBe('true');
      expect(pressed('Messier')).toBe('true');
      expect(pressed('Named Stars')).toBe('true');
      expect(pressed('Show magnitudes')).toBe('true');
      expect(pressed('Show distance')).toBe('true');
      expect(pressed('Named objects only')).toBe('false');
      expect(pressed('Unnamed Survey Stars')).toBe('false');
      expect(pressed('Quasars')).toBe('false');
    });

    it('should follow a filter tile and a display tile as they are clicked', () => {
      for (const label of ['Quasars', 'Show distance', 'Galaxies', 'Galaxy Clusters']) {
        const before = tile(label).getAttribute('aria-pressed');

        tile(label).click();
        fixture.detectChanges();

        expect(tile(label).getAttribute('aria-pressed'))
          .withContext(label)
          .toBe(before === 'true' ? 'false' : 'true');
        expect(tile(label).classList.contains('is-on'))
          .withContext(label)
          .toBe(before !== 'true');
      }
    });

    it('should keep every tile a plain button named by its label', () => {
      for (const button of tiles()) {
        expect(button.type).toBe('button');
        expect(button.getAttribute('aria-label')).toBeNull();
        expect(button.querySelector('.lbl')?.textContent?.trim().length).toBeGreaterThan(0);
      }
    });
  });

  describe('"Show distance" tooltip', () => {
    afterEach(() => {
      document.querySelectorAll('[role="tooltip"]').forEach((tip) => tip.remove());
    });

    it('should explain that a ~ marks an estimated distance', () => {
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      const button = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.check'),
      ).find((candidate) => candidate.textContent?.trim() === 'Show distance');

      // A touch tap opens the tooltip at once (there is no hover on a phone).
      button?.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
      button?.dispatchEvent(new MouseEvent('click'));

      expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
        'Show the distance in light-years beneath each label, when known. A ~ marks an estimated distance.',
      );
      fixture.destroy();
    });
  });

  describe('default view', () => {
    function tile(root: HTMLElement, label: string): HTMLButtonElement | undefined {
      return Array.from(root.querySelectorAll<HTMLButtonElement>('button.check')).find(
        (button) => button.textContent?.trim() === label,
      );
    }

    it('should leave "Named objects only" off so survey-number galaxies show', () => {
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      const named = tile(fixture.nativeElement, 'Named objects only');
      expect(named?.classList.contains('is-on')).toBeFalse();
    });

    it('should leave Unnamed Survey Stars and Quasars off, and the other types on', () => {
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(tile(root, 'Unnamed Survey Stars')?.classList.contains('is-on')).toBeFalse();
      expect(tile(root, 'Quasars')?.classList.contains('is-on')).toBeFalse();
      expect(tile(root, 'Named Stars')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'HD Stars')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'Galaxies')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'Nebulae')?.classList.contains('is-on')).toBeTrue();
    });
  });

  describe('"In my image only"', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** A toggle tile of the panel, found by its visible label. */
    function tile(label: string): HTMLButtonElement {
      const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button.check')).find(
        (button) => button.textContent?.trim() === label,
      );
      if (!found) {
        throw new Error(`No tile labelled "${label}"`);
      }
      return found;
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    afterEach(() => {
      fixture.destroy();
      document.querySelectorAll('[role="tooltip"]').forEach((tip) => tip.remove());
    });

    it('should be on by default', () => {
      expect(svc.stellarMapData().filters.onlyDetected).toBeTrue();
      expect(tile('In my image only').classList.contains('is-on')).toBeTrue();
      expect(tile('In my image only').getAttribute('aria-pressed')).toBe('true');
    });

    it('should sit in the Display section right after "Named objects only"', () => {
      const labels = Array.from(
        root.querySelectorAll('dba-ui-inspector-section')[0].querySelectorAll('button.check'),
      ).map((button) => button.textContent?.trim());

      expect(labels).toEqual([
        'Show labels',
        'Show magnitudes',
        'Show distance',
        'Named objects only',
        'In my image only',
      ]);
    });

    it('should switch the filter off when clicked, and on again on a second click', () => {
      tile('In my image only').click();
      fixture.detectChanges();

      expect(svc.stellarMapData().filters.onlyDetected).toBeFalse();
      expect(tile('In my image only').classList.contains('is-on')).toBeFalse();
      expect(tile('In my image only').getAttribute('aria-pressed')).toBe('false');

      tile('In my image only').click();
      fixture.detectChanges();

      expect(svc.stellarMapData().filters.onlyDetected).toBeTrue();
      expect(tile('In my image only').getAttribute('aria-pressed')).toBe('true');
    });

    it('should leave every other filter as it is', () => {
      const before = svc.stellarMapData().filters;

      tile('In my image only').click();

      expect(svc.stellarMapData().filters).toEqual({ ...before, onlyDetected: false });
    });

    it('should explain what it hides in its tooltip', () => {
      const button = tile('In my image only');

      // A touch tap opens the tooltip at once (there is no hover on a phone).
      button.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
      button.dispatchEvent(new MouseEvent('click'));

      expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
        'Hide faint galaxies and quasars that the catalogue lists here but that do not show in your picture.',
      );
    });
  });

  describe('field star labels', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** The button beside Field Stars, found by the accessible name it carries. */
    function labelsButton(action: 'Show' | 'Hide'): HTMLButtonElement | null {
      return root.querySelector<HTMLButtonElement>(
        `button[aria-label="${action} labels on unnamed survey stars"]`,
      );
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should not offer the labels button while Unnamed Survey Stars is off', () => {
      expect(labelsButton('Show')).toBeNull();
      expect(labelsButton('Hide')).toBeNull();
    });

    it('should offer "Show labels" once Unnamed Survey Stars is on, with labels still off', () => {
      fixture.componentInstance.toggle('showFieldStars');
      fixture.detectChanges();

      expect(labelsButton('Show')?.textContent?.trim()).toBe('Show labels');
      expect(svc.stellarMapData().globalAnnotationSettings.showFieldStarLabels).toBeFalse();
    });

    it('should switch field star labels on and read "Hide labels" when clicked', () => {
      fixture.componentInstance.toggle('showFieldStars');
      fixture.detectChanges();

      labelsButton('Show')?.click();
      fixture.detectChanges();

      expect(svc.stellarMapData().globalAnnotationSettings.showFieldStarLabels).toBeTrue();
      expect(labelsButton('Hide')?.textContent?.trim()).toBe('Hide labels');
      expect(labelsButton('Show')).toBeNull();
    });

    it('should switch field star labels off again on a second click', () => {
      fixture.componentInstance.toggle('showFieldStars');
      fixture.detectChanges();
      labelsButton('Show')?.click();
      fixture.detectChanges();

      labelsButton('Hide')?.click();
      fixture.detectChanges();

      expect(svc.stellarMapData().globalAnnotationSettings.showFieldStarLabels).toBeFalse();
      expect(labelsButton('Show')).not.toBeNull();
    });

    it('should leave the filters and the Display "Show labels" setting untouched', () => {
      fixture.componentInstance.toggle('showFieldStars');
      fixture.detectChanges();
      const filtersBefore = svc.stellarMapData().filters;
      const labelsBefore = svc.stellarMapData().globalAnnotationSettings.showLabels;

      labelsButton('Show')?.click();

      expect(svc.stellarMapData().filters).toEqual(filtersBefore);
      expect(svc.stellarMapData().globalAnnotationSettings.showLabels).toBe(labelsBefore);
    });
  });

  describe('type colour swatches', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** The native colour input of a kind's swatch, found by its accessible name. */
    function swatch(kind: ColoredAnnotationKind): HTMLInputElement {
      const input = root.querySelector<HTMLInputElement>(
        `input[type="color"][aria-label="${SWATCH_LABELS[kind]}"]`,
      );
      if (!input) {
        throw new Error(`No swatch labelled "${SWATCH_LABELS[kind]}"`);
      }
      return input;
    }

    /** Picks a colour in a kind's swatch, as the native picker would. */
    function pick(kind: ColoredAnnotationKind, hex: string): void {
      const input = swatch(kind);
      input.value = hex;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function resetButton(): HTMLButtonElement {
      const button = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
        (candidate) => candidate.textContent?.trim() === 'Reset type colors',
      );
      if (!button) {
        throw new Error('No "Reset type colors" button');
      }
      return button;
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should show one swatch for every object type, for stars and for galaxy clusters', () => {
      const kinds = Object.keys(SWATCH_LABELS) as ColoredAnnotationKind[]; // keys of a Record keyed by kind
      for (const kind of kinds) {
        expect(swatch(kind)).withContext(kind).toBeTruthy();
      }
      expect(root.querySelectorAll('input[type="color"]').length).toBe(kinds.length);
    });

    it('should show each swatch in the colour of its type', () => {
      expect(swatch('galaxy').value).toBe(PALETTE.galaxy);
      expect(swatch('planetary-nebula').value).toBe(PALETTE['planetary-nebula']);
      expect(swatch('star').value).toBe(PALETTE.star);
    });

    it('should render the swatches without a hex readout', () => {
      expect(root.querySelector('dba-ui-color-swatch-input .hex')).toBeNull();
    });

    it('should place each swatch beside its checkbox, never inside the checkbox button', () => {
      const hosts = Array.from(root.querySelectorAll('dba-ui-color-swatch-input'));
      expect(hosts.length).toBeGreaterThan(0);
      for (const host of hosts) {
        expect(host.closest('button')).toBeNull();
      }
      expect(root.querySelector('button input, button button, button label')).toBeNull();
    });

    it('should pair the galaxies swatch with the Galaxies checkbox in the same tile', () => {
      const cell = swatch('galaxy').closest('.check-cell');
      expect(cell?.querySelector('button.check')?.textContent?.trim()).toBe('Galaxies');
    });

    it('should pair the galaxy clusters swatch with the Galaxy Clusters checkbox', () => {
      const cell = swatch('galaxy-cluster').closest('.check-cell');
      expect(cell?.querySelector('button.check')?.textContent?.trim()).toBe('Galaxy Clusters');
    });

    it('should keep every swatch reachable by keyboard', () => {
      for (const input of Array.from(root.querySelectorAll<HTMLInputElement>('input[type="color"]'))) {
        expect(input.tabIndex).toBe(0);
        expect(input.disabled).toBeFalse();
      }
    });

    it('should set the ring and label colour of a type when its swatch is picked', () => {
      pick('galaxy', '#123456');

      expect(svc.stellarMapData().kindStyles.galaxy).toEqual({
        color: '#123456',
        labelColor: '#123456',
      });
      expect(swatch('galaxy').value).toBe('#123456');
    });

    it('should change only the picked type', () => {
      pick('nebula', '#123456');

      const styles = svc.stellarMapData().kindStyles;
      expect(styles.nebula.color).toBe('#123456');
      expect(styles.galaxy.color).toBe(PALETTE.galaxy);
      expect(styles['planetary-nebula'].color).toBe(PALETTE['planetary-nebula']);
    });

    it('should set the star colour from the Stars section swatch', () => {
      pick('star', '#abcdef');

      expect(svc.stellarMapData().kindStyles.star.color).toBe('#abcdef');
    });

    it('should not toggle the filter when a swatch is used', () => {
      const before = svc.stellarMapData().filters;

      swatch('galaxy').click();
      pick('galaxy', '#123456');

      expect(svc.stellarMapData().filters).toEqual(before);
    });

    it('should offer "Reset type colors" as a real button', () => {
      const button = resetButton();
      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
    });

    it('should restore every type colour when "Reset type colors" is clicked', () => {
      pick('galaxy', '#123456');
      pick('star', '#abcdef');

      resetButton().click();
      fixture.detectChanges();

      const styles = svc.stellarMapData().kindStyles;
      expect(styles.galaxy).toEqual({ color: PALETTE.galaxy, labelColor: PALETTE.galaxy });
      expect(styles.star).toEqual({ color: PALETTE.star, labelColor: PALETTE.star });
      expect(swatch('galaxy').value).toBe(PALETTE.galaxy);
    });

    it('should leave the filters as they are when the colours are reset', () => {
      fixture.componentInstance.toggle('showQuasars');
      const before = svc.stellarMapData().filters;

      resetButton().click();

      expect(svc.stellarMapData().filters).toEqual(before);
    });
  });

  describe('"Deep-sky max magnitude" slider', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** The native range input of a magnitude slider, found by its accessible name. */
    function slider(name: string): HTMLInputElement {
      const input = root.querySelector<HTMLInputElement>(`input[type="range"][aria-label="${name}"]`);
      if (!input) {
        throw new Error(`No slider named "${name}"`);
      }
      return input;
    }

    /** The value shown beside the label of a magnitude slider. */
    function readout(name: string): string {
      const label = Array.from(root.querySelectorAll('.mag-label')).find(
        (candidate) => candidate.textContent?.trim() === name,
      );
      return label?.parentElement?.querySelector('.mag-value')?.textContent?.trim() ?? '';
    }

    /** Moves a slider to a value, as dragging its handle would. */
    function drag(name: string, value: number): void {
      const input = slider(name);
      input.value = String(value);
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should start on its top stop and read "All"', () => {
      expect(svc.stellarMapData().filters.maxDeepSkyMagnitude).toBe(DEEP_SKY_MAGNITUDE_ALL);
      expect(slider('Deep-sky max magnitude').value).toBe(String(DEEP_SKY_MAGNITUDE_ALL));
      expect(readout('Deep-sky max magnitude')).toBe('All');
    });

    it('should run from magnitude 0 to the "All" stop in half-magnitude steps', () => {
      const input = slider('Deep-sky max magnitude');

      expect(input.min).toBe('0');
      expect(input.max).toBe(String(DEEP_SKY_MAGNITUDE_ALL));
      expect(input.step).toBe('0.5');
    });

    it('should read the limit with one decimal below the top stop', () => {
      drag('Deep-sky max magnitude', 14);
      expect(readout('Deep-sky max magnitude')).toBe('14.0');

      drag('Deep-sky max magnitude', 12.5);
      expect(readout('Deep-sky max magnitude')).toBe('12.5');

      drag('Deep-sky max magnitude', 0);
      expect(readout('Deep-sky max magnitude')).toBe('0.0');
    });

    it('should read a number one step below the top stop', () => {
      drag('Deep-sky max magnitude', DEEP_SKY_MAGNITUDE_ALL - 0.5);

      expect(readout('Deep-sky max magnitude')).toBe('23.5');
    });

    it('should update the deep-sky limit of the filters when it is moved', () => {
      drag('Deep-sky max magnitude', 16.5);

      expect(svc.stellarMapData().filters.maxDeepSkyMagnitude).toBe(16.5);
      expect(slider('Deep-sky max magnitude').value).toBe('16.5');
    });

    it('should read "All" again when it is moved back to the top stop', () => {
      drag('Deep-sky max magnitude', 10);

      drag('Deep-sky max magnitude', DEEP_SKY_MAGNITUDE_ALL);

      expect(svc.stellarMapData().filters.maxDeepSkyMagnitude).toBe(DEEP_SKY_MAGNITUDE_ALL);
      expect(readout('Deep-sky max magnitude')).toBe('All');
    });

    it('should leave the star limit and every other filter as they are', () => {
      const before = svc.stellarMapData().filters;

      drag('Deep-sky max magnitude', 13);

      expect(svc.stellarMapData().filters).toEqual({ ...before, maxDeepSkyMagnitude: 13 });
      expect(readout('Star max magnitude')).toBe(before.maxStarMagnitude.toFixed(1));
    });

    it('should not move when the star slider is moved', () => {
      drag('Star max magnitude', 11.5);

      expect(svc.stellarMapData().filters.maxStarMagnitude).toBe(11.5);
      expect(svc.stellarMapData().filters.maxDeepSkyMagnitude).toBe(DEEP_SKY_MAGNITUDE_ALL);
      expect(readout('Deep-sky max magnitude')).toBe('All');
      expect(readout('Star max magnitude')).toBe('11.5');
    });

    it('should announce its value as the text shown beside it: "All" at the top stop, the number below it', () => {
      expect(slider('Deep-sky max magnitude').getAttribute('aria-valuetext')).toBe('All');

      drag('Deep-sky max magnitude', 14);

      expect(slider('Deep-sky max magnitude').getAttribute('aria-valuetext')).toBe('14.0');
      expect(readout('Deep-sky max magnitude')).toBe('14.0');
    });

    it('should stand on "All" for a filter state saved before the slider existed', () => {
      svc.stellarMapData.update((d) => {
        const { maxDeepSkyMagnitude: _removed, ...older } = d.filters;
        // An older saved state lacks the key, which the type cannot express.
        return { ...d, filters: older as AnnotationFilters };
      });

      expect(() => fixture.detectChanges()).not.toThrow();

      expect(readout('Deep-sky max magnitude')).toBe('All');
      expect(slider('Deep-sky max magnitude').value).toBe(String(DEEP_SKY_MAGNITUDE_ALL));
      expect(slider('Deep-sky max magnitude').getAttribute('aria-valuetext')).toBe('All');
    });

    it('should sit in the Display section, above the Stars section', () => {
      const display = root.querySelectorAll('dba-ui-inspector-section')[0];

      expect(display.contains(slider('Deep-sky max magnitude'))).toBeTrue();
      expect(display.contains(slider('Star max magnitude'))).toBeFalse();
    });
  });

  describe('"Use one color" and "Reset type colors"', () => {
    /** The Circle and Label colours of the Style panel in these tests. */
    const CIRCLE = '#112233';
    const LABEL = '#445566';

    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** A button of the panel, found by its visible text. */
    function button(text: string): HTMLButtonElement {
      const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
        (candidate) => candidate.textContent?.trim() === text,
      );
      if (!found) {
        throw new Error(`No "${text}" button`);
      }
      return found;
    }

    /** The colour every type swatch shows, by kind. */
    function swatchColors(): Record<string, string> {
      const colors: Record<string, string> = {};
      for (const [kind, label] of Object.entries(SWATCH_LABELS)) {
        colors[kind] =
          root.querySelector<HTMLInputElement>(`input[type="color"][aria-label="${label}"]`)?.value ?? '';
      }
      return colors;
    }

    function click(text: string): void {
      button(text).click();
      fixture.detectChanges();
    }

    beforeEach(() => {
      svc.updateGlobalAnnotationSettings({ color: CIRCLE, labelColor: LABEL });
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should offer "Use one color" as a toggle button that starts not pressed', () => {
      const toggle = button('Use one color');

      expect(toggle.type).toBe('button');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(toggle.classList.contains('is-on')).toBeFalse();
      expect(toggle.querySelector('dba-ui-icon')).toBeNull();
    });

    it('should sit with "Reset type colors" in the heading of the Object types section', () => {
      const section = button('Use one color').closest('dba-ui-inspector-section');

      expect(section?.querySelector('.title')?.textContent?.trim()).toBe('Object types');
      expect(section?.contains(button('Reset type colors'))).toBeTrue();
    });

    it('should read pressed once clicked, with a check mark', () => {
      click('Use one color');

      const toggle = button('Use one color');
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      expect(toggle.classList.contains('is-on')).toBeTrue();
      expect(toggle.querySelector('dba-ui-icon')).not.toBeNull();
    });

    it('should draw every type in the circle colour of the Style panel once clicked', () => {
      click('Use one color');

      const styles = svc.stellarMapData().kindStyles;
      expect(styles.galaxy).toEqual({ color: CIRCLE, labelColor: LABEL });
      expect(styles.star).toEqual({ color: CIRCLE, labelColor: LABEL });
      for (const [kind, color] of Object.entries(swatchColors())) {
        expect(color).withContext(kind).toBe(CIRCLE);
      }
    });

    it('should read not pressed again on a second click, with the type colours back', () => {
      click('Use one color');

      click('Use one color');

      expect(button('Use one color').getAttribute('aria-pressed')).toBe('false');
      expect(button('Use one color').classList.contains('is-on')).toBeFalse();
      expect(swatchColors()).toEqual(PALETTE);
    });

    it('should bring back a type colour that was picked before it was switched on', () => {
      svc.updateKindColor('nebula', '#abcdef');
      fixture.detectChanges();
      click('Use one color');

      click('Use one color');

      expect(swatchColors()).toEqual({ ...PALETTE, nebula: '#abcdef' });
    });

    it('should read not pressed once a type colour is picked while it is on', () => {
      click('Use one color');
      const input = root.querySelector<HTMLInputElement>(
        `input[type="color"][aria-label="${SWATCH_LABELS.galaxy}"]`,
      );
      if (!input) {
        throw new Error('No galaxies swatch');
      }

      input.value = '#abcdef';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(button('Use one color').getAttribute('aria-pressed')).toBe('false');
      expect(swatchColors()).toEqual({
        ...Object.fromEntries(Object.keys(PALETTE).map((kind) => [kind, CIRCLE])),
        galaxy: '#abcdef',
      });
    });

    it('should leave the filters as they are', () => {
      const before = svc.stellarMapData().filters;

      click('Use one color');
      click('Use one color');

      expect(svc.stellarMapData().filters).toEqual(before);
    });

    it('should switch "Use one color" off and restore every type colour when "Reset type colors" is clicked', () => {
      click('Use one color');

      click('Reset type colors');

      expect(button('Use one color').getAttribute('aria-pressed')).toBe('false');
      expect(swatchColors()).toEqual(PALETTE);
    });

    it('should leave "Use one color" off when "Reset type colors" is clicked while it is off', () => {
      click('Reset type colors');

      expect(button('Use one color').getAttribute('aria-pressed')).toBe('false');
      expect(swatchColors()).toEqual(PALETTE);
    });
  });

  describe('star, catalogue and type tiles', () => {
    let fixture: ComponentFixture<AnnotationFiltersPanelComponent>;
    let root: HTMLElement;

    /** A toggle tile of the panel, found by its visible label. */
    function tile(label: string): HTMLButtonElement {
      const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button.check')).find(
        (candidate) => candidate.textContent?.trim() === label,
      );
      if (!found) {
        throw new Error(`No tile labelled "${label}"`);
      }
      return found;
    }

    /** The labels of the tiles of a section, found by its title, in display order. */
    function tilesOfSection(title: string): string[] {
      const section = Array.from(root.querySelectorAll('dba-ui-inspector-section')).find(
        (candidate) => candidate.querySelector('.title')?.textContent?.trim() === title,
      );
      if (!section) {
        throw new Error(`No section titled "${title}"`);
      }
      return Array.from(section.querySelectorAll('button.check')).map(
        (candidate) => candidate.textContent?.trim() ?? '',
      );
    }

    /** The "Show labels" or "Hide labels" button of the field stars, if it is offered. */
    function fieldStarLabelsButton(): HTMLButtonElement | null {
      return root.querySelector<HTMLButtonElement>('button[aria-label$="labels on unnamed survey stars"]');
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    describe('"Show labels" of the field stars', () => {
      it('should sit in the same cell as the "Unnamed Survey Stars" tile', () => {
        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();

        const labelsButton = fieldStarLabelsButton();
        const cell = tile('Unnamed Survey Stars').closest('.check-cell');

        expect(labelsButton?.textContent?.trim()).toBe('Show labels');
        expect(cell).not.toBeNull();
        expect(labelsButton?.closest('.check-cell')).toBe(cell);
      });

      it('should be beside the tile, never inside its button', () => {
        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();

        expect(tile('Unnamed Survey Stars').contains(fieldStarLabelsButton())).toBeFalse();
      });

      it('should be offered only while the "Unnamed Survey Stars" tile is on', () => {
        expect(fieldStarLabelsButton()).toBeNull();

        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();
        expect(fieldStarLabelsButton()).not.toBeNull();

        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();
        expect(fieldStarLabelsButton()).toBeNull();
      });

      it('should not be offered beside the other star tiles', () => {
        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();

        for (const label of ['Named Stars', 'HD Stars']) {
          const cell = tile(label).closest('.check-cell');

          expect(cell?.querySelectorAll('button').length).withContext(label).toBe(1);
        }
      });

      it('should keep its own name apart from the "Show labels" tile of the Display section', () => {
        tile('Unnamed Survey Stars').click();
        fixture.detectChanges();

        expect(fieldStarLabelsButton()?.getAttribute('aria-label')).toBe(
          'Show labels on unnamed survey stars',
        );
        expect(tile('Show labels').getAttribute('aria-label')).toBeNull();
      });
    });

    describe('"LDN / LBN"', () => {
      it('should start not pressed', () => {
        expect(svc.stellarMapData().filters.showLyndsNebulae).toBeFalse();
        expect(tile('LDN / LBN').getAttribute('aria-pressed')).toBe('false');
        expect(tile('LDN / LBN').classList.contains('is-on')).toBeFalse();
      });

      it('should be the last tile of the Catalogs section', () => {
        expect(tilesOfSection('Catalogs')).toEqual([
          'Messier',
          'NGC',
          'IC',
          'Caldwell',
          'Sharpless',
          'LDN / LBN',
        ]);
      });

      it('should switch the Lynds nebulae on when clicked, and off again on a second click', () => {
        tile('LDN / LBN').click();
        fixture.detectChanges();

        expect(svc.stellarMapData().filters.showLyndsNebulae).toBeTrue();
        expect(tile('LDN / LBN').getAttribute('aria-pressed')).toBe('true');

        tile('LDN / LBN').click();
        fixture.detectChanges();

        expect(svc.stellarMapData().filters.showLyndsNebulae).toBeFalse();
        expect(tile('LDN / LBN').getAttribute('aria-pressed')).toBe('false');
      });

      it('should leave the Nebulae tile as it is', () => {
        const before = tile('Nebulae').getAttribute('aria-pressed');

        tile('LDN / LBN').click();
        fixture.detectChanges();

        expect(tile('Nebulae').getAttribute('aria-pressed')).toBe(before);
      });
    });

    describe('"Galaxy Clusters"', () => {
      it('should be a tile of the Object types section, right after Galaxies', () => {
        expect(tilesOfSection('Object types')).toEqual([
          'Galaxies',
          'Galaxy Clusters',
          'Open Clusters',
          'Globular Clusters',
          'Planetary Nebulae',
          'Nebulae',
          'Supernova Remnants',
          'Quasars',
        ]);
      });

      it('should not be among the catalogue tiles', () => {
        expect(tilesOfSection('Catalogs')).not.toContain('Galaxy Clusters');
      });

      it('should carry the swatch of galaxy clusters in its own cell', () => {
        const cell = tile('Galaxy Clusters').closest('.check-cell');
        const swatch = cell?.querySelector<HTMLInputElement>('input[type="color"]');

        expect(swatch?.getAttribute('aria-label')).toBe('Color for galaxy clusters');
        expect(swatch?.value).toBe(PALETTE['galaxy-cluster']);
        expect(cell?.querySelectorAll('input[type="color"]').length).toBe(1);
      });

      it('should start pressed and hide galaxy clusters when clicked', () => {
        expect(tile('Galaxy Clusters').getAttribute('aria-pressed')).toBe('true');

        tile('Galaxy Clusters').click();
        fixture.detectChanges();

        expect(svc.stellarMapData().filters.showAbellClusters).toBeFalse();
        expect(tile('Galaxy Clusters').getAttribute('aria-pressed')).toBe('false');
      });
    });
  });
});
