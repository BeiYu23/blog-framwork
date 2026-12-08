/**
 * Container format for an encrypted image.
 *
 * The design goal is that an encrypted file is *still a valid image*. A reader who does not know the
 * password sees a picture — the cover — and nothing about the hidden one, not even that one exists.
 * That is why the ciphertext is appended to a real cover image instead of being wrapped in a
 * container of its own: browsers, image viewers and CDNs all keep working, and the file still
 * thumbnails like any other.
 *
 * Layout of an `.imgc` file:
 *
 *   ┌──────────────────────────────┬──────────────┬───────────┐
 *   │ cover image (webp/jpeg/png)  │   payload    │ trailer   │
 *   └──────────────────────────────┴──────────────┴───────────┘
 *                                  ^ magic number sits here, right after the cover
 *
 * A reader finds the trailer by scanning for the magic number **from the end of the file**, never by
 * parsing the cover: image formats end with variable-length data (EXIF, ICC profiles, animated
 * frames), so a trailer offset cannot be derived from the cover's structure. Scanning backwards is
 * cheap and cannot be confused by cover contents.
 *
 * Everything in the trailer is public except the payload itself. That is deliberate: the salt, IV and
 * iteration count must be known to derive the key, so hiding them would be theatre — and an attacker
 * gains nothing from them beyond what a failed decryption already tells them.
 */

/** Identifies the trailer. Must not be confused with image data, hence the version byte. */
export const MAGIC = new Uint8Array([0x42, 0x59, 0x49, 0x43, 0x0d, 0x0a, 0x1a, 0x0a]);
//                                      B     Y     I     C    \r    \n   \x1a  \n
// The `\r\n\x1a\n` tail mirrors PNG's signature trick: it detects text-mode transfers that would
// corrupt binary data.

export const FORMAT_VERSION = 1;

/** Web Crypto's AES-GCM tag is always 16 bytes. */
export const TAG_BYTES = 16;

export const KDF_ITERATIONS = 210_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

/** Fixed trailer header size, so a reader can validate before allocating anything. */
export const HEADER_BYTES = MAGIC.length + 1 + 4 + SALT_BYTES + IV_BYTES + 4 + 4;
// magic(8) + version(1) + kdfIterations(4) + salt(16) + iv(12) + mimeLength(4) + payloadLength(4)

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * @typedef {object} TrailerHeader
 * @property {number} version
 * @property {number} kdfIterations
 * @property {Uint8Array} salt
 * @property {Uint8Array} iv
 * @property {string} mime   MIME type of the hidden image, e.g. `image/webp`
 * @property {number} payloadLength  Ciphertext length in bytes, tag included
 */

function u32(value) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, false);
  return out;
}

function readU32(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
}

function concat(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * Build the trailer that follows the cover.
 *
 * `ciphertext` already includes AES-GCM's authentication tag; keeping them together means a wrong
 * password fails as one indistinguishable error, which is what an attacker should see.
 */
export function buildTrailer(header, ciphertext) {
  const mimeBytes = textEncoder.encode(header.mime);
  if (mimeBytes.length > 0xff) throw new Error('mime type is too long to encode');

  return concat(
    MAGIC,
    new Uint8Array([header.version]),
    u32(header.kdfIterations),
    header.salt,
    header.iv,
    u32(mimeBytes.length),
    u32(ciphertext.length),
    mimeBytes,
    ciphertext,
  );
}

/**
 * Find the trailer at the end of a file.
 *
 * Returns `null` when the magic number is absent — the file is then just an ordinary image, which is
 * the common case and must stay cheap.
 */
export function readTrailer(bytes) {
  // The magic number must appear within the last HEADER_BYTES + a plausible mime + payload window.
  // Searching the whole file would be quadratic on large images and is never needed in practice.
  const searchWindow = Math.min(bytes.length, HEADER_BYTES + 255 + 64 * 1024 * 1024);
  const from = bytes.length - searchWindow;

  let magicAt = -1;
  for (let i = bytes.length - MAGIC.length; i >= from; i--) {
    let matched = true;
    for (let j = 0; j < MAGIC.length; j++) {
      if (bytes[i + j] !== MAGIC[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      magicAt = i;
      break;
    }
  }
  if (magicAt < 0) return null;

  let offset = magicAt + MAGIC.length;
  if (offset + 1 + 4 + SALT_BYTES + IV_BYTES + 4 + 4 > bytes.length) return null;

  const version = bytes[offset];
  offset += 1;
  if (version !== FORMAT_VERSION) {
    throw new Error(`unsupported imgcrypt version ${version} (this build reads ${FORMAT_VERSION})`);
  }

  const kdfIterations = readU32(bytes, offset);
  offset += 4;
  const salt = bytes.slice(offset, offset + SALT_BYTES);
  offset += SALT_BYTES;
  const iv = bytes.slice(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const mimeLength = readU32(bytes, offset);
  offset += 4;
  const payloadLength = readU32(bytes, offset);
  offset += 4;

  if (offset + mimeLength + payloadLength > bytes.length) return null;

  const mime = textDecoder.decode(bytes.slice(offset, offset + mimeLength));
  offset += mimeLength;
  const ciphertext = bytes.slice(offset, offset + payloadLength);

  return { header: { version, kdfIterations, salt, iv, mime, payloadLength }, ciphertext, coverLength: magicAt };
}

/** True when a file carries an encrypted payload. Never throws — callers use it as a type guard. */
export function isEncrypted(bytes) {
  try {
    return readTrailer(bytes) !== null;
  } catch {
    return false;
  }
}
