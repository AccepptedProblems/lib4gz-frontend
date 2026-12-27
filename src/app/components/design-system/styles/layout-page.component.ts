import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { PageComponent } from '../frame/page.component';
import { SectionComponent } from '../frame/section.component';
import { TableComponent } from '../frame/table.component';
import { TokenTableComponent } from '../frame/token-table.component';
import { tokenValue } from '../frame/token-value';

@Component({
  selector: 'app-ds-layout-page',
  imports: [PageComponent, SectionComponent, TableComponent, TokenTableComponent],
  templateUrl: './layout-page.component.html',
  styleUrl: './layout-page.component.scss',
})
export class LayoutPageComponent {
  readonly widths = [
    { name: '--page-width-form', use: 'Profile' },
    { name: '--page-width-feed', use: 'The Hall of notes' },
    { name: '--page-width-reading', use: 'The exercise editor, the teacher\'s page for one lesson' },
    { name: '--page-width-wide', use: 'Everything else' },
  ].map(width => ({ ...width, value: tokenValue(width.name) }));
  readonly parts = [
    { name: '--page-gutter', use: 'The empty edge beside a page. Smaller on a phone' },
    { name: '--side-sheet-sm', use: 'A small side sheet' },
    { name: '--side-sheet-md', use: 'A medium side sheet' },
    { name: '--side-sheet-lg', use: 'A large side sheet. No screen uses it yet' },
    { name: '--icon-btn-size-sm', use: 'The icon buttons beside an answer under review' },
    { name: '--icon-btn-size-md', use: 'No screen uses it yet' },
    { name: '--icon-btn-size-lg', use: 'An icon button a finger can hit' },
    { name: '--focus-ring-width-inner', use: 'The white gap of the focus ring' },
    { name: '--focus-ring-width-outer', use: 'The outer edge of the focus ring' },
    { name: '--opacity-disabled', use: 'A control that is off' },
    { name: '--opacity-backdrop', use: 'The dark layer behind a dialog or side sheet' },
  ];
  readonly breakpoints = signal<string[][]>([]);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      const style = getComputedStyle(host);
      this.breakpoints.set([
        ['$mobile-breakpoint', 'Small phones'],
        ['$mobile-large-breakpoint', 'Large phones. The width where a sidebar turns into a menu button'],
        ['$tablet-portrait-breakpoint', 'Tablets held upright'],
        ['$tablet-landscape-breakpoint', 'Tablets on their side, small laptops'],
        ['$desktop-breakpoint', 'Desktops. No screen uses it yet'],
        ['$desktop-large-breakpoint', 'Large desktops. No screen uses it yet'],
      ].map(([name, use]) => [name, style.getPropertyValue(`--ds-${name.slice(1)}`).trim(), use]));
    });
  }
}
