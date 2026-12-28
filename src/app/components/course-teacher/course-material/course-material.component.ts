import { Component, inject, signal, computed, OnInit, DestroyRef, ElementRef, Injector, afterNextRender } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Observable, Subscription } from 'rxjs';
import {
  CourseService,
  ModuleService,
  LessonService,
} from '../../../services';
import {
  CreateOutlineResponse,
  LessonResponse,
  ModuleResponse,
  SyllabusModule,
} from '../../../shared/models';
import {
  ButtonComponent,
  IconButtonComponent,
  SmallInputComponent,
  SkeletonComponent,
  DialogComponent,
  EmptyStateComponent,
} from '../../../shared/components';
import { ToastService } from '../../../shared/components/toast/toast.component';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import {
  NO_UNDO_WARNING,
  SubmissionCount,
  contentsWarning,
  photosWarning,
  submissionsWarning,
} from '../../../shared/utils/delete-warning';
import { outlineCount } from '../../../shared/utils/course-outline';
import { OutlineFastCreateComponent } from './outline-fast-create.component';

/**
 * Teacher screen for managing modules and lessons.
 *
 * Initial load uses the syllabus aggregate (`GET /v1/courses/{id}/syllabus`) so all
 * modules and their lessons arrive in a single response — no lazy expand-time fetch.
 * Mutations still hit the granular endpoints (module create/update/delete/reorder, lesson
 * create/update/delete/reorder) because they need their own validation and idempotency
 * semantics — we deliberately did not merge them.
 */
interface ModuleWithLessons {
  module: ModuleResponse;
  lessons: LessonResponse[];
  expanded: boolean;
}

interface DeleteTarget {
  type: 'module' | 'lesson';
  id: string;
  name: string;
  /** Module only; 0 for a lesson. */
  lessonCount: number;
  exerciseCount: number;
  /** Lesson only. A lesson delete erases its summary for real; a module delete leaves them. */
  hasSummary: boolean;
}

@Component({
  selector: 'app-course-material',
  imports: [
    FormsModule,
    RouterLink,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    ButtonComponent,
    IconButtonComponent,
    SmallInputComponent,
    SkeletonComponent,
    DialogComponent,
    EmptyStateComponent,
    OutlineFastCreateComponent,
  ],
  templateUrl: './course-material.component.html',
  styleUrl: './course-material.component.scss',
})
export class CourseMaterialComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly courseService = inject(CourseService);
  private readonly moduleService = inject(ModuleService);
  private readonly lessonService = inject(LessonService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  courseId = signal('');
  modulesWithLessons = signal<ModuleWithLessons[]>([]);
  loading = signal(true);
  /** The first load's failure, in words for the teacher; empty while all is well. */
  loadError = signal('');

  showAddModuleForm = signal(false);
  newModuleTitle = signal('');
  addingModule = signal(false);

  fastCreateOpen = signal(false);
  /** The page's modules as Fast Create compares a paste with them. */
  currentOutline = computed(() =>
    this.modulesWithLessons().map(row => ({ title: row.module.title, lessons: row.lessons }))
  );

  editingModuleId = signal<string | null>(null);
  editModuleTitle = signal('');
  savingModule = signal(false);

  addingLessonModuleId = signal<string | null>(null);
  newLessonTitle = signal('');
  addingLesson = signal(false);

  editingLessonId = signal<string | null>(null);
  editLessonTitle = signal('');
  savingLesson = signal(false);

  deleteTarget = signal<DeleteTarget | null>(null);
  deleteSubmissions = signal<SubmissionCount>('loading');
  /** 0 while the count loads, when it failed and from a server that does not send it. */
  private deleteNotes = signal(0);
  deleting = signal(false);
  private countSub?: Subscription;

  savingOrder = signal(false);

  /** Dragging is off while a title is being edited or any save is in flight. */
  reorderLocked = computed(() =>
    this.editingModuleId() !== null ||
    this.editingLessonId() !== null ||
    this.savingOrder() ||
    this.savingModule() ||
    this.savingLesson() ||
    this.addingModule() ||
    this.addingLesson() ||
    this.deleting()
  );

  deleteContents = computed(() => {
    const t = this.deleteTarget();
    if (!t) return '';
    const notes: [number, string] = [this.deleteNotes(), 'note'];
    return t.type === 'module'
      ? contentsWarning([[t.lessonCount, 'lesson'], [t.exerciseCount, 'exercise'], notes])
      : contentsWarning([[t.hasSummary, 'summary'], [t.exerciseCount, 'exercise'], notes]);
  });

  deleteSubmissionsText = computed(() =>
    submissionsWarning(this.deleteSubmissions(), this.deleteTarget()?.type ?? 'module')
  );

  deletePhotosText = computed(() => photosWarning(this.deleteSubmissions()));

  readonly noUndoWarning = NO_UNDO_WARNING;

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (id && id !== this.courseId()) {
        this.courseId.set(id);
        this.fastCreateOpen.set(false);
        this.loadSyllabus(id);
      }
    });
    this.destroyRef.onDestroy(() => this.countSub?.unsubscribe());
  }

  toggleModule(index: number): void {
    const row = this.modulesWithLessons()[index];
    if (row.expanded) this.dropLessonEditIn(row);
    this.modulesWithLessons.update(mods => {
      const next = [...mods];
      next[index] = { ...next[index], expanded: !next[index].expanded };
      return next;
    });
  }

  /** Pressed again while the box is open, it keeps what was typed. */
  showAddModule(): void {
    if (!this.showAddModuleForm()) {
      this.showAddModuleForm.set(true);
      this.newModuleTitle.set('');
    }
    this.afterRender(() => this.find('.module-add-form input')?.focus());
  }

  cancelAddModule(): void {
    this.closeAddModule();
  }

  /**
   * The box goes away with the focus in it, so the focus goes to the button that opened it. False when
   * the teacher went on elsewhere while the save ran: the focus then stays where they type.
   */
  private closeAddModule(): boolean {
    const active = document.activeElement;
    const here = !this.fastCreateOpen()
      && (!active || active === document.body || !!this.find('.module-add-form')?.contains(active));
    this.showAddModuleForm.set(false);
    this.newModuleTitle.set('');
    if (here) this.afterRender(() => this.find('.material-header__add button')?.focus({ preventScroll: true }));
    return here;
  }

  submitAddModule(): void {
    const title = this.newModuleTitle().trim();
    if (!title || this.addingModule()) return;
    this.addingModule.set(true);
    this.moduleService.create(this.courseId(), { title }).subscribe({
      next: newModule => {
        this.modulesWithLessons.update(mods => [...mods, {
          module: newModule,
          lessons: [],
          expanded: false,
        }]);
        this.addingModule.set(false);
        if (this.closeAddModule()) this.showModule(newModule.id);
        this.toast.success('Module created');
      },
      error: err => {
        this.addingModule.set(false);
        this.toast.error(apiErrorMessage(err, 'Failed to create module'));
      },
    });
  }

  /**
   * Fast Create saved: loads the list again, opens the modules that changed and shows the first of them.
   * The panel stays open and busy until then.
   */
  outlineAdded(result: CreateOutlineResponse): void {
    const courseId = this.courseId();
    const count = outlineCount(result.addedModules, result.addedLessons);
    this.courseService.getSyllabus(courseId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ modules }) => {
        if (courseId !== this.courseId()) return;
        const open = new Set([
          ...this.modulesWithLessons().filter(row => row.expanded).map(row => row.module.id),
          ...result.changedModuleIds,
        ]);
        this.modulesWithLessons.set(modules.map(m => toRow(m, open.has(m.id))));
        this.fastCreateOpen.set(false);
        this.toast.success(count ? `Added ${count}` : 'Nothing new: the course already has all of this');
        if (result.changedModuleIds.length > 0) this.showModule(result.changedModuleIds[0]);
      },
      error: () => {
        if (courseId !== this.courseId()) return;
        this.fastCreateOpen.set(false);
        this.loadError.set('The outline was saved, but the list could not be loaded again. Please press Retry.');
      },
    });
  }

  private showModule(id: string): void {
    this.afterRender(() => this.find(`[data-module="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
  }

  private find(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  private afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }

  startEditModule(moduleId: string, currentTitle: string): void {
    this.editingModuleId.set(moduleId);
    this.editModuleTitle.set(currentTitle);
  }

  cancelEditModule(): void {
    this.editingModuleId.set(null);
  }

  saveEditModule(moduleId: string): void {
    const title = this.editModuleTitle().trim();
    if (!title || this.savingModule()) return;
    this.savingModule.set(true);
    this.moduleService.update(moduleId, { title }).subscribe({
      next: updated => {
        this.updateRow(moduleId, row => ({ ...row, module: updated }));
        this.editingModuleId.set(null);
        this.savingModule.set(false);
        this.toast.success('Module updated');
      },
      error: err => {
        this.savingModule.set(false);
        this.toast.error(apiErrorMessage(err, 'Failed to update module'));
      },
    });
  }

  showAddLesson(moduleId: string): void {
    this.addingLessonModuleId.set(moduleId);
    this.newLessonTitle.set('');
  }

  cancelAddLesson(): void {
    this.addingLessonModuleId.set(null);
    this.newLessonTitle.set('');
  }

  submitAddLesson(moduleId: string): void {
    const title = this.newLessonTitle().trim();
    if (!title || this.addingLesson()) return;
    this.addingLesson.set(true);
    this.lessonService.create(moduleId, { title }).subscribe({
      next: newLesson => {
        this.updateRow(moduleId, row => ({ ...row, lessons: [...row.lessons, newLesson] }));
        this.addingLessonModuleId.set(null);
        this.newLessonTitle.set('');
        this.addingLesson.set(false);
        this.toast.success('Lesson created');
      },
      error: err => {
        this.addingLesson.set(false);
        this.toast.error(apiErrorMessage(err, 'Failed to create lesson'));
      },
    });
  }

  startEditLesson(lessonId: string, currentTitle: string): void {
    this.editingLessonId.set(lessonId);
    this.editLessonTitle.set(currentTitle);
  }

  cancelEditLesson(): void {
    this.editingLessonId.set(null);
  }

  saveEditLesson(lessonId: string, moduleId: string): void {
    const title = this.editLessonTitle().trim();
    if (!title || this.savingLesson()) return;
    this.savingLesson.set(true);
    this.lessonService.update(lessonId, { title }).subscribe({
      next: updated => {
        this.updateRow(moduleId, row => ({
          ...row,
          lessons: row.lessons.map(l => (l.id === lessonId ? updated : l)),
        }));
        this.editingLessonId.set(null);
        this.savingLesson.set(false);
        this.toast.success('Lesson updated');
      },
      error: err => {
        this.savingLesson.set(false);
        this.toast.error(apiErrorMessage(err, 'Failed to update lesson'));
      },
    });
  }

  /**
   * Reorder is the one optimistic change on the teacher screens: the row moves at once, the
   * server's answer then sets the final order, and a failure puts the old order back.
   * Both only sort the rows on screen, so a row added or deleted while the save ran stays so.
   */
  dropModule(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex === event.currentIndex || this.reorderLocked()) return;
    const before = this.modulesWithLessons().map(row => row.module.id);
    const moved = [...this.modulesWithLessons()];
    moveItemInArray(moved, event.previousIndex, event.currentIndex);
    this.modulesWithLessons.set(moved);
    this.savingOrder.set(true);

    this.moduleService.reorder(this.courseId(), moved.map(row => row.module.id)).subscribe({
      next: modules => {
        this.modulesWithLessons.update(rows => sortByIds(rows, modules.map(m => m.id), row => row.module.id));
        this.savingOrder.set(false);
      },
      error: err => {
        this.modulesWithLessons.update(rows => sortByIds(rows, before, row => row.module.id));
        this.savingOrder.set(false);
        this.toast.error(apiErrorMessage(err, 'Could not save the new order of modules'));
      },
    });
  }

  /** Keyboard path for a drag handle: arrow up or down moves the row one place. */
  moveModuleByKey(event: Event, index: number, step: number): void {
    event.preventDefault();
    const to = index + step;
    if (to < 0 || to >= this.modulesWithLessons().length) return;
    this.dropModule({ previousIndex: index, currentIndex: to } as CdkDragDrop<unknown>);
    keepFocus(event);
  }

  moveLessonByKey(event: Event, moduleId: string, index: number, step: number): void {
    event.preventDefault();
    const to = index + step;
    const count = this.modulesWithLessons().find(r => r.module.id === moduleId)?.lessons.length ?? 0;
    if (to < 0 || to >= count) return;
    this.dropLesson(moduleId, { previousIndex: index, currentIndex: to } as CdkDragDrop<unknown>);
    keepFocus(event);
  }

  dropLesson(moduleId: string, event: CdkDragDrop<unknown>): void {
    if (event.previousIndex === event.currentIndex || this.reorderLocked()) return;
    const row = this.modulesWithLessons().find(r => r.module.id === moduleId);
    if (!row) return;
    const before = row.lessons.map(l => l.id);
    const moved = [...row.lessons];
    moveItemInArray(moved, event.previousIndex, event.currentIndex);
    this.updateRow(moduleId, r => ({ ...r, lessons: moved }));
    this.savingOrder.set(true);

    this.lessonService.reorder(moduleId, moved.map(l => l.id)).subscribe({
      next: lessons => {
        this.updateRow(moduleId, r => ({ ...r, lessons: sortByIds(r.lessons, lessons.map(l => l.id), l => l.id) }));
        this.savingOrder.set(false);
      },
      error: err => {
        this.updateRow(moduleId, r => ({ ...r, lessons: sortByIds(r.lessons, before, l => l.id) }));
        this.savingOrder.set(false);
        this.toast.error(apiErrorMessage(err, 'Could not save the new order of lessons'));
      },
    });
  }

  confirmDeleteModule(row: ModuleWithLessons): void {
    this.openDelete(
      {
        type: 'module',
        id: row.module.id,
        name: row.module.title,
        lessonCount: row.lessons.length,
        exerciseCount: row.lessons.reduce((sum, l) => sum + (l.exerciseCount ?? 0), 0),
        hasSummary: false,
      },
      this.moduleService.get(row.module.id, { expand: ['submissionCount', 'boardNoteCount'] })
    );
  }

  confirmDeleteLesson(lesson: LessonResponse): void {
    this.openDelete(
      {
        type: 'lesson',
        id: lesson.id,
        name: lesson.title,
        lessonCount: 0,
        exerciseCount: lesson.exerciseCount ?? 0,
        hasSummary: lesson.hasSummary,
      },
      this.lessonService.get(lesson.id, { expand: ['submissionCount', 'boardNoteCount'] })
    );
  }

  cancelDelete(): void {
    this.countSub?.unsubscribe();
    this.deleteTarget.set(null);
  }

  executeDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.deleteSubmissions() === 'loading') return;
    this.deleting.set(true);
    const id = target.id;

    if (target.type === 'module') {
      this.moduleService.delete(id).subscribe({
        next: () => {
          const row = this.modulesWithLessons().find(m => m.module.id === id);
          if (row) this.dropLessonEditIn(row);
          this.modulesWithLessons.update(mods => mods.filter(m => m.module.id !== id));
          this.finishDelete('Module deleted');
        },
        error: err => this.failDelete(apiErrorMessage(err, 'Failed to delete module')),
      });
    } else {
      this.lessonService.delete(id).subscribe({
        next: () => {
          this.modulesWithLessons.update(mods => mods.map(m => ({
            ...m,
            lessons: m.lessons.filter(l => l.id !== id),
          })));
          this.finishDelete('Lesson deleted');
        },
        error: err => this.failDelete(apiErrorMessage(err, 'Failed to delete lesson')),
      });
    }
  }

  /** Opens the confirm dialog and counts the student submissions and board notes inside. Delete waits for the count. */
  private openDelete(
    target: DeleteTarget,
    count$: Observable<{ submissionCount?: number | null; boardNoteCount?: number | null }>,
  ): void {
    this.countSub?.unsubscribe();
    this.deleteTarget.set(target);
    this.deleteSubmissions.set('loading');
    this.deleteNotes.set(0);
    this.countSub = count$.subscribe({
      next: item => {
        this.deleteSubmissions.set(item.submissionCount ?? 'unknown');
        this.deleteNotes.set(item.boardNoteCount ?? 0);
      },
      error: () => this.deleteSubmissions.set('unknown'),
    });
  }

  private finishDelete(msg: string): void {
    this.deleting.set(false);
    this.deleteTarget.set(null);
    this.toast.success(msg);
  }

  private failDelete(msg: string): void {
    this.deleting.set(false);
    this.toast.error(msg);
  }

  /**
   * Ends a lesson title edit inside a row that is collapsing or going away. Its Cancel button
   * would be gone, and the edit would keep every drag handle locked.
   */
  private dropLessonEditIn(row: ModuleWithLessons): void {
    if (row.lessons.some(l => l.id === this.editingLessonId())) this.editingLessonId.set(null);
  }

  private updateRow(moduleId: string, change: (row: ModuleWithLessons) => ModuleWithLessons): void {
    this.modulesWithLessons.update(rows => rows.map(row => (row.module.id === moduleId ? change(row) : row)));
  }

  /**
   * Single round-trip: course + all modules + all lessons.
   * Replaces the previous `listByCourse` + per-module lazy load.
   */
  private loadSyllabus(courseId: string): void {
    this.loading.set(true);
    this.loadError.set('');
    this.courseService.getSyllabus(courseId).subscribe({
      next: ({ modules }) => {
        this.modulesWithLessons.set(modules.map((m, i) => toRow(m, i === 0)));
        this.loading.set(false);
      },
      error: err => {
        this.loadError.set(apiErrorMessage(err, 'Failed to load the course material. Please try again.'));
        this.loading.set(false);
      },
    });
  }

  retryLoad(): void {
    this.loadSyllabus(this.courseId());
  }
}

/** `rows` in the order of `ids`; rows whose id is not listed keep their place at the end. */
function sortByIds<T>(rows: T[], ids: string[], idOf: (row: T) => string): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return [...rows].sort((a, b) => (rank.get(idOf(a)) ?? ids.length) - (rank.get(idOf(b)) ?? ids.length));
}

/** A row moved by keyboard can be re-attached by the list, which drops focus; put it back. */
function keepFocus(event: Event): void {
  const handle = event.target as HTMLElement;
  setTimeout(() => handle.focus());
}

function toRow(module: SyllabusModule, expanded: boolean): ModuleWithLessons {
  return {
    module: {
      id: module.id,
      courseId: module.courseId,
      title: module.title,
      orderIndex: module.orderIndex,
      lessonCount: module.lessonCount,
      createdAt: module.createdAt,
      updatedAt: module.updatedAt,
    },
    lessons: module.lessons,
    expanded,
  };
}
