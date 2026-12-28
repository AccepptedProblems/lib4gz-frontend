import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TabItem, TabsComponent } from './tabs.component';

@Component({
  imports: [TabsComponent],
  template: '<lib-tabs [tabs]="tabs()" [activeTab]="active()" (tabChange)="active.set($event)" />',
})
class HostComponent {
  readonly tabs = signal<TabItem[]>([{ id: 'a', label: 'First', count: 0 }, { id: 'b', label: 'Second' }, { id: 'c', label: 'Third', link: '/third' }]);
  readonly active = signal('a');
}

describe('TabsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const tabs = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]'));
  const key = (name: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  it('lets the Tab key reach only the chosen tab, and points only it at a panel', () => {
    expect(tabs().map(tab => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs().map(tab => tab.getAttribute('aria-controls'))).toEqual(['tabpanel-a', null, null]);
    tabs()[1].click();
    fixture.detectChanges();
    expect(tabs().map(tab => tab.tabIndex)).toEqual([-1, 0, -1]);
    expect(tabs().map(tab => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  });

  it('keeps the first tab in reach when none is chosen', () => {
    fixture.componentInstance.active.set('elsewhere');
    fixture.detectChanges();
    expect(tabs().map(tab => tab.tabIndex)).toEqual([0, -1, -1]);
  });

  it('moves focus with the arrows, Home and End, and chooses nothing by itself', () => {
    tabs()[0].focus();
    const seen = ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].map(name => {
      key(name);
      return tabs().indexOf(document.activeElement as HTMLElement);
    });
    expect(seen).toEqual([1, 2, 0, 2, 0, 2]);
    expect(fixture.componentInstance.active()).toBe('a');
  });

  it('shows a count, zero included, and makes a tab with a link a real link', () => {
    expect(tabs()[0].querySelector('.tab__count')!.textContent).toBe('0');
    expect(tabs()[1].querySelector('.tab__count')).toBeNull();
    expect(tabs()[2].getAttribute('href')).toBe('/third');
  });
});
