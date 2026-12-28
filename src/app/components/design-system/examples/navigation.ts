import { Component, signal } from '@angular/core';
import { BreadcrumbComponent, SidebarToggleComponent, TabsComponent } from '../../../shared/components';
import { ExampleComponent } from '../frame/example.component';

@Component({
  imports: [ExampleComponent, TabsComponent],
  template: `
    <app-ds-example heading="Two views of one thing" [column]="true">
      <lib-tabs ariaLabel="How to review" [tabs]="tabs" [activeTab]="view()" (tabChange)="view.set($event)" data-measure="Tab" data-part="button" />
      <p role="tabpanel" class="panel" [id]="'tabpanel-' + view()" [attr.aria-labelledby]="'tab-' + view()">
        {{ view() === 'student' ? 'One student, every question.' : 'One question, every student.' }}
      </p>
    </app-ds-example>
    <app-ds-example heading="With an icon and a count" [column]="true">
      <lib-tabs ariaLabel="Lesson parts" [tabs]="iconTabs" [activeTab]="part()" (tabChange)="part.set($event)" />
      <p role="tabpanel" class="panel" [id]="'tabpanel-' + part()" [attr.aria-labelledby]="'tab-' + part()">{{ part() }}</p>
    </app-ds-example>
  `,
  styles: '.panel { margin: 0 }',
})
export class TabsExamples {
  readonly tabs = [{ id: 'student', label: 'By student' }, { id: 'question', label: 'By question' }];
  readonly iconTabs = [
    { id: 'Summary', label: 'Summary', icon: 'description' },
    { id: 'Exercises', label: 'Exercises', icon: 'quiz', count: 3 },
  ];
  readonly view = signal('student');
  readonly part = signal('Summary');
}

@Component({
  imports: [BreadcrumbComponent, ExampleComponent],
  template: `
    <app-ds-example heading="Where this page sits" note="The last step is the page itself, so it is not a link.">
      <lib-breadcrumb [items]="items" />
    </app-ds-example>
  `,
})
export class BreadcrumbExamples {
  readonly items = [
    { label: 'Design system', routerLink: '/design-system' },
    { label: 'Tabs', routerLink: '/design-system/components/tabs' },
    { label: 'Breadcrumb' },
  ];
}

@Component({
  imports: [ExampleComponent, SidebarToggleComponent],
  template: `
    <app-ds-example heading="The menu button" note="On a real page it shows only at 768 px and below. It is forced to show here." [column]="true">
      <lib-sidebar-toggle class="shown" (pressed)="presses.set(presses() + 1)" data-measure="Button" data-part="button" />
      <p class="result text-body-medium" role="status">Pressed {{ presses() }} times</p>
    </app-ds-example>
  `,
  styles: `
    .shown { display: block }
    .result { margin: 0 }
  `,
})
export class SidebarToggleExamples {
  readonly presses = signal(0);
}
