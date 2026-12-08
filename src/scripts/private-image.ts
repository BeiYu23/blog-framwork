/**
 * Unlock `:::private-image` figures in the browser.
 *
 * The page ships only ciphertext. A password typed here derives the AES key locally, decrypts the
 * hidden image and swaps it in — so the password is never sent anywhere, and the file itself stays
 * indistinguishable from an ordinary picture to anything that fetches it without one.
 *
 * The decoder is loaded on demand: a post with no locked images never downloads it.
 */

interface ImgcryptModule {
  revealImage: (bytes: Uint8Array, password: string) => Promise<{ dataUrl: string } | null>;
  isEncrypted: (bytes: Uint8Array) => boolean;
}

let modulePromise: Promise<ImgcryptModule> | null = null;

/**
 * Resolve the decoder from the project's own copy of the package.
 *
 * Imported through a relative path rather than a bare specifier so the browser can fetch the module
 * without a bundler alias, and lazily so the cost is paid only by pages that actually use it.
 */
function loadDecoder(): Promise<ImgcryptModule> {
  // The cast goes through `unknown` because the package ships plain JS with no type declarations:
  // `ImgcryptModule` describes the two functions this file calls, and the shape is verified by the
  // package's own tests rather than by the compiler.
  modulePromise ??= import('../../tools/imgcrypt/src/index.js') as unknown as Promise<ImgcryptModule>;
  return modulePromise;
}

function figureHint(figure: HTMLElement): HTMLElement | null {
  return figure.querySelector<HTMLElement>('.private-image-hint');
}

function say(figure: HTMLElement, message: string, tone: 'error' | 'ok' | 'idle' = 'idle'): void {
  const hint = figureHint(figure);
  if (hint) {
    hint.textContent = message;
    hint.dataset.tone = tone;
  }
}

/**
 * Resolve a site-absolute path against the deploy base.
 *
 * `data-src` is written at build time as `/img/...`, without the base prefix, because the markdown
 * author writes plain paths. On a sub-path deploy (GitHub Pages project site) the real URL carries
 * the prefix, and `import.meta.env.BASE_URL` is the only place that knows it.
 */
function resolveUrl(src: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src)) return src;
  const base = import.meta.env.BASE_URL ?? '/';
  if (base === '/' || src.startsWith(base)) return src;
  return `${base.replace(/\/$/, '')}${src.startsWith('/') ? src : `/${src}`}`;
}

async function unlock(figure: HTMLElement, password: string): Promise<void> {
  const src = figure.dataset.src;
  if (!src) return;

  say(figure, '解密中…');

  let bytes: Uint8Array;
  try {
    const response = await fetch(resolveUrl(src));
    if (!response.ok) throw new Error(String(response.status));
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    say(figure, '图片加载失败', 'error');
    return;
  }

  const { revealImage, isEncrypted } = await loadDecoder();

  // A plain image at this path means the author pointed at an unencrypted file — say so rather than
  // failing as if the password were wrong, which would send the reader chasing the wrong problem.
  if (!isEncrypted(bytes)) {
    say(figure, '这张图片没有加密', 'idle');
    return;
  }

  const revealed = await revealImage(bytes, password);
  if (!revealed) {
    say(figure, '密码错误', 'error');
    return;
  }

  const stage = figure.querySelector<HTMLElement>('.private-image-stage');
  const cover = stage?.querySelector('img');
  if (cover) {
    cover.src = revealed.dataUrl;
    cover.classList.remove('private-image-cover');
    cover.classList.add('private-image-revealed');
  }

  // A successful unlock removes the prompt: the reader has what they came for, and leaving a form
  // behind invites another password attempt at an already-open image.
  figure.querySelector('.private-image-bar')?.remove();
  figure.classList.add('is-unlocked');
  figure.dispatchEvent(new CustomEvent('private-image:unlocked', { bubbles: true }));
}

function mountFigure(figure: HTMLElement): void {
  if (figure.dataset.privateBound === 'true') return;
  figure.dataset.privateBound = 'true';

  const src = figure.dataset.src;
  if (!src) return;

  /*
    The figure arrives empty: remark only emits `<figure>` plus the data attributes, so that nothing in
    the page source says an image is hidden here. Everything below is therefore built client-side.
  */
  const stage = document.createElement('div');
  stage.className = 'private-image-stage';

  const img = document.createElement('img');
  img.className = 'private-image-cover';
  img.src = resolveUrl(src);
  img.alt = figure.dataset.alt ?? '加密图片';
  img.loading = 'lazy';
  img.decoding = 'async';
  stage.append(img);
  figure.append(stage);

  const bar = document.createElement('div');
  bar.className = 'private-image-bar';

  const input = document.createElement('input');
  input.type = 'password';
  input.className = 'private-image-input';
  input.placeholder = '输入密码解锁';
  input.autocomplete = 'off';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'private-image-btn';
  button.textContent = '解锁';

  const hint = document.createElement('span');
  hint.className = 'private-image-hint';
  hint.setAttribute('aria-live', 'polite');

  const attempt = () => {
    const value = input.value;
    if (!value) return;
    void unlock(figure, value);
  };
  button.addEventListener('click', attempt);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') attempt();
  });

  bar.append(input, button, hint);
  figure.append(bar);

  const caption = figure.dataset.caption;
  if (caption) {
    const figcaption = document.createElement('figcaption');
    figcaption.className = 'private-image-caption';
    figcaption.textContent = caption;
    figure.append(figcaption);
  }
}

function privateImageSetup(): void {
  for (const figure of document.querySelectorAll<HTMLElement>('[data-private-image]')) {
    mountFigure(figure);
  }
}

privateImageSetup();
document.addEventListener('astro:page-load', privateImageSetup);
