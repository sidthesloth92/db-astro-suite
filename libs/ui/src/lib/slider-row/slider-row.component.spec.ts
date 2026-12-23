import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SliderRowComponent } from './slider-row.component';

describe('SliderRowComponent', () => {
  let fixture: ComponentFixture<SliderRowComponent>;
  let emitted: number[];

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The native range input inside the row. */
  function range(): HTMLInputElement {
    return host().querySelector('input[type="range"]') as HTMLInputElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SliderRowComponent] });
    fixture = TestBed.createComponent(SliderRowComponent);
    fixture.componentRef.setInput('label', 'Spin');
    fixture.componentRef.setInput('value', 3);
    fixture.componentRef.setInput('min', -10);
    fixture.componentRef.setInput('max', 10);
    fixture.componentRef.setInput('step', 0.5);
    fixture.componentRef.setInput('valueText', '3 clockwise');
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  it('should show the label and the formatted value', () => {
    expect(host().querySelector('.label-text')?.textContent?.trim()).toBe('Spin');
    expect(host().querySelector('.value')?.textContent?.trim()).toBe('3 clockwise');
  });

  it('should name the slider after the label and speak the formatted value', () => {
    expect(range().getAttribute('aria-label')).toBe('Spin');
    expect(range().getAttribute('aria-valuetext')).toBe('3 clockwise');
  });

  it('should leave aria-valuetext off when no formatted value is given', () => {
    fixture.componentRef.setInput('valueText', '');
    fixture.detectChanges();
    expect(range().hasAttribute('aria-valuetext')).toBeFalse();
  });

  it('should pass the range and step to the slider', () => {
    expect(range().min).toBe('-10');
    expect(range().max).toBe('10');
    expect(range().step).toBe('0.5');
    expect(range().value).toBe('3');
  });

  it('should emit the new number when the user moves the slider', () => {
    range().value = '-4.5';
    range().dispatchEvent(new Event('input'));
    expect(emitted).toEqual([-4.5]);
  });

  it('should not show a help icon when no help text is given', () => {
    expect(host().querySelector('dba-ui-help-icon')).toBeNull();
  });

  it('should show a help icon carrying the help text when given', () => {
    fixture.componentRef.setInput('help', 'Turns per loop');
    fixture.detectChanges();
    const help = host().querySelector('dba-ui-help-icon .help-icon');
    expect(help?.getAttribute('aria-label')).toBe('Turns per loop');
  });
});
