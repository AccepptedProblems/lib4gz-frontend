import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BoardPerson } from '../models';
import { BoardMarkdownPipe } from './board-markdown.pipe';

@Component({
  standalone: true,
  imports: [BoardMarkdownPipe],
  template: `<div [innerHTML]="text | boardMarkdown: mentions"></div>`,
})
class HostComponent {
  text: string | null = null;
  mentions: BoardPerson[] | null = null;
}

function show(text: string | null, mentions: BoardPerson[] | null): HTMLElement {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.text = text;
  fixture.componentInstance.mentions = mentions;
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('div');
}

describe('BoardMarkdownPipe', () => {
  it('keeps the link attributes and the highlight through the sanitiser', () => {
    const root = show('**<@usr_an>** [a](https://b.c)', [{ id: 'usr_an', name: 'An <b>', avatarUrl: null }]);
    expect(root.querySelector('strong .board-mention')!.textContent).toBe('@An <b>');
    const link = root.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://b.c');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.target).toBe('_blank');
  });

  it('shows hostile text as text', () => {
    const text = '<img src=x onerror=alert(1)> <script>alert(1)</script> [a](javascript:alert(1))';
    const root = show(text, []);
    expect(root.textContent!.trim()).toBe(text);
    expect(root.querySelectorAll('*').length).toBe(1);
  });

  it('shows nothing for no text, and plain tokens for no mentions', () => {
    expect(show(null, null).innerHTML).toBe('');
    expect(show('<@usr_an>', null).textContent!.trim()).toBe('<@usr_an>');
  });
});
