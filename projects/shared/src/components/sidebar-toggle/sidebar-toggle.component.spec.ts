import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, Routes, provideRouter } from '@angular/router';
import { PageColumnComponent } from '../page-column/page-column.component';
import { SidebarToggleComponent } from './sidebar-toggle.component';

@Component({ template: '' })
class ScreenComponent {}

/** A frame as the course's and the management area's: the burger over the area that scrolls. */
@Component({
  imports: [SidebarToggleComponent, PageColumnComponent],
  template: `
    <lib-sidebar-toggle (pressed)="presses = presses + 1" />
    <main class="page-scroll" style="overflow-y: auto; height: 200px">
      <lib-page-column><div class="content" style="height: 900px"></div></lib-page-column>
    </main>
  `,
})
class FrameComponent {
  presses = 0;
}

const WIDTHS = ['form', 'feed', 'reading', 'wide'];
const routes: Routes = [...WIDTHS, 'none'].map(w => ({ path: w, component: ScreenComponent, data: { pageWidth: w } }));

describe('SidebarToggleComponent', () => {
  const frame = window.frameElement as HTMLElement | null;
  const before = frame?.style.width ?? '';

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes)] }));
  afterEach(() => {
    if (frame) frame.style.width = before;
  });

  async function open(width: string) {
    await TestBed.inject(Router).navigateByUrl(`/${width}`);
    const fixture = TestBed.createComponent(FrameComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('starts its lines where the content starts, at every page width and window width', async () => {
    for (const size of ['390px', '640px', '710px', '768px']) {
      if (frame) frame.style.width = size;
      for (const width of WIDTHS) {
        const el: HTMLElement = (await open(width)).nativeElement;
        // The drawing keeps 3 px of its box empty.
        const lines = el.querySelector('.toggle .material-icons')!.getBoundingClientRect().left + 3;
        const content = el.querySelector('.content')!.getBoundingClientRect().left;
        expect(Math.abs(lines - content)).withContext(`${width} at ${size}`).toBeLessThanOrEqual(1);
        el.remove();
      }
    }
  });

  it('keeps the gutter on a screen with no column', async () => {
    if (frame) frame.style.width = '390px';
    const el: HTMLElement = (await open('none')).nativeElement;
    expect(el.querySelector('.toggle .material-icons')!.getBoundingClientRect().left + 3 - el.getBoundingClientRect().left)
      .toBeCloseTo(16, 0);
  });

  it('keeps room for the scroll bar over a column, and none in a game, which fills its area', async () => {
    if (frame) frame.style.width = '710px';
    const gutter = (el: HTMLElement) => getComputedStyle(el.querySelector('main')!).scrollbarGutter;
    expect(gutter((await open('feed')).nativeElement)).toBe('stable');
    expect(gutter((await open('none')).nativeElement)).toBe('auto');
  });

  it('is there only while the sidebar is a drawer, and says when it is pressed', async () => {
    if (frame) frame.style.width = '1024px';
    const fixture = await open('wide');
    const toggle: HTMLElement = fixture.nativeElement.querySelector('lib-sidebar-toggle');
    expect(getComputedStyle(toggle).display).toBe('none');
    toggle.querySelector('button')!.click();
    expect(fixture.componentInstance.presses).toBe(1);
  });
});
