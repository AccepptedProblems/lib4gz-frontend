import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PhotoViewerComponent } from './photo-viewer.component';

function picture(width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

@Component({
  standalone: true,
  imports: [PhotoViewerComponent],
  template: `
    <button type="button" class="opener" (click)="open.set(true)">open</button>
    <lib-photo-viewer [photos]="photos()" [(index)]="index" [open]="open()" (close)="open.set(false)" />
  `,
})
class HostComponent {
  photos = signal([
    { url: picture(4000, 3000), alt: 'Photo 1' },
    { url: picture(300, 6000), alt: 'Photo 2' },
  ]);
  index = 0;
  open = signal(false);
}

describe('PhotoViewerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let opener: HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    opener = find('.opener') as HTMLButtonElement;
  });

  afterEach(() => fixture.nativeElement.remove());

  function find(selector: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selector);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function openViewer(): Promise<void> {
    opener.focus();
    opener.click();
    await settle();
  }

  async function press(key: string): Promise<void> {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settle();
  }

  const shown = () => find('.viewer__photo')!.getAttribute('alt');

  it('draws nothing until it is open', () => {
    expect(find('.viewer')).toBeNull();
  });

  it('takes the focus on open and gives it back to the opener on close', async () => {
    await openViewer();
    expect(find('.viewer')!.contains(document.activeElement)).toBeTrue();

    (find('[aria-label="Close"]') as HTMLButtonElement).click();
    await settle();
    expect(find('.viewer')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes on Esc without the key reaching the document', async () => {
    const heard = jasmine.createSpy('document keydown');
    document.addEventListener('keydown', heard);
    await openViewer();
    await press('Escape');
    document.removeEventListener('keydown', heard);
    expect(find('.viewer')).toBeNull();
    expect(heard).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('moves with the arrow keys and the two buttons, wrapping at the ends', async () => {
    await openViewer();
    expect(shown()).toBe('Photo 1');
    await press('ArrowRight');
    expect(shown()).toBe('Photo 2');
    await press('ArrowRight');
    expect(shown()).toBe('Photo 1');
    await press('ArrowLeft');
    expect(shown()).toBe('Photo 2');

    (find('[aria-label="Next photo"]') as HTMLButtonElement).click();
    await settle();
    expect(shown()).toBe('Photo 1');
    (find('[aria-label="Previous photo"]') as HTMLButtonElement).click();
    await settle();
    expect(shown()).toBe('Photo 2');
    expect(host.index).toBe(1);
  });

  it('leaves an arrow or Esc pressed with Alt, Ctrl or Cmd to the browser', async () => {
    await openViewer();
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
      for (const key of ['ArrowLeft', 'ArrowRight', 'Escape']) {
        const heard = jasmine.createSpy('document keydown');
        document.addEventListener('keydown', heard);
        const event = new KeyboardEvent('keydown', { key, [modifier]: true, bubbles: true, cancelable: true });
        document.activeElement!.dispatchEvent(event);
        document.removeEventListener('keydown', heard);
        await settle();
        expect(event.defaultPrevented).withContext(`${modifier} ${key}`).toBeFalse();
        expect(heard).withContext(`${modifier} ${key}`).toHaveBeenCalledTimes(1);
        expect(shown()).toBe('Photo 1');
      }
    }
  });

  it('draws no move buttons for one photo', async () => {
    host.photos.set([{ url: picture(10, 10), alt: 'Only' }]);
    await openViewer();
    expect(find('[aria-label="Next photo"]')).toBeNull();
    expect(find('[aria-label="Previous photo"]')).toBeNull();
  });

  it('fits a wide and a tall photo whole inside the window', async () => {
    await openViewer();
    for (const index of [0, 1]) {
      if (index) await press('ArrowRight');
      const img = find('.viewer__photo') as HTMLImageElement;
      await img.decode();
      const box = img.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(box.width / box.height).toBeCloseTo(img.naturalWidth / img.naturalHeight, 1);
    }
  });
});
