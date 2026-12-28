import { Component } from '@angular/core';
import { EmptyStateComponent } from '@shared/components';

@Component({
  selector: 'app-home',
  imports: [EmptyStateComponent],
  template: '<lib-empty-state icon="admin_panel_settings" title="Nothing here yet" message="Admin tools will appear here." />',
})
export class HomeComponent {}
