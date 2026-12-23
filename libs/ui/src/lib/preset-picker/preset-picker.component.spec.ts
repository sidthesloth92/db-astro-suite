import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PresetPickerComponent } from './preset-picker.component';
import type { PresetPickerOption } from './preset-picker.model';

@Component({
  standalone: true,
  imports: [PresetPickerComponent],
  template: `
    <dba-ui-preset-picker
      [options]="options"
      [value]="value()"
      [label]="'Looks'"
      [thumbTemplate]="withThumbs() ? thumb : undefined"
      (presetSelect)="onSelect($event)"
    />
    <ng-template #thumb let-option><i class="thumb-art">{{ option.id }}</i></ng-template>
  `,
})
class HostComponent {
  readonly options: readonly PresetPickerOption[] = [
    { id: 'warp', label: 'Warp' },
    { id: 'drift', label: 'Drift' },
    { id: 'orbit', label: 'Orbit' },
  ];
  readonly value = signal<string | null>('drift');
  readonly withThumbs = signal(false);
  readonly emitted: string[] = [];
  onSelect(id: string): void {
    this.emitted.push(id);
  }
}

describe('PresetPickerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The preset buttons, in display order. */
  function cards(): HTMLButtonElement[] {
    return Array.from(host().querySelectorAll<HTMLButtonElement>('button'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('should render a group named after the label', () => {
    const group = host().querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('Looks');
    expect(host().querySelector('.label')?.textContent?.trim()).toBe('Looks');
  });

  it('should render one button per preset with its label', () => {
    expect(cards().map((c) => c.textContent?.trim())).toEqual(['Warp', 'Drift', 'Orbit']);
  });

  it('should mark only the preset matching the current settings as pressed', () => {
    expect(cards().map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(cards()[1].classList.contains('is-active')).toBeTrue();
  });

  it('should not read "Custom" while a preset matches', () => {
    expect(host().querySelector('.custom')).toBeNull();
  });

  it('should read "Custom" and press no preset when the settings match none', () => {
    fixture.componentInstance.value.set(null);
    fixture.detectChanges();
    expect(host().querySelector('.custom')?.textContent?.trim()).toBe('Custom');
    expect(cards().every((c) => c.getAttribute('aria-pressed') === 'false')).toBeTrue();
  });

  it('should emit the preset id when the user picks a preset', () => {
    cards()[2].click();
    expect(fixture.componentInstance.emitted).toEqual(['orbit']);
  });

  it('should draw a preview in each card from the thumb template when given', () => {
    expect(host().querySelector('.thumb-art')).toBeNull();
    fixture.componentInstance.withThumbs.set(true);
    fixture.detectChanges();
    const thumbs = Array.from(host().querySelectorAll('.thumb-art')).map((t) => t.textContent);
    expect(thumbs).toEqual(['warp', 'drift', 'orbit']);
  });
});
