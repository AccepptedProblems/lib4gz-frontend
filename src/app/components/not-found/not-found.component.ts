import { Component } from '@angular/core';
import { ButtonComponent, EmptyStateComponent } from '../../shared/components';

@Component({
  selector: 'app-not-found',
  imports: [ButtonComponent, EmptyStateComponent],
  templateUrl: './not-found.component.html',
  styleUrl: './not-found.component.scss'
})
export class NotFoundComponent {}
