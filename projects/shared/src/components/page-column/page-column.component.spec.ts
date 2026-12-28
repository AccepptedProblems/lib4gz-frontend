import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, Routes, provideRouter, withRouterConfig } from '@angular/router';
import { routerOptions } from '@shared/router-options';
import { PageColumnComponent } from './page-column.component';

@Component({ template: '' })
class ScreenComponent {}

const routes: Routes = [
  { path: 'plain', component: ScreenComponent },
  { path: 'form', component: ScreenComponent, data: { pageWidth: 'form' } },
  { path: 'feed', component: ScreenComponent, data: { pageWidth: 'feed' } },
  { path: 'reading', component: ScreenComponent, data: { pageWidth: 'reading' } },
  { path: 'wide', component: ScreenComponent, data: { pageWidth: 'wide' } },
  { path: 'none', component: ScreenComponent, data: { pageWidth: 'none', pageFill: true } },
  { path: 'fill', component: ScreenComponent, data: { pageWidth: 'reading', pageFill: true } },
  {
    path: 'parent',
    component: ScreenComponent,
    data: { pageWidth: 'reading', pageFill: true },
    children: [
      { path: 'child', component: ScreenComponent },
      { path: 'own', component: ScreenComponent, data: { pageWidth: 'form' } },
    ],
  },
];

describe('PageColumnComponent', () => {
  let fixture: ComponentFixture<PageColumnComponent>;

  beforeEach(() => {
    fixture = undefined!;
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withRouterConfig(routerOptions))],
    });
  });

  async function go(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture?.detectChanges();
  }

  function create(): HTMLElement {
    fixture = TestBed.createComponent(PageColumnComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function expectHost(host: HTMLElement, width: string, classes: string[]): void {
    expect(host.getAttribute('data-page-width')).toBe(width);
    expect(Array.from(host.classList).filter(c => c.startsWith('page-column')).sort()).toEqual(classes);
    expect(host.style.display).toBe(width === 'none' ? 'contents' : 'block');
  }

  it('is wide when the route names no width', async () => {
    const host = create();
    await go('/plain');
    expectHost(host, 'wide', ['page-column', 'page-column--wide']);
  });

  it('goes back to wide on a screen that names no width', async () => {
    const host = create();
    await go('/form');
    await go('/plain');
    expectHost(host, 'wide', ['page-column', 'page-column--wide']);
  });

  for (const width of ['form', 'feed', 'reading', 'wide']) {
    it(`takes the ${width} width from the route`, async () => {
      const host = create();
      await go(`/${width}`);
      expectHost(host, width, ['page-column', `page-column--${width}`]);
    });
  }

  it('has no column class for none, even with pageFill', async () => {
    const host = create();
    await go('/none');
    expectHost(host, 'none', []);
  });

  it('as a bar keeps the width and the gutter of the column, and never fills', async () => {
    const host = create();
    fixture.componentRef.setInput('bar', true);
    await go('/fill');
    expectHost(host, 'reading', ['page-column', 'page-column--bar', 'page-column--reading']);
    await go('/none');
    expect(Array.from(host.classList)).toContain('page-column');
    expect(host.style.display).toBe('block');
  });

  it('reads the current route when it is created after the navigation', async () => {
    await go('/form');
    expectHost(create(), 'form', ['page-column', 'page-column--form']);
  });

  it('updates on every navigation', async () => {
    const host = create();
    await go('/form');
    await go('/none');
    expectHost(host, 'none', []);
    await go('/reading');
    expectHost(host, 'reading', ['page-column', 'page-column--reading']);
  });

  it('adds the fill class for pageFill and drops it on the next screen', async () => {
    const host = create();
    await go('/fill');
    expectHost(host, 'reading', ['page-column', 'page-column--fill', 'page-column--reading']);
    await go('/reading');
    expectHost(host, 'reading', ['page-column', 'page-column--reading']);
  });

  it('gives a child route the values set on its parent', async () => {
    const host = create();
    await go('/parent/child');
    expectHost(host, 'reading', ['page-column', 'page-column--fill', 'page-column--reading']);
  });

  it('takes the width of the deepest route over its parent\'s', async () => {
    const host = create();
    await go('/parent/own');
    expectHost(host, 'form', ['page-column', 'page-column--fill', 'page-column--form']);
  });
});
