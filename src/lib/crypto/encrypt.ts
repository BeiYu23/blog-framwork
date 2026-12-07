/**
 * Build-time AES-256-GCM encryption using Web Crypto API.
 * Used by rehype-encrypted-block to encrypt content during build.
 *
 * NOTE: This module uses Node.js `Buffer` API and must NOT be imported in client-side code.
 */

import { createHash } from 'node:crypto';
import { PBKDF2_ITERATIONS } from './constants';

const SALT_LENGTH = 16;
const IV_LENGTH = 12;

export interface EncryptedData {
  cipher: string;
  iv: string;
  salt: string;
}

function toBase64(buffer: ArrayBuffer): string {
  return Buffer.from(new Uint8Array(buffer)).toString('base64');
}

/**
 * Salt handling.
 *
 * The salt is public — it travels with the ciphertext — so letting the author choose it costs no
 * secrecy. Its job is to make the derived key unique, which is why the default is random per post.
 *
 * A fixed salt is allowed because the author may want one, but it is **only safe while the IV stays
 * random**: AES-GCM loses all confidentiality if the same (key, IV) pair ever encrypts two messages,
 * since XORing the two ciphertexts cancels the keystream and exposes both plaintexts. A fixed salt
 * makes every post share one key, so the random IV is the only thing preventing that. The IV is
 * therefore never configurable, and `deriveSalt` documents why.
 */

/**
 * Turn a caller-supplied salt string into the 16 bytes the KDF wants.
 *
 * A short salt is stretched by hashing, so `salt: diary` is usable without the author producing
 * exactly 16 bytes of base64. The output is deterministic: the same string always yields the same
 * bytes, which is what makes a chosen salt work across builds.
 */
function saltFromString(value: string): ArrayBuffer {
  const digest = createHash('sha256').update(value, 'utf8').digest();
  return digest.subarray(0, SALT_LENGTH).buffer.slice(0) as ArrayBuffer;
}

function randomSalt(): ArrayBuffer {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  return salt.buffer.slice(0) as ArrayBuffer;
}

async function deriveKey(password: string, salt: ArrayBuffer): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);

  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
}

export interface EncryptOptions {
  /**
   * A salt chosen by the author instead of a random one.
   *
   * Safe only because the IV below stays random: a fixed salt gives every post the same key, and
   * reusing an IV under one key would leak both plaintexts. Keeping the IV random is what holds the
   * guarantee together, so it is not exposed as an option.
   */
  salt?: string;
}

export async function encryptContent(
  plaintext: string,
  password: string,
  options: EncryptOptions = {},
): Promise<EncryptedData> {
  const encoder = new TextEncoder();
  const saltBuf = options.salt ? saltFromString(options.salt) : randomSalt();
  // Never configurable: see the note on `EncryptOptions.salt`.
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const ivBuf = iv.buffer.slice(0) as ArrayBuffer;

  const key = await deriveKey(password, saltBuf);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBuf }, key, encoder.encode(plaintext));

  return {
    cipher: toBase64(encrypted),
    iv: toBase64(ivBuf),
    salt: toBase64(saltBuf),
  };
}
