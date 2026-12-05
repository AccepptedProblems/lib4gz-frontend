import { Type } from '@angular/core';

/** One entry per game. A game's folder under `games/` is reached only through `loadComponent`, so its code stays out of the main bundle. */
export interface GameEntry {
  slug: string;
  name: string;
  icon: string;
  blurb: string;
  loadComponent: () => Promise<Type<unknown>>;
}

export const GAMES: GameEntry[] = [
  {
    slug: 'lightning-kart',
    name: 'Lightning Kart',
    icon: 'sports_motorsports',
    blurb: 'Race a kart around the track by answering your course questions.',
    loadComponent: () => import('./lightning-kart/lightning-kart.component').then(m => m.LightningKartComponent),
  },
  {
    slug: 'tangerine-fisher',
    name: 'Tangerine Fisher',
    icon: 'phishing',
    blurb: 'Play a live quiz with your whole class: answer together and climb the ranking.',
    loadComponent: () => import('./tangerine-fisher/tangerine-fisher.component').then(m => m.TangerineFisherComponent),
  },
];
