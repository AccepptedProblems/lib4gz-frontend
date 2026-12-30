import { Component, input } from '@angular/core';
import { ButtonComponent, EmptyStateComponent, SpinnerComponent } from '@shared/components';
import { PagedList } from './paged-list';

/** What stands under the rows of a `PagedList`: loading, a failure with Retry, nothing found, or Load more. */
@Component({
  selector: 'app-list-foot',
  imports: [ButtonComponent, EmptyStateComponent, SpinnerComponent],
  template: `
    @if (list().error(); as error) {
      <lib-empty-state icon="error_outline" tone="error" role="alert" [message]="error">
        <lib-button variant="secondary" (buttonClick)="list().items().length ? list().more() : list().load()">Try again</lib-button>
      </lib-empty-state>
    } @else if (list().loading() && !list().items().length) {
      <div class="center"><lib-spinner type="screen" [diameter]="32" label="Loading..." /></div>
    } @else if (!list().items().length) {
      <lib-empty-state [icon]="icon()" [message]="empty()" />
    } @else if (list().hasMore()) {
      <div class="center">
        <lib-button variant="secondary" [isLoading]="list().loading()" (buttonClick)="list().more()">Load more</lib-button>
      </div>
    }
  `,
  styles: `.center { display: flex; justify-content: center; padding: var(--spacing-lg) }`,
})
export class ListFootComponent {
  list = input.required<PagedList<unknown>>();
  icon = input('search_off');
  empty = input.required<string>();
}
