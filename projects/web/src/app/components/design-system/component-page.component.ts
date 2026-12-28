import { NgComponentOutlet } from '@angular/common';
import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { COMPONENT_DOCS } from './component-docs';
import { ApiRow } from './doc-types';
import { PageComponent } from './frame/page.component';
import { SectionComponent } from './frame/section.component';
import { TableComponent } from './frame/table.component';
import { TokenTableComponent } from './frame/token-table.component';

@Component({
  selector: 'app-ds-component-page',
  imports: [NgComponentOutlet, PageComponent, SectionComponent, TableComponent, TokenTableComponent],
  templateUrl: './component-page.component.html',
  styleUrl: './component-page.component.scss',
})
export class ComponentPageComponent {
  readonly doc = COMPONENT_DOCS.find(doc => doc.slug === inject(ActivatedRoute).snapshot.data['slug'])!;

  readonly inputs = apiRows(this.doc.inputs);
  readonly outputs = (this.doc.outputs ?? []).map(row => [row.name, row.type, row.use]);
  readonly methods = (this.doc.methods ?? []).map(row => [row.name, row.type, row.use]);
  readonly keys = this.doc.keys ?? [];
  readonly tokens = this.doc.tokens.map(name => ({ name }));
  readonly sizes = signal<string[][]>([]);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => this.sizes.set(measure(host)));
  }
}

function apiRows(rows: ApiRow[] = []): string[][] {
  return rows.map(row => [row.name, row.type, row.default ?? 'required', row.use]);
}

function measure(host: HTMLElement): string[][] {
  return Array.from(host.querySelectorAll<HTMLElement>('[data-measure]')).map(marked => {
    const part = marked.dataset['part'];
    const target = part ? marked.querySelector<HTMLElement>(part)! : marked;
    const style = getComputedStyle(target);
    return [
      marked.dataset['measure']!,
      `${target.offsetHeight}px`,
      style.padding,
      style.borderTopLeftRadius,
      `${style.fontSize} / ${style.lineHeight}`,
    ];
  });
}
