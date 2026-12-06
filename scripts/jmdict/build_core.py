#!/usr/bin/env python3
"""Build content/lexicon/core.json from a JMdict dump and a curated verb list.

Run as:  python3 -I scripts/jmdict/build_core.py --jmdict PATH --list PATH --out PATH [--revision N]

The dump is untrusted data. It is read from a path given as an argument, never from the
repo, and nothing but --out is written. Standard library only; `-I` keeps the current
directory and this directory off sys.path, so this file has no sibling imports.
See docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md.
"""
import gzip
import io
import re
import sys
import xml.etree.ElementTree as ET

ENTITY_DECL = re.compile(r'<!ENTITY\s+(\S+)\s+("[^"]*"|\'[^\']*\')\s*>')
ANY_ENTITY = re.compile(r'<!ENTITY\b')
CREATED = re.compile(r'<!--\s*JMdict created:\s*(\d{4}-\d{2}-\d{2})\s*-->')


def _read_bytes(path):
    with open(path, 'rb') as f:
        data = f.read()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def _keep_codes(dtd):
    """JMdict declares tag codes as entities whose text is a description ("Ichidan verb").
    Make each entity expand to its own name, so `&v1;` reads `v1`. Anything else
    (external or parameter entities) is refused rather than expanded."""
    if re.search(r'<!ENTITY\s+%', dtd) or re.search(r'<!ENTITY\s+\S+\s+(SYSTEM|PUBLIC)\b', dtd):
        raise ValueError('the DTD declares external or parameter entities')
    out = ENTITY_DECL.sub(lambda m: f'<!ENTITY {m.group(1)} "{m.group(1)}">', dtd)
    if len(ANY_ENTITY.findall(out)) != len(ENTITY_DECL.findall(dtd)):
        raise ValueError('the DTD has an entity declaration this script does not understand')
    return out


def read_entries(path, ids):
    """Return ({ent_seq: <entry> element}, dump date) for the requested ids."""
    text = _read_bytes(path).decode('utf-8')
    head_end = text.find(']>')
    if head_end < 0:
        raise ValueError('no DTD found: this does not look like JMdict')
    head, body = text[:head_end + 2], text[head_end + 2:]
    m = CREATED.search(body[:200_000])
    if not m:
        raise ValueError('the dump has no "JMdict created" date')
    data = (_keep_codes(head) + body).encode('utf-8')
    wanted = {}
    root = None
    for event, elem in ET.iterparse(io.BytesIO(data), events=('start', 'end')):
        if event == 'start':
            if root is None:
                root = elem
            continue
        if elem.tag != 'entry':
            continue
        seq = int(elem.findtext('ent_seq'))
        root.remove(elem)
        if seq in ids:
            wanted[seq] = elem
    return wanted, m.group(1)
