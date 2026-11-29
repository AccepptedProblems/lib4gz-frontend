import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have the 'lib4gz-fe' title`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('lib4gz-fe');
  });

  it('should render the router outlet', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  describe('navbar', () => {
    const routes = [{ path: '**', children: [] }];

    async function navbarAfter(url: string): Promise<boolean> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [AppComponent],
        providers: [provideHttpClient(), provideRouter(routes)],
      }).compileComponents();
      const fixture = TestBed.createComponent(AppComponent);
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
      return fixture.componentInstance.showNavbar();
    }

    it('shows on the Games page', async () => {
      expect(await navbarAfter('/course/c1/games')).toBeTrue();
    });

    it('hides inside a game', async () => {
      expect(await navbarAfter('/course/c1/games/lightning-kart')).toBeFalse();
    });

    it('hides inside a game with a query string', async () => {
      expect(await navbarAfter('/course/c1/games/lightning-kart?track=test')).toBeFalse();
    });

    it('shows on the old race address, which no longer matches', async () => {
      expect(await navbarAfter('/course/c1/race')).toBeTrue();
    });
  });
});
