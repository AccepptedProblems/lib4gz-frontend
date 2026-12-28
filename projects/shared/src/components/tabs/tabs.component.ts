import { Component, ElementRef, computed, input, output, viewChildren } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';

export interface TabItem {
  id: string;
  label: string;
  icon?: string;
  count?: number;
  /** An address, relative to the screen. The tab is then a real link. */
  link?: string;
}

@Component({
  selector: 'lib-tabs',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink],
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="ariaLabel()" (keydown)="onKeydown($event)">
      @for (tab of tabs(); track tab.id) {
        @if (tab.link) {
          <a
            #tabEl
            class="tab text-body-large"
            [class.tab--active]="activeTab() === tab.id"
            role="tab"
            [attr.aria-selected]="activeTab() === tab.id"
            [attr.aria-controls]="activeTab() === tab.id ? 'tabpanel-' + tab.id : null"
            [attr.tabindex]="reachable() === tab.id ? 0 : -1"
            [id]="'tab-' + tab.id"
            [routerLink]="tab.link"
            queryParamsHandling="preserve"
            (click)="tabChange.emit(tab.id)"
          ><ng-container [ngTemplateOutlet]="face" [ngTemplateOutletContext]="{ $implicit: tab }" /></a>
        } @else {
          <button
            #tabEl
            type="button"
            class="tab text-body-large"
            [class.tab--active]="activeTab() === tab.id"
            role="tab"
            [attr.aria-selected]="activeTab() === tab.id"
            [attr.aria-controls]="activeTab() === tab.id ? 'tabpanel-' + tab.id : null"
            [attr.tabindex]="reachable() === tab.id ? 0 : -1"
            [id]="'tab-' + tab.id"
            (click)="tabChange.emit(tab.id)"
          ><ng-container [ngTemplateOutlet]="face" [ngTemplateOutletContext]="{ $implicit: tab }" /></button>
        }
      }
    </div>

    <ng-template #face let-tab>
      @if (tab.icon) {
        <span class="material-icons tab__icon" aria-hidden="true">{{ tab.icon }}</span>
      }
      <span>{{ tab.label }}</span>
      @if (tab.count !== undefined) {
        <span class="tab__count text-label-medium">{{ tab.count }}</span>
      }
    </ng-template>
  `,
  styleUrl: './tabs.component.scss',
})
export class TabsComponent {
  tabs = input.required<TabItem[]>();
  activeTab = input.required<string>();
  ariaLabel = input<string>('Tab navigation');

  tabChange = output<string>();

  readonly reachable = computed(() => (this.tabs().find(tab => tab.id === this.activeTab()) ?? this.tabs()[0])?.id);

  private readonly tabEls = viewChildren<ElementRef<HTMLElement>>('tabEl');

  onKeydown(event: KeyboardEvent): void {
    const els = this.tabEls().map(ref => ref.nativeElement);
    const at = els.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: els.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    els[(to + els.length) % els.length].focus();
  }
}
