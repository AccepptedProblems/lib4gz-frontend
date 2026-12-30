import { Component, computed, input } from '@angular/core';
import { BadgeComponent } from '@shared/components';
import { UserRole } from '@shared/models';
import { Person } from '../admin-api.service';

@Component({
  selector: 'app-person-badges',
  imports: [BadgeComponent],
  template: `
    @if (isAdmin()) { <lib-badge variant="warning">Admin</lib-badge> }
    @if (isTeacher()) { <lib-badge variant="primary">Teacher</lib-badge> }
    @if (person().blocked) { <lib-badge variant="error">Blocked</lib-badge> }
  `,
  styles: `:host { display: flex; flex-wrap: wrap; gap: var(--spacing-xs) }`,
})
export class PersonBadgesComponent {
  person = input.required<Person>();
  readonly isAdmin = computed(() => this.person().roles.includes(UserRole.ADMIN));
  readonly isTeacher = computed(() => this.person().roles.includes(UserRole.TEACHER));
}
