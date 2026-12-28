import { Routes } from '@angular/router';
import { authGuard } from '@shared/auth/auth.guard';
import { roleGuard } from './guards/role.guard';
import { registrationIdGuard } from './guards/registration.guard';
import { GAMES } from './games/games';

export const routes: Routes = [
  // Auth (no guard)
  { path: 'login', title: 'Sign in · Lib4GZ', loadComponent: () => import('./components/auth/login/login.component').then(m => m.LoginComponent) },
  { path: 'register', title: 'Create account · Lib4GZ', loadComponent: () => import('./components/auth/register/register.component').then(m => m.RegisterComponent) },
  {
    path: 'register/complete',
    title: 'Create account · Lib4GZ',
    loadComponent: () => import('./components/auth/register-complete/register-complete.component').then(m => m.RegisterCompleteComponent),
    canActivate: [registrationIdGuard]
  },

  // Invite link: open to anyone, full screen, so it sits before the layout route
  { path: 'invite/:token', title: 'Course invite · Lib4GZ', loadComponent: () => import('./components/auth/invite/invite.component').then(m => m.InviteComponent) },

  { path: 'design-system', title: 'Design system · Lib4GZ', loadChildren: () => import('./components/design-system/design-system.routes').then(m => m.DESIGN_SYSTEM_ROUTES) },

  // Dashboard and Profile, in the frame with no sidebar. An address that matches neither child falls through
  // to the routes below. The empty address stays in this route, and the Dashboard child takes it.
  {
    path: '',
    loadComponent: () => import('./components/layout/bare-layout/bare-layout.component').then(m => m.BareLayoutComponent),
    children: [
      {
        path: '',
        loadComponent: () => import('./components/home/user-dashboard/user-dashboard.component').then(m => m.UserDashboardComponent),
        title: 'Dashboard · Lib4GZ',
        canActivate: [authGuard],
        pathMatch: 'full'
      },
      {
        path: 'profile',
        title: 'Profile · Lib4GZ',
        loadComponent: () => import('./components/profile/profile.component').then(m => m.ProfileComponent),
        canActivate: [authGuard],
        data: { pageWidth: 'form' }
      },
    ]
  },

  // Course routes (student)
  {
    path: 'course/:id',
    title: 'Course · Lib4GZ',
    canActivate: [authGuard],
    children: [
      // Exercise attempt — placed before layout so it renders without sidebar
      {
        path: 'lesson/:lessonId/attempt',
        title: 'Exercise · Lib4GZ',
        loadComponent: () => import('./components/course/exercise-attempt/exercise-attempt.component').then(m => m.ExerciseAttemptComponent),
      },
      // Layout with sidebar + router-outlet for lesson content
      {
        path: '',
        loadComponent: () => import('./components/course/course-layout/course-layout.component').then(m => m.CourseLayoutComponent),
        children: [
          { path: '', pathMatch: 'full', loadComponent: () => import('./components/course/course-home/course-home.component').then(m => m.CourseHomeComponent) },
          { path: 'notes', title: 'Hall of notes · Lib4GZ', data: { pageWidth: 'feed' }, loadComponent: () => import('./components/course/course-notes/course-notes.component').then(m => m.CourseNotesComponent) },
          // The Games page, then one route per entry in the games list. `race` is the old address of Lightning Kart.
          { path: 'games', title: 'Games · Lib4GZ', loadComponent: () => import('./components/course/course-games/course-games.component').then(m => m.CourseGamesComponent) },
          ...GAMES.map(g => ({ path: `games/${g.slug}`, title: `${g.name} · Lib4GZ`, data: { pageWidth: 'none' }, loadComponent: g.loadComponent })),
          { path: 'race', redirectTo: 'games/lightning-kart' },
          {
            path: 'lesson/:lessonId',
            data: { pageWidth: 'wide', pageFill: true },
            loadComponent: () => import('./components/course/course-lesson/course-lesson.component').then(m => m.CourseLessonComponent),
            children: [
              { path: '', redirectTo: 'summary', pathMatch: 'full' },
              { path: 'summary', loadComponent: () => import('./components/course/lesson-board/lesson-board.component').then(m => m.LessonBoardComponent) },
              { path: 'exercises', loadComponent: () => import('./components/course/lesson-exercises/lesson-exercises.component').then(m => m.LessonExercisesComponent) },
              { path: 'submissions', loadComponent: () => import('./components/course/lesson-submissions/lesson-submissions.component').then(m => m.LessonSubmissionsComponent) },
            ],
          },
        ]
      },
    ]
  },

  // Course routes (teacher)
  {
    path: 'course/:id/manage',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['teacher'] },
    children: [
      // Before the pathless routes: with nothing left of the address, the router takes the first of them
      // even when none of its children match, and would show an empty frame.
      { path: '', redirectTo: 'material', pathMatch: 'full' },
      // Exercise editor — placed before layout so it renders without sidebar
      {
        path: '',
        loadComponent: () => import('./components/layout/bare-layout/bare-layout.component').then(m => m.BareLayoutComponent),
        data: { pageWidth: 'reading' },
        children: [
          { path: 'exercise/new', title: 'Exercise · Lib4GZ', loadComponent: () => import('./components/course-teacher/exercise-editor/exercise-editor.component').then(m => m.ExerciseEditorComponent), canDeactivate: [(editor: { canLeave: () => Promise<boolean> }) => editor.canLeave()] },
          { path: 'exercise/:exerciseId/edit', title: 'Exercise · Lib4GZ', loadComponent: () => import('./components/course-teacher/exercise-editor/exercise-editor.component').then(m => m.ExerciseEditorComponent), canDeactivate: [(editor: { canLeave: () => Promise<boolean> }) => editor.canLeave()] },
        ]
      },
      // One Tangerine Fisher quiz's editor, full screen too. Leaving asks first while a question is not saved.
      {
        path: 'fisher-quizzes/:quizId',
        title: 'Fisher quizzes · Lib4GZ',
        loadComponent: () => import('./components/course-teacher/fisher-quizzes/fisher-quiz-editor.component').then(m => m.FisherQuizEditorComponent),
        canDeactivate: [(editor: { canLeave: () => Promise<boolean> }) => editor.canLeave()],
      },
      // Layout with sidebar + router-outlet
      {
        path: '',
        loadComponent: () => import('./components/course-teacher/manage-layout/manage-layout.component').then(m => m.ManageLayoutComponent),
        children: [
          { path: 'material', title: 'Course material · Lib4GZ', loadComponent: () => import('./components/course-teacher/course-material/course-material.component').then(m => m.CourseMaterialComponent) },
          { path: 'material/lesson/:lessonId', title: 'Course material · Lib4GZ', data: { pageWidth: 'reading' }, loadComponent: () => import('./components/course-teacher/course-management/lesson-detail-management/lesson-detail-management.component').then(m => m.LessonDetailManagementComponent) },
          { path: 'enrollment', title: 'Enrollment · Lib4GZ', loadComponent: () => import('./components/course-teacher/course-management/enrollment-management/enrollment-management.component').then(m => m.EnrollmentManagementComponent) },
          { path: 'submissions', title: 'Submissions · Lib4GZ', loadComponent: () => import('./components/course-teacher/submissions/submissions-lessons.component').then(m => m.SubmissionsLessonsComponent) },
          { path: 'submissions/lesson/:lessonId', title: 'Submissions · Lib4GZ', loadComponent: () => import('./components/course-teacher/submissions/submissions-lesson.component').then(m => m.SubmissionsLessonComponent) },
          { path: 'submissions/lesson/:lessonId/student/:userId', title: 'Submissions · Lib4GZ', loadComponent: () => import('./components/course-teacher/submissions/submissions-student.component').then(m => m.SubmissionsStudentComponent) },
          { path: 'game-questions', title: 'Game questions · Lib4GZ', loadComponent: () => import('./components/course-teacher/game-questions/game-questions.component').then(m => m.GameQuestionsComponent) },
          { path: 'race-questions', redirectTo: 'game-questions' },
          { path: 'fisher-quizzes', title: 'Fisher quizzes · Lib4GZ', loadComponent: () => import('./components/course-teacher/fisher-quizzes/fisher-quizzes.component').then(m => m.FisherQuizzesComponent) },
        ]
      },
    ]
  },

  // 404
  { path: '**', title: 'Page not found · Lib4GZ', loadComponent: () => import('./components/not-found/not-found.component').then(m => m.NotFoundComponent) }
];
