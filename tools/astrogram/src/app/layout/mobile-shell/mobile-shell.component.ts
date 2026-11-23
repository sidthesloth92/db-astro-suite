import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  BottomNavComponent,
  FloatingSheetComponent,
  IconComponent,
  SegmentedTabsComponent,
  apertureIcon,
  cropIcon,
  downloadIcon,
  filterIcon,
  imageIcon,
  paletteIcon,
  targetIcon,
  telescopeIcon,
} from '@db-astro-suite/ui';
import {
  MODE_TAB_OPTIONS,
  activeModeToTabId,
  tabIdToActiveMode,
} from '../../constants/mode-tabs.constants';
import type {
  MobileInfographicId,
  MobileNavItem,
  MobileStellarId,
} from '../inspector-section.types';
import { CaptionSectionComponent } from '../../components/caption-section/caption-section';
import { CardPreviewComponent } from '../../components/card-preview/card-preview';
import { StellarMapPreviewComponent } from '../../components/stellar-map-preview/stellar-map-preview';
import { AnnotationFiltersPanelComponent } from '../../panels/annotation-filters/annotation-filters-panel.component';
import { AnnotationSelectedPanelComponent } from '../../panels/annotation-selected/annotation-selected-panel.component';
import { AnnotationStylePanelComponent } from '../../panels/annotation-style/annotation-style-panel.component';
import { CapturePanelComponent } from '../../panels/capture/capture-panel.component';
import { EquipmentPanelComponent } from '../../panels/equipment/equipment-panel.component';
import { ExportPanelComponent } from '../../panels/export/export-panel.component';
import { ObjectInfoPanelComponent } from '../../panels/object-info/object-info-panel.component';
import { LayoutPanelComponent } from '../../panels/layout/layout-panel.component';
import { CardDataService } from '../../services/card-data.service';
import { AstrogramTopBarComponent } from '../astrogram-top-bar/astrogram-top-bar.component';
import { SELECTED_TARGET_NAV_LABEL } from './mobile-shell.constants';

/**
 * Mobile shell layout: compact top bar, full-bleed preview, and a
 * floating semi-transparent control sheet at the bottom. Tapping a
 * bottom-nav icon expands the sheet onto the relevant panel.
 */
@Component({
  selector: 'dba-ag-mobile-shell',
  standalone: true,
  imports: [
    AstrogramTopBarComponent,
    CardPreviewComponent,
    CaptionSectionComponent,
    StellarMapPreviewComponent,
    FloatingSheetComponent,
    BottomNavComponent,
    SegmentedTabsComponent,
    ObjectInfoPanelComponent,
    CapturePanelComponent,
    EquipmentPanelComponent,
    ExportPanelComponent,
    LayoutPanelComponent,
    AnnotationFiltersPanelComponent,
    AnnotationStylePanelComponent,
    AnnotationSelectedPanelComponent,
    IconComponent,
  ],
  templateUrl: './mobile-shell.component.html',
  styleUrls: ['./mobile-shell.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileShellComponent {
  private readonly dataService = inject(CardDataService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Glyphs surfaced via the bottom-nav `navIcon` template switch. */
  protected readonly imageIcon = imageIcon;
  protected readonly apertureIcon = apertureIcon;
  protected readonly telescopeIcon = telescopeIcon;
  protected readonly cropIcon = cropIcon;
  protected readonly paletteIcon = paletteIcon;
  protected readonly filterIcon = filterIcon;
  protected readonly targetIcon = targetIcon;
  protected readonly downloadIcon = downloadIcon;

  /** Active top-level mode mirrored from the shared signal. */
  readonly activeMode = computed(() => this.dataService.activeMode());

  /** Segmented-tab options for the Infographics / Stellar map toggle at the top. */
  readonly modeOptions = MODE_TAB_OPTIONS;

  /** Active mode mapped to the tab id consumed by `<dba-ui-segmented-tabs>`. */
  readonly selectedModeId = computed(() => activeModeToTabId(this.dataService.activeMode()));

  /**
   * Forwards the top-bar mode-tab change into `CardDataService`. Collapses the
   * floating sheet so a panel left open in one mode does not carry over and
   * appear pre-opened in the other.
   */
  onModeChange(id: string): void {
    this.dataService.activeMode.set(tabIdToActiveMode(id));
    this.sheetExpanded.set(false);
  }

  /** Active mobile section for infographic mode. */
  readonly infographicSection = signal<MobileInfographicId>('layout');
  /**
   * The stellar section the user explicitly picked from the bottom-nav, or
   * `null` when they have not picked one yet. Null means no nav item is
   * highlighted and the sheet shows no panel — so nothing is presumptively
   * selected on entering the stellar map.
   */
  private readonly _userStellarSection = signal<MobileStellarId | null>(null);
  /**
   * Derived stellar section, or `null` when nothing is active.
   * - If the user picked a section → that section.
   * - If the user's pick was `'selected'` but the annotation that justified it
   *   has since cleared → `null` (drop back to no selection).
   * - Otherwise (no pick yet) → `null`.
   * Synchronous derivation eliminates the race window inherent to effect-based bouncing.
   */
  readonly stellarSection = computed<MobileStellarId | null>(() => {
    const user = this._userStellarSection();
    if (user === 'selected' && this.dataService.selectedAnnotationId() === null) {
      return null;
    }
    return user;
  });

  /** Whether the floating sheet is currently expanded. */
  readonly sheetExpanded = signal<boolean>(false);

  /** The reveal request already acted on, so only a new one collapses the sheet. */
  private handledRevealRequest = this.dataService.revealRequest();

  /**
   * Collapses the sheet when the app points the user at an object ("Find" in
   * the picture summary). Tapping a marker never opens or closes the sheet,
   * and "Find" is pressed inside the open Filters sheet, which covers most of
   * the map: collapsing it leaves the same view as tapping that marker with
   * the sheet closed, the object selected and in sight. Only a new request
   * triggers it, so the user can reopen the sheet straight away.
   *
   * The collapsed sheet keeps its content in place but hidden, so focus would
   * stay on a hidden "Find" button: once rendered, focus moves to the
   * "Selected Target" tab, the way to open the object's details.
   */
  private readonly collapseSheetOnReveal = effect(() => {
    const request = this.dataService.revealRequest();
    if (!request || request === this.handledRevealRequest) {
      return;
    }
    this.handledRevealRequest = request;
    this.sheetExpanded.set(false);
    afterNextRender(() => this.focusSelectedTargetTab(), { injector: this.injector });
  });

  /** Bottom-nav items for infographic mode. */
  readonly infographicItems: ReadonlyArray<MobileNavItem<MobileInfographicId>> = [
    { id: 'layout', label: 'Layout', iconName: 'crop' },
    { id: 'object', label: 'Info', iconName: 'image' },
    { id: 'capture', label: 'Capture', iconName: 'aperture' },
    { id: 'equipment', label: 'Gear', iconName: 'telescope' },
    { id: 'export', label: 'Export', iconName: 'download' },
  ];

  /**
   * Gates the "Selected Target" bottom-nav item — visible only while an
   * annotation is currently selected. Mirrors desktop-rail behaviour.
   */
  readonly hasSelectedAnnotation = computed(
    () => this.dataService.selectedAnnotationId() !== null,
  );

  /**
   * Bottom-nav highlight id. When an annotation is selected, the
   * "Selected Target" item lights up to indicate where the user can go
   * to inspect it — independent of which panel is actually showing in
   * the sheet (driven by `stellarSection`). Without a selection it follows
   * the active section, or `''` (no item highlighted) when nothing is picked.
   */
  readonly activeStellarRailId = computed<string>(() =>
    this.hasSelectedAnnotation() ? 'selected' : (this.stellarSection() ?? ''),
  );

  /**
   * Bottom-nav items for stellar mode. "Selected Target" is appended
   * only while an annotation is selected, mirroring the desktop rail.
   */
  readonly stellarItems = computed<ReadonlyArray<MobileNavItem<MobileStellarId>>>(() => {
    const base: ReadonlyArray<MobileNavItem<MobileStellarId>> = [
      { id: 'filters', label: 'Filters', iconName: 'filter' },
      { id: 'style', label: 'Style', iconName: 'palette' },
    ];
    const selected: MobileNavItem<MobileStellarId> = {
      id: 'selected',
      label: SELECTED_TARGET_NAV_LABEL,
      iconName: 'target',
    };
    const exportItem: MobileNavItem<MobileStellarId> = {
      id: 'export',
      label: 'Export',
      iconName: 'download',
    };
    return this.hasSelectedAnnotation()
      ? [...base, selected, exportItem]
      : [...base, exportItem];
  });

  /** Title to render in the expanded sheet, derived from the active section. */
  readonly sheetTitle = computed(() => {
    if (this.activeMode() === 'infographic') {
      const map: Record<MobileInfographicId, string> = {
        object: 'Object info',
        capture: 'Capture',
        equipment: 'Equipment',
        layout: 'Layout',
        export: 'Export',
      };
      return map[this.infographicSection()];
    }
    const section = this.stellarSection();
    if (section === null) {
      return '';
    }
    const map: Record<MobileStellarId, string> = {
      filters: 'Annotation filters',
      style: 'Annotation style',
      selected: 'Selected annotation',
      export: 'Export',
    };
    return map[section];
  });

  /** Handles a bottom-nav activation in infographic mode. */
  onInfographicActivate(id: string): void {
    if (!this.isInfographicId(id)) {
      return;
    }
    if (this.infographicSection() === id) {
      this.sheetExpanded.update((v) => !v);
    } else {
      this.infographicSection.set(id);
      this.sheetExpanded.set(true);
    }
  }

  /** Handles a bottom-nav activation in stellar mode. Navigation is
   * independent of selection state. */
  onStellarActivate(id: string): void {
    if (!this.isStellarId(id)) {
      return;
    }
    if (this.stellarSection() === id) {
      this.sheetExpanded.update((v) => !v);
    } else {
      this._userStellarSection.set(id);
      this.sheetExpanded.set(true);
    }
  }

  /** Moves focus to the bottom-nav tab that opens the selected object. */
  private focusSelectedTargetTab(): void {
    this.host.nativeElement
      .querySelector<HTMLElement>(`[role="tab"][aria-label="${SELECTED_TARGET_NAV_LABEL}"]`)
      ?.focus();
  }

  private isInfographicId(id: string): id is MobileInfographicId {
    return (
      id === 'object' ||
      id === 'capture' ||
      id === 'equipment' ||
      id === 'layout' ||
      id === 'export'
    );
  }

  private isStellarId(id: string): id is MobileStellarId {
    return id === 'filters' || id === 'style' || id === 'selected' || id === 'export';
  }
}
