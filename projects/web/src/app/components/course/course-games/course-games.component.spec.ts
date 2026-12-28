import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CourseGamesComponent } from './course-games.component';
import { GAMES } from '../../../games/games';

describe('CourseGamesComponent', () => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [CourseGamesComponent],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(CourseGamesComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows one card per game in the list', () => {
    const el = setup().nativeElement as HTMLElement;
    const cards = el.querySelectorAll('lib-card');
    expect(cards.length).toBe(GAMES.length);
    GAMES.forEach((g, i) => {
      expect(cards[i].textContent).toContain(g.name);
      expect(cards[i].textContent).toContain(g.blurb);
    });
  });

  it('names a card Tangerine Fisher', () => {
    const el = setup().nativeElement as HTMLElement;
    const names = Array.from(el.querySelectorAll('lib-card h3')).map(h => h.textContent?.trim());
    expect(names).toContain('Tangerine Fisher');
  });

  it('Play navigates to the game under the current route', () => {
    const fixture = setup();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const play = (fixture.nativeElement as HTMLElement).querySelector('lib-card button') as HTMLButtonElement;
    play.click();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.calls.mostRecent().args[0]).toEqual([GAMES[0].slug]);
  });
});
