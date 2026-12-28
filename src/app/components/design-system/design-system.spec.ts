import { Type, isSignal, reflectComponentType } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By, Title } from '@angular/platform-browser';
import { Router, provideRouter, withRouterConfig } from '@angular/router';
import { AppComponent } from '../../app.component';
import { routerOptions } from '../../app.config';
import { routes } from '../../app.routes';
import { clearSessionKeys } from '../../interceptors/session.spec-helpers';
import * as shared from '../../shared/components';
import { COMPONENT_DOCS } from './component-docs';
import { TokenTableComponent } from './frame/token-table.component';
import { STYLE_DOCS } from './style-docs';

describe('Design system', () => {
  let fixture: ComponentFixture<AppComponent>;
  let router: Router;
  let el: HTMLElement;
  let errors: jasmine.Spy;

  beforeEach(() => {
    clearSessionKeys();
    errors = spyOn(console, 'error').and.callThrough();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter(routes, withRouterConfig(routerOptions)), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(AppComponent);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    fixture.autoDetectChanges();
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    expect(errors).not.toHaveBeenCalled();
    document.documentElement.removeAttribute('style');
  });

  const settle = () => new Promise(resolve => setTimeout(resolve));

  async function show(url: string): Promise<void> {
    await router.navigateByUrl(url);
    await settle();
  }

  async function press(label: string, within: ParentNode = document): Promise<void> {
    const button = Array.from(within.querySelectorAll('button')).find(b => b.textContent!.trim() === label);
    if (!button) throw new Error(`no button "${label}"`);
    button.click();
    await settle();
  }

  const robots = () => document.querySelector<HTMLMetaElement>('meta[name="robots"]');

  it('opens signed out, with no redirect, no server call and no navigation bar', async () => {
    await show('/design-system');
    expect(router.url).toBe('/design-system');
    expect(el.querySelector('app-design-system-index')).not.toBeNull();
    expect(el.querySelector('app-navbar')).toBeNull();
    expect(TestBed.inject(Title).getTitle()).toBe('Design system · Lib4GZ');
  });

  it('asks search engines to stay away only while it is open', async () => {
    expect(robots()).toBeNull();
    await show('/design-system');
    expect(robots()!.content).toBe('noindex, nofollow');
    await show('/nowhere');
    expect(robots()).toBeNull();
  });

  for (const url of ['/design-system/nowhere', '/design-system/components/nowhere', '/design-system/styles', '/design-system/styles/button']) {
    it(`${url} is the app's "Page not found"`, async () => {
      await show(url);
      expect(el.querySelector('app-not-found')).not.toBeNull();
      expect(el.querySelector('app-design-system-layout')).toBeNull();
    });
  }

  it('links to every page from the index and the rail, and to nothing outside itself', async () => {
    await show('/design-system');
    const pages = [...STYLE_DOCS.map(doc => `/design-system/styles/${doc.slug}`), ...COMPONENT_DOCS.map(doc => `/design-system/components/${doc.slug}`)];
    const links = (selector: string) => Array.from(el.querySelectorAll(`${selector} a[href]`)).map(a => a.getAttribute('href')!);
    expect(links('.card__text')).toEqual(pages);
    expect(links('.rail')).toEqual(['/design-system', ...pages]);
    expect(links('app-design-system-layout').every(href => /^\/design-system(\/|$)/.test(href))).toBeTrue();
  });

  it('draws a preview for every card', async () => {
    await show('/design-system');
    const empty = Array.from(el.querySelectorAll('.card')).filter(card => !card.querySelector('app-ds-preview')!.children.length);
    expect(empty.map(card => card.querySelector('h3')!.textContent)).toEqual([]);
  });

  it('has one page for every shared component', () => {
    const exported = Object.values(shared).filter(value => typeof value === 'function' && reflectComponentType(value as Type<unknown>));
    const documented = COMPONENT_DOCS.flatMap(doc => doc.type ?? []);
    expect(new Set(documented)).toEqual(new Set(exported as Type<unknown>[]));
    expect(documented.length).toBe(exported.length);
  });

  for (const doc of COMPONENT_DOCS.filter(doc => doc.type)) {
    it(`lists the real inputs, outputs and defaults of ${doc.name}`, () => {
      const mirror = reflectComponentType(doc.type!)!;
      const names = (rows: readonly { name?: string; templateName?: string }[] = []) => rows.map(row => row.templateName ?? row.name).sort();
      expect(names(doc.inputs)).toEqual(names(mirror.inputs));
      expect(names(doc.outputs)).toEqual(names(mirror.outputs));

      const instance = TestBed.createComponent(doc.type!).componentInstance as Record<string, unknown>;
      for (const row of doc.inputs ?? []) {
        const read = instance[row.name];
        expect(isSignal(read)).withContext(row.name).toBeTrue();
        if (row.default === undefined) {
          expect(() => (read as () => unknown)()).withContext(row.name).toThrowError(/NG0950/);
        } else {
          const value = (read as () => unknown)();
          expect(typeof value === 'string' ? `'${value}'` : JSON.stringify(value)).withContext(row.name).toBe(row.default);
        }
      }
    });
  }

  for (const doc of STYLE_DOCS) {
    it(`${doc.name} shows a value for every token`, async () => {
      await show(`/design-system/styles/${doc.slug}`);
      expect(el.querySelector('h1')!.textContent).toBe(doc.name);
      const rows = Array.from(el.querySelectorAll('[data-token]'));
      const missing = rows.filter(row => !row.querySelector('[data-value]')!.textContent!.trim()).map(row => row.getAttribute('data-token'));
      expect(missing).toEqual([]);
      expect(rows.length > 0).toBe(doc.slug !== 'icons');
    });
  }

  it('shows the value a token has now, not a typed copy', async () => {
    document.documentElement.style.setProperty('--primary-color-600', '#123456');
    document.documentElement.style.setProperty('--spacing-md', '17px');
    await show('/design-system/styles/color');
    expect(el.querySelector('[data-token="--primary-color-600"] [data-value]')!.textContent).toBe('#123456');
    expect(el.querySelector('[data-token="--primary-color"] [data-value]')!.textContent).toBe('#123456');
    await show('/design-system/styles/spacing');
    expect(el.querySelector('[data-token="--spacing-md"] [data-value]')!.textContent).toBe('17px');
  });

  const ratio = (front: string, back: string) => {
    const light = (name: string) => {
      const probe = document.createElement('i');
      probe.style.color = `var(${name})`;
      document.body.appendChild(probe);
      const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g)!.map(Number).map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      probe.remove();
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [high, low] = [light(front), light(back)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };

  for (const [front, back, least] of [
    ['--button-text-color', '--button-bg-color', 4.5], ['--button-text-color', '--button-destructive-bg-color', 4.5],
    ['--text-secondary-color', '--surface-page', 4.5], ['--text-secondary-color', '--surface-hover', 4.5],
    ['--primary-color-800', '--surface-primary-subtle', 4.5], ['--success-text-color', '--surface-success-subtle', 4.5],
    ['--warning-text-color', '--surface-warning-subtle', 4.5], ['--error-text-color', '--surface-error-subtle', 4.5],
    ['--focus-ring-color', '--surface-page', 3], ['--input-border-color', '--surface-default', 3],
  ] as const) {
    it(`${front} stands out enough on ${back}`, () => {
      expect(ratio(front, back)).toBeGreaterThanOrEqual(least);
    });
  }

  it('shows the breakpoints the Sass file holds', async () => {
    await show('/design-system/styles/layout');
    const cells = Array.from(el.querySelectorAll('#breakpoints tbody td:nth-child(2)')).map(td => td.textContent!.trim());
    expect(cells).toEqual(['576px', '768px', '992px', '1200px', '1400px', '1600px']);
  });

  for (const doc of COMPONENT_DOCS) {
    it(`${doc.name} has its four sections, examples and resolved tokens`, async () => {
      await show(`/design-system/components/${doc.slug}`);
      expect(el.querySelector('h1')!.textContent).toBe(doc.name);
      expect(Array.from(el.querySelectorAll('.page h2')).map(h => h.textContent)).toEqual(['Overview', 'Specs', 'Guidelines', 'Accessibility']);
      expect(el.querySelector('app-ds-example')).not.toBeNull();
      const table = fixture.debugElement.query(By.directive(TokenTableComponent)).componentInstance as TokenTableComponent;
      expect(table.resolved().filter(row => !row.value).map(row => row.name)).toEqual([]);
      const measured = Array.from(el.querySelectorAll('#overview [data-measure]')).map(e => e.getAttribute('data-measure'));
      const listed = Array.from(el.querySelectorAll('app-ds-table[label="Sizes"] tbody tr')).map(tr => tr.querySelector('td')!.textContent!.trim());
      expect(listed).toEqual(measured as string[]);
    });
  }

  it('measures the button heights from the examples', async () => {
    await show('/design-system/components/button');
    const heights = Array.from(el.querySelectorAll('app-ds-table[label="Sizes"] tbody td:nth-child(2)')).map(td => td.textContent!.trim());
    expect(heights).toEqual(['32px', '36px', '44px']);
  });

  it('opens and closes the dialog', async () => {
    await show('/design-system/components/dialog');
    await press('Submit exercises');
    expect(document.querySelector('[role="dialog"][aria-label="Submit Exercises"]')).not.toBeNull();
    await press('Cancel', document.querySelector('[role="dialog"]')!);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('opens and closes the side sheet', async () => {
    await show('/design-system/components/side-sheet');
    await press('Large');
    expect(document.querySelector('.side-sheet--lg.side-sheet--end')).not.toBeNull();
    await press('Create', document.querySelector('.side-sheet')!);
    expect(document.querySelector('.side-sheet')).toBeNull();
  });

  it('opens the photo viewer, moves in it and closes it', async () => {
    await show('/design-system/components/photo-viewer');
    await press('View 2 photos');
    const photo = () => document.querySelector<HTMLImageElement>('.viewer__photo');
    expect(photo()!.alt).toContain('hills');
    document.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click();
    await settle();
    expect(photo()!.alt).toContain('boat');
    document.querySelector<HTMLButtonElement>('.viewer [aria-label="Close"]')!.click();
    await settle();
    expect(photo()).toBeNull();
  });

  it('shows a toast and dismisses it', async () => {
    await show('/design-system/components/toast');
    await press('Error');
    expect(document.querySelector('.toast.error')!.textContent).toContain('Could not save the note.');
    document.querySelector<HTMLButtonElement>('.toast__close')!.click();
    await settle();
    expect(document.querySelector('.toast')).toBeNull();
  });

  it('opens the menu from the menu button, and closes it on going to another page', async () => {
    await show('/design-system');
    el.querySelector<HTMLButtonElement>('.main > lib-sidebar-toggle button')!.click();
    await settle();
    const link = document.querySelector<HTMLAnchorElement>('.side-sheet a[href="/design-system/components/tabs"]')!;
    link.click();
    await settle();
    await settle();
    expect(router.url).toBe('/design-system/components/tabs');
    expect(document.querySelector('.side-sheet')).toBeNull();
  });
});
