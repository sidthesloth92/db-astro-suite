import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SwitchRowComponent } from './switch-row.component';

describe('SwitchRowComponent', () => {
  let fixture: ComponentFixture<SwitchRowComponent>;
  let emitted: boolean[];

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The switch button inside the row. */
  function toggle(): HTMLButtonElement {
    return host().querySelector('button[role="switch"]') as HTMLButtonElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchRowComponent] });
    fixture = TestBed.createComponent(SwitchRowComponent);
    fixture.componentRef.setInput('label', 'Loop seamlessly');
    emitted = [];
    fixture.componentInstance.checkedChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  it('should show the label and use it as the switch accessible name', () => {
    expect(host().textContent).toContain('Loop seamlessly');
    expect(toggle().getAttribute('aria-label')).toBe('Loop seamlessly');
  });

  it('should reflect the checked state in aria-checked', () => {
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('should emit true when the user turns the setting on', () => {
    toggle().click();
    expect(emitted).toEqual([true]);
  });

  it('should emit false when the user turns the setting off', () => {
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();
    toggle().click();
    expect(emitted).toEqual([false]);
  });

  it('should lock the switch and not emit while disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(toggle().disabled).toBeTrue();
    toggle().click();
    expect(emitted).toEqual([]);
  });

  it('should show a help icon only when help text is given', () => {
    expect(host().querySelector('dba-ui-help-icon')).toBeNull();
    fixture.componentRef.setInput('help', 'Joins the last frame to the first');
    fixture.detectChanges();
    const help = host().querySelector('dba-ui-help-icon .help-icon');
    expect(help?.getAttribute('aria-label')).toBe('Joins the last frame to the first');
  });
});
