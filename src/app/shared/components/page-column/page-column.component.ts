import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

export type PageWidth = 'form' | 'reading' | 'wide' | 'none';

/**
 * The column a frame puts around its router outlet. A route names its width in
 * `data.pageWidth` (missing means wide) and asks for the frame's height with `data.pageFill`.
 */
@Component({
  selector: 'lib-page-column',
  standalone: true,
  template: '<ng-content />',
  host: {
    '[class.page-column]': "width() !== 'none'",
    '[class.page-column--form]': "width() === 'form'",
    '[class.page-column--reading]': "width() === 'reading'",
    '[class.page-column--wide]': "width() === 'wide'",
    '[class.page-column--fill]': "fill() && width() !== 'none'",
    '[attr.data-page-width]': 'width()',
    '[style.display]': "width() === 'none' ? 'contents' : 'block'",
  },
})
export class PageColumnComponent {
  private readonly router = inject(Router);

  readonly width = signal<PageWidth>('wide');
  readonly fill = signal(false);

  constructor() {
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      takeUntilDestroyed(),
    ).subscribe(() => this.read());
    this.read();
  }

  private read(): void {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    this.width.set(route.data['pageWidth'] ?? 'wide');
    this.fill.set(!!route.data['pageFill']);
  }
}
