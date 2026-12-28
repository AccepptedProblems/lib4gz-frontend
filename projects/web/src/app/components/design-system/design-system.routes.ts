import { Routes } from '@angular/router';
import { COMPONENT_DOCS } from './component-docs';
import { ComponentPageComponent } from './component-page.component';
import { DesignSystemIndexComponent } from './design-system-index.component';
import { DesignSystemLayoutComponent } from './design-system-layout.component';
import { STYLE_DOCS } from './style-docs';

export const DESIGN_SYSTEM_ROUTES: Routes = [
  {
    path: '',
    component: DesignSystemLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', component: DesignSystemIndexComponent },
      ...STYLE_DOCS.map(doc => ({
        path: `styles/${doc.slug}`,
        title: `${doc.name} · Design system · Lib4GZ`,
        component: doc.page,
        data: { pageWidth: 'reading' },
      })),
      ...COMPONENT_DOCS.map(doc => ({
        path: `components/${doc.slug}`,
        title: `${doc.name} · Design system · Lib4GZ`,
        component: ComponentPageComponent,
        data: { slug: doc.slug, pageWidth: doc.slug === 'page-column' ? 'form' : 'reading' },
      })),
    ],
  },
];
