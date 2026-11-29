import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonComponent, CardComponent } from '../../../shared/components';
import { GAMES, GameEntry } from '../../../games/games';

/** The course's Games page: one card per entry in the games list. */
@Component({
  selector: 'app-course-games',
  imports: [ButtonComponent, CardComponent],
  templateUrl: './course-games.component.html',
  styleUrl: './course-games.component.scss',
})
export class CourseGamesComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly games = GAMES;

  play(game: GameEntry): void {
    this.router.navigate([game.slug], { relativeTo: this.route });
  }
}
