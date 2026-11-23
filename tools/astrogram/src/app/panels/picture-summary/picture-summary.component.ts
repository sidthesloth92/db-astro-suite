import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import type { PictureSummary } from '../../models/picture-summary.model';
import { CardDataService } from '../../services/card-data.service';
import { buildPictureSummary } from '../../utils/picture-summary.util';

/**
 * Short summary of a solved picture, shown above the annotation filters: how
 * many objects are on the map, how many the "In my image only" filter holds
 * back (with a way to show them), the farthest object (with a way to find
 * it), and a notice when the server's faint-object check did not run.
 * Renders nothing until a solve has put catalogue objects on the map.
 */
@Component({
  selector: 'dba-ag-picture-summary',
  standalone: true,
  templateUrl: './picture-summary.component.html',
  styleUrl: './picture-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureSummaryComponent {
  private readonly dataService = inject(CardDataService);
  private readonly injector = inject(Injector);

  /** The count sentence, a live region that also takes focus after "Show them". */
  private readonly countLine = viewChild<ElementRef<HTMLElement>>('countLine');

  /**
   * The three parts of the map document the summary depends on, each its own
   * `computed()`. They keep their identity through colour and style edits
   * (which replace other parts of the document), so those edits do not
   * recount every object of a wide field.
   */
  private readonly annotations = computed(() => this.dataService.stellarMapData().annotations);
  private readonly filters = computed(() => this.dataService.stellarMapData().filters);
  private readonly measurement = computed(() => this.dataService.stellarMapData().measurement);

  /** The summary of the solved picture, or null while there is nothing to summarise. */
  readonly summary = computed<PictureSummary | null>(() =>
    buildPictureSummary({
      annotations: this.annotations(),
      filters: this.filters(),
      measurement: this.measurement(),
    }),
  );

  /**
   * Switches "In my image only" off, so the objects it holds back are drawn.
   * The button disappears with them, so focus moves to the updated count line
   * once it has rendered, instead of falling back to the page.
   */
  showFaintObjects(): void {
    this.dataService.updateAnnotationFilters({ onlyDetected: false });
    afterNextRender(() => this.countLine()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * Selects the farthest object and brings it onto the map when a filter hides
   * it. Where focus goes next is up to the view that shows the object: the
   * desktop inspector focuses the selected object's Information section, the
   * phone shell the "Selected Target" tab.
   */
  findFarthest(): void {
    const id = this.summary()?.farthest?.id;
    if (id !== undefined) {
      this.dataService.revealAnnotation(id);
    }
  }
}
