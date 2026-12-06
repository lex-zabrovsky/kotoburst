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


MAX_GLOSSES = 20
MAX_GLOSS_CHARS = 200
GROUP_REQUIRES = {'ru': 'ru-verbs', 'u': 'u-verbs', 'irr': 'irregulars'}
# v5aru (なさる -> なさいます) and v5uru conjugate irregularly in ます forms: never listed.
_U_VERB = re.compile(r'^v5([bgkmnrstu]|k-s|r-i|u-s)$')


def group_of(codes):
    """Verb group from JMdict part-of-speech codes; the same rule as src/activities/conjugation/lexicon.ts."""
    groups = set()
    for c in codes:
        if c in ('v1', 'v1-s'):
            groups.add('ru')
        elif _U_VERB.match(c):
            groups.add('u')
        elif c in ('vk', 'vs-i'):
            groups.add('irr')
    if len(groups) != 1:
        raise ValueError(f'part-of-speech codes {codes} give {sorted(groups) or "no"} verb group')
    return groups.pop()


def _check_pin(entry, item):
    kebs = [k.text for k in entry.findall('k_ele/keb')]
    rebs = [r.text for r in entry.findall('r_ele/reb')]
    ok_headword = item['headword'] in kebs or (item['headword'] == item['reading'] and item['reading'] in rebs)
    if not ok_headword or item['reading'] not in rebs:
        raise ValueError(
            f'entry {item["id"]}: expected {item["headword"]} ({item["reading"]}) but the dump has '
            f'{kebs or "no kanji forms"} / {rebs}; the list is pinned to another JMdict revision'
        )


_KANA = re.compile(r'[\u3041-\u3096\u309d\u309e\u30a1-\u30f4\u30fc\u30fd\u30fe\u30fb]')


def _fold(text):
    """Katakana to hiragana, so a katakana run can match a hiragana reading."""
    return ''.join(chr(ord(c) - 0x60) if '\u30a1' <= c <= '\u30f6' else c for c in text)


def align_furigana(written, reading):
    """Split `written` into segments `[base]` (kana) and `[base, reading]` (kanji runs), or fail.

    Kana runs of the written form must occur in the reading in order; what lies between
    them is the reading of the kanji run before it. Never guesses: no alignment is an error."""
    runs = []
    for ch in written:
        kana = bool(_KANA.match(ch))
        if runs and runs[-1][0] == kana:
            runs[-1][1] += ch
        else:
            runs.append([kana, ch])
    if not any(not k for k, _ in runs):
        if _fold(written) == _fold(reading):
            return [[written]]
        raise ValueError(f'cannot align {written} with {reading}')
    folded = _fold(reading)

    def solve(i, pos):
        if i == len(runs):
            return [] if pos == len(reading) else None
        is_kana, text = runs[i]
        if is_kana:
            if folded.startswith(_fold(text), pos):
                rest = solve(i + 1, pos + len(text))
                return None if rest is None else [[text]] + rest
            return None
        if i + 1 == len(runs):  # the last run is a kanji run: it takes the rest of the reading
            return [[text, reading[pos:]]] if pos < len(reading) else None
        nxt = _fold(runs[i + 1][1])
        at = folded.find(nxt, pos + 1)
        while at != -1:
            rest = solve(i + 1, at)
            if rest is not None:
                return [[text, reading[pos:at]]] + rest
            at = folded.find(nxt, at + 1)
        return None

    out = solve(0, 0)
    if out is None:
        raise ValueError(f'cannot align {written} with {reading}')
    return out


def build_word(entry, item):
    """One L1 word from a JMdict entry, using the entry's first sense for glosses and parts of speech."""
    ident = item['id']
    _check_pin(entry, item)
    sense = entry.find('sense')
    codes = [p.text for p in sense.findall('pos')]
    try:
        group = group_of(codes)
    except ValueError as e:
        raise ValueError(f'entry {ident} ({item["headword"]}): {e}') from None
    glosses = [g.text for g in sense.findall('gloss')]
    if not glosses or len(glosses) > MAX_GLOSSES or any(not g or len(g) > MAX_GLOSS_CHARS for g in glosses):
        raise ValueError(f'entry {ident}: its first sense needs 1-{MAX_GLOSSES} glosses of at most {MAX_GLOSS_CHARS} characters')
    pri = []
    for k in entry.findall('k_ele'):
        if k.findtext('keb') == item['headword']:
            pri += [m.text for m in k.findall('ke_pri')]
    for r in entry.findall('r_ele'):
        if r.findtext('reb') == item['reading']:
            pri += [m.text for m in r.findall('re_pri')]
    tags = [{'t': f'pos:{c}', 'src': 'jmdict'} for c in codes]
    tags += [{'t': f'freq:{m}', 'src': 'jmdict'} for m in dict.fromkeys(pri)]
    word = {'id': f'jm{ident}', 'reading': item['reading']}
    if item.get('written'):
        word['written'] = item['written']
        try:
            word['furigana'] = align_furigana(item['written'], item['reading'])
        except ValueError as e:
            raise ValueError(f'entry {ident}: {e}') from None
    word['glosses'] = glosses
    word['tags'] = tags
    word['requires'] = {'conjugation': GROUP_REQUIRES[group]}
    if item.get('legacy'):
        word['legacyIds'] = [f'core:{item["legacy"]}']
    return word
