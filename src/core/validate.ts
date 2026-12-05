/** Shared helpers for the content validators. Errors read `<path>: <reason>`. */
export function fail(path: string, why: string): never {
  throw new Error(`${path}: ${why}`);
}
export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
export const nonEmpty = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
export const strArray = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

/**
 * Charset for every id: safe inside card ids (`<activity>:<id>.<form>.<dir>`),
 * tab-separated progress lines and `<activity>:<section>` lesson keys.
 */
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const validId = (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x);
/** The reason shown when an id is rejected. */
export const ID_RULE = 'must match [a-z0-9][a-z0-9_-]{0,63}';
