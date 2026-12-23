import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OptionCardComponent } from './option-card.component';

@Component({
  standalone: true,
  imports: [OptionCardComponent],
  template: `
    <dba-ui-option-card
      [label]="'Freeze'"
      [checked]="checked()"
      [disabled]="disabled()"
      [summary]="summary()"
      [help]="help()"
      (checkedChange)="onChange($event)"
    >
      <p class="projected">Freeze settings</p>
    </dba-ui-option-card>
  `,
})
class HostComponent {
  readonly checked = signal(false);
  readonly disabled = signal(false);
  readonly summary = signal('15 s → 5 s');
  readonly help = signal<string | undefined>(undefined);
  readonly emitted: boolean[] = [];
  onChange(next: boolean): void {
    this.emitted.push(next);
  }
}

describe('OptionCardComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The switch button in the card header. */
  function toggle(): HTMLButtonElement {
    return host().querySelector('button[role="switch"]') as HTMLButtonElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('should show the label and use it as the switch accessible name', () => {
    expect(host().querySelector('.title')?.textContent?.trim()).toBe('Freeze');
    expect(toggle().getAttribute('aria-label')).toBe('Freeze');
  });

  it('should read "Off" and hide its settings while unchecked', () => {
    expect(host().querySelector('.summary')?.textContent?.trim()).toBe('Off');
    expect(host().querySelector('.projected')).toBeNull();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('should show the summary and its settings while checked', () => {
    fixture.componentInstance.checked.set(true);
    fixture.detectChanges();
    expect(host().querySelector('.summary')?.textContent?.trim()).toBe('15 s → 5 s');
    expect(host().querySelector('.projected')?.textContent).toBe('Freeze settings');
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('should emit the toggled state when the user flips the switch', () => {
    toggle().click();
    fixture.componentInstance.checked.set(true);
    fixture.detectChanges();
    toggle().click();
    expect(fixture.componentInstance.emitted).toEqual([true, false]);
  });

  it('should lock the switch and not emit while disabled', () => {
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    expect(toggle().disabled).toBeTrue();
    toggle().click();
    expect(fixture.componentInstance.emitted).toEqual([]);
  });

  it('should show a help icon only when help text is given', () => {
    expect(host().querySelector('dba-ui-help-icon')).toBeNull();
    fixture.componentInstance.help.set('Holds the first frame before moving');
    fixture.detectChanges();
    const help = host().querySelector('dba-ui-help-icon .help-icon');
    expect(help?.getAttribute('aria-label')).toBe('Holds the first frame before moving');
  });
});
