import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ManageLayoutComponent } from './manage-layout.component';

@Component({ template: '' })
class StubComponent {}

describe('ManageLayoutComponent sidebar', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'course/:id/manage',
            component: ManageLayoutComponent,
            children: [
              { path: 'material', component: StubComponent },
              { path: 'game-questions', component: StubComponent },
              { path: 'fisher-quizzes', component: StubComponent },
              { path: 'fisher-quizzes/:quizId', component: StubComponent },
            ],
          },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  /** Opens `url` and answers the layout's two loads; returns the labels of the sidebar rows, active one marked. */
  async function rows(url: string): Promise<{ all: string[]; active: string[] }> {
    const done = harness.navigateByUrl(url);
    await new Promise(r => setTimeout(r));
    const http = TestBed.inject(HttpTestingController);
    http.match(req => req.url.endsWith('/courses/crs_1') && req.method === 'GET').forEach(r => r.flush({ id: 'crs_1', title: 'Course' }));
    http.match(req => req.url.includes('/enrollments')).forEach(r => r.flush([]));
    await done;
    harness.detectChanges();
    const items = Array.from<HTMLElement>(harness.routeNativeElement!.closest('body')!.querySelectorAll('.nav-item'));
    return {
      all: items.map(i => i.querySelector('.nav-item__label')!.textContent!.trim()),
      active: items.filter(i => i.getAttribute('aria-current') === 'page').map(i => i.querySelector('.nav-item__label')!.textContent!.trim()),
    };
  }

  it('has a Fisher Quizzes row after Game Questions, active on the list', async () => {
    const r = await rows('/course/crs_1/manage/fisher-quizzes');
    expect(r.all).toEqual(['Course Material', 'Enrollment', 'Game Questions', 'Fisher Quizzes']);
    expect(r.active).toEqual(['Fisher Quizzes']);
  });

  it('keeps it active on one quiz', async () => {
    const r = await rows('/course/crs_1/manage/fisher-quizzes/fqz_1');
    expect(r.active).toEqual(['Fisher Quizzes']);
  });

  it('leaves Game Questions and Course Material as the only active row on their own pages', async () => {
    expect((await rows('/course/crs_1/manage/game-questions')).active).toEqual(['Game Questions']);
    expect((await rows('/course/crs_1/manage/material')).active).toEqual(['Course Material']);
  });
});
