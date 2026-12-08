/**
 * The `/someone` photo shelf: one password unlocks the whole gallery.
 *
 * The photos are encrypted containers. Until the password is entered they are ordinary `<img>` tags
 * showing the cover, so the page needs no special handling to render them — and the source of the
 * page says nothing about which pictures are hidden.
 *
 * Two things happen on unlock, in this order:
 *   1. every encrypted photo is fetched and decrypted, and its `<img>` is repointed at a blob URL;
 *   2. the lightbox is handed the decrypted sources, so opening a picture shows the real one.
 *
 * Step 2 matters: without it the lightbox would open the cover and the reader would think the unlock
 * failed. The gallery click handler therefore refuses to open anything while it is still locked.
 */

interface ImgcryptModule {
  revealImage: (bytes: Uint8Array, password: string) => Promise<{ dataUrl: string; mime: string } | null>;
  isEncrypted: (bytes: Uint8Array) => boolean;
}

let modulePromise: Promise<ImgcryptModule> | null = null;

function loadDecoder(): Promise<ImgcryptModule> {
  modulePromise ??= import('../../tools/imgcrypt/src/index.js') as unknown as Promise<ImgcryptModule>;
  return modulePromise;
}

interface PhotoState {
  item: HTMLElement;
  src: string;
  encrypted: boolean;
  /** Blob URL of the decrypted image, once unlocked. */
  revealed?: string;
  alt: string;
}

/** Resolves a site-absolute path against the deploy base, which the markdown never carries. */
function resolveUrl(src: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src)) return src;
  const base = import.meta.env.BASE_URL ?? '/';
  if (base === '/' || src.startsWith(base)) return src;
  return `${base.replace(/\/$/, '')}${src.startsWith('/') ? src : `/${src}`}`;
}

function say(bar: HTMLElement, message: string, tone: 'idle' | 'ok' | 'error' = 'idle'): void {
  const hint = bar.querySelector<HTMLElement>('.someone-unlock-hint');
  if (!hint) return;
  hint.textContent = message;
  hint.dataset.tone = tone;
}

async function unlockAll(root: HTMLElement, password: string): Promise<void> {
  const bar = root.querySelector<HTMLElement>('[data-gallery-unlock]');
  const gallery = root.querySelector<HTMLElement>('[data-gallery]');
  if (!bar || !gallery) return;

  const photos: PhotoState[] = [...gallery.querySelectorAll<HTMLElement>('[data-gallery-index]')].map((item) => ({
    item,
    src: item.dataset.gallerySrc ?? '',
    encrypted: item.dataset.galleryEncrypted !== undefined,
    alt: item.dataset.galleryAlt ?? '',
  }));

  const locked = photos.filter((photo) => photo.encrypted && !photo.revealed);
  if (locked.length === 0) {
    say(bar, '相册已解锁', 'ok');
    return;
  }

  say(bar, `解密中…（0 / ${locked.length}）`);
  const { revealImage, isEncrypted } = await loadDecoder();

  let done = 0;
  let failed = 0;
  let notEncrypted = 0;

  for (const photo of locked) {
    let bytes: Uint8Array;
    try {
      const response = await fetch(resolveUrl(photo.src));
      if (!response.ok) throw new Error(String(response.status));
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      failed++;
      continue;
    }

    if (!isEncrypted(bytes)) {
      // A plain image at this path: the author pointed at an unencrypted file. Leave it as it is and
      // do not count it as a failure, since nothing is wrong with it.
      notEncrypted++;
      photo.encrypted = false;
      continue;
    }

    const revealed = await revealImage(bytes, password);
    if (!revealed) {
      failed++;
      continue;
    }

    photo.revealed = revealed.dataUrl;
    const img = photo.item.querySelector('img');
    if (img) {
      img.src = revealed.dataUrl;
      img.classList.add('is-revealed');
    }
    photo.item.classList.add('is-revealed');
    photo.item.dataset.gallerySrc = revealed.dataUrl;
    done++;
    say(bar, `解密中…（${done} / ${locked.length}）`);
  }

  if (failed === locked.length && done === 0) {
    // Every file refused the password: say so rather than "some failed", which would be confusing.
    say(bar, '密码错误', 'error');
    return;
  }

  if (failed > 0) {
    say(bar, `已解锁 ${done} 张，${failed} 张失败`, 'error');
  } else if (notEncrypted > 0) {
    say(bar, `已解锁 ${done} 张，另有 ${notEncrypted} 张未加密`, 'ok');
  } else {
    say(bar, `已解锁全部 ${done} 张`, 'ok');
  }

  bar.classList.add('is-unlocked');
  gallery.classList.add('is-unlocked');
  // Hide the prompt once everything is open: the reader has what they came for, and a leftover form
  // invites another attempt at pictures that are already showing.
  if (failed === 0) bar.hidden = true;
}

function setupGalleryUnlock(root: HTMLElement): void {
  const bar = root.querySelector<HTMLElement>('[data-gallery-unlock]');
  if (!bar || bar.dataset.unlockBound === 'true') return;
  bar.dataset.unlockBound = 'true';

  const input = bar.querySelector<HTMLInputElement>('.someone-unlock-input');
  const button = bar.querySelector<HTMLButtonElement>('.someone-unlock-btn');
  if (!input || !button) return;

  const attempt = () => {
    const value = input.value;
    if (!value) return;
    void unlockAll(root, value);
  };
  button.addEventListener('click', attempt);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') attempt();
  });

  const gallery = root.querySelector<HTMLElement>('[data-gallery]');
  if (!gallery || gallery.dataset.unlockGuard === 'true') return;
  gallery.dataset.unlockGuard = 'true';

  /*
    Opening the lightbox while locked would show the cover inside a full-screen viewer — the reader
    would read that as "unlock worked but the picture is wrong". Refuse instead, and point at the
    prompt that is right above.

    The guard keys off `is-revealed`, not the `data-gallery-encrypted` marker: the marker still says
    "encrypted" after a successful unlock (the source really was an encrypted file), so it cannot
    distinguish "locked" from "unlocked".
  */
  gallery.addEventListener(
    'click',
    (event) => {
      const item = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-gallery-index]');
      if (!item || item.dataset.galleryEncrypted === undefined) return;
      if (item.classList.contains('is-revealed')) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      say(bar, '请先在上方输入密码', 'error');
      input.focus();
    },
    true,
  );
}

function someoneSetup(): void {
  const root = document.querySelector<HTMLElement>('[data-someone-site]');
  if (!root) return;
  setupGalleryUnlock(root);
}

someoneSetup();
document.addEventListener('astro:page-load', someoneSetup);
