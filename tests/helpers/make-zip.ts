export interface ZipFile {
  name: string;
  data: Uint8Array;
}
export interface Tamper {
  /** Central directory method of every entry (the local headers keep 0). */
  method?: number;
  /** Central directory flags of every entry. */
  flags?: number;
  /** Name written in the first entry's local header (same length is not required). */
  localName?: string;
  /** Added to the first entry's local header offset in the central directory. */
  offsetShift?: number;
  /** Added to the first entry's sizes in the central directory. */
  sizeShift?: number;
  /** Entry count written in the end record. */
  cdCount?: number;
  /** Central directory size written in the end record. */
  cdSize?: number;
  /** A comment after the end record. */
  comment?: string;
}

const enc = new TextEncoder();

/** A store-only zip (CRC left at 0: the reader does not use it), with optional corruption for the hostile cases. */
export function makeZip(files: ZipFile[], t: Tamper = {}): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  files.forEach((f, i) => {
    const name = enc.encode(f.name);
    const localName = i === 0 && t.localName !== undefined ? enc.encode(t.localName) : name;
    const local = new Uint8Array(30 + localName.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, localName.length, true);
    local.set(localName, 30);
    const head = new Uint8Array(46 + name.length);
    const cv = new DataView(head.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, t.flags ?? 0, true);
    cv.setUint16(10, t.method ?? 0, true);
    const shift = i === 0 ? (t.sizeShift ?? 0) : 0;
    cv.setUint32(20, f.data.length + shift, true);
    cv.setUint32(24, f.data.length + shift, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset + (i === 0 ? (t.offsetShift ?? 0) : 0), true);
    head.set(name, 46);
    central.push(head);
    parts.push(local, f.data);
    offset += local.length + f.data.length;
  });
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const comment = enc.encode(t.comment ?? '');
  const end = new Uint8Array(22 + comment.length);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, t.cdCount ?? files.length, true);
  ev.setUint16(10, t.cdCount ?? files.length, true);
  ev.setUint32(12, t.cdSize ?? cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, comment.length, true);
  end.set(comment, 22);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(new ArrayBuffer(all.reduce((n, p) => n + p.length, 0)));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
