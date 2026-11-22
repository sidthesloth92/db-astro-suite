import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { AnnotationRevealRequest } from '../../models/annotation-reveal-request.model';
import { CardDataService } from '../../services/card-data.service';
import { MobileShellComponent } from './mobile-shell.component';

/**
 * Behaviour tests for the mobile shell's stellar-section selection logic.
 * The template is overridden to empty so the heavy child panels are not
 * instantiated — these assert the component's public signals/handlers.
 */
describe('MobileShellComponent (stellar section selection)', () => {
  let dataStub: {
    activeMode: ReturnType<typeof signal<'infographic' | 'stellar-map'>>;
    selectedAnnotationId: ReturnType<typeof signal<string | null>>;
    revealRequest: ReturnType<typeof signal<AnnotationRevealRequest | null>>;
  };

  beforeEach(async () => {
    dataStub = {
      activeMode: signal<'infographic' | 'stellar-map'>('stellar-map'),
      selectedAnnotationId: signal<string | null>(null),
      revealRequest: signal<AnnotationRevealRequest | null>(null),
    };
    await TestBed.configureTestingModule({
      imports: [MobileShellComponent],
      providers: [{ provide: CardDataService, useValue: dataStub }],
    })
      .overrideComponent(MobileShellComponent, { set: { template: '' } })
      .compileComponents();
  });

  function create(): MobileShellComponent {
    return TestBed.createComponent(MobileShellComponent).componentInstance;
  }

  it('has no stellar section selected by default', () => {
    const cmp = create();
    expect(cmp.stellarSection()).toBeNull();
  });

  it('does not highlight any bottom-nav item before the user picks one', () => {
    const cmp = create();
    expect(cmp.activeStellarRailId()).toBe('');
  });

  it('keeps the sheet collapsed by default', () => {
    const cmp = create();
    expect(cmp.sheetExpanded()).toBe(false);
  });

  it('selects + expands only after the user taps a section', () => {
    const cmp = create();
    cmp.onStellarActivate('filters');
    expect(cmp.stellarSection()).toBe('filters');
    expect(cmp.activeStellarRailId()).toBe('filters');
    expect(cmp.sheetExpanded()).toBe(true);
  });

  it('collapses the sheet when switching modes', () => {
    const cmp = create();
    cmp.onStellarActivate('filters');
    expect(cmp.sheetExpanded()).toBe(true);
    cmp.onModeChange('infographic');
    expect(cmp.sheetExpanded()).toBe(false);
  });

  it('highlights "selected" when an annotation is selected, without a prior pick', () => {
    const cmp = create();
    dataStub.selectedAnnotationId.set('ann-1');
    expect(cmp.activeStellarRailId()).toBe('selected');
  });

  describe('when "Find" points at an object', () => {
    let fixture: ComponentFixture<MobileShellComponent>;
    let cmp: MobileShellComponent;

    /** Selects the object and publishes the reveal request, as "Find" does. */
    function find(annotationId: string): void {
      dataStub.selectedAnnotationId.set(annotationId);
      dataStub.revealRequest.set({ annotationId });
      fixture.detectChanges();
    }

    beforeEach(() => {
      fixture = TestBed.createComponent(MobileShellComponent);
      cmp = fixture.componentInstance;
      fixture.detectChanges();
      cmp.onStellarActivate('filters');
      fixture.detectChanges();
    });

    it('should collapse the Filters sheet so the map and the selection are visible', () => {
      expect(cmp.sheetExpanded()).toBe(true);

      find('ann-1');

      expect(cmp.sheetExpanded()).toBe(false);
    });

    it('should light up "Selected Target" in the bottom nav, as after tapping a marker', () => {
      find('ann-1');

      expect(cmp.activeStellarRailId()).toBe('selected');
      expect(cmp.stellarItems().map((item) => item.id)).toContain('selected');
    });

    it('should let the user reopen the sheet straight away', () => {
      find('ann-1');

      cmp.onStellarActivate('filters');
      fixture.detectChanges();

      expect(cmp.sheetExpanded()).toBe(true);
      expect(cmp.stellarSection()).toBe('filters');
    });

    it('should collapse the sheet again on a second "Find" for the same object', () => {
      find('ann-1');
      cmp.onStellarActivate('filters');
      fixture.detectChanges();

      find('ann-1');

      expect(cmp.sheetExpanded()).toBe(false);
    });

    it('should leave an open sheet alone when a marker is tapped', () => {
      dataStub.selectedAnnotationId.set('ann-2');
      fixture.detectChanges();

      expect(cmp.sheetExpanded()).toBe(true);
      expect(cmp.stellarSection()).toBe('filters');
    });
  });
});
