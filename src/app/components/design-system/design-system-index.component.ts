import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COMPONENT_DOCS } from './component-docs';
import { groupDocs } from './doc-types';
import { PageComponent } from './frame/page.component';
import { PreviewComponent } from './preview.component';
import { STYLE_DOCS } from './style-docs';

@Component({
  selector: 'app-design-system-index',
  imports: [PageComponent, PreviewComponent, RouterLink],
  templateUrl: './design-system-index.component.html',
  styleUrl: './design-system-index.component.scss',
})
export class DesignSystemIndexComponent {
  readonly sections = [
    { name: 'Styles', cards: STYLE_DOCS.map(doc => ({ ...doc, link: `/design-system/styles/${doc.slug}` })) },
    ...groupDocs(COMPONENT_DOCS).map(group => ({
      name: group.name,
      cards: group.docs.map(doc => ({ ...doc, link: `/design-system/components/${doc.slug}` })),
    })),
  ];
}
