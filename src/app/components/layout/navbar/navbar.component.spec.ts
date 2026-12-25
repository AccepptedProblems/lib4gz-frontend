import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { EMPTY } from 'rxjs';
import { NavbarComponent } from './navbar.component';
import { AuthService, MeService, NotificationService } from '../../../services';

@Component({ template: '' })
class BlankComponent {}

describe('NavbarComponent bell', () => {
  let fixture: ComponentFixture<NavbarComponent>;
  let service: NotificationService;
  let refresh: jasmine.Spy;
  let signedIn: boolean;

  beforeEach(() => {
    signedIn = true;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([{ path: 'next', component: BlankComponent }]),
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => signedIn, userInitial: () => 'A', userName: () => 'An', setCurrentUser: () => {} },
        },
        { provide: MeService, useValue: { getMe: () => EMPTY } },
      ],
    });
    service = TestBed.inject(NotificationService);
    refresh = spyOn(service, 'refreshCount');
  });

  const mount = () => {
    fixture = TestBed.createComponent(NavbarComponent);
    fixture.detectChanges();
  };
  const turn = (state: DocumentVisibilityState) => {
    spyOnProperty(document, 'visibilityState').and.returnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const bell = () => el().querySelector<HTMLButtonElement>('.bell-btn')!;
  const badge = () => el().querySelector('.bell-badge')?.textContent?.trim();
  const panel = () => el().querySelector('app-notification-panel');

  it('asks for the number on mount', () => {
    mount();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('asks after each navigation', async () => {
    mount();
    refresh.calls.reset();
    await TestBed.inject(Router).navigateByUrl('/next');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('asks when the tab turns visible', () => {
    mount();
    refresh.calls.reset();
    turn('visible');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('asks nothing when the tab is hidden', () => {
    mount();
    refresh.calls.reset();
    turn('hidden');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks nothing while signed out', async () => {
    signedIn = false;
    mount();
    await TestBed.inject(Router).navigateByUrl('/next');
    turn('visible');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks nothing after it is destroyed', async () => {
    mount();
    fixture.destroy();
    refresh.calls.reset();
    await TestBed.inject(Router).navigateByUrl('/next');
    turn('visible');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows no badge at 0, the number at 5 and "99+" at 120', () => {
    mount();
    const at = (count: number) => {
      service.unseenCount.set(count);
      fixture.detectChanges();
      return badge();
    };
    expect(at(0)).toBeUndefined();
    expect(at(5)).toBe('5');
    expect(bell().getAttribute('aria-label')).toBe('Notifications, 5 new');
    expect(at(99)).toBe('99');
    expect(at(120)).toBe('99+');
  });

  it('opens the list on a press, keeps it on a press inside and closes it on a press outside', () => {
    mount();
    bell().click();
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('/v1/notifications'));
    el().querySelector<HTMLElement>('.panel-title')!.click();
    fixture.detectChanges();
    expect(panel()).not.toBeNull();
    document.body.click();
    fixture.detectChanges();
    expect(panel()).toBeNull();
  });

  it('closes the user menu on a press outside', () => {
    mount();
    el().querySelector<HTMLButtonElement>('.navbar-avatar')!.click();
    fixture.detectChanges();
    expect(el().querySelector('.avatar-menu')).not.toBeNull();
    document.body.click();
    fixture.detectChanges();
    expect(el().querySelector('.avatar-menu')).toBeNull();
  });

  it('shows one of the list and the user menu at a time', () => {
    mount();
    const avatar = el().querySelector<HTMLButtonElement>('.navbar-avatar')!;
    bell().click();
    avatar.click();
    fixture.detectChanges();
    expect(panel()).toBeNull();
    bell().click();
    fixture.detectChanges();
    expect(el().querySelector('.avatar-menu')).toBeNull();
    expect(panel()).not.toBeNull();
  });
});
