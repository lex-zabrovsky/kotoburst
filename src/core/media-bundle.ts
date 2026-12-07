import { LIMITS, MEDIA_FILE_RE } from './lexicon';

/**
 * Reads the media bundle `scripts/anki/build_deck.py --media-out` writes: a zip whose members are all stored (method 0).
 * The bundle is an untrusted file, so only what the format needs is accepted: no zip64, encryption or compression,
 * names that fit a lexicon `file` and are only ever map keys, and every offset and size checked against the file.
 * The file is a `Blob`; only the end record, the central directory and one member at a time are read.
 * See docs/superpowers/specs/2026-12-07-media-storage-design.md.
 */
export class BundleError extends Error {}

export interface BundleEntry {
  name: string;
  size: number;
  /** Offset of the member's data in the bundle. */
  offset: number;
}

/** The bundle may hold at most the declared media total, plus room for its headers. */
const MAX_BUNDLE = LIMITS.mediaTotalBytes + 60_000_000;
const MAX_DIRECTORY = 40_000_000;
const EOCD = 22;
const MAX_COMMENT = 0xffff;
const LOCAL = 30;

const fail = (m: string): never => {
  throw new BundleError(`media bundle: ${m}`);
};

async function slice(blob: Blob, start: number, end: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

export async function openBundle(blob: Blob): Promise<Map<string, BundleEntry>> {
  if (blob.size > MAX_BUNDLE) fail(`the file is too large (${blob.size} bytes, at most ${MAX_BUNDLE})`);
  const tailStart = Math.max(0, blob.size - EOCD - MAX_COMMENT);
  const tail = await slice(blob, tailStart, blob.size);
  const tv = new DataView(tail.buffer);
  let end = -1;
  for (let i = tail.length - EOCD; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50 && i + EOCD + tv.getUint16(i + 20, true) === tail.length) {
      end = i;
      break;
    }
  }
  if (end < 0) fail('no end of central directory record (not a zip file)');
  const count = tv.getUint16(end + 10, true);
  const dirSize = tv.getUint32(end + 12, true);
  const dirOffset = tv.getUint32(end + 16, true);
  if (tv.getUint16(end + 8, true) !== count || tv.getUint16(end + 4, true) !== 0 || tv.getUint16(end + 6, true) !== 0) {
    fail('a multi-disk zip is not supported');
  }
  if (count === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) fail('zip64 is not supported');
  if (dirSize > MAX_DIRECTORY) fail(`the central directory is too large (${dirSize} bytes)`);
  const endAt = tailStart + end;
  if (dirOffset + dirSize > endAt) fail('the central directory lies outside the file');
  const dir = await slice(blob, dirOffset, dirOffset + dirSize);
  const dv = new DataView(dir.buffer);
  const entries = new Map<string, BundleEntry>();
  const locals: { name: string; size: number; at: number; nameLen: number }[] = [];
  const utf8 = new TextDecoder();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.length || dv.getUint32(p, true) !== 0x02014b50) fail('the entry count disagrees with the central directory');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const skip = nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    const at = dv.getUint32(p + 42, true);
    if (p + 46 + skip > dir.length) fail('an entry runs past the central directory');
    const name = utf8.decode(dir.subarray(p + 46, p + 46 + nameLen));
    p += 46 + skip;
    if (flags & 1) fail(`"${name}" is encrypted`);
    if (method !== 0 || csize !== size) fail(`"${name}" is not stored (method ${method}); only method 0 is supported`);
    if (csize === 0xffffffff || at === 0xffffffff) fail('zip64 is not supported');
    if (!MEDIA_FILE_RE.test(name)) fail(`a member name is not a valid media file name: ${JSON.stringify(name.slice(0, 80))}`);
    if (entries.has(name)) fail(`"${name}" appears twice`);
    if (size > LIMITS.mediaBytes) fail(`"${name}" is ${size} bytes, over the ${LIMITS.mediaBytes} limit`);
    entries.set(name, { name, size, offset: -1 });
    locals.push({ name, size, at, nameLen });
  }
  if (p !== dir.length) fail('the entry count disagrees with the central directory');
  for (const l of locals) {
    const head = await slice(blob, l.at, l.at + LOCAL + l.nameLen);
    if (head.length < LOCAL + l.nameLen) fail(`"${l.name}" has its local header outside the file`);
    const hv = new DataView(head.buffer);
    const localName = utf8.decode(head.subarray(LOCAL, LOCAL + l.nameLen));
    if (hv.getUint32(0, true) !== 0x04034b50 || hv.getUint16(26, true) !== l.nameLen || localName !== l.name) {
      fail(`the local header of "${l.name}" does not match the central directory`);
    }
    if (hv.getUint16(6, true) & 1 || hv.getUint16(8, true) !== 0) fail(`the local header of "${l.name}" is encrypted or compressed`);
    const start = l.at + LOCAL + l.nameLen + hv.getUint16(28, true);
    if (start + l.size > dirOffset) fail(`"${l.name}" has its data outside the file`);
    entries.get(l.name)!.offset = start;
  }
  return entries;
}

export async function readMember(blob: Blob, e: BundleEntry): Promise<Uint8Array<ArrayBuffer>> {
  const data = await slice(blob, e.offset, e.offset + e.size);
  if (data.length !== e.size) fail(`"${e.name}" is cut short`);
  return data;
}
