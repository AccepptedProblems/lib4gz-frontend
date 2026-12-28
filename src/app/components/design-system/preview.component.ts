import { Component, input } from '@angular/core';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import {
  AvatarComponent, BadgeComponent, BreadcrumbComponent, ButtonComponent, CardComponent, CheckboxComponent, ChipComponent, EmptyStateComponent,
  IconButtonComponent, InputComponent, OtpInputComponent, ProgressBarComponent, SelectComponent, SidebarToggleComponent, SkeletonComponent,
  SmallInputComponent, SpinnerComponent, TabsComponent, TextareaComponent,
} from '../../shared/components';

@Component({
  selector: 'app-ds-preview',
  imports: [
    ReactiveFormsModule, AvatarComponent, BadgeComponent, BreadcrumbComponent, ButtonComponent, CardComponent, CheckboxComponent,
    ChipComponent, EmptyStateComponent, IconButtonComponent, InputComponent, OtpInputComponent, ProgressBarComponent, SelectComponent,
    SidebarToggleComponent, SkeletonComponent, SmallInputComponent, SpinnerComponent, TabsComponent, TextareaComponent,
  ],
  templateUrl: './preview.component.html',
  styleUrl: './preview.component.scss',
})
export class PreviewComponent {
  slug = input.required<string>();

  readonly name = new FormControl('Linh Tran');
  readonly code = new FormControl('4207');
  readonly tabs = [{ id: 'student', label: 'By student' }, { id: 'question', label: 'By question' }];
  readonly crumbs = [{ label: 'Lesson', routerLink: '/design-system' }, { label: 'Exercise' }];
}
