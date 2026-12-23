import { NgClass, NgStyle } from '@angular/common';
import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AnalyticsService,
  IconButtonComponent,
  IconComponent,
  PillBadgeComponent,
} from '@db-astro-suite/ui';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import { DEFAULT_GLOBAL_ANNOTATION_SETTINGS } from '../../models/annotation-settings.models';
import { ImageAnnotation } from '../../models/annotation.models';
import { AnnotationFilters, StellarMapData } from '../../models/card-data.model';
import { AstrosolveService } from '../../services/astrosolve.service';
import { CardDataService } from '../../services/card-data.service';
import { DataCreditsDialogService } from '../../services/data-credits-dialog.service';
import { WcsService } from '../../services/wcs.service';
import { buildKindStyles } from '../../utils/annotation-kind.util';
import { ANONYMOUS_STAR_RADIUS_SCALE } from '../../utils/annotation-star.constants';
import { AnnotationLabelComponent } from '../annotation-label/annotation-label.component';
import { AnnotationMarkComponent } from '../annotation-mark/annotation-mark.component';
import { StellarMapPreviewComponent } from './stellar-map-preview';

/** Minimal stub for the upload panel so viewChild.required('upload') resolves. */
@Component({
  selector: 'dba-ag-stellar-upload-panel',
  template: '',
  standalone: true,
})
class StellarUploadPanelStub {
  resetMap = jasmine.createSpy('resetMap');
}

/**
 * Stand-in for the base card so the real stellar-map template can render
 * without the export pipeline. It accepts the same inputs and projects the
 * same slots, so the annotations layer is laid out as in the app.
 */
@Component({
  selector: 'dba-ag-base-card-preview',
  template:
    '<ng-content select="[headerAction]" />' +
    '<ng-content select="[fullBleed]" />' +
    '<ng-content select="[viewportOverlay]" />' +
    '<ng-content select="[footer]" />',
  standalone: true,
})
class BaseCardPreviewStub {
  readonly aspectRatio = input<string>('auto');
  readonly backgroundImage = input<string | null>(null);
  readonly fillMode = input<string>('cover');
  readonly cardOpacity = input<number>(0.85);
  readonly author = input<string | undefined>('');
  readonly exportName = input<string>('');
  readonly exportTag = input<string>('');
  readonly disableDownload = input<boolean>(false);
  readonly contentTransform = input<string>('');
  exportCard = jasmine.createSpy('exportCard');
}

/** Test palette: a distinct ring colour per kind, standing in for the theme tokens. */
const KIND_RING: Record<ColoredAnnotationKind, string> = {
  galaxy: '#110000',
  'open-cluster': '#220000',
  'globular-cluster': '#330000',
  'planetary-nebula': '#440000',
  nebula: '#550000',
  quasar: '#660000',
  star: '#770000',
  'galaxy-cluster': '#880000',
  'supernova-remnant': '#990000',
};

/** Test palette: a distinct label colour per kind, different from every ring colour. */
const KIND_TEXT: Record<ColoredAnnotationKind, string> = {
  galaxy: '#001100',
  'open-cluster': '#002200',
  'globular-cluster': '#003300',
  'planetary-nebula': '#004400',
  nebula: '#005500',
  quasar: '#006600',
  star: '#007700',
  'galaxy-cluster': '#008800',
  'supernova-remnant': '#009900',
};

/** Global ring and label colours used by the colour tests (not palette colours). */
const GLOBAL_RING = '#0000aa';
const GLOBAL_TEXT = '#0000bb';

const MINIMAL_MAP_DATA: StellarMapData = {
  backgroundImage: null,
  rawFile: null,
  aspectRatio: 'auto',
  annotations: [],
  filters: {
    onlyNamed: false,
    onlyDetected: true,
    showMessier: true,
    showNGC: true,
    showIC: true,
    showCaldwell: true,
    showSharpless: true,
    showAbellClusters: true,
    showGalaxies: true,
    showOpenClusters: true,
    showGlobularClusters: true,
    showPlanetaryNebulae: true,
    showNebulae: true,
    showSupernovaRemnants: true,
    showQuasars: true,
    showNamedStars: true,
    showHDStars: true,
    showFieldStars: true,
    maxStarMagnitude: 7,
    maxDeepSkyMagnitude: 24,
    showLyndsNebulae: true,
  },
  globalAnnotationSettings: {
    ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
    color: GLOBAL_RING,
    labelColor: GLOBAL_TEXT,
  },
  kindStyles: buildKindStyles((kind) => ({ color: KIND_RING[kind], labelColor: KIND_TEXT[kind] })),
};

const makeAnnotation = (id: string): ImageAnnotation => ({
  id,
  xPercent: 50,
  yPercent: 50,
  radiusDb: 40,
  label: id,
  visible: true,
  source: 'custom',
});

/** A deep-sky object with a real catalogue designation. */
const NAMED_GALAXY: ImageAnnotation = {
  id: 'ngc',
  xPercent: 40,
  yPercent: 40,
  radiusDb: 40,
  label: 'NGC 3031',
  name: 'NGC 3031',
  visible: true,
  source: 'local',
  type: 'G',
  catalog: 'NGC/IC',
  magnitude: 7,
};

/** A deep-sky object that only has a survey number. */
const SURVEY_GALAXY: ImageAnnotation = {
  id: 'pgc',
  xPercent: 45,
  yPercent: 45,
  radiusDb: 12,
  label: 'PGC 28630',
  name: 'PGC 28630',
  visible: true,
  source: 'local',
  type: 'G',
  magnitude: 15,
};

/** A deep survey galaxy, which only has a coordinate-style name. */
const DEEP_SURVEY_GALAXY: ImageAnnotation = {
  id: 'glade',
  xPercent: 55,
  yPercent: 35,
  radiusDb: 10,
  label: '2MASX J14030580+5414503',
  mapLabel: '2MASX J1403+5414',
  name: '2MASX J14030580+5414503',
  visible: true,
  source: 'local',
  type: 'G',
  catalog: 'GLADE',
  magnitude: 15.4,
};

/** An anonymous survey star: neither named nor HD catalogued. */
const FIELD_STAR: ImageAnnotation = {
  id: 'gaia',
  xPercent: 60,
  yPercent: 60,
  radiusDb: 8,
  label: 'Gaia DR3 1',
  name: 'Gaia DR3 1',
  visible: true,
  source: 'local',
  type: 'Star',
  magnitude: 5,
};

/** A star with a proper name. */
const NAMED_STAR: ImageAnnotation = {
  id: 'vega',
  xPercent: 30,
  yPercent: 30,
  radiusDb: 8,
  label: 'Vega',
  name: '* alf Lyr',
  commonName: 'Vega',
  visible: true,
  source: 'local',
  type: 'Star',
  magnitude: 0,
};

/** A Henry Draper catalogue star. */
const HD_STAR: ImageAnnotation = {
  id: 'hd',
  xPercent: 70,
  yPercent: 30,
  radiusDb: 8,
  label: 'HD 46105',
  name: 'HD 46105',
  catalog: 'HD',
  visible: true,
  source: 'local',
  type: 'Star',
  magnitude: 6,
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

/** PointerEvent stub — mouse event with pointer-id and a non-null target the component can call setPointerCapture on. */
function makePointer(
  type: 'pointerdown' | 'pointerup' | 'pointermove' | 'pointercancel',
  clientX: number,
  clientY: number,
  pointerId = 1,
): PointerEvent {
  const ev = new MouseEvent(type, { clientX, clientY, bubbles: true });
  Object.defineProperty(ev, 'pointerId', { value: pointerId, configurable: true });
  // Component reads `event.target.setPointerCapture?.()`. Stub it so it no-ops in the test environment
  // (a detached element throws InvalidStateError when called with a non-active pointer id).
  const fakeTarget = document.createElement('div');
  fakeTarget.setPointerCapture = () => undefined;
  Object.defineProperty(ev, 'target', { value: fakeTarget, configurable: true });
  return ev as PointerEvent;
}

/** A fixed, non-zero layer box for pan/pinch math (the detached test div reports 0×0). */
function stubLayerRect(layer: HTMLElement, width = 400, height = 400): void {
  layer.setPointerCapture = () => undefined;
  spyOn(layer, 'getBoundingClientRect').and.returnValue({
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

/** KeyboardEvent stub with a settable `target` for the document keydown handler. */
function makeKey(key: string, target: EventTarget = document.body): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true });
  Object.defineProperty(ev, 'target', { value: target, configurable: true });
  return ev;
}

describe('StellarMapPreviewComponent pointer state machine', () => {
  let mockDataService: {
    stellarMapData: ReturnType<typeof signal<StellarMapData>>;
    cardData: ReturnType<typeof signal<unknown>>;
    selectedAnnotationId: ReturnType<typeof signal<string | null>>;
    selectAnnotation: jasmine.Spy;
    updateAnnotationPosition: jasmine.Spy;
    addAnnotation: jasmine.Spy;
    removeAnnotation: jasmine.Spy;
  };

  let fixture: ComponentFixture<StellarMapPreviewComponent>;

  function mountComponent() {
    fixture = TestBed.createComponent(StellarMapPreviewComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  /** The overridden test template renders the annotations layer as the first div. */
  function layerEl(): HTMLElement {
    return fixture.nativeElement.querySelector('div') as HTMLElement;
  }

  /**
   * Captures queued requestAnimationFrame callbacks so the test can flush them
   * in real (deferred) order — the component clears its RAF handle inside the
   * callback, so running the callback before `requestAnimationFrame` returns
   * (i.e. fully synchronously) would wedge the coalescing guard.
   */
  function withRafQueue(fn: (flush: () => void) => void): void {
    let pending: FrameRequestCallback | null = null;
    const spy = spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
      pending = cb;
      return 1;
    });
    const flush = (): void => {
      const cb = pending;
      pending = null;
      cb?.(0);
    };
    try {
      fn(flush);
    } finally {
      spy.and.callThrough();
    }
  }

  beforeEach(async () => {
    mockDataService = {
      stellarMapData: signal<StellarMapData>({ ...MINIMAL_MAP_DATA }),
      cardData: signal<unknown>({}),
      selectedAnnotationId: signal<string | null>(null),
      selectAnnotation: jasmine.createSpy('selectAnnotation').and.callFake((id: string | null) => {
        mockDataService.selectedAnnotationId.set(id);
      }),
      updateAnnotationPosition: jasmine.createSpy('updateAnnotationPosition'),
      addAnnotation: jasmine.createSpy('addAnnotation'),
      removeAnnotation: jasmine.createSpy('removeAnnotation'),
    };

    await TestBed.configureTestingModule({
      providers: [
        { provide: CardDataService, useValue: mockDataService },
        { provide: AstrosolveService, useValue: {} },
        { provide: WcsService, useValue: {} },
        { provide: AnalyticsService, useValue: makeAnalyticsStub() },
      ],
    })
      .overrideComponent(StellarMapPreviewComponent, {
        set: {
          imports: [StellarUploadPanelStub],
          template:
            '<div #annotationsLayer></div>' +
            '<dba-ag-stellar-upload-panel #upload></dba-ag-stellar-upload-panel>',
        },
      })
      .compileComponents();
  });

  it('should not start a drag when pointerdown lands on an unselected marker', () => {
    const component = mountComponent();
    const ann = makeAnnotation('m-1');

    component.pressAnnotation(ann, makePointer('pointerdown', 100, 100));

    expect(component.isDragging()).toBeFalse();
    expect(mockDataService.selectAnnotation).not.toHaveBeenCalled();
  });

  it('should commit the pending selection on pointerup after pointerdown on an unselected marker', () => {
    const component = mountComponent();
    const ann = makeAnnotation('m-pending');

    component.pressAnnotation(ann, makePointer('pointerdown', 100, 100));
    component.onLayerPointerup(makePointer('pointerup', 101, 100));

    expect(mockDataService.selectAnnotation).toHaveBeenCalledWith('m-pending');
    expect(component.isDragging()).toBeFalse();
  });

  it('should start a drag when pointerdown lands on an already-selected marker', () => {
    const component = mountComponent();
    const ann = makeAnnotation('m-selected');
    mockDataService.selectedAnnotationId.set('m-selected');

    component.pressAnnotation(ann, makePointer('pointerdown', 100, 100));

    expect(component.isDragging()).toBeTrue();
  });

  it('should deselect when a drag ends with delta < 3 (treat as toggle-off click)', () => {
    const component = mountComponent();
    const ann = makeAnnotation('m-toggle');
    mockDataService.selectedAnnotationId.set('m-toggle');

    component.pressAnnotation(ann, makePointer('pointerdown', 100, 100));
    expect(component.isDragging()).toBeTrue();

    component.onLayerPointerup(makePointer('pointerup', 101, 100));

    expect(mockDataService.selectAnnotation).toHaveBeenCalledWith(null);
    expect(component.isDragging()).toBeFalse();
  });

  it('should keep selection intact when a drag ends with delta >= 3', () => {
    const component = mountComponent();
    const ann = makeAnnotation('m-drag');
    mockDataService.selectedAnnotationId.set('m-drag');

    component.pressAnnotation(ann, makePointer('pointerdown', 100, 100));
    component.onLayerPointerup(makePointer('pointerup', 130, 130));

    // selectAnnotation is the toggle-off path. With a real drag (delta >= 3),
    // the handler must leave selection alone.
    expect(mockDataService.selectAnnotation).not.toHaveBeenCalledWith(null);
    expect(component.isDragging()).toBeFalse();
  });

  it('should deselect when pointerup fires on empty background while nothing is being dragged', () => {
    const component = mountComponent();

    component.onLayerPointerup(makePointer('pointerup', 50, 50));

    expect(mockDataService.selectAnnotation).toHaveBeenCalledWith(null);
  });

  /** A pointerdown whose `target` is the given element (overrides makePointer's stub). */
  function pressOn(target: HTMLElement): PointerEvent {
    const ev = makePointer('pointerdown', 10, 10);
    Object.defineProperty(ev, 'target', { value: target, configurable: true });
    return ev;
  }

  it('should select an annotation when its label is clicked', () => {
    const component = mountComponent();
    stubLayerRect(layerEl());
    mockDataService.stellarMapData.update((d) => ({
      ...d,
      annotations: [makeAnnotation('m-lbl')],
    }));

    const marker = document.createElement('div');
    marker.className = 'annotation-marker';
    marker.dataset['annotationId'] = 'm-lbl';
    const label = document.createElement('span');
    label.className = 'annotation-label';
    marker.appendChild(label);

    component.onLayerPointerdown(pressOn(label));
    component.onLayerPointerup(makePointer('pointerup', 10, 10));

    expect(mockDataService.selectAnnotation).toHaveBeenCalledWith('m-lbl');
  });

  it('should grab the already-selected annotation anywhere on its body to drag', () => {
    const component = mountComponent();
    stubLayerRect(layerEl());
    mockDataService.stellarMapData.update((d) => ({
      ...d,
      annotations: [makeAnnotation('m-sel')],
    }));
    mockDataService.selectedAnnotationId.set('m-sel');

    const marker = document.createElement('div');
    marker.className = 'annotation-marker';
    marker.dataset['annotationId'] = 'm-sel';

    component.onLayerPointerdown(pressOn(marker));

    expect(component.isDragging()).toBeTrue();
  });

  describe('presses on and beside markers', () => {
    /**
     * Adds a marker element to the annotations layer the way the template
     * renders one: a square whose inner circle is the ring, centred at the
     * given viewport point.
     */
    function addMarker(id: string, centerX: number, centerY: number, radius: number): void {
      const marker = document.createElement('div');
      marker.className = 'annotation-marker';
      marker.dataset['annotationId'] = id;
      marker.style.position = 'fixed';
      marker.style.left = `${centerX - radius}px`;
      marker.style.top = `${centerY - radius}px`;
      marker.style.width = `${radius * 2}px`;
      marker.style.height = `${radius * 2}px`;
      layerEl().appendChild(marker);
    }

    /** Mounts the map with the given annotations and a 400 px layer. */
    function mountWith(...ids: string[]) {
      const component = mountComponent();
      stubLayerRect(layerEl());
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        annotations: ids.map((id) => makeAnnotation(id)),
      }));
      return component;
    }

    it('should select the annotation whose ring is pressed, once the press is released', () => {
      const component = mountWith('ring');
      addMarker('ring', 200, 200, 50);

      component.onLayerPointerdown(makePointer('pointerdown', 248, 200));
      expect(mockDataService.selectAnnotation).not.toHaveBeenCalled();
      component.onLayerPointerup(makePointer('pointerup', 248, 200));

      expect(mockDataService.selectAnnotation).toHaveBeenCalledOnceWith('ring');
    });

    it('should not select a ring from a tap in the sky beside it, and clear the selection instead', () => {
      const component = mountWith('ring', 'other');
      addMarker('ring', 200, 200, 50);
      mockDataService.selectedAnnotationId.set('other');

      // 8 px outside the line: within the hit tolerance, but not on the marker.
      component.onLayerPointerdown(makePointer('pointerdown', 258, 200));
      component.onLayerPointerup(makePointer('pointerup', 258, 200));

      expect(mockDataService.selectAnnotation).not.toHaveBeenCalledWith('ring');
      expect(mockDataService.selectAnnotation).toHaveBeenCalledWith(null);
    });

    it('should pan, not select, when a drag starts in the sky beside a ring', () => {
      const component = mountWith('ring');
      addMarker('ring', 200, 200, 50);

      withRafQueue((flush) => {
        component.zoomIn();
        component.onLayerPointerdown(makePointer('pointerdown', 258, 200));
        component.onLayerPointermove(makePointer('pointermove', 208, 200));
        flush();
        component.onLayerPointerup(makePointer('pointerup', 208, 200));
      });

      expect(component.viewTransform()).toBe('translate(-37.5%, -20%) scale(1.4)');
      expect(mockDataService.selectAnnotation).not.toHaveBeenCalled();
    });

    it('should pinch, not select, when the second finger lands in the sky beside a ring', () => {
      const component = mountWith('ring');
      addMarker('ring', 300, 200, 40);

      withRafQueue((flush) => {
        // Two fingers 100 px apart; the second one 8 px left of the ring's line.
        component.onLayerPointerdown(makePointer('pointerdown', 152, 200, 1));
        component.onLayerPointerdown(makePointer('pointerdown', 252, 200, 2));
        component.onLayerPointermove(makePointer('pointermove', 102, 200, 1));
        flush();
        component.onLayerPointermove(makePointer('pointermove', 302, 200, 2));
        flush();
      });

      expect(component.viewTransform()).toContain('scale(2)');
      expect(mockDataService.selectAnnotation).not.toHaveBeenCalled();
    });

    it('should drag the selected ring when its line is pressed, even where a small marker sits on that line', () => {
      const component = mountWith('large', 'small');
      addMarker('large', 200, 200, 100);
      // Later in the layer, so drawn on top, with its own line nearer to the press.
      addMarker('small', 296, 200, 6);
      mockDataService.selectedAnnotationId.set('large');

      component.onLayerPointerdown(makePointer('pointerdown', 302, 200));

      expect(component.isDragging()).toBeTrue();
      component.onLayerPointerup(makePointer('pointerup', 340, 220));
      expect(mockDataService.selectAnnotation).not.toHaveBeenCalledWith('small');
    });

    it('should still select that small marker while the large ring is not selected', () => {
      const component = mountWith('large', 'small');
      addMarker('large', 200, 200, 100);
      addMarker('small', 296, 200, 6);

      component.onLayerPointerdown(makePointer('pointerdown', 302, 200));
      component.onLayerPointerup(makePointer('pointerup', 302, 200));

      expect(mockDataService.selectAnnotation).toHaveBeenCalledOnceWith('small');
    });

    it('should not react to the markers of another map on the page', () => {
      const component = mountWith('ring');
      const elsewhere = document.createElement('div');
      document.body.appendChild(elsewhere);
      const marker = document.createElement('div');
      marker.className = 'annotation-marker';
      marker.dataset['annotationId'] = 'ring';
      marker.style.cssText = 'position: fixed; left: 150px; top: 150px; width: 100px; height: 100px;';
      elsewhere.appendChild(marker);

      component.onLayerPointerdown(makePointer('pointerdown', 248, 200));
      component.onLayerPointerup(makePointer('pointerup', 248, 200));
      elsewhere.remove();

      expect(mockDataService.selectAnnotation).not.toHaveBeenCalledWith('ring');
    });
  });

  describe('zoom and pan', () => {
    it('should start at fit with an identity transform', () => {
      const component = mountComponent();

      expect(component.isZoomed()).toBeFalse();
      expect(component.viewTransform()).toBe('translate(0%, 0%) scale(1)');
    });

    it('should zoom in about the centre on zoomIn()', () => {
      const component = mountComponent();

      component.zoomIn();

      expect(component.isZoomed()).toBeTrue();
      expect(component.viewTransform()).toContain('scale(1.4)');
    });

    it('should not zoom out past fit', () => {
      const component = mountComponent();

      component.zoomOut();

      expect(component.isZoomed()).toBeFalse();
      expect(component.viewTransform()).toBe('translate(0%, 0%) scale(1)');
    });

    it('should snap back to fit on resetView()', () => {
      const component = mountComponent();
      component.zoomIn();
      component.zoomIn();
      expect(component.isZoomed()).toBeTrue();

      component.resetView();

      expect(component.viewTransform()).toBe('translate(0%, 0%) scale(1)');
    });

    it('should reset the view when the background image changes', () => {
      const component = mountComponent();
      component.zoomIn();
      expect(component.isZoomed()).toBeTrue();

      mockDataService.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: 'data:image/png;base64,AAAA',
      }));
      fixture.detectChanges();

      expect(component.isZoomed()).toBeFalse();
      expect(component.viewTransform()).toBe('translate(0%, 0%) scale(1)');
    });

    it('should pan the background when dragging an empty area while zoomed', () => {
      const component = mountComponent();
      const layer = layerEl();
      stubLayerRect(layer);

      withRafQueue((flush) => {
        component.zoomIn(); // zoom 1.4, pan -20% / -20% (centre anchor)
        component.onLayerPointerdown(makePointer('pointerdown', 200, 200));
        component.onLayerPointermove(makePointer('pointermove', 150, 200));
        flush();
      });

      // ΔpanX% = 100 * -50 * 1.4 / 400 = -17.5 → -20 + -17.5 = -37.5.
      expect(component.viewTransform()).toBe('translate(-37.5%, -20%) scale(1.4)');
    });

    it('should not pan when at fit (single-finger drag is inert)', () => {
      const component = mountComponent();
      const layer = layerEl();
      stubLayerRect(layer);

      withRafQueue((flush) => {
        component.onLayerPointerdown(makePointer('pointerdown', 200, 200));
        component.onLayerPointermove(makePointer('pointermove', 150, 200));
        flush();
      });

      expect(component.viewTransform()).toBe('translate(0%, 0%) scale(1)');
    });

    it('should zoom in on a two-finger pinch-apart gesture', () => {
      const component = mountComponent();
      const layer = layerEl();
      stubLayerRect(layer);

      withRafQueue((flush) => {
        // Two fingers 100px apart, centred at (200, 200).
        component.onLayerPointerdown(makePointer('pointerdown', 150, 200, 1));
        component.onLayerPointerdown(makePointer('pointerdown', 250, 200, 2));
        // Spread to 200px apart → 2× zoom (flush after each finger moves).
        component.onLayerPointermove(makePointer('pointermove', 100, 200, 1));
        flush();
        component.onLayerPointermove(makePointer('pointermove', 300, 200, 2));
        flush();
      });

      expect(component.viewTransform()).toContain('scale(2)');
    });
  });

  describe('keyboard delete', () => {
    it('should remove the selected annotation on Backspace', () => {
      const component = mountComponent();
      mockDataService.selectedAnnotationId.set('m-1');

      component.onDocumentKeydown(makeKey('Backspace'));

      expect(mockDataService.removeAnnotation).toHaveBeenCalledWith('m-1');
    });

    it('should remove the selected annotation on Delete', () => {
      const component = mountComponent();
      mockDataService.selectedAnnotationId.set('m-2');

      component.onDocumentKeydown(makeKey('Delete'));

      expect(mockDataService.removeAnnotation).toHaveBeenCalledWith('m-2');
    });

    it('should NOT delete while typing in a text input', () => {
      const component = mountComponent();
      mockDataService.selectedAnnotationId.set('m-3');

      component.onDocumentKeydown(makeKey('Backspace', document.createElement('input')));

      expect(mockDataService.removeAnnotation).not.toHaveBeenCalled();
    });

    it('should do nothing when no annotation is selected', () => {
      const component = mountComponent();

      component.onDocumentKeydown(makeKey('Backspace'));

      expect(mockDataService.removeAnnotation).not.toHaveBeenCalled();
    });
  });

  describe('named-objects-only declutter filter', () => {
    function seed(onlyNamed: boolean, filters: Partial<AnnotationFilters> = {}): void {
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        filters: { ...d.filters, ...filters, onlyNamed },
        annotations: [
          NAMED_GALAXY,
          SURVEY_GALAXY,
          FIELD_STAR,
          NAMED_STAR,
          HD_STAR,
          makeAnnotation('custom-1'),
        ],
      }));
    }

    it('should show every object, survey-number galaxies included, when the filter is off', () => {
      const component = mountComponent();
      seed(false);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toEqual(['ngc', 'pgc', 'gaia', 'vega', 'hd', 'custom-1']);
      expect(component.visibleCount()).toBe(6);
    });

    it('should hide deep-sky objects that only have a survey number when the filter is on', () => {
      const component = mountComponent();
      seed(true);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).not.toContain('pgc');
      expect(ids).toContain('ngc');
      expect(ids).toContain('custom-1');
    });

    it('should leave stars alone when the filter is on', () => {
      const component = mountComponent();
      seed(true);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toContain('gaia');
      expect(ids).toContain('vega');
      expect(ids).toContain('hd');
      expect(component.visibleCount()).toBe(5);
    });

    it('should hide anonymous stars through the Field Stars toggle, whatever the filter says', () => {
      const component = mountComponent();

      for (const onlyNamed of [false, true]) {
        seed(onlyNamed, { showFieldStars: false });

        const ids = component.visibleAnnotations().map((a) => a.id);
        expect(ids).withContext(`onlyNamed ${onlyNamed}`).not.toContain('gaia');
        expect(ids).withContext(`onlyNamed ${onlyNamed}`).toContain('vega');
        expect(ids).withContext(`onlyNamed ${onlyNamed}`).toContain('hd');
      }
    });

    it('should hide named and HD stars only through their own toggles', () => {
      const component = mountComponent();
      seed(true, { showNamedStars: false, showHDStars: false });

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).not.toContain('vega');
      expect(ids).not.toContain('hd');
      expect(ids).toContain('gaia');
    });

    it('should keep the magnitude limit on stars while the filter is on', () => {
      const component = mountComponent();
      seed(true, { maxStarMagnitude: 5.5 });

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toContain('vega');
      expect(ids).toContain('gaia');
      expect(ids).not.toContain('hd');
    });
  });

  describe('"In my image only" filter', () => {
    /** A catalogued galaxy the server looked for in the picture and did not find. */
    const FAINT_GALAXY: ImageAnnotation = { ...SURVEY_GALAXY, id: 'faint', isDetected: false };
    /** A catalogued galaxy the server found in the picture. */
    const SEEN_GALAXY: ImageAnnotation = { ...SURVEY_GALAXY, id: 'seen', isDetected: true };

    function seed(onlyDetected: boolean): void {
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        filters: { ...d.filters, onlyDetected },
        annotations: [NAMED_GALAXY, SEEN_GALAXY, FAINT_GALAXY, NAMED_STAR, makeAnnotation('custom-1')],
      }));
    }

    it('should hide the objects that do not show in the picture while it is on', () => {
      const component = mountComponent();
      seed(true);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toEqual(['ngc', 'seen', 'vega', 'custom-1']);
      expect(component.visibleCount()).toBe(4);
    });

    it('should bring them back once it is switched off', () => {
      const component = mountComponent();
      seed(false);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toEqual(['ngc', 'seen', 'faint', 'vega', 'custom-1']);
      expect(component.visibleCount()).toBe(5);
    });

    it('should never hide objects the server did not measure', () => {
      const component = mountComponent();
      seed(true);

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toContain('ngc');
      expect(ids).toContain('vega');
      expect(ids).toContain('custom-1');
    });
  });

  describe('anonymous field stars', () => {
    function seed(patch: Partial<StellarMapData> = {}): void {
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        annotations: [NAMED_GALAXY, FIELD_STAR, NAMED_STAR, HD_STAR],
        ...patch,
      }));
    }

    function view(component: StellarMapPreviewComponent, id: string) {
      const found = component.markerViews().find((marker) => marker.annotation.id === id);
      if (!found) {
        throw new Error(`No marker for "${id}"`);
      }
      return found;
    }

    it('should draw an anonymous star as a mark without a label', () => {
      const component = mountComponent();
      seed();

      const mark = view(component, 'gaia');
      expect(mark.isAnonymousStar).toBeTrue();
      expect(mark.showLabel).toBeFalse();
      expect(mark.labelStyle).toBeNull();
    });

    it('should keep the labels of named stars, HD stars and deep-sky objects', () => {
      const component = mountComponent();
      seed();

      for (const id of ['vega', 'hd', 'ngc']) {
        const marker = view(component, id);
        expect(marker.isAnonymousStar).withContext(id).toBeFalse();
        expect(marker.showLabel).withContext(id).toBeTrue();
        expect(marker.labelStyle).withContext(id).not.toBeNull();
      }
    });

    it('should show the label of an anonymous star while it is selected', () => {
      const component = mountComponent();
      seed();

      mockDataService.selectedAnnotationId.set('gaia');

      const mark = view(component, 'gaia');
      expect(mark.showLabel).toBeTrue();
      expect(mark.labelStyle).not.toBeNull();
    });

    it('should hide the label again once the anonymous star is deselected', () => {
      const component = mountComponent();
      seed();
      mockDataService.selectedAnnotationId.set('gaia');
      expect(view(component, 'gaia').showLabel).toBeTrue();

      mockDataService.selectedAnnotationId.set('vega');

      expect(view(component, 'gaia').showLabel).toBeFalse();
    });

    it('should keep the label of a selected anonymous star hidden while labels are globally off', () => {
      const component = mountComponent();
      seed({
        globalAnnotationSettings: {
          ...MINIMAL_MAP_DATA.globalAnnotationSettings,
          showLabels: false,
        },
      });

      mockDataService.selectedAnnotationId.set('gaia');

      expect(view(component, 'gaia').showLabel).toBeFalse();
    });

    it('should let a show-label override pin the label on an anonymous star', () => {
      const component = mountComponent();
      seed({ annotations: [{ ...FIELD_STAR, style: { showLabel: true } }] });

      expect(view(component, 'gaia').showLabel).toBeTrue();
    });

    it('should label an anonymous star, still as a small mark, while field star labels are on', () => {
      const component = mountComponent();
      seed({
        globalAnnotationSettings: {
          ...MINIMAL_MAP_DATA.globalAnnotationSettings,
          showFieldStarLabels: true,
        },
      });

      const mark = view(component, 'gaia');
      expect(mark.isAnonymousStar).toBeTrue();
      expect(mark.showLabel).toBeTrue();
      expect(mark.labelStyle).not.toBeNull();
      expect(mark.markerStyle['width']).toBe(
        `${FIELD_STAR.radiusDb * 2 * ANONYMOUS_STAR_RADIUS_SCALE}px`,
      );
    });

    it('should keep anonymous stars unlabelled with field star labels on while labels are globally off', () => {
      const component = mountComponent();
      seed({
        globalAnnotationSettings: {
          ...MINIMAL_MAP_DATA.globalAnnotationSettings,
          showLabels: false,
          showFieldStarLabels: true,
        },
      });

      expect(view(component, 'gaia').showLabel).toBeFalse();
    });

    it('should draw an anonymous star with a smaller ring than its catalogue radius', () => {
      const component = mountComponent();
      seed();

      const diameter = FIELD_STAR.radiusDb * 2 * ANONYMOUS_STAR_RADIUS_SCALE;
      const mark = view(component, 'gaia').markerStyle;
      expect(mark['width']).toBe(`${diameter}px`);
      expect(mark['height']).toBe(`${diameter}px`);
      expect(diameter).toBeLessThan(FIELD_STAR.radiusDb * 2);
    });

    it('should draw named and HD stars at their full catalogue radius', () => {
      const component = mountComponent();
      seed();

      expect(view(component, 'vega').markerStyle['width']).toBe(`${NAMED_STAR.radiusDb * 2}px`);
      expect(view(component, 'hd').markerStyle['width']).toBe(`${HD_STAR.radiusDb * 2}px`);
    });

    it('should keep an anonymous star selectable', () => {
      const component = mountComponent();
      seed();

      component.pressAnnotation(FIELD_STAR, makePointer('pointerdown', 100, 100));
      component.onLayerPointerup(makePointer('pointerup', 100, 100));

      expect(mockDataService.selectAnnotation).toHaveBeenCalledWith('gaia');
    });

    it('should not draw anonymous stars at all while Field Stars is off', () => {
      const component = mountComponent();
      seed({ filters: { ...MINIMAL_MAP_DATA.filters, showFieldStars: false } });

      const ids = component.markerViews().map((marker) => marker.annotation.id);
      expect(ids).toEqual(['ngc', 'vega', 'hd']);
    });
  });

  describe('annotation colours', () => {
    /** One catalogue object per coloured kind, by its object-type code. */
    const TYPE_OF_KIND: Record<ColoredAnnotationKind, string> = {
      galaxy: 'G',
      'open-cluster': 'OCl',
      'globular-cluster': 'GCl',
      'planetary-nebula': 'PN',
      nebula: 'HII',
      quasar: 'QSO',
      star: 'Star',
      'galaxy-cluster': 'GClus',
      'supernova-remnant': 'SNR',
    };

    function seed(annotations: ImageAnnotation[]): void {
      mockDataService.stellarMapData.update((d) => ({ ...d, annotations }));
    }

    function view(component: StellarMapPreviewComponent, id: string) {
      const found = component.markerViews().find((marker) => marker.annotation.id === id);
      if (!found) {
        throw new Error(`No marker for "${id}"`);
      }
      return found;
    }

    it('should colour an object by its kind when it has no colour of its own', () => {
      const component = mountComponent();
      seed([NAMED_GALAXY]);

      const marker = view(component, 'ngc');
      expect(marker.kind).toBe('galaxy');
      expect(marker.markerStyle['color']).toBe(KIND_RING.galaxy);
      expect(marker.labelStyle?.['color']).toBe(KIND_TEXT.galaxy);
    });

    it('should give every kind its own ring and label colour', () => {
      const component = mountComponent();
      const kinds = Object.keys(TYPE_OF_KIND) as ColoredAnnotationKind[]; // keys of a Record keyed by kind
      seed(
        kinds.map((kind) => ({
          ...NAMED_GALAXY,
          id: kind,
          label: `M ${kinds.indexOf(kind) + 1}`,
          name: `M ${kinds.indexOf(kind) + 1}`,
          commonName: `Object ${kind}`,
          catalog: 'M',
          type: TYPE_OF_KIND[kind],
          magnitude: 1,
        })),
      );

      for (const kind of kinds) {
        const marker = view(component, kind);
        expect(marker.kind).withContext(kind).toBe(kind);
        expect(marker.markerStyle['color']).withContext(kind).toBe(KIND_RING[kind]);
        expect(marker.labelStyle?.['color']).withContext(kind).toBe(KIND_TEXT[kind]);
      }
    });

    it("should let an object's own colour win over its kind's colour", () => {
      const component = mountComponent();
      seed([{ ...NAMED_GALAXY, style: { color: '#abcdef', labelColor: '#fedcba' } }]);

      const marker = view(component, 'ngc');
      expect(marker.markerStyle['color']).toBe('#abcdef');
      expect(marker.labelStyle?.['color']).toBe('#fedcba');
    });

    it('should resolve the ring and the label colour independently', () => {
      const component = mountComponent();
      seed([{ ...NAMED_GALAXY, style: { color: '#abcdef' } }]);

      const marker = view(component, 'ngc');
      expect(marker.markerStyle['color']).toBe('#abcdef');
      expect(marker.labelStyle?.['color']).toBe(KIND_TEXT.galaxy);
    });

    it('should use the global colour for a custom circle, which has no kind colour', () => {
      const component = mountComponent();
      seed([makeAnnotation('custom-1')]);

      const marker = view(component, 'custom-1');
      expect(marker.kind).toBe('other');
      expect(marker.markerStyle['color']).toBe(GLOBAL_RING);
      expect(marker.labelStyle?.['color']).toBe(GLOBAL_TEXT);
    });

    it('should use the global colour for a catalogue object of an unrecognised type', () => {
      const component = mountComponent();
      seed([{ ...NAMED_GALAXY, type: 'X' }]);

      const marker = view(component, 'ngc');
      expect(marker.kind).toBe('other');
      expect(marker.markerStyle['color']).toBe(GLOBAL_RING);
    });

    it("should let a custom circle's own colour win over the global colour", () => {
      const component = mountComponent();
      seed([{ ...makeAnnotation('custom-1'), style: { color: '#abcdef' } }]);

      expect(view(component, 'custom-1').markerStyle['color']).toBe('#abcdef');
    });

    it('should recolour every object of a kind when the kind colour changes', () => {
      const component = mountComponent();
      seed([NAMED_GALAXY, SURVEY_GALAXY, NAMED_STAR]);

      mockDataService.stellarMapData.update((d) => ({
        ...d,
        kindStyles: { ...d.kindStyles, galaxy: { color: '#123456', labelColor: '#654321' } },
      }));

      expect(view(component, 'ngc').markerStyle['color']).toBe('#123456');
      expect(view(component, 'pgc').markerStyle['color']).toBe('#123456');
      expect(view(component, 'ngc').labelStyle?.['color']).toBe('#654321');
      expect(view(component, 'vega').markerStyle['color']).toBe(KIND_RING.star);
    });

    it('should not recolour kinded objects when only the global colour changes', () => {
      const component = mountComponent();
      seed([NAMED_GALAXY, makeAnnotation('custom-1')]);

      mockDataService.stellarMapData.update((d) => ({
        ...d,
        globalAnnotationSettings: { ...d.globalAnnotationSettings, color: '#123456' },
      }));

      expect(view(component, 'ngc').markerStyle['color']).toBe(KIND_RING.galaxy);
      expect(view(component, 'custom-1').markerStyle['color']).toBe('#123456');
    });

    it('should colour an anonymous star mark with the star colour', () => {
      const component = mountComponent();
      seed([FIELD_STAR]);

      expect(view(component, 'gaia').markerStyle['color']).toBe(KIND_RING.star);
    });

    it('should emit plain hex and no glow, the form the image exporter captures', () => {
      const component = mountComponent();
      seed([NAMED_GALAXY]);

      const marker = view(component, 'ngc');
      expect(marker.markerStyle['color']).toBe(KIND_RING.galaxy);
      expect(marker.markerStyle['box-shadow']).toBeUndefined();
      expect(marker.labelStyle?.['color']).toBe(KIND_TEXT.galaxy);
    });
  });

  describe('data credits', () => {
    it('should open the Data credits dialog when Data credits is chosen', () => {
      const component = mountComponent();
      const dialog = TestBed.inject(DataCreditsDialogService);
      expect(dialog.isOpen()).toBeFalse();

      component.openDataCredits();

      expect(dialog.isOpen()).toBeTrue();
    });
  });

  describe('star magnitude slider (named-only OFF)', () => {
    const star = (id: string, magnitude: number): ImageAnnotation => ({
      id,
      xPercent: 50,
      yPercent: 50,
      radiusDb: 8,
      label: id,
      name: `Gaia DR3 ${id}`,
      visible: true,
      source: 'local',
      type: 'Star',
      magnitude,
    });

    it('hides field stars fainter than the magnitude slider when the named filter is off', () => {
      const component = mountComponent();
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        filters: { ...d.filters, onlyNamed: false, showFieldStars: true, maxStarMagnitude: 5 },
        annotations: [star('bright', 3), star('mid', 6), star('faint', 9)],
      }));

      const ids = component.visibleAnnotations().map((a) => a.id);
      expect(ids).toEqual(['bright']);
    });
  });

  describe('label & distance visibility', () => {
    const ann: ImageAnnotation = {
      id: 'a1',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 10,
      label: 'M 13',
      name: 'M 13',
      visible: true,
      source: 'local',
      distanceLy: 24135,
    };

    function setGlobal(patch: Partial<StellarMapData['globalAnnotationSettings']>): void {
      mockDataService.stellarMapData.update((d) => ({
        ...d,
        globalAnnotationSettings: { ...d.globalAnnotationSettings, ...patch },
        annotations: [ann],
      }));
    }

    it('hides all labels when the global show-labels toggle is off', () => {
      const component = mountComponent();
      setGlobal({ showLabels: false });
      expect(component.effectiveShowLabel(ann)).toBeFalse();
    });

    it('lets a per-annotation override force a label on while global is off', () => {
      const component = mountComponent();
      setGlobal({ showLabels: false });
      expect(component.effectiveShowLabel({ ...ann, style: { showLabel: true } })).toBeTrue();
    });

    it('shows distance only when the global (or per-annotation) toggle is on', () => {
      const component = mountComponent();
      setGlobal({ showDistance: false });
      expect(component.effectiveShowDistance(ann)).toBeFalse();
      setGlobal({ showDistance: true });
      expect(component.effectiveShowDistance(ann)).toBeTrue();
      expect(
        component.effectiveShowDistance({ ...ann, style: { showDistance: false } }),
      ).toBeFalse();
    });

    it('formats the distance as a compact light-year string', () => {
      const component = mountComponent();
      expect(component.formatDistance(ann.distanceLy)).toBe('24,100 ly');
      expect(component.formatDistance(undefined)).toBe('');
    });

    it('marks an estimated distance with a tilde and leaves a measured one bare', () => {
      const component = mountComponent();
      expect(component.formatDistance(2_100_000_000, 'photometric-redshift')).toBe('~2.1 Bly');
      expect(component.formatDistance(2_100_000_000, 'redshift')).toBe('2.1 Bly');
    });

    it('prefixes the magnitude with "mag" and leaves the band to the detail pane', () => {
      const component = mountComponent();
      expect(component.formatMagnitude(14.2)).toBe('mag 14.2');
    });
  });
});

describe('StellarMapPreviewComponent rendered markers', () => {
  let data: {
    stellarMapData: ReturnType<typeof signal<StellarMapData>>;
    cardData: ReturnType<typeof signal<{ author: string; title: string }>>;
    selectedAnnotationId: ReturnType<typeof signal<string | null>>;
    selectAnnotation: jasmine.Spy;
  };
  let fixture: ComponentFixture<StellarMapPreviewComponent>;

  /** How the browser serialises a colour in an inline style (hex comes back as `rgb()`). */
  function cssColor(hex: string): string {
    const probe = document.createElement('span');
    probe.style.color = hex;
    return probe.style.color;
  }

  function markers(): HTMLElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '[data-testid="annotation-marker"]',
      ),
    );
  }

  function marker(id: string): HTMLElement {
    const found = markers().find((el) => el.dataset['annotationId'] === id);
    if (!found) {
      throw new Error(`No rendered marker for "${id}"`);
    }
    return found;
  }

  function label(id: string): HTMLElement | null {
    return marker(id).querySelector<HTMLElement>('[data-testid="annotation-label"]');
  }

  function render(annotations: ImageAnnotation[]): void {
    data.stellarMapData.update((d) => ({ ...d, annotations }));
    fixture.detectChanges();
  }

  /** Switches the magnitude and distance line under every label on or off. */
  function setSublines(isShown: boolean): void {
    data.stellarMapData.update((d) => ({
      ...d,
      globalAnnotationSettings: {
        ...d.globalAnnotationSettings,
        showMagnitude: isShown,
        showDistance: isShown,
      },
    }));
  }

  beforeEach(async () => {
    data = {
      stellarMapData: signal<StellarMapData>({ ...MINIMAL_MAP_DATA }),
      cardData: signal({ author: '@tester', title: 'Test field' }),
      selectedAnnotationId: signal<string | null>(null),
      selectAnnotation: jasmine.createSpy('selectAnnotation'),
    };

    // The real template is kept; only the heavy children are swapped for stubs.
    await TestBed.configureTestingModule({
      providers: [
        { provide: CardDataService, useValue: data },
        { provide: AstrosolveService, useValue: {} },
        { provide: WcsService, useValue: {} },
        { provide: AnalyticsService, useValue: makeAnalyticsStub() },
      ],
    })
      .overrideComponent(StellarMapPreviewComponent, {
        set: {
          imports: [
            NgClass,
            NgStyle,
            AnnotationLabelComponent,
            AnnotationMarkComponent,
            BaseCardPreviewStub,
            StellarUploadPanelStub,
            IconButtonComponent,
            IconComponent,
            PillBadgeComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(StellarMapPreviewComponent);
    fixture.detectChanges();
  });

  it('should render one marker per visible annotation, tagged with its kind', () => {
    render([NAMED_GALAXY, NAMED_STAR, makeAnnotation('custom-1')]);

    expect(markers().length).toBe(3);
    expect(marker('ngc').dataset['kind']).toBe('galaxy');
    expect(marker('vega').dataset['kind']).toBe('star');
    expect(marker('custom-1').dataset['kind']).toBe('other');
  });

  it('should paint the ring and the label in the kind colour as inline styles', () => {
    render([NAMED_GALAXY]);

    expect(marker('ngc').style.color).toBe(cssColor(KIND_RING.galaxy));
    expect(label('ngc')?.style.color).toBe(cssColor(KIND_TEXT.galaxy));
  });

  it("should paint an object's own colour over its kind colour", () => {
    render([{ ...NAMED_GALAXY, style: { color: '#abcdef', labelColor: '#fedcba' } }]);

    expect(marker('ngc').style.color).toBe(cssColor('#abcdef'));
    expect(label('ngc')?.style.color).toBe(cssColor('#fedcba'));
  });

  it('should paint a custom circle in the global colour', () => {
    render([makeAnnotation('custom-1')]);

    expect(marker('custom-1').style.color).toBe(cssColor(GLOBAL_RING));
    expect(label('custom-1')?.style.color).toBe(cssColor(GLOBAL_TEXT));
  });

  it('should render an anonymous star as a small mark without a label', () => {
    render([FIELD_STAR, NAMED_STAR]);

    const mark = marker('gaia');
    expect(mark.dataset['anonymousStar']).toBe('true');
    expect(label('gaia')).toBeNull();
    expect(mark.style.width).toBe(`${FIELD_STAR.radiusDb * 2 * ANONYMOUS_STAR_RADIUS_SCALE}px`);
    expect(mark.style.color).toBe(cssColor(KIND_RING.star));
  });

  it('should label named stars and leave them unmarked as anonymous', () => {
    render([FIELD_STAR, NAMED_STAR]);

    expect(marker('vega').dataset['anonymousStar']).toBeUndefined();
    expect(label('vega')?.textContent).toContain('Vega');
    expect(marker('vega').style.width).toBe(`${NAMED_STAR.radiusDb * 2}px`);
  });

  it('should show the label of an anonymous star once it is selected', () => {
    render([FIELD_STAR]);
    expect(label('gaia')).toBeNull();

    data.selectedAnnotationId.set('gaia');
    fixture.detectChanges();

    expect(label('gaia')?.textContent).toContain('Gaia DR3 1');
    expect(marker('gaia').classList.contains('selected')).toBeTrue();
  });

  it('should not draw an object that does not show in the picture until "In my image only" is off', () => {
    render([NAMED_GALAXY, { ...SURVEY_GALAXY, isDetected: false }]);
    expect(markers().map((el) => el.dataset['annotationId'])).toEqual(['ngc']);

    data.stellarMapData.update((d) => ({ ...d, filters: { ...d.filters, onlyDetected: false } }));
    fixture.detectChanges();

    expect(markers().map((el) => el.dataset['annotationId'])).toEqual(['ngc', 'pgc']);
  });

  // The image exporter captures this same DOM, so what is asserted here is
  // also what lands in the exported picture.
  describe('magnitude and distance under a label', () => {
    /** The text of a label with its whitespace collapsed, as it reads on the map. */
    function labelText(id: string): string {
      return (label(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }

    function showSublines(): void {
      setSublines(true);
    }

    it('should draw the magnitude after "mag" and leave its band to the detail pane', () => {
      showSublines();
      render([{ ...NAMED_GALAXY, magnitude: 14.2, magnitudeBand: 'B' }]);

      expect(labelText('ngc')).toBe('NGC 3031 mag 14.2');
    });

    it('should draw the magnitude alone when the distance is unknown', () => {
      showSublines();
      render([NAMED_GALAXY]);

      expect(labelText('ngc')).toBe('NGC 3031 mag 7.0');
    });

    it('should mark an estimated distance with a tilde', () => {
      showSublines();
      render([
        {
          ...DEEP_SURVEY_GALAXY,
          magnitudeBand: 'K',
          distanceLy: 2_100_000_000,
          distanceMethod: 'photometric-redshift',
        },
      ]);

      expect(labelText('glade')).toBe('2MASX J1403+5414 ~2.1 Bly · mag 15.4');
    });

    it('should draw a measured distance without a tilde', () => {
      showSublines();
      render([{ ...NAMED_GALAXY, distanceLy: 11_500_000, distanceMethod: 'standard-candle' }]);

      expect(labelText('ngc')).toBe('NGC 3031 11.5 Mly · mag 7.0');
    });

    it('should draw neither while magnitudes and distances are switched off', () => {
      setSublines(false);
      render([
        { ...NAMED_GALAXY, magnitudeBand: 'B', distanceLy: 11_500_000, distanceMethod: 'estimated' },
      ]);

      expect(labelText('ngc')).toBe('NGC 3031');
    });
  });

  describe('a popular name carried by several objects', () => {
    /** The Heart Nebula as a catalogue lists it twice: the cluster inside it and the nebula itself. */
    const CLUSTER: ImageAnnotation = {
      id: 'ic1805',
      xPercent: 30,
      yPercent: 30,
      radiusDb: 20,
      label: 'Heart Nebula',
      name: 'IC 1805',
      commonName: 'Heart Nebula',
      visible: true,
      source: 'local',
      type: 'OCl',
      catalog: 'NGC/IC',
      sizeArcmin: 20,
      aliases: [{ name: 'IC 1805', catalog: 'NGC/IC' }],
    };
    const NEBULA: ImageAnnotation = {
      id: 'sh2-190',
      xPercent: 70,
      yPercent: 70,
      radiusDb: 60,
      label: 'Heart Nebula',
      name: 'Sh2-190',
      commonName: 'Heart Nebula',
      visible: true,
      source: 'local',
      type: 'HII',
      catalog: 'Sh2',
      sizeArcmin: 150,
      aliases: [{ name: 'Sh2-190', catalog: 'Sh2' }],
    };

    /** The name drawn on a marker's label. */
    function drawnName(id: string): string {
      return label(id)?.querySelector('.ann-name')?.textContent?.trim() ?? '';
    }

    // The label then reads as the name alone.
    beforeEach(() => setSublines(false));

    it('should draw the name once, on the larger object, and the other with its designation', () => {
      render([CLUSTER, NEBULA]);

      expect(drawnName('sh2-190')).toBe('Heart Nebula');
      expect(drawnName('ic1805')).toBe('IC 1805');
    });

    it('should draw the name on the remaining object once the one that kept it is filtered out', () => {
      render([CLUSTER, NEBULA]);
      expect(drawnName('ic1805')).toBe('IC 1805');

      data.stellarMapData.update((d) => ({
        ...d,
        filters: { ...d.filters, showNebulae: false, showSharpless: false },
      }));
      fixture.detectChanges();

      expect(markers().map((el) => el.dataset['annotationId'])).toEqual(['ic1805']);
      expect(drawnName('ic1805')).toBe('Heart Nebula');
    });

    it('should draw the name on the remaining object once the one that kept it is removed', () => {
      render([CLUSTER, NEBULA]);

      render([CLUSTER]);

      expect(drawnName('ic1805')).toBe('Heart Nebula');
    });

    it('should draw the name on the remaining object once the label of the one that kept it is switched off', () => {
      render([CLUSTER, { ...NEBULA, style: { showLabel: false } }]);

      expect(label('sh2-190')).toBeNull();
      expect(drawnName('ic1805')).toBe('Heart Nebula');
    });

    it('should take the name back to the larger object when it is shown again', () => {
      render([CLUSTER]);
      expect(drawnName('ic1805')).toBe('Heart Nebula');

      render([CLUSTER, NEBULA]);

      expect(drawnName('ic1805')).toBe('IC 1805');
      expect(drawnName('sh2-190')).toBe('Heart Nebula');
    });

    it('should draw the name on the smaller object once the user gives the larger one a label of its own', () => {
      render([CLUSTER, { ...NEBULA, style: { customLabel: 'My heart' } }]);

      expect(drawnName('sh2-190')).toBe('My heart');
      expect(drawnName('ic1805')).toBe('Heart Nebula');
    });

    it('should keep the popular name on the tooltip of the object drawn with its designation', () => {
      render([CLUSTER, NEBULA]);

      expect(marker('ic1805').title).toBe('Heart Nebula');
    });
  });

  describe('markers and labels on a large photo', () => {
    /** A photo four times the 1080 px that labels and lines are sized for. */
    function setImageSize(naturalWidth: number | undefined, naturalHeight: number | undefined): void {
      data.stellarMapData.update((d) => ({ ...d, naturalWidth, naturalHeight }));
    }

    it('should hand the image scale to the marker, which sizes the outline of a selected one', () => {
      setImageSize(4320, 6480);
      render([NAMED_GALAXY]);

      expect(marker('ngc').style.getPropertyValue('--ann-line')).toBe('4px');
    });

    it('should hand a scale of 1 px to the markers of a photo up to 1080 px, and while its size is unknown', () => {
      render([NAMED_GALAXY]);
      expect(marker('ngc').style.getPropertyValue('--ann-line')).toBe('1px');

      setImageSize(1080, 720);
      fixture.detectChanges();
      expect(marker('ngc').style.getPropertyValue('--ann-line')).toBe('1px');
    });
  });

  describe('labels of objects almost on top of each other', () => {
    /** Two galaxies 1% of the image apart: their labels below them would overlap. */
    const FIRST: ImageAnnotation = { ...NAMED_GALAXY, id: 'first', xPercent: 50, yPercent: 50, radiusDb: 12 };
    const SECOND: ImageAnnotation = {
      ...NAMED_GALAXY,
      id: 'second',
      label: 'NGC 3034',
      name: 'NGC 3034',
      xPercent: 51,
      yPercent: 50,
      radiusDb: 12,
    };

    /** The classes that say where a marker's label sits. */
    function placeOf(id: string): string[] {
      return Array.from(label(id)?.classList ?? []).filter((name) =>
        ['label-below', 'label-top', 'label-right', 'label-left'].includes(name),
      );
    }

    beforeEach(() => setSublines(false));

    it('should move one of the two labels out of the way once the size of the image is known', () => {
      data.stellarMapData.update((d) => ({ ...d, naturalWidth: 2000, naturalHeight: 1000 }));
      render([FIRST, SECOND]);

      expect(placeOf('first')).toEqual(['label-below']);
      expect(placeOf('second')).not.toEqual(['label-below']);
    });

    it('should leave every label at its usual place while the size of the image is unknown', () => {
      render([FIRST, SECOND]);

      expect(placeOf('first')).toEqual(['label-below']);
      expect(placeOf('second')).toEqual(['label-below']);
    });

    it('should leave every label at its usual place while only one side of the image is known', () => {
      data.stellarMapData.update((d) => ({ ...d, naturalWidth: 2000, naturalHeight: 0 }));
      render([FIRST, SECOND]);

      expect(placeOf('first')).toEqual(['label-below']);
      expect(placeOf('second')).toEqual(['label-below']);
    });

    it('should lay the labels out as soon as the size of the image becomes known', () => {
      render([FIRST, SECOND]);
      expect(placeOf('second')).toEqual(['label-below']);

      data.stellarMapData.update((d) => ({ ...d, naturalWidth: 2000, naturalHeight: 1000 }));
      fixture.detectChanges();

      expect(placeOf('second')).not.toEqual(['label-below']);
    });

    it('should keep the labels where they are when only a colour or an opacity changes', () => {
      data.stellarMapData.update((d) => ({ ...d, naturalWidth: 2000, naturalHeight: 1000 }));
      render([FIRST, SECOND]);
      const before = [placeOf('first'), placeOf('second')];

      data.stellarMapData.update((d) => ({
        ...d,
        globalAnnotationSettings: { ...d.globalAnnotationSettings, circleOpacity: 0.4, labelOpacity: 0.5 },
        kindStyles: { ...d.kindStyles, galaxy: { color: '#abcdef', labelColor: '#fedcba' } },
      }));
      fixture.detectChanges();

      expect([placeOf('first'), placeOf('second')]).toEqual(before);
      expect(marker('first').style.color).toBe(cssColor('#abcdef'));
      expect(label('second')?.style.color).toBe(cssColor('#fedcba'));
      expect(label('second')?.style.opacity).toBe('0.5');
    });
  });

  describe('coordinate-style survey names', () => {
    // The label then reads as the name alone.
    beforeEach(() => setSublines(false));

    it('should draw a coordinate-style survey name shortened', () => {
      render([DEEP_SURVEY_GALAXY]);

      expect(label('glade')?.textContent?.trim()).toBe('2MASX J1403+5414');
    });

    it('should keep the full name on the marker tooltip', () => {
      render([DEEP_SURVEY_GALAXY]);

      expect(marker('glade').title).toBe('2MASX J14030580+5414503');
    });

    it('should keep the full name in the toolbar while the object is selected', () => {
      data.stellarMapData.update((d) => ({ ...d, backgroundImage: 'data:img' }));
      render([DEEP_SURVEY_GALAXY]);
      data.selectedAnnotationId.set('glade');
      fixture.detectChanges();

      const chip = (fixture.nativeElement as HTMLElement).querySelector('.selected-annotation-label');
      expect(chip?.textContent?.trim()).toBe('2MASX J14030580+5414503');
      expect(label('glade')?.textContent?.trim()).toBe('2MASX J1403+5414');
    });

    it('should draw a label the user chose in full, even a coordinate-style one', () => {
      render([
        { ...DEEP_SURVEY_GALAXY, style: { customLabel: 'WISEA J140305.80+541450.3' } },
      ]);

      expect(label('glade')?.textContent?.trim()).toBe('WISEA J140305.80+541450.3');
    });

    it('should leave catalogue-number names as they are', () => {
      render([NAMED_GALAXY, SURVEY_GALAXY]);

      expect(label('ngc')?.textContent?.trim()).toBe('NGC 3031');
      expect(label('pgc')?.textContent?.trim()).toBe('PGC 28630');
    });
  });
});
