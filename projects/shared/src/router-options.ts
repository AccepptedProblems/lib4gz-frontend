import { RouterConfigOptions } from '@angular/router';

/**
 * 'computed': a guard that refuses a Back or Forward moves the browser back to the page it left,
 * instead of writing that page's address over the history entry it had moved to.
 */
export const routerOptions: RouterConfigOptions = {
  paramsInheritanceStrategy: 'always',
  canceledNavigationResolution: 'computed',
};
