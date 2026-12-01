import type { EntityType } from '../types';

export interface PaperField {
  module: EntityType;
  path: string;
  field: string;
  part?: number;
}

// Keep Wiki paths and field locators in JS, not in the exportable paper markup.
export const paperFields = new WeakMap<HTMLElement, PaperField>();

export function getPaperItemPaths(root: ParentNode | null, module: EntityType) {
  const paths = new Set<string>();
  for (const node of root?.querySelectorAll<HTMLElement>('.print-area [data-edit]') ?? []) {
    const target = paperFields.get(node);
    if (target?.module === module) paths.add(target.path);
  }
  return paths;
}

export function findPaperField(root: ParentNode, module: EntityType, path: string, preferred?: Partial<Pick<PaperField, 'field' | 'part'>>) {
  let item: HTMLElement | undefined;
  let field: HTMLElement | undefined;
  for (const node of root.querySelectorAll<HTMLElement>('.print-area [data-edit]')) {
    const target = paperFields.get(node);
    if (target?.module !== module || target.path !== path) continue;
    item ??= node;
    if (preferred && target.field === preferred.field) {
      if (target.part === preferred.part) return node;
      field ??= node;
    }
  }
  return field ?? item;
}
