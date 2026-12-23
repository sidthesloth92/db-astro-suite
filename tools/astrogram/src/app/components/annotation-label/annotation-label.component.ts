import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';
import type { AnnotationLabelView } from '../../models/annotation-label-view.model';
import {
  DISTANCE_STAT_LABEL,
  MAGNITUDE_STAT_LABEL,
} from '../../utils/annotation-label.constants';

/**
 * Presentational text of one annotation label, drawn in the chosen label
 * style: Minimal (plain text), Atlas (serif name, mono data), Callout (name
 * on a shelf), Signal (a dark data card, large for a target) or Tag (a one
 * line pill). Where it sits, its size, colour and opacity are set on this
 * element by the map; everything in it is sized in em of that font size.
 */
@Component({
  selector: 'dba-ag-annotation-label',
  standalone: true,
  templateUrl: './annotation-label.component.html',
  styleUrl: './annotation-label.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped styles, every class prefixed `ann-`: the map can draw thousands
  // of labels and scoping attributes on each selector cost bundle size.
  encapsulation: ViewEncapsulation.None,
})
export class AnnotationLabelComponent {
  /** What the label says and how it is drawn, built once per change by the map. */
  readonly label = input.required<AnnotationLabelView>();

  /** Heading of the distance stat of a Signal target card. */
  protected readonly distanceStatLabel = DISTANCE_STAT_LABEL;
  /** Heading of the magnitude stat of a Signal target card. */
  protected readonly magnitudeStatLabel = MAGNITUDE_STAT_LABEL;
}
