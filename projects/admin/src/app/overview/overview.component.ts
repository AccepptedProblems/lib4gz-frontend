import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, RouterLink } from '@angular/router';
import { ButtonComponent, CardComponent, EmptyStateComponent, SpinnerComponent } from '@shared/components';
import { apiErrorMessage } from '@shared/utils/api-error';
import { AdminApiService, Overview } from '../admin-api.service';
import { DailyChartComponent } from './daily-chart.component';

interface Tile {
  label: string;
  value: number;
  path?: string;
  query?: Params;
}

@Component({
  selector: 'app-overview',
  imports: [DecimalPipe, RouterLink, ButtonComponent, CardComponent, EmptyStateComponent, SpinnerComponent, DailyChartComponent],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
})
export class OverviewComponent {
  private readonly api = inject(AdminApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly overview = signal<Overview | null>(null);
  readonly error = signal('');

  readonly groups = computed<{ title: string; tiles: Tile[] }[]>(() => {
    const all = this.overview();
    if (!all) return [];
    const { users, teachers } = all;
    return [
      {
        title: 'Users',
        tiles: [
          { label: 'Active in the last 7 days', value: users.active7, path: '/users', query: { filter: 'ACTIVE_7' } },
          { label: 'Active in the last 30 days', value: users.active30, path: '/users', query: { filter: 'ACTIVE_30' } },
          { label: 'New in the last 7 days', value: users.new7 },
          { label: 'New in the last 30 days', value: users.new30 },
          { label: 'All users', value: users.total, path: '/users' },
        ],
      },
      {
        title: 'Teachers',
        tiles: [
          { label: 'Active in the last 7 days', value: teachers.active7, path: '/teachers', query: { filter: 'ACTIVE_7' } },
          { label: 'Active in the last 30 days', value: teachers.active30, path: '/teachers', query: { filter: 'ACTIVE_30' } },
          { label: 'Have a course', value: teachers.withCourse },
          { label: 'No course yet', value: teachers.total - teachers.withCourse, path: '/teachers', query: { filter: 'NO_COURSE' } },
          { label: 'All teachers', value: teachers.total, path: '/teachers' },
        ],
      },
    ];
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.error.set('');
    this.api.overview().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: overview => this.overview.set(overview),
      error: err => this.error.set(apiErrorMessage(err, 'Could not load the overview. Check your connection and try again.')),
    });
  }
}
