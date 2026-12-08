/**
 * High-level operations: wrap a hidden image into a cover, and unwrap it back.
 *
 * Split from `format.js` so the container layout can be read (and tested) without dragging image
 * decoding in, and split from `crypto.js` so the password handling stays independent of image bytes.
 */

import { decryptPayload, encryptPayload, toDataUrl } from './crypto.js';
import { buildTrailer, FORMAT_VERSION, isEncrypted, KDF_ITERATIONS, readTrailer } from './format.js';

// Re-exported so a caller can ask "is this an encrypted file?" without importing the container module
// directly — the common case is a page deciding whether to show an unlock prompt at all.
export { isEncrypted };

/**
 * Minimal image sniffing.
 *
 * Only enough to label the hidden image with a MIME type and to reject a file that is not an image.
 * A full decoder is unnecessary here: the bytes are encrypted and never interpreted on this side —
 * the browser does that once they are decrypted.
 */
const SIGNATURES = [
  {
    mime: 'image/webp',
    test: (b) =>
      b[0] === 0x52 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x46 &&
      b[8] === 0x57 &&
      b[9] === 0x45 &&
      b[10] === 0x42 &&
      b[11] === 0x50,
  },
  { mime: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  {
    mime: 'image/avif',
    test: (b) =>
      b[4] === 0x66 &&
      b[5] === 0x74 &&
      b[6] === 0x79 &&
      b[7] === 0x70 &&
      b[8] === 0x61 &&
      b[9] === 0x76 &&
      b[10] === 0x69 &&
      b[11] === 0x66,
  },
];

export function sniffMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  return SIGNATURES.find((sig) => sig.test(bytes))?.mime ?? null;
}

function concat(cover, trailer) {
  const out = new Uint8Array(cover.length + trailer.length);
  out.set(cover, 0);
  out.set(trailer, cover.length);
  return out;
}

/**
 * Hide `secretBytes` behind `coverBytes`.
 *
 * The result is a valid cover image with the encrypted payload appended, so it renders, thumbnails
 * and caches like any other picture.
 *
 * @param {object} options
 * @param {Uint8Array} options.secret - the image to hide
 * @param {Uint8Array} options.cover - the image everyone sees instead
 * @param {string} options.password
 * @param {number} [options.iterations]
 * @returns {Promise<Uint8Array>} the wrapped file
 */
export async function hideImage({ secret, cover, password, iterations = KDF_ITERATIONS }) {
  if (!cover?.length) throw new Error('cover image is required');
  const mime = sniffMime(secret);
  if (!mime) throw new Error('secret is not a recognised image');

  const { salt, iv, ciphertext } = await encryptPayload(secret, password, iterations);
  const trailer = buildTrailer({ version: FORMAT_VERSION, kdfIterations: iterations, salt, iv, mime }, ciphertext);

  return concat(cover, trailer);
}

/**
 * Recover the hidden image.
 *
 * @returns {Promise<{bytes: Uint8Array, mime: string, dataUrl: string} | null>} `null` on a wrong
 *   password or when the file carries no payload.
 */
export async function revealImage(fileBytes, password) {
  const found = readTrailer(fileBytes);
  if (!found) return null;

  const { header, ciphertext } = found;
  const plaintext = await decryptPayload(ciphertext, password, header.salt, header.iv, header.kdfIterations);
  if (!plaintext) return null;

  return { bytes: plaintext, mime: header.mime, dataUrl: toDataUrl(plaintext, header.mime) };
}

/**
 * What a reader who does not know the password gets: the cover, unchanged.
 *
 * Provided so a caller can offer the file as an ordinary image without special-casing it.
 */
export function coverOf(fileBytes) {
  const found = readTrailer(fileBytes);
  if (!found) return fileBytes;
  return fileBytes.slice(0, found.coverLength);
}
