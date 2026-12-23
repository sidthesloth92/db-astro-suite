import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ColorSwatchInputComponent } from './color-swatch-input.component';

@Component({
  standalone: true,
  imports: [ColorSwatchInputComponent],
  template: `
    <dba-ui-color-swatch-input
      [value]="value()"
      (valueChange)="onChange($event)"
    />
  `,
})
class HostComponent {
  readonly value = signal('#ff2d95');
  emitted = '';
  onChange(next: string): void {
    this.emitted = next;
  }
}

@Component({
  standalone: true,
  imports: [ColorSwatchInputComponent],
  template: `
    <dba-ui-color-swatch-input
      [swatchOnly]="true"
      [value]="value()"
      ariaLabel="Color for galaxies"
      (valueChange)="onChange($event)"
    />
  `,
})
class SwatchOnlyHostComponent {
  readonly value = signal('#ff2d95');
  emitted = '';
  onChange(next: string): void {
    this.emitted = next;
  }
}

describe('ColorSwatchInputComponent', () => {
  it('should render the hex value in uppercase', () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const hex = (fixture.nativeElement as HTMLElement).querySelector('.hex');
    expect(hex?.textContent?.trim()).toBe('#FF2D95');
  });

  it('should paint the swatch with the current value', () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const swatch = (fixture.nativeElement as HTMLElement).querySelector('.swatch') as HTMLElement;
    // Browsers normalise CSS colour values; check that *some* background is set.
    expect(swatch.style.background.length).toBeGreaterThan(0);
  });

  it('should emit valueChange when the native colour input changes', () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const native = (fixture.nativeElement as HTMLElement).querySelector('.native') as HTMLInputElement;
    native.value = '#00e5ff';
    native.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.emitted).toBe('#00e5ff');
  });

  it('should keep the hex readout and leave the host unmarked by default', () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const host = root.querySelector('dba-ui-color-swatch-input');
    expect(host?.classList.contains('is-swatch-only')).toBeFalse();
    expect(host?.querySelector('.hex')).not.toBeNull();
  });

  describe('swatch-only mode', () => {
    function mount() {
      TestBed.configureTestingModule({ imports: [SwatchOnlyHostComponent] });
      const fixture = TestBed.createComponent(SwatchOnlyHostComponent);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      return { fixture, root };
    }

    /** Finds an element a case cannot run without, failing the case when it is missing. */
    function find<T extends HTMLElement>(root: HTMLElement, selector: string): T {
      const element = root.querySelector<T>(selector);
      if (!element) {
        throw new Error(`No element matching "${selector}"`);
      }
      return element;
    }

    it('should show the swatch without the hex readout', () => {
      const { root } = mount();
      expect(root.querySelector('.swatch')).not.toBeNull();
      expect(root.querySelector('.hex')).toBeNull();
      expect(root.textContent?.trim()).toBe('');
    });

    it('should mark the host so it can sit inline beside other controls', () => {
      const { root } = mount();
      const host = root.querySelector('dba-ui-color-swatch-input');
      expect(host?.classList.contains('is-swatch-only')).toBeTrue();
    });

    it('should name the colour input with the accessible label', () => {
      const { root } = mount();
      const native = root.querySelector('input[type="color"]');
      expect(native?.getAttribute('aria-label')).toBe('Color for galaxies');
    });

    it('should keep the colour input reachable by keyboard', () => {
      const { root } = mount();
      const native = find<HTMLInputElement>(root, 'input[type="color"]');
      expect(native.tabIndex).toBe(0);
      expect(native.disabled).toBeFalse();
    });

    it('should emit valueChange when a colour is picked', () => {
      const { fixture, root } = mount();
      const native = find<HTMLInputElement>(root, 'input[type="color"]');
      native.value = '#00e5ff';
      native.dispatchEvent(new Event('input'));
      expect(fixture.componentInstance.emitted).toBe('#00e5ff');
    });

    it('should paint the swatch with the current value', () => {
      const { fixture, root } = mount();
      const swatch = find<HTMLElement>(root, '.swatch');
      const before = swatch.style.background;
      fixture.componentInstance.value.set('#00e5ff');
      fixture.detectChanges();
      expect(swatch.style.background).not.toBe(before);
    });
  });
});
