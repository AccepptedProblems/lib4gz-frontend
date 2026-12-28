import { Routes } from '@angular/router';
import { adminGuard } from './admin.guard';

export const routes: Routes = [
  { path: 'login', title: 'Sign in · Lib4GZ Admin', loadComponent: () => import('./login/login.component').then(m => m.LoginComponent) },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [adminGuard],
    loadComponent: () => import('./frame/frame.component').then(m => m.FrameComponent),
    children: [
      { path: '', title: 'Home · Lib4GZ Admin', loadComponent: () => import('./home/home.component').then(m => m.HomeComponent) },
    ]
  },
  { path: '**', title: 'Page not found · Lib4GZ Admin', loadComponent: () => import('./not-found/not-found.component').then(m => m.NotFoundComponent) },
];
