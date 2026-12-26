import { Component, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

export type PageWidth = 'form' | 'feed' | 'reading' | 'wide' | 'none';

/**
 * The column a frame puts around its router outlet. A route names its width in
 * `data.pageWidth` (missing means wide) and asks for the frame's height with `data.pageFill`.
 * With `bar` it is a line of controls above that column, on the same edges; it keeps the gutter for `none` too.
 */
@Component({
  selector: 'lib-page-column',
  standalone: true,
  template: '<ng-content />',
  host: {
    '[class.page-column]': "width() !== 'none' || bar()",
    '[class.page-column--bar]': 'bar()',
    '[class.page-column--form]': "width() === 'form'",
    '[class.page-column--feed]': "width() === 'feed'",
    '[class.page-column--reading]': "width() === 'reading'",
    '[class.page-column--wide]': "width() === 'wide'",
    '[class.page-column--fill]': "fill() && width() !== 'none' && !bar()",
    '[attr.data-page-width]': 'width()',
    '[style.display]': "width() === 'none' && !bar() ? 'contents' : 'block'",
  },
})
export class PageColumnComponent {
  private readonly router = inject(Router);

  readonly bar = input(false);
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
