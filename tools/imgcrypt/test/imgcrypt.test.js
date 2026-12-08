import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptPayload, encryptPayload } from '../src/crypto.js';
import { buildTrailer, FORMAT_VERSION, isEncrypted, MAGIC, readTrailer } from '../src/format.js';
import { coverOf, hideImage, revealImage, sniffMime } from '../src/index.js';

const PASSWORD = 'correct horse battery staple';

// A minimal but real 1x1 PNG, so `sniffMime` is exercised against a genuine signature.
const SECRET_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00,
  0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78,
  0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);
const COVER_PNG = SECRET_PNG;

// ── container ───────────────────────────────────────────────────────────────

test('a wrapped file starts with the cover bytes, so it is still a valid image', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });

  // The first bytes are the cover, byte for byte: a browser decoding this file gets the cover.
  assert.deepEqual(wrapped.slice(0, COVER_PNG.length), COVER_PNG);
  assert.equal(sniffMime(wrapped), 'image/png');
});

test('the magic number identifies the trailer and survives a round trip', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });

  assert.equal(isEncrypted(wrapped), true);
  const found = readTrailer(wrapped);
  assert.ok(found);
  assert.equal(found.header.version, FORMAT_VERSION);
  assert.equal(found.header.mime, 'image/png');
  assert.equal(found.coverLength, COVER_PNG.length);

  // The magic number must sit exactly at the end of the cover, not somewhere inside it.
  assert.deepEqual(wrapped.slice(COVER_PNG.length, COVER_PNG.length + MAGIC.length), MAGIC);
});

test('an ordinary image is not mistaken for an encrypted one', () => {
  assert.equal(isEncrypted(COVER_PNG), false);
  assert.equal(readTrailer(COVER_PNG), null);
  assert.equal(isEncrypted(new Uint8Array(0)), false);
});

test('a file whose trailer is truncated reports nothing rather than reading out of bounds', () => {
  const trailer = buildTrailer(
    { version: FORMAT_VERSION, kdfIterations: 1000, salt: new Uint8Array(16), iv: new Uint8Array(12), mime: 'image/png' },
    new Uint8Array([1, 2, 3]),
  );
  const cut = new Uint8Array([...COVER_PNG, ...trailer.slice(0, trailer.length - 10)]);
  assert.equal(readTrailer(cut), null);
});

test('an unknown format version is rejected loudly, not silently misread', () => {
  const trailer = buildTrailer(
    { version: 99, kdfIterations: 1000, salt: new Uint8Array(16), iv: new Uint8Array(12), mime: 'image/png' },
    new Uint8Array([1, 2, 3]),
  );
  const file = new Uint8Array([...COVER_PNG, ...trailer]);
  assert.throws(() => readTrailer(file), /unsupported imgcrypt version/);
});

// ── round trip ──────────────────────────────────────────────────────────────

test('the hidden image comes back byte for byte', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });
  const revealed = await revealImage(wrapped, PASSWORD);

  assert.ok(revealed);
  assert.deepEqual(revealed.bytes, SECRET_PNG);
  assert.equal(revealed.mime, 'image/png');
  assert.ok(revealed.dataUrl.startsWith('data:image/png;base64,'));
});

test('a wrong password yields nothing, and a file with no payload yields the same', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });

  // Indistinguishable on purpose: a caller must not be able to probe for "is there a payload here".
  assert.equal(await revealImage(wrapped, 'wrong'), null);
  assert.equal(await revealImage(COVER_PNG, PASSWORD), null);
});

test('a tampered payload fails instead of producing garbage', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });
  const tampered = wrapped.slice();
  tampered[tampered.length - 1] ^= 0xff;

  // AES-GCM authenticates, so a flipped bit is a failure, never a corrupted image.
  assert.equal(await revealImage(tampered, PASSWORD), null);
});

test('the cover is recoverable without the password', async () => {
  const wrapped = await hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });
  assert.deepEqual(coverOf(wrapped), COVER_PNG);
  // A plain image passes through untouched, so callers need no special case.
  assert.deepEqual(coverOf(COVER_PNG), COVER_PNG);
});

// ── crypto properties ───────────────────────────────────────────────────────

test('two encryptions of one image differ, so ciphertext cannot be compared', async () => {
  const a = await encryptPayload(SECRET_PNG, PASSWORD);
  const b = await encryptPayload(SECRET_PNG, PASSWORD);

  assert.notDeepEqual(a.ciphertext, b.ciphertext);
  assert.notDeepEqual(a.salt, b.salt);
  assert.notDeepEqual(a.iv, b.iv);
});

test('a non-image secret is refused rather than hidden in a broken file', async () => {
  await assert.rejects(
    () => hideImage({ secret: new TextEncoder().encode('not an image at all'), cover: COVER_PNG, password: PASSWORD }),
    /not a recognised image/,
  );
});

test('a missing cover is refused', async () => {
  await assert.rejects(
    () => hideImage({ secret: SECRET_PNG, cover: new Uint8Array(0), password: PASSWORD }),
    /cover image is required/,
  );
});

test('payload encryption is symmetric with the same inputs', async () => {
  const { ciphertext, salt, iv } = await encryptPayload(SECRET_PNG, PASSWORD);
  const out = await decryptPayload(ciphertext, PASSWORD, salt, iv);
  assert.deepEqual(out, SECRET_PNG);
});

test('isEncrypted is reachable from the package entry, since the browser imports it from there', async () => {
  const mod = await import('../src/index.js');
  assert.equal(typeof mod.isEncrypted, 'function');
  assert.equal(mod.isEncrypted(COVER_PNG), false);
  const wrapped = await mod.hideImage({ secret: SECRET_PNG, cover: COVER_PNG, password: PASSWORD });
  assert.equal(mod.isEncrypted(wrapped), true);
});
