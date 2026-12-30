import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminAction, AdminActionKind, AdminApiService } from '../admin-api.service';
import { ListFootComponent } from '../list-foot.component';
import { PagedList } from '../paged-list';

const WORDS: Record<AdminActionKind, string> = {
  TEACHER_GRANTED: 'Made a teacher',
  TEACHER_REMOVED: 'Removed as a teacher',
  USER_BLOCKED: 'Blocked',
  USER_UNBLOCKED: 'Unblocked',
  ANNOUNCEMENT_CREATED: 'Published an announcement',
  ANNOUNCEMENT_ENDED: 'Ended an announcement',
};

@Component({
  selector: 'app-history',
  imports: [DatePipe, RouterLink, ListFootComponent],
  template: `
    <div class="page-head"><h1 class="text-headline-medium">History</h1></div>
    @if (list.items().length) {
      <div class="table-wrap">
        <table class="text-body-medium">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Admin</th>
              <th scope="col">Action</th>
              <th scope="col">On</th>
            </tr>
          </thead>
          <tbody>
            @for (action of list.items(); track action.id) {
              <tr>
                <td class="when">{{ action.at | date: 'medium' }}</td>
                <td><a class="name" [routerLink]="['/users', action.adminId]">{{ action.adminName }}</a></td>
                <td>{{ WORDS[action.action] }}</td>
                <td>
                  @if (action.targetUserId) {
                    <a class="name" [routerLink]="['/users', action.targetUserId]">{{ action.targetName }}</a>
                  } @else {
                    {{ action.detail }}
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    <app-list-foot [list]="list" icon="history" empty="Nothing yet. What admins change will be listed here." />
  `,
  styleUrl: '../table.scss',
})
export class HistoryComponent {
  private readonly api = inject(AdminApiService);

  readonly WORDS = WORDS;
  readonly list = new PagedList<AdminAction>(cursor => this.api.actions(cursor));

  constructor() {
    this.list.load();
    inject(DestroyRef).onDestroy(() => this.list.stop());
  }
}
