import { computed, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { EMPTY, Observable, Subject, defer, from, of } from 'rxjs';
import { catchError, filter, mergeMap, switchMap, takeUntil, tap, timeout } from 'rxjs/operators';
import { BoardService } from '../../../services';
import { ToastService } from '../../../shared/components';
import { AttachmentResponse } from '../../../shared/models';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { ATTACHMENT_LIMITS, ATTACHMENT_MESSAGES, isAllowedPhotoName } from '../../../shared/utils/attachment-limits';
import { ShrinkImageError, shrinkImage } from '../../../shared/utils/shrink-image';

const UPLOADS_AT_ONCE = 2;
/** Longest a picture may take to shrink or convert. A HEIC worker that dies can leave it unsettled. */
const PREPARE_LIMIT_MS = 60_000;

/** A picture picked and not yet uploaded. `failed` stays until Retry or Remove. */
export interface PictureTile {
  key: number;
  state: 'preparing' | 'uploading' | 'failed';
  /** Upload progress, 0 to 100. */
  progress: number;
  error: string | null;
}

/** What a tile still needs: the picked file until it is shrunk, then the JPEG. */
interface Held {
  lessonId: string;
  file: File;
  jpeg: Blob | null;
}

/**
 * The pictures of one note or comment being written. It is kept by whoever keeps the text, so both
 * survive a composer that closes on a refusal.
 */
export class PictureDraft {
  readonly pictures = signal<AttachmentResponse[]>([]);
  readonly tiles = signal<PictureTile[]>([]);
  /** One is on its way: the write waits for it. */
  readonly busy = computed(() => this.tiles().some(t => t.state !== 'failed'));
  readonly full = computed(() => this.pictures().length + this.tiles().length >= ATTACHMENT_LIMITS.maxBoardPhotos);
  /** Turns a picked file into the JPEG that is sent. A field so specs can stand in for the browser's decoder. */
  shrink: (file: File) => Promise<Blob> = shrinkImage;

  private nextKey = 0;
  private readonly held = new Map<number, Held>();
  private readonly queue$ = new Subject<number>();
  private readonly dropped$ = new Subject<number>();
  /** Uploaded here and named by no write yet: taking one off deletes it. */
  private readonly uploaded = new Set<string>();

  constructor(
    private readonly boardService: BoardService,
    private readonly toast: ToastService,
    saved: AttachmentResponse[] = [],
  ) {
    this.pictures.set(saved);
    this.queue$
      .pipe(mergeMap(key => this.send(key).pipe(takeUntil(this.dropped$.pipe(filter(k => k === key)))), UPLOADS_AT_ONCE))
      .subscribe();
  }

  ids(): string[] {
    return this.pictures().map(p => p.id);
  }

  /** The first ones picked that fit are taken; the rest are dropped with the limit's message. */
  add(lessonId: string, files: File[]): void {
    const named = files.filter(f => isAllowedPhotoName(f.name));
    if (named.length < files.length) this.toast.error(ATTACHMENT_MESSAGES.name);

    const room = ATTACHMENT_LIMITS.maxBoardPhotos - this.pictures().length - this.tiles().length;
    if (named.length > room) this.toast.error(ATTACHMENT_MESSAGES.tooManyBoard);

    for (const file of named.slice(0, Math.max(0, room))) {
      const key = this.nextKey++;
      this.held.set(key, { lessonId, file, jpeg: null });
      this.tiles.update(all => [...all, { key, state: 'preparing', progress: 0, error: null }]);
      this.queue$.next(key);
    }
  }

  retry(key: number): void {
    if (this.tiles().find(t => t.key === key)?.state !== 'failed') return;
    this.update(key, { state: 'preparing', progress: 0, error: null });
    this.queue$.next(key);
  }

  /** Drops a picture that is not uploaded, aborting its request. */
  removeTile(key: number): void {
    this.dropped$.next(key);
    this.forget(key);
  }

  /** A saved picture only leaves the list: the write that no longer names it takes it off. */
  remove(id: string): void {
    this.pictures.update(all => all.filter(p => p.id !== id));
    // A delete that fails leaves a picture no write names, which the server sweeps away.
    if (this.uploaded.delete(id)) this.boardService.removeAttachment(id).subscribe({ error: () => undefined });
  }

  /** Empties the draft and aborts its uploads. Deletes nothing on the server. */
  reset(): void {
    this.tiles().forEach(t => this.removeTile(t.key));
    this.pictures.set([]);
    this.uploaded.clear();
  }

  /** One tile: shrink (once), then upload. Completes and never errors. */
  private send(key: number): Observable<unknown> {
    return defer(() => {
      const held = this.held.get(key);
      if (!held) return EMPTY;
      const jpeg$ = held.jpeg ? of(held.jpeg) : from(this.shrink(held.file)).pipe(
        timeout(PREPARE_LIMIT_MS),
        tap(jpeg => (held.jpeg = jpeg)),
      );
      return jpeg$.pipe(
        catchError(err => {
          this.toast.error(err instanceof ShrinkImageError ? err.message : ATTACHMENT_MESSAGES.unreadable);
          this.forget(key);
          return EMPTY;
        }),
        switchMap(jpeg => this.boardService.upload(held.lessonId, jpeg, held.file.name).pipe(
          tap(event => {
            if (event.type === HttpEventType.UploadProgress) {
              const progress = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
              this.update(key, { state: 'uploading', progress });
            } else if (event.type === HttpEventType.Sent) {
              this.update(key, { state: 'uploading', progress: 0 });
            } else if (event.type === HttpEventType.Response && event.body) {
              const picture = event.body;
              this.uploaded.add(picture.id);
              this.pictures.update(all => [...all, picture]);
              this.forget(key);
            }
          }),
          catchError(err => {
            this.update(key, { state: 'failed', progress: 0, error: apiErrorMessage(err, 'Check your connection and try again.') });
            return EMPTY;
          }),
        )),
      );
    });
  }

  private forget(key: number): void {
    this.held.delete(key);
    this.tiles.update(all => all.filter(t => t.key !== key));
  }

  private update(key: number, change: Partial<PictureTile>): void {
    this.tiles.update(all => all.map(t => (t.key === key ? { ...t, ...change } : t)));
  }
}
