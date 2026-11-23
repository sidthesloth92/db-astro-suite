import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { AnnotationMarkView } from '../../models/annotation-mark-view.model';

/**
 * Presentational SVG drawing of one annotation marker: its ring, type symbol
 * or corner brackets, and any leader line, centred on the marker element it
 * sits in. Coloured by that element's `color` (SVG `currentColor`), with a
 * dark under-stroke beneath every line. Pointer events pass through, so the
 * marker element's own box stays the hit area.
 */
@Component({
  selector: 'dba-ag-annotation-mark',
  standalone: true,
  templateUrl: './annotation-mark.component.html',
  styleUrl: './annotation-mark.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationMarkComponent {
  /** The drawing to render, built once per change by the map. */
  readonly mark = input.required<AnnotationMarkView>();
}
