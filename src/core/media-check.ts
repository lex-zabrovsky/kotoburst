import type { LexMedia } from './lexicon';

/**
 * The checks on one media file from an untrusted bundle, against what its lexicon entity declares:
 * the size, the first bytes (the magic number of the declared MIME type), and, when the file's name carries
 * a hash, the SHA-1. The name's hash is 64 bits of the SHA-1, so it catches corruption and a swapped file,
 * not a deliberate collision. See docs/superpowers/specs/2026-12-07-media-storage-design.md.
 */
export type MediaCheck = { ok: true } | { ok: false; reason: 'size' | 'type' | 'hash' };

const startsWith = (b: Uint8Array, at: number, ...want: number[]) => want.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  'audio/mpeg': (b) => startsWith(b, 0, ...ascii('ID3')) || (b.length >= 2 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0),
  'audio/ogg': (b) => startsWith(b, 0, ...ascii('OggS')),
  'audio/mp4': (b) => startsWith(b, 4, ...ascii('ftyp')),
  'image/webp': (b) => startsWith(b, 0, ...ascii('RIFF')) && startsWith(b, 8, ...ascii('WEBP')),
  'image/png': (b) => startsWith(b, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  'image/jpeg': (b) => startsWith(b, 0, 0xff, 0xd8, 0xff),
};

export function sniffMatches(mime: string, bytes: Uint8Array): boolean {
  return MAGIC[mime]?.(bytes) ?? false;
}

const HASH_STEM = /^[0-9a-f]{16}$/;

async function sha1Prefix(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', bytes));
  return [...digest.subarray(0, 8)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export async function checkMedia(entity: LexMedia, bytes: Uint8Array<ArrayBuffer>): Promise<MediaCheck> {
  if (bytes.length !== entity.bytes) return { ok: false, reason: 'size' };
  if (!sniffMatches(entity.mime, bytes)) return { ok: false, reason: 'type' };
  const stem = entity.file.slice(entity.file.lastIndexOf('/') + 1, entity.file.lastIndexOf('.'));
  if (HASH_STEM.test(stem) && stem !== (await sha1Prefix(bytes))) return { ok: false, reason: 'hash' };
  return { ok: true };
}
