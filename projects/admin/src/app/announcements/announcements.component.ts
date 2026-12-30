import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import {
  BadgeComponent, BadgeVariant, ButtonComponent, DialogComponent, InputComponent, SelectComponent, SideSheetComponent, SmallInputComponent, TextareaComponent,
} from '@shared/components';
import { ToastService } from '@shared/components/toast/toast.component';
import { apiErrorMessage } from '@shared/utils/api-error';
import { AdminApiService, Announcement, Audience } from '../admin-api.service';
import { ListFootComponent } from '../list-foot.component';
import { PagedList } from '../paged-list';

const STATE: Record<Announcement['state'], { label: string; variant: BadgeVariant }> = {
  LIVE: { label: 'Showing now', variant: 'success' },
  SCHEDULED: { label: 'Scheduled', variant: 'warning' },
  ENDED: { label: 'Ended', variant: 'neutral' },
};

const LONGEST_MS = 90 * 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-announcements',
  imports: [
    DatePipe, ReactiveFormsModule, BadgeComponent, ButtonComponent, DialogComponent, InputComponent, SelectComponent, SideSheetComponent,
    SmallInputComponent, TextareaComponent, ListFootComponent,
  ],
  templateUrl: './announcements.component.html',
  styleUrls: ['../table.scss', './announcements.component.scss'],
})
export class AnnouncementsComponent {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly STATE = STATE;
  readonly list = new PagedList<Announcement>(cursor => this.api.announcements(cursor));

  readonly writing = signal(false);
  readonly sending = signal(false);
  readonly formError = signal('');
  readonly ending = signal<Announcement | null>(null);
  readonly stopping = signal(false);

  readonly form = inject(FormBuilder).nonNullable.group({
    audience: ['ALL' as Audience],
    title: ['', [notBlank, Validators.maxLength(200)]],
    body: ['', [notBlank, Validators.maxLength(2000)]],
    link: ['', [Validators.pattern(/^\s*https?:\/\/\S+\s*$/i)]],
    start: [''],
    end: [''],
  });

  constructor() {
    this.list.load();
    inject(DestroyRef).onDestroy(() => this.list.stop());
  }

  write(): void {
    this.form.reset();
    this.formError.set('');
    this.writing.set(true);
  }

  stopWriting(): void {
    if (!this.sending()) this.writing.set(false);
  }

  stopEnding(): void {
    if (!this.stopping()) this.ending.set(null);
  }

  problem(name: 'title' | 'body' | 'link'): string | null {
    const box = this.form.controls[name];
    if (!box.touched || box.valid) return null;
    if (name === 'link') return 'Use a full address that starts with https://';
    if (box.hasError('maxlength')) return `Use at most ${name === 'title' ? '200' : '2,000'} characters`;
    return name === 'title' ? 'Write a title' : 'Write a message';
  }

  publish(): void {
    this.formError.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.sending()) return;
    const { audience, title, body, link, start, end } = this.form.getRawValue();
    const publishAt = start ? new Date(start).getTime() : null;
    const expiresAt = end ? new Date(end).getTime() : null;
    if (expiresAt !== null && expiresAt <= Math.max(publishAt ?? 0, Date.now())) {
      this.formError.set('The end must be later than the start, and later than now.');
      return;
    }
    if (expiresAt !== null && expiresAt > (publishAt ?? Date.now()) + LONGEST_MS) {
      this.formError.set('An announcement can show for at most 90 days. Choose an earlier end.');
      return;
    }
    this.sending.set(true);
    this.api.announce({ audience, title: title.trim(), body: body.trim(), link: link.trim() || null, publishAt, expiresAt }).subscribe({
      next: made => {
        this.sending.set(false);
        this.writing.set(false);
        this.toast.success(made.state === 'SCHEDULED' ? 'Announcement scheduled' : 'Announcement published');
        this.list.load();
      },
      error: err => {
        this.sending.set(false);
        this.formError.set(apiErrorMessage(err, 'It was not published. Check your connection and try again.'));
      },
    });
  }

  end(): void {
    const target = this.ending();
    if (!target || this.stopping()) return;
    this.stopping.set(true);
    this.api.endAnnouncement(target.id).subscribe({
      next: ended => {
        this.list.items.update(items => items.map(item => (item.id === ended.id ? ended : item)));
        this.toast.success('Announcement ended');
        this.closeEnding();
      },
      error: err => {
        this.toast.error(apiErrorMessage(err, 'It was not ended. Check your connection and try again.'));
        this.closeEnding();
      },
    });
  }

  private closeEnding(): void {
    this.stopping.set(false);
    this.ending.set(null);
  }
}

function notBlank(box: AbstractControl<string>): ValidationErrors | null {
  return box.value.trim() ? null : { required: true };
}
