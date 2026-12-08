/**
 * The /someone page's live bits.
 *
 * A static build cannot know "how many days is it today", so the two counters are computed in the
 * browser from the configured dates: the days-together count in the hero, and the distance to the next
 * anniversary of that day. The photo shelf dispatches to the site-wide lightbox through the same
 * event bridge the article images use, so zoom, swipe and keyboard navigation all come for free.
 *
 * The page is small and the script is idempotent — re-runs after Astro page swaps re-attach cleanly.
 */

const DAY_MS = 86_400_000;

/** Midnight-normalised timestamp, so a partial first day still counts as day one. */
function startOfDay(value: Date | string): number {
  const date = typeof value === 'string' ? new Date(value) : value;
  const time = date.getTime();
  if (Number.isNaN(time)) return Number.NaN;
  const normalized = new Date(date);
  normalized.setHours(0, 0, 0, 0);
  return normalized.getTime();
}

function setupCounters(root: HTMLElement): void {
  const counter = root.querySelector<HTMLElement>('[data-days-counter]');
  if (!counter) return;

  // The start date lives on the hero section (`data-days-root`), not on the outer wrapper — walk up
  // from the counter so the markup can move without breaking the lookup.
  const holder = counter.closest<HTMLElement>('[data-days-root]');
  const sinceAttr = holder?.getAttribute('data-days-root') ?? '';
  const since = startOfDay(sinceAttr);
  if (Number.isNaN(since)) return;

  // Day one is the day itself, hence the +1: an anniversary counter that opens at 0 reads broken.
  const paint = () => {
    const today = startOfDay(new Date());
    counter.textContent = String(Math.max(1, Math.floor((today - since) / DAY_MS) + 1));
  };
  paint();

  // Roll over at midnight without a reload; a minute of slack absorbs clock skew around the boundary.
  if (!root.dataset.daysTimer) {
    root.dataset.daysTimer = 'true';
    setInterval(paint, 60_000);
  }

  const next = root.querySelector<HTMLElement>('[data-next-anniversary]');
  if (next) {
    // The next occurrence of `since`'s month-and-day, counting from tomorrow (today is covered by the
    // counter above; when the day itself arrives the countdown should read 0, not 365).
    const [, month, day] = sinceAttr.split('-').map(Number);
    const now = new Date();
    let target = new Date(now.getFullYear(), month - 1, day);
    const todayStart = startOfDay(now);
    if (target.getTime() <= todayStart) target = new Date(now.getFullYear() + 1, month - 1, day);
    const days = Math.round((target.getTime() - todayStart) / DAY_MS);
    next.textContent = days === 0 ? '· 纪念日就是今天' : `· 下一个纪念日还有 ${days} 天`;
  }
}

function setupGallery(root: HTMLElement): void {
  const gallery = root.querySelector<HTMLElement>('[data-gallery]');
  if (!gallery || gallery.dataset.galleryBound === 'true') return;
  gallery.dataset.galleryBound = 'true';

  const items = [...gallery.querySelectorAll<HTMLElement>('[data-gallery-src]')];

  /*
    Read the sources at click time, not at bind time.
    The gallery unlock rewrites `data-gallery-src` to the decrypted image, so a snapshot taken here
    would hand the lightbox the cover — the reader would see a full-screen cover and conclude the
    unlock did nothing.
  */
  const currentImages = () => items.map((item) => ({ src: item.dataset.gallerySrc ?? '', alt: item.dataset.galleryAlt ?? '' }));

  gallery.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-gallery-index]');
    if (!target) return;
    const index = Number.parseInt(target.dataset.galleryIndex ?? '', 10);
    const images = currentImages();
    if (Number.isNaN(index) || !images[index]) return;
    window.dispatchEvent(
      new CustomEvent('open-image-lightbox', {
        detail: { src: images[index].src, alt: images[index].alt, images, currentIndex: index },
      }),
    );
  });
}

function someoneSiteSetup(): void {
  const root = document.querySelector<HTMLElement>('[data-someone-site]');
  if (!root || root.dataset.someoneBound === 'true') return;
  root.dataset.someoneBound = 'true';
  setupCounters(root);
  setupGallery(root);
}

someoneSiteSetup();
document.addEventListener('astro:page-load', someoneSiteSetup);
