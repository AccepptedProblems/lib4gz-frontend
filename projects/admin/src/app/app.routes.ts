import { Routes } from '@angular/router';
import { adminGuard } from './admin.guard';

export const routes: Routes = [
  { path: 'login', title: 'Sign in · Lib4GZ Admin', loadComponent: () => import('./login/login.component').then(m => m.LoginComponent) },
  {
    path: '',
    canActivate: [adminGuard],
    loadComponent: () => import('./frame/frame.component').then(m => m.FrameComponent),
    children: [
      { path: '', pathMatch: 'full', title: 'Overview · Lib4GZ Admin', loadComponent: () => import('./overview/overview.component').then(m => m.OverviewComponent) },
      { path: 'users', title: 'Users · Lib4GZ Admin', loadComponent: () => import('./people/people.component').then(m => m.PeopleComponent) },
      { path: 'users/:id', title: 'User · Lib4GZ Admin', loadComponent: () => import('./person/person.component').then(m => m.PersonComponent) },
      { path: 'teachers', title: 'Teachers · Lib4GZ Admin', data: { teachers: true }, loadComponent: () => import('./people/people.component').then(m => m.PeopleComponent) },
      { path: 'announcements', title: 'Announcements · Lib4GZ Admin', loadComponent: () => import('./announcements/announcements.component').then(m => m.AnnouncementsComponent) },
      { path: 'history', title: 'History · Lib4GZ Admin', loadComponent: () => import('./history/history.component').then(m => m.HistoryComponent) },
    ]
  },
  { path: '**', title: 'Page not found · Lib4GZ Admin', loadComponent: () => import('./not-found/not-found.component').then(m => m.NotFoundComponent) },
];
