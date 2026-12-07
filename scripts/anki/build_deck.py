#!/usr/bin/env python3
"""Build a `kaishi` lexicon and a report from an Anki deck (.apkg) and a JMdict dump.

Run as:  python3 -I scripts/anki/build_deck.py --apkg PATH --jmdict PATH --out PATH --report PATH
         [--overrides PATH] [--core PATH] [--revision N]

The deck and the dump are untrusted data. They are read from paths given as arguments, never from the
repo, and nothing but --out and --report is written. The deck is never extracted to disk: zip members are
read in memory by name, and the collection is opened from memory. Standard library only, Python 3.14+
(`compression.zstd`); `-I` keeps the current directory and this directory off sys.path, so this file has no
sibling imports. See docs/superpowers/specs/2026-12-07-anki-import-script-design.md.
"""
import re
import sqlite3
import sys
import zipfile

try:
    from compression import zstd
except ImportError:  # Python before 3.14
    zstd = None

MAX_COLLECTION = 256 * 1024 * 1024
MAX_MEDIA_MAP = 16 * 1024 * 1024
MAX_MEMBERS = 100_000
PACKAGE_VERSION = 3  # the newest .apkg format: zstd collection and media map
VERSION_RE = re.compile(r'\(version ([0-9][0-9.]*[0-9])\)')


def _varint(data, i):
    n = shift = 0
    while True:
        if i >= len(data) or shift > 63:
            raise ValueError('malformed protobuf')
        b = data[i]
        i += 1
        n |= (b & 0x7F) << shift
        shift += 7
        if b < 0x80:
            return n, i


def _fields(data):
    """The (field number, value) pairs of one protobuf message; varints are ints, the rest bytes."""
    i = 0
    while i < len(data):
        key, i = _varint(data, i)
        num, wire = key >> 3, key & 7
        if wire == 0:
            value, i = _varint(data, i)
        elif wire == 2:
            size, i = _varint(data, i)
            if i + size > len(data):
                raise ValueError('malformed protobuf')
            value, i = data[i:i + size], i + size
        else:
            raise ValueError('unsupported protobuf field')
        yield num, value


def _member(z, name, cap):
    """The bytes of one zip member, refused when it declares or turns out larger than `cap`."""
    try:
        info = z.getinfo(name)
    except KeyError:
        raise ValueError(f'the package has no "{name}" member') from None
    if info.file_size > cap:
        raise ValueError(f'"{name}" declares {info.file_size} bytes, over the {cap} cap')
    with z.open(info) as f:
        data = f.read(cap + 1)
    if len(data) > cap:
        raise ValueError(f'"{name}" is over the {cap} byte cap')
    return data


def _unzstd(data, cap, what):
    d = zstd.ZstdDecompressor()
    try:
        out = d.decompress(data, cap + 1)
    except zstd.ZstdError as e:
        raise ValueError(f'{what} is not valid zstd: {e}') from None
    if len(out) > cap:
        raise ValueError(f'{what} is over the {cap} byte cap once decompressed')
    if not d.eof:
        raise ValueError(f'{what} is a truncated zstd stream')
    return out


def _media_map(raw):
    media = {}
    for num, entry in _fields(raw):
        if num != 1 or not isinstance(entry, bytes):
            raise ValueError('malformed media map')
        item = dict(_fields(entry))
        name, size, sha1 = item.get(1), item.get(2, 0), item.get(3, b'')
        if not isinstance(name, bytes) or not isinstance(size, int) or not isinstance(sha1, bytes):
            raise ValueError('malformed media map')
        name = name.decode('utf-8')
        if name in media:
            raise ValueError(f'the media map names "{name}" twice')
        media[name] = {'size': size, 'sha1': sha1.hex()}
    return media


def _notes(raw):
    if raw[18:20] == b'\x02\x02':
        # Anki saves the collection in WAL mode, which an in-memory database cannot open: read it as a
        # rollback-journal file (the bytes are our own copy; the package is untouched).
        raw = raw[:18] + b'\x01\x01' + raw[20:]
    db = sqlite3.connect(':memory:')
    try:
        db.deserialize(raw)
        db.execute('pragma query_only = on')
        db.create_collation('unicase', lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower()))
        types = [r[0] for r in db.execute("select distinct ntid from fields where name = 'Word'")]
        if not types:
            raise ValueError('no note type has a "Word" field: this is not a Kaishi deck')
        notes = []
        for ntid in types:
            names = [r[0] for r in db.execute('select name from fields where ntid = ? order by ord', (ntid,))]
            rows = db.execute(
                'select n.id, n.flds, (select min(c.due) from cards c where c.nid = n.id) from notes n where n.mid = ?', (ntid,)
            ).fetchall()
            for nid, flds, due in rows:
                parts = flds.split('\x1f')
                if len(parts) != len(names):
                    raise ValueError(f'note {nid} has {len(parts)} fields, its note type has {len(names)}')
                notes.append((due if due is not None else float('inf'), nid, dict(zip(names, parts))))
        notes.sort(key=lambda n: (n[0], n[1]))
        return [{'id': nid, 'fields': fields} for _, nid, fields in notes]
    except sqlite3.Error as e:
        raise ValueError(f'the collection is not a readable Anki database: {e}') from None
    finally:
        db.close()


def read_deck(path, *, max_collection=MAX_COLLECTION, max_media_map=MAX_MEDIA_MAP, max_members=MAX_MEMBERS):
    """Return {'notes', 'media', 'version'} for a Kaishi `.apkg` in the newest package format.

    Notes come in learning order (the cards' `due`, then the note id). Media members are never read: the
    media map already has each file's name, size and SHA-1. Everything refused raises ValueError."""
    if zstd is None:
        raise ValueError('Python 3.14 or newer is needed (compression.zstd)')
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            if len(names) > max_members:
                raise ValueError(f'the package has {len(names)} members, over the {max_members} cap')
            if len(set(names)) != len(names):
                raise ValueError('the package repeats a member name')
            meta = dict(_fields(_member(z, 'meta', 64)))
            if meta.get(1) != PACKAGE_VERSION:
                raise ValueError(f'unsupported package version {meta.get(1)} (only {PACKAGE_VERSION}, the newest, is read)')
            collection = _unzstd(_member(z, 'collection.anki21b', max_collection), max_collection, 'the collection')
            media = _media_map(_unzstd(_member(z, 'media', max_media_map), max_media_map, 'the media map'))
    except (zipfile.BadZipFile, EOFError, OSError) as e:
        raise ValueError(f'not a readable .apkg: {e}') from None
    notes = _notes(collection)
    version = next((m.group(1) for n in notes if (m := VERSION_RE.search(n['fields'].get('Word', '')))), 'unknown')
    return {'notes': notes, 'media': media, 'version': version}


if __name__ == '__main__':
    sys.exit('build_deck: not finished')
