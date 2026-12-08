/**
 * Password-based encryption for the hidden image.
 *
 * AES-256-GCM with PBKDF2-SHA256 key derivation, through Web Crypto only — so the same code runs in
 * Node (for the CLI and the build) and in a browser (for the unlock page) with no polyfill and no
 * second implementation to keep in sync.
 *
 * The password never leaves the caller's process: `encrypt` returns bytes, `decrypt` returns bytes,
 * and neither touches a network or a global.
 */

import { IV_BYTES, KDF_ITERATIONS, SALT_BYTES } from './format.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(bytes) {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

/**
 * Derive the AES key from a password.
 *
 * `extractable: false` — a derived key is never needed as raw bytes again, so keeping it opaque means
 * a compromised page cannot export it.
 */
async function deriveKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypt the hidden image's bytes.
 *
 * A fresh salt and IV every time: with a fixed salt two encryptions of the same image under one
 * password would share a key, and reusing an IV under one key lets AES-GCM leak both plaintexts.
 */
export async function encryptPayload(plaintext, password, iterations = KDF_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, iterations);

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, key, toArrayBuffer(plaintext)),
  );

  return { salt, iv, ciphertext, iterations };
}

/**
 * Decrypt a payload.
 *
 * Returns `null` for a wrong password rather than throwing: the caller is a UI that has to say
 * "wrong password", and AES-GCM's failure is indistinguishable between a bad key and a tampered file
 * — which is the correct behaviour, since a caller should not be able to tell those apart either.
 */
export async function decryptPayload(ciphertext, password, salt, iv, iterations = KDF_ITERATIONS) {
  try {
    const key = await deriveKey(password, salt, iterations);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, key, toArrayBuffer(ciphertext));
    return new Uint8Array(plaintext);
  } catch {
    return null;
  }
}

/** Bytes → data URL, for handing a decrypted image straight to an `<img>`. */
export function toDataUrl(bytes, mime) {
  let binary = '';
  const CHUNK = 0x8000; // A big image blows the argument limit of `String.fromCharCode.apply`.
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export { decoder as _decoder };
