/**
 * Pure category path/array utilities — no dependency on posts.ts.
 * Extracted to break the circular dependency: posts → categories → posts.
 */

import { categoryMap, homeShowcaseConfig, someoneSiteConfig } from '@lib/config/site';
import { encodeSlug } from '../url';

/**
 * Build category path from category names
 * @param categoryNames Array of category names or single category name
 * @returns Category path like "/categories/note/front-end"
 */
export function buildCategoryPath(categoryNames: string | string[]): string {
  if (!categoryNames) return '';

  const names = Array.isArray(categoryNames) ? categoryNames : [categoryNames];
  if (names.length === 0) return '';

  /*
    The featured category has its own site, so a link to its category listing would send a reader to a
    bare list when a whole page about her exists. Everything that builds a category href — article
    breadcrumbs, post cards, the category tree — goes through here, so one rule covers all of them.

    Only the exact category is redirected, and only while its site is switched on: a nested path such
    as `someone/notes` is a different page and still resolves normally, and turning `someoneSite.enabled`
    off restores the plain category link without touching code.
  */
  if (someoneSiteConfig.enabled && names.length === 1 && names[0] === homeShowcaseConfig.someoneCategory) {
    return '/someone';
  }

  const slugs = names.map((name) => encodeSlug(categoryMap[name]));
  return `/categories/${slugs.join('/')}`;
}

/**
 * 统一 ['分类1', '分类2'] 和 '分类'
 */
export function getCategoryArr(categories?: string[] | string) {
  if (!categories) return [];
  if (Array.isArray(categories) && categories.length) {
    return categories as string[];
  } else return [categories as string];
}
