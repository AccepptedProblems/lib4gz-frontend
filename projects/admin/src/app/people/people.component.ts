import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ChipComponent, SmallInputComponent } from '@shared/components';
import { AdminApiService, PeopleFilter, Person } from '../admin-api.service';
import { ListFootComponent } from '../list-foot.component';
import { PagedList } from '../paged-list';
import { PersonBadgesComponent } from './person-badges.component';

const ACTIVITY: { value: PeopleFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE_7', label: 'Active in 7 days' },
  { value: 'ACTIVE_30', label: 'Active in 30 days' },
  { value: 'INACTIVE_30', label: 'Not active in 30 days' },
];

/** Everyone, or the teachers alone where the route says so. The search and the filter live in the address. */
@Component({
  selector: 'app-people',
  imports: [DatePipe, DecimalPipe, RouterLink, ChipComponent, SmallInputComponent, ListFootComponent, PersonBadgesComponent],
  templateUrl: './people.component.html',
  styleUrls: ['../table.scss', './people.component.scss'],
})
export class PeopleComponent {
  private readonly api = inject(AdminApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly teachers = this.route.snapshot.data['teachers'] === true;
  readonly filters = [
    ...ACTIVITY,
    this.teachers ? { value: 'NO_COURSE' as const, label: 'No course yet' } : { value: 'BLOCKED' as const, label: 'Blocked' },
  ];
  readonly filter = signal<PeopleFilter>('ALL');
  readonly search = signal('');
  readonly list = new PagedList<Person>(cursor =>
    this.api.people({ teachers: this.teachers, filter: this.filter(), q: this.search().trim() }, cursor));

  private readonly typed = new Subject<void>();

  constructor() {
    this.typed.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => this.keepInAddress());
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const filter = params.get('filter');
      this.filter.set(this.filters.find(known => known.value === filter)?.value ?? 'ALL');
      // A letter typed while the address changed must stay in the box.
      if ((params.get('q') ?? '') !== this.search().trim()) this.search.set(params.get('q') ?? '');
      this.list.load();
    });
    inject(DestroyRef).onDestroy(() => this.list.stop());
  }

  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.typed.next();
  }

  onFilter(value: string): void {
    this.filter.set(value as PeopleFilter);
    this.keepInAddress();
  }

  private keepInAddress(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: this.search().trim() || null, filter: this.filter() === 'ALL' ? null : this.filter() },
      replaceUrl: true,
    });
  }
}
