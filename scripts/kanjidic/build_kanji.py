#!/usr/bin/env python3
"""Build content/lexicon/kanji.json from a KANJIDIC2 dump and the kanji used by core.json.

Run as:  python3 -I scripts/kanjidic/build_kanji.py --kanjidic PATH --core PATH --out PATH [--revision N]

The dump is untrusted data. It is read from a path given as an argument, never from the
repo, and nothing but --out is written. Standard library only; `-I` keeps the current
directory and this directory off sys.path, so this file has no sibling imports.
See docs/superpowers/specs/2026-12-07-kanjidic2-kanji-links-design.md.
"""
import gzip
import io
import sys
import xml.etree.ElementTree as ET

HEADER_FIELDS = ('database_version', 'date_of_creation')


def _read_bytes(path):
    with open(path, 'rb') as f:
        data = f.read()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def read_kanji(path, wanted):
    """Return ({character: <character> element}, header) for the wanted characters.

    KANJIDIC2 declares no entities of its own, so its DTD is never given to the XML parser: only the
    text from `<kanjidic2>` on is parsed, and only the five predefined XML entities can expand. Any
    `<!ENTITY` before the root, and any `<!DOCTYPE` or `<!ENTITY` after it, is refused. A fake
    `<kanjidic2>` inside a DTD comment cannot hide a declaration: whatever follows it is the body,
    and the body is checked too."""
    text = _read_bytes(path).decode('utf-8')
    root_at = text.find('<kanjidic2>')
    if root_at < 0:
        raise ValueError('no <kanjidic2> element found: this does not look like KANJIDIC2')
    prefix, body = text[:root_at], text[root_at:]
    if '<!ENTITY' in prefix:
        raise ValueError('the DTD declares entities')
    if '<!DOCTYPE' in body or '<!ENTITY' in body:
        raise ValueError('the body of the dump holds a doctype or an entity declaration')
    found = {}
    header = None
    root = None
    try:
        for event, elem in ET.iterparse(io.BytesIO(body.encode('utf-8')), events=('start', 'end')):
            if event == 'start':
                if root is None:
                    root = elem
                continue
            if elem.tag == 'header':
                header = {k: (elem.findtext(k) or '').strip() for k in HEADER_FIELDS}
            elif elem.tag == 'character':
                root.remove(elem)
                literal = elem.findtext('literal')
                if literal in wanted:
                    found[literal] = elem
    except ET.ParseError as e:
        raise ValueError(f'the dump is not well-formed KANJIDIC2: {e}') from None
    if header is None or not all(header.values()):
        raise ValueError(f'the dump header lacks {" or ".join(HEADER_FIELDS)}')
    return found, header


if __name__ == '__main__':
    sys.exit('build_kanji: not finished')
