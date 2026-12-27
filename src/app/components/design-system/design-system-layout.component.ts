import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SideSheetComponent, SidebarToggleComponent } from '../../shared/components';
import { COMPONENT_DOCS } from './component-docs';
import { groupDocs } from './doc-types';
import { STYLE_DOCS } from './style-docs';

@Component({
  selector: 'app-design-system-layout',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, RouterOutlet, SideSheetComponent, SidebarToggleComponent],
  templateUrl: './design-system-layout.component.html',
  styleUrl: './design-system-layout.component.scss',
})
export class DesignSystemLayoutComponent {
  readonly styles = STYLE_DOCS;
  readonly groups = groupDocs(COMPONENT_DOCS);
  readonly menuOpen = signal(false);

  constructor() {
    const meta = inject(Meta);
    const tag = meta.addTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(DestroyRef).onDestroy(() => tag && meta.removeTagElement(tag));

    inject(Router).events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(),
    ).subscribe(() => this.menuOpen.set(false));
  }
}
