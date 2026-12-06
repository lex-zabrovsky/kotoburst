import { fail, ID_RULE, isObj, validId } from './validate';
import { strict } from './lexicon';

export const ORDER_FORMAT = 'kotoburst-order';
export const ORDER_VERSION = 1;
const MAX_PINS = 1000;

/** The owner override for the learning order: these words come first, in this order. */
export interface OrderFile {
  pin: string[];
}

export function validateOrder(raw: unknown): OrderFile {
  if (!isObj(raw)) fail('order', 'must be an object');
  strict(raw, ['format', 'version', 'pin'], 'order');
  if (raw.format !== ORDER_FORMAT) fail('order.format', `must be "${ORDER_FORMAT}"`);
  if (raw.version !== ORDER_VERSION) fail('order.version', `unsupported ${String(raw.version)} (this app reads ${ORDER_VERSION})`);
  if (!Array.isArray(raw.pin)) fail('order.pin', 'must be an array');
  if (raw.pin.length > MAX_PINS) fail('order.pin', `at most ${MAX_PINS} ids`);
  const seen = new Set<string>();
  raw.pin.forEach((id: unknown, i) => {
    if (!validId(id)) fail(`order.pin[${i}]`, ID_RULE);
    if (seen.has(id)) fail(`order.pin[${i}]`, `duplicate id "${id}"`);
    seen.add(id);
  });
  return { pin: [...raw.pin] };
}

export function parseOrder(text: string): OrderFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    fail('order', `not valid JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  return validateOrder(raw);
}
