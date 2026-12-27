import { Type } from '@angular/core';

export const GROUPS = ['Actions', 'Text input', 'Selection', 'Communication', 'Containment', 'Navigation', 'Media', 'Layout'] as const;

export type GroupName = (typeof GROUPS)[number];

export interface StyleDoc {
  slug: string;
  name: string;
  summary: string;
  page: Type<unknown>;
}

export interface ApiRow {
  name: string;
  type: string;
  default?: string;
  use: string;
}

export interface ComponentDoc {
  slug: string;
  name: string;
  group: GroupName;
  summary: string;
  type?: Type<unknown>;
  examples: Type<unknown>;
  usage: string;
  inputs?: ApiRow[];
  outputs?: ApiRow[];
  methods?: ApiRow[];
  states: string[];
  tokens: string[];
  use: string[];
  avoid: string[];
  today: string[];
  keys?: [string, string][];
  accessibility: string[];
}

export function groupDocs(docs: ComponentDoc[]): { name: GroupName; docs: ComponentDoc[] }[] {
  return GROUPS.map(name => ({ name, docs: docs.filter(doc => doc.group === name) }));
}
