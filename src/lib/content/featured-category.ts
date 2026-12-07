/**
 * The "featured category" block used by the homepage hero and the mobile drawer.
 *
 * Extracted so both call sites build the same object from the same rules. The drawer lives in the app
 * shell rather than the homepage, so without a shared builder its copy of this block would drift from
 * the one on the page it is meant to mirror.
 */

import { homeShowcaseConfig, randomCoverPool } from '@constants/site-config';
import { pickPoolCover } from '@lib/config/cover-pool';
import { categoryMap } from '@lib/config/site';
import { translateCategoryName } from '@lib/content';
import { getPostSlug } from '@lib/content/locale';
import { displayDate } from '@lib/date';
import { encodeSlug } from '@lib/route';
import type { BlogPost } from 'types/blog';
import { localizedPath } from '@/i18n';
import type { Locale } from '@/i18n/types';
import { buildCategoryPath } from './category-path';

export interface FeaturedCategory {
  /** Display name, e.g. 「某人」. */
  label: string;
  /** Link to the category page, when the category has a slug. */
  href?: string;
  /** Link to her dedicated mini-site at `/someone` — this is where the name should lead. */
  siteHref: string;
  /** How many posts the category holds. */
  count: number;
  /** The category's own avatar: its newest post cover, else a pool image. */
  avatar?: string;
  /** Year the category started, for the "始于" line. */
  since?: string;
  posts: { title: string; href: string; date: string }[];
}

/**
 * Build the block from the configured category.
 *
 * A post belongs to the featured category when its first category matches — the same rule the
 * category pages use, so the count and the list agree with what that page shows.
 */
export function buildFeaturedCategory(posts: BlogPost[], locale: Locale, limit = 8): FeaturedCategory {
  const name = homeShowcaseConfig.someoneCategory;
  const slug = categoryMap[name];

  const matching = posts.filter((post) => {
    const first = post.data.categories?.[0];
    const first_ = typeof first === 'string' ? first : Array.isArray(first) ? first[0] : '';
    return first_ === name;
  });

  return {
    label: translateCategoryName(name, locale),
    // buildCategoryPath already sends this category to /someone when its site is on, so the two agree
    // without this file repeating the rule.
    href: slug ? localizedPath(buildCategoryPath(name), locale) : undefined,
    siteHref: localizedPath('/someone', locale),
    count: matching.length,
    avatar: matching.find((post) => post.data.cover)?.data.cover ?? pickPoolCover(randomCoverPool, name),
    since: matching.length ? String(new Date(matching[matching.length - 1].data.date).getFullYear()) : undefined,
    posts: matching.slice(0, limit).map((post) => ({
      title: post.data.title ?? '',
      href: localizedPath(`/post/${encodeSlug(getPostSlug(post))}`, locale),
      date: post.data.date ? displayDate.datetime(post.data.date) : '',
    })),
  };
}
