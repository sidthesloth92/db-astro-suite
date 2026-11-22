import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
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
      expect(tiles().length).toBe(20);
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
      expect(pressed('Show magnitudes')).toBe('false');
      expect(pressed('Show distance')).toBe('false');
      expect(pressed('Named objects only')).toBe('false');
      expect(pressed('Field Stars')).toBe('false');
      expect(pressed('Quasars')).toBe('false');
    });

    it('should follow a filter tile and a display tile as they are clicked', () => {
      for (const label of ['Quasars', 'Show distance', 'Galaxies', 'Abell']) {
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

    it('should leave Field Stars and Quasars off, and the other types on', () => {
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(tile(root, 'Field Stars')?.classList.contains('is-on')).toBeFalse();
      expect(tile(root, 'Quasars')?.classList.contains('is-on')).toBeFalse();
      expect(tile(root, 'Named Stars')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'HD Stars')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'Galaxies')?.classList.contains('is-on')).toBeTrue();
      expect(tile(root, 'Nebulae')?.classList.contains('is-on')).toBeTrue();
    });
  });

  describe('picture summary', () => {
    it('should not show a summary before a solve', () => {
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="picture-summary"]')).toBeNull();
    });

    it('should open with the picture summary, above the Display section, after a solve', () => {
      svc.stellarMapData.update((d) => ({
        ...d,
        annotations: [
          {
            id: 'IC 342',
            xPercent: 50,
            yPercent: 50,
            radiusDb: 40,
            label: 'IC 342',
            name: 'IC 342',
            visible: true,
            source: 'local',
            catalog: 'NGC/IC',
            type: 'G',
            distanceLy: 10_700_000,
          },
        ],
      }));
      const fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;

      const summary = root.querySelector('[data-testid="picture-summary"]');
      const display = root.querySelector('dba-ui-inspector-section');
      expect(summary?.textContent).toContain('1 object shown.');
      expect(summary?.textContent).toContain(
        'Farthest: IC 342, a galaxy 10.7 million light-years away.',
      );
      const position = summary?.compareDocumentPosition(display as Node) ?? 0;
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
        `button[aria-label="${action} labels on field stars"]`,
      );
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationFiltersPanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should not offer the labels button while Field Stars is off', () => {
      expect(labelsButton('Show')).toBeNull();
      expect(labelsButton('Hide')).toBeNull();
    });

    it('should offer "Show labels" once Field Stars is on, with labels still off', () => {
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

    it('should pair the galaxy clusters swatch with the Abell checkbox', () => {
      const cell = swatch('galaxy-cluster').closest('.check-cell');
      expect(cell?.querySelector('button.check')?.textContent?.trim()).toBe('Abell');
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
});
