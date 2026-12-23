import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlGroupComponent } from './control-group.component';

@Component({
  standalone: true,
  imports: [ControlGroupComponent],
  template: `
    <dba-ui-control-group [title]="'Camera'" [tag]="tag()">
      <p class="projected">Camera settings</p>
    </dba-ui-control-group>
  `,
})
class HostComponent {
  readonly tag = signal<string | undefined>(undefined);
}

describe('ControlGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  /** The rendered host element. */
  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('should render a section named after the title', () => {
    expect(host().querySelector('section')?.getAttribute('aria-label')).toBe('Camera');
  });

  it('should show the title as a heading', () => {
    expect(host().querySelector('h3')?.textContent?.trim()).toBe('Camera');
  });

  it('should project its settings inside the section', () => {
    expect(host().querySelector('section .projected')?.textContent).toBe('Camera settings');
  });

  it('should not show a tag when none is given', () => {
    expect(host().querySelector('.tag')).toBeNull();
  });

  it('should show the tag next to the title when given', () => {
    fixture.componentInstance.tag.set('Custom path');
    fixture.detectChanges();
    expect(host().querySelector('h3 .tag')?.textContent?.trim()).toBe('Custom path');
  });
});
