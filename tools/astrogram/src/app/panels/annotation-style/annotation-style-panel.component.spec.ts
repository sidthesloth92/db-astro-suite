import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import type { ImageAnnotation } from '../../models/annotation.models';
import { AnnotationPaletteService } from '../../services/annotation-palette.service';
import { CardDataService } from '../../services/card-data.service';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { AnnotationStylePanelComponent } from './annotation-style-panel.component';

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

describe('AnnotationStylePanelComponent', () => {
  let svc: CardDataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnnotationStylePanelComponent],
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

  it('updates circle colour', () => {
    const fixture = TestBed.createComponent(AnnotationStylePanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.update({ color: '#abcdef' });
    expect(svc.stellarMapData().globalAnnotationSettings.color).toBe('#abcdef');
  });

  it('writes circle opacity as 0–1 even when slider emits 0–100', () => {
    const fixture = TestBed.createComponent(AnnotationStylePanelComponent);
    fixture.detectChanges();
    fixture.componentInstance.setCircleOpacity(45);
    expect(svc.stellarMapData().globalAnnotationSettings.circleOpacity).toBeCloseTo(0.45);
  });

  it('toggles show magnitude', () => {
    const fixture = TestBed.createComponent(AnnotationStylePanelComponent);
    fixture.detectChanges();
    const before = svc.stellarMapData().globalAnnotationSettings.showMagnitude;
    fixture.componentInstance.update({ showMagnitude: !before });
    expect(svc.stellarMapData().globalAnnotationSettings.showMagnitude).toBe(!before);
  });

  describe('colour pickers and type colours', () => {
    const KINDS = Object.keys(PALETTE) as ColoredAnnotationKind[]; // keys of a Record keyed by kind

    let fixture: ComponentFixture<AnnotationStylePanelComponent>;
    let root: HTMLElement;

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

    beforeEach(() => {
      fixture = TestBed.createComponent(AnnotationStylePanelComponent);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('should keep the two pickers the panel always had, and no more', () => {
      expect(root.querySelectorAll('input[type="color"]').length).toBe(2);
      expect(picker('Circle color').value).toBe(svc.stellarMapData().globalAnnotationSettings.color);
      expect(picker('Label color').value).toBe(
        svc.stellarMapData().globalAnnotationSettings.labelColor,
      );
    });

    it('should set the global circle colour when the circle picker is used', () => {
      pick('Circle color', '#123456');

      expect(svc.stellarMapData().globalAnnotationSettings.color).toBe('#123456');
      expect(picker('Circle color').value).toBe('#123456');
    });

    it("should draw every object type in that circle colour and the panel's label colour", () => {
      const labelColor = svc.stellarMapData().globalAnnotationSettings.labelColor;

      pick('Circle color', '#123456');

      const styles = svc.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color: '#123456', labelColor });
      }
      expect(svc.stellarMapData().globalAnnotationSettings.labelColor).toBe(labelColor);
    });

    it('should set the global label colour when the label picker is used', () => {
      pick('Label color', '#654321');

      expect(svc.stellarMapData().globalAnnotationSettings.labelColor).toBe('#654321');
      expect(picker('Label color').value).toBe('#654321');
    });

    it("should draw every object type in that label colour and the panel's circle colour", () => {
      const color = svc.stellarMapData().globalAnnotationSettings.color;

      pick('Label color', '#654321');

      const styles = svc.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color, labelColor: '#654321' });
      }
      expect(svc.stellarMapData().globalAnnotationSettings.color).toBe(color);
    });

    it('should draw every object type in both picked colours after the two pickers are used', () => {
      pick('Circle color', '#123456');
      pick('Label color', '#654321');

      const styles = svc.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color: '#123456', labelColor: '#654321' });
      }
    });

    it('should leave "Use one color" off until a colour is picked', () => {
      expect(svc.stellarMapData().kindStylesBeforeOneColor).toBeFalsy();
    });

    it('should switch "Use one color" on when either picker is used', () => {
      pick('Circle color', '#123456');
      expect(svc.stellarMapData().kindStylesBeforeOneColor).toBeTruthy();

      svc.toggleOneKindColor();
      expect(svc.stellarMapData().kindStylesBeforeOneColor).toBeFalsy();

      pick('Label color', '#654321');
      expect(svc.stellarMapData().kindStylesBeforeOneColor).toBeTruthy();
    });

    it('should bring every type colour back when "Use one color" is switched off afterwards', () => {
      pick('Circle color', '#123456');
      pick('Label color', '#654321');

      svc.toggleOneKindColor();

      const styles = svc.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color: PALETTE[kind], labelColor: PALETTE[kind] });
      }
      // The pickers keep the colours that were picked.
      expect(picker('Circle color').value).toBe('#123456');
      expect(picker('Label color').value).toBe('#654321');
    });

    it('should bring back a type colour that was changed before the pick, not its palette colour', () => {
      svc.updateKindColor('nebula', '#abcdef');

      pick('Circle color', '#123456');
      svc.toggleOneKindColor();

      expect(svc.stellarMapData().kindStyles.nebula).toEqual({ color: '#abcdef', labelColor: '#abcdef' });
      expect(svc.stellarMapData().kindStyles.galaxy.color).toBe(PALETTE.galaxy);
    });

    it('should leave an object that has its own colour as it is', () => {
      const annotation: ImageAnnotation = {
        id: 'm81',
        xPercent: 50,
        yPercent: 50,
        radiusDb: 40,
        label: 'M 81',
        visible: true,
        source: 'local',
        type: 'G',
        style: { color: '#ff0000', labelColor: '#00ff00' },
      };
      svc.addAnnotation(annotation);

      pick('Circle color', '#123456');
      pick('Label color', '#654321');

      expect(svc.stellarMapData().annotations[0].style).toEqual({
        color: '#ff0000',
        labelColor: '#00ff00',
      });
    });

    it('should not touch the type colours when another setting changes', () => {
      const before = svc.stellarMapData().kindStyles;

      fixture.componentInstance.update({ thickness: 4 });
      fixture.componentInstance.setCircleOpacity(50);

      expect(svc.stellarMapData().kindStyles).toBe(before);
    });
  });
});
