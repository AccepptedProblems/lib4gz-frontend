import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, afterNextRender, contentChildren, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SectionComponent } from './section.component';

@Component({
  selector: 'app-ds-page',
  imports: [RouterLink],
  template: `
    <article class="page">
      <header class="page__head">
        @if (kind()) {
          <p class="page__kind text-label-large">{{ kind() }}</p>
        }
        <h1 class="page__title text-display-small">{{ heading() }}</h1>
        <p class="page__lead">{{ lead() }}</p>
      </header>
      <ng-content />
    </article>
    @if (contents()) {
      <nav class="contents" aria-label="On this page">
        <p class="contents__title text-label-large">On this page</p>
        @for (section of sections(); track section.anchor()) {
          <a class="contents__link text-body-medium" [routerLink]="[]" [fragment]="section.anchor()" (click)="scrollTo(section.anchor())">
            {{ section.heading() }}
          </a>
        }
      </nav>
    }
  `,
  styleUrl: './page.component.scss',
  host: { '[class.wide]': '!contents()' },
})
export class PageComponent {
  kind = input('');
  heading = input.required<string>();
  lead = input.required<string>();
  contents = input(true);

  readonly sections = contentChildren(SectionComponent, { descendants: true });

  private readonly document = inject(DOCUMENT);

  constructor() {
    const route = inject(ActivatedRoute);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.document.defaultView?.scrollTo(0, 0);
      route.fragment.pipe(takeUntilDestroyed(destroyRef)).subscribe(anchor => {
        if (anchor) this.scrollTo(anchor);
      });
    });
  }

  scrollTo(anchor: string): void {
    this.document.getElementById(anchor)?.scrollIntoView();
  }
}
