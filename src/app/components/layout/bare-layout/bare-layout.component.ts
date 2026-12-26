import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PageColumnComponent } from '../../../shared/components/page-column/page-column.component';

/** The frame of a screen with no sidebar: the page column and nothing else. */
@Component({
  selector: 'app-bare-layout',
  imports: [RouterOutlet, PageColumnComponent],
  template: '<lib-page-column><router-outlet /></lib-page-column>',
  styles: ':host { display: block; }',
})
export class BareLayoutComponent {}
