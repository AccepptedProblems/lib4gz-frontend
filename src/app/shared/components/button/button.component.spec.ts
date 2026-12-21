import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ButtonComponent, ButtonVariant } from './button.component';

describe('ButtonComponent', () => {
  let fixture: ComponentFixture<ButtonComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ButtonComponent);
  });

  function colorOf(variant: ButtonVariant): { hasClass: boolean; color: string } {
    fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    document.body.appendChild(fixture.nativeElement);
    return { hasClass: button.classList.contains(variant), color: getComputedStyle(button).color };
  }

  it('draws tertiary in dark teal text', () => {
    const r = colorOf('tertiary');
    expect(r.hasClass).toBeTrue();
    expect(r.color).toBe('rgb(0, 121, 107)');
  });

  it('draws warning in dark orange text', () => {
    const r = colorOf('warning');
    expect(r.hasClass).toBeTrue();
    expect(r.color).toBe('rgb(191, 54, 12)');
  });
});
