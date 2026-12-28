import { Component } from '@angular/core';
import { ButtonComponent, EmptyStateComponent } from '@shared/components';

@Component({
  selector: 'app-not-found',
  imports: [ButtonComponent, EmptyStateComponent],
  template: `
    <lib-empty-state icon="search_off" title="Page not found" message="This address does not lead anywhere in Lib4GZ Admin.">
      <lib-button routerLink="/">Back to home</lib-button>
    </lib-empty-state>
  `,
})
export class NotFoundComponent {}
