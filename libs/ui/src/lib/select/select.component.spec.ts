import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SelectComponent } from './select.component';
import type { SelectItem } from './select.model';

describe('SelectComponent', () => {
  let fixture: ComponentFixture<SelectComponent>;
  let emitted: Array<string | number | boolean>;

  const options: readonly SelectItem[] = [
    { label: '30 fps', value: '30' },
    { label: 'Smooth', options: [{ label: '60 fps', value: '60' }] },
  ];

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The native select element. */
  function select(): HTMLSelectElement {
    return host().querySelector('select') as HTMLSelectElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SelectComponent] });
    fixture = TestBed.createComponent(SelectComponent);
    fixture.componentRef.setInput('label', 'Frame rate');
    fixture.componentRef.setInput('options', options);
    fixture.componentRef.setInput('value', '60');
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  it('should show the label above the select', () => {
    expect(host().querySelector('.label')?.textContent?.trim()).toBe('Frame rate');
  });

  it('should render flat options and grouped options under their group', () => {
    const labels = Array.from(select().options).map((o) => o.textContent?.trim());
    expect(labels).toEqual(['30 fps', '60 fps']);
    const group = host().querySelector('optgroup');
    expect(group?.label).toBe('Smooth');
    expect(group?.querySelector('option')?.textContent?.trim()).toBe('60 fps');
  });

  it('should select the option matching the value', () => {
    expect(select().value).toBe('60');
  });

  it('should emit the chosen value when the user picks an option', () => {
    select().value = '30';
    select().dispatchEvent(new Event('change'));
    expect(emitted).toEqual(['30']);
  });

  it('should be enabled by default', () => {
    expect(select().disabled).toBeFalse();
  });

  it('should disable the native select when disabled is set', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(select().disabled).toBeTrue();
  });
});
