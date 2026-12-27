import { StyleDoc } from './doc-types';
import { ColorPageComponent } from './styles/color-page.component';
import { ElevationPageComponent } from './styles/elevation-page.component';
import { IconsPageComponent } from './styles/icons-page.component';
import { LayoutPageComponent } from './styles/layout-page.component';
import { MotionPageComponent } from './styles/motion-page.component';
import { ShapePageComponent } from './styles/shape-page.component';
import { SpacingPageComponent } from './styles/spacing-page.component';
import { TypographyPageComponent } from './styles/typography-page.component';

export const STYLE_DOCS: StyleDoc[] = [
  { slug: 'color', name: 'Color', summary: 'The Mint palette, and the named roles screens take their colors from.', page: ColorPageComponent },
  { slug: 'typography', name: 'Typography', summary: 'Fifteen text styles, from large display text to small labels.', page: TypographyPageComponent },
  { slug: 'spacing', name: 'Spacing', summary: 'One scale for every gap and padding, built on 4 px.', page: SpacingPageComponent },
  { slug: 'shape', name: 'Shape', summary: 'How round a corner is, from square to a full circle.', page: ShapePageComponent },
  { slug: 'elevation', name: 'Elevation', summary: 'Shadows, and the order in which layers cover each other.', page: ElevationPageComponent },
  { slug: 'motion', name: 'Motion', summary: 'How long a change takes, and how it speeds up and slows down.', page: MotionPageComponent },
  { slug: 'icons', name: 'Icons', summary: 'The two icon fonts the app loads, and the icons screens use.', page: IconsPageComponent },
  { slug: 'layout', name: 'Layout', summary: 'Page widths, screen sizes, and the sizes of fixed parts.', page: LayoutPageComponent },
];
