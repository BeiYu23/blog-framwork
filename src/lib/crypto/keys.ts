/**
 * Key resolution for encrypted posts.
 *
 * The frontmatter must never contain the key itself — anything written there is committed and pushed.
 * Instead a post names a *reference*:
 *
 *     keyRef: someone-diary
 *
 * and the key material lives in the environment (`.env.local`, which is git-ignored, or the CI
 * secret store). This module is the single place that maps a reference to a key, so the build fails
 * loudly and in one spot when a key is missing instead of silently publishing plaintext.
 *
 * Naming: `BLOGIFY_KEY_<REF>` with the reference upper-cased and non-alphanumerics turned into `_`.
 * So `keyRef: someone-diary` reads `BLOGIFY_KEY_SOMEONE_DIARY`. A single site-wide key is also
 * supported through `BLOGIFY_KEY_DEFAULT`, which any reference may fall back to.
 */

/** Environment variable prefix; the rest is the normalized reference. */
const ENV_PREFIX = 'BLOGIFY_KEY_';

/** Used when a post asks for the default rather than a named key. */
export const DEFAULT_KEY_REF = 'default';

/**
 * Normalize a `keyRef` into its environment variable name.
 *
 * References are written by hand in frontmatter, so they may contain hyphens, dots or spaces; those
 * cannot appear in an environment variable, and treating `someone-diary` and `someone_diary` as the
 * same key avoids a class of "why isn't my key found" confusion.
 */
export function keyRefToEnvName(ref: string): string {
  const normalized = ref
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
  return `${ENV_PREFIX}${normalized}`;
}

export interface ResolvedKey {
  /** The key material used to derive the encryption key. */
  key: string;
  /** Which environment variable supplied it — worth reporting, never the value. */
  source: string;
}

/**
 * Errors carry the reference and the expected variable name, because a bare "key not found" gives the
 * author nothing to act on.
 */
export class MissingKeyError extends Error {
  constructor(
    readonly ref: string,
    readonly envName: string,
  ) {
    super(
      `加密文章缺少密钥：frontmatter 写了 keyRef: ${ref}，但环境里没有 ${envName}。\n` +
        `打开 .env.local（已被 git 忽略），把这一行填上你的密码：\n` +
        `  ${envName}=你的密码`,
    );
    this.name = 'MissingKeyError';
  }
}

/**
 * The placeholder shipped in `.env.local`.
 *
 * Left in place, it would be accepted as a real password: every encrypted post would be scrambled with
 * the literal string "你的密码写在这里", and nothing would warn the author. Catching it here turns a
 * silent, permanent mistake into a message that says what to do.
 */
const PLACEHOLDERS = new Set(['你的密码写在这里', 'your-password-here', 'changeme', 'CHANGE_ME']);

export class PlaceholderKeyError extends Error {
  constructor(
    readonly envName: string,
    readonly value: string,
  ) {
    super(
      `${envName} 还是占位符「${value}」，不是真正的密码。\n` +
        `打开 .env.local，把它换成你自己想要的密码：\n` +
        `  ${envName}=你的密码\n` +
        `密码可以含空格、中文和符号，但不要用 #（会被当成注释）。`,
    );
    this.name = 'PlaceholderKeyError';
  }
}

/**
 * Look up the key for a reference.
 *
 * Order: the exact reference, then the default. No trimming of the value beyond whitespace — a key
 * with meaningful leading spaces would be unusual, and silently altering it would break decryption.
 */
export function resolveKey(ref: string | undefined, env: Record<string, string | undefined> = process.env): ResolvedKey {
  const wanted = (ref ?? DEFAULT_KEY_REF).trim() || DEFAULT_KEY_REF;

  const exact = keyRefToEnvName(wanted);
  const exactValue = env[exact];
  if (exactValue?.trim()) {
    if (PLACEHOLDERS.has(exactValue.trim())) throw new PlaceholderKeyError(exact, exactValue.trim());
    return { key: exactValue, source: exact };
  }

  if (wanted !== DEFAULT_KEY_REF) {
    const fallback = keyRefToEnvName(DEFAULT_KEY_REF);
    const fallbackValue = env[fallback];
    if (fallbackValue?.trim()) {
      if (PLACEHOLDERS.has(fallbackValue.trim())) throw new PlaceholderKeyError(fallback, fallbackValue.trim());
      return { key: fallbackValue, source: fallback };
    }
  }

  throw new MissingKeyError(wanted, exact);
}

/**
 * Whether a post is configured for encryption, without touching the key.
 *
 * Used where only the fact matters (RSS exclusion, source hiding) and throwing on a missing key would
 * break the build for an unrelated reason.
 */
export function hasKeyRef(data: { keyRef?: string; encrypted?: boolean } | undefined): boolean {
  if (!data) return false;
  return Boolean(data.encrypted || data.keyRef);
}
