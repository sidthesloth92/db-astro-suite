import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HelpIconComponent } from './help-icon.component';

describe('HelpIconComponent', () => {
  let fixture: ComponentFixture<HelpIconComponent>;

  /** The help trigger rendered by the component. */
  function trigger(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('.help-icon') as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HelpIconComponent] });
    fixture = TestBed.createComponent(HelpIconComponent);
    fixture.componentRef.setInput('text', 'How long the camera holds still');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.querySelectorAll('[role="tooltip"]').forEach((e) => e.remove());
  });

  it('should expose the explanation as the accessible name of the help trigger', () => {
    expect(trigger().getAttribute('aria-label')).toBe('How long the camera holds still');
  });

  it('should be reachable with the keyboard', () => {
    expect(trigger().tabIndex).toBe(0);
  });

  it('should render the question-mark icon', () => {
    expect(trigger().querySelector('dba-ui-icon')).not.toBeNull();
  });

  it('should update the accessible name when the text changes', () => {
    fixture.componentRef.setInput('text', 'Seconds per loop');
    fixture.detectChanges();
    expect(trigger().getAttribute('aria-label')).toBe('Seconds per loop');
  });

  it('should show the explanation in a tooltip when tapped on a touch screen', () => {
    trigger().dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    trigger().dispatchEvent(new MouseEvent('click'));
    const tip = document.querySelector('[role="tooltip"]');
    expect(tip?.textContent).toBe('How long the camera holds still');
  });
});
