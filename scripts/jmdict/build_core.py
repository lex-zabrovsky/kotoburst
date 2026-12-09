#!/usr/bin/env python3
"""Build content/lexicon/core.json from a JMdict dump and a curated verb list.

Run as:  python3 -I scripts/jmdict/build_core.py --jmdict PATH --list PATH --out PATH [--revision N]

The dump is untrusted data. It is read from a path given as an argument, never from the
repo, and nothing but --out is written. Standard library only; `-I` keeps the current
directory and this directory off sys.path, so this file has no sibling imports.
See docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md.
"""
import argparse
import gzip
import io
import json
import os
import re
import sys
import tempfile
import xml.etree.ElementTree as ET
import zlib

CODE_DECL = re.compile(r'<!ENTITY\s+([A-Za-z0-9_-]+)\s+(?:"[^"]*"|\'[^\']*\')\s*>')
CREATED = re.compile(r'<!--\s*JMdict created:\s*(\d{4}-\d{2}-\d{2})\s*-->')


def _read_bytes(path):
    with open(path, 'rb') as f:
        data = f.read()
    if data[:2] != b'\x1f\x8b':
        return data
    try:
        return gzip.decompress(data)
    except (EOFError, OSError, zlib.error) as e:  # truncated or damaged (BadGzipFile is an OSError)
        raise ValueError(f'the gzip file is truncated or damaged: {e}') from None


def read_entries(path, ids):
    """Return ({ent_seq: <entry> element}, dump date) for the requested ids.

    JMdict declares its tag codes as DTD entities whose text is a description ("Ichidan verb").
    The dump's own DTD is never given to the XML parser: only the *names* of the declared codes are
    read from it, and a DTD written here makes each name expand to itself (`&v1;` reads `v1`). So
    nothing the dump's DTD says (a bomb, an external file, a declaration hidden behind a fake `]>`)
    can ever be expanded."""
    text = _read_bytes(path).decode('utf-8')
    root_at = text.find('<JMdict>')
    if root_at < 0:
        raise ValueError('no <JMdict> element found: this does not look like JMdict')
    prefix, body = text[:root_at], text[root_at:]
    if re.search(r'<!ENTITY\s+%', prefix) or re.search(r'<!ENTITY\s+\S+\s+(SYSTEM|PUBLIC)\b', prefix):
        raise ValueError('the DTD declares external or parameter entities')
    m = CREATED.search(text[: root_at + 200_000])
    if not m:
        raise ValueError('the dump has no "JMdict created" date')
    # A DTD we write ourselves: one declaration per code name, each expanding to the name itself.
    names = sorted(set(CODE_DECL.findall(prefix)))
    dtd = '<!DOCTYPE JMdict [\n' + ''.join(f'<!ENTITY {n} "{n}">\n' for n in names) + ']>\n'
    wanted = {}
    root = None
    try:
        for event, elem in ET.iterparse(io.BytesIO((dtd + body).encode('utf-8')), events=('start', 'end')):
            if event == 'start':
                if root is None:
                    root = elem
                continue
            if elem.tag != 'entry':
                continue
            try:
                seq = int(elem.findtext('ent_seq'))
            except (TypeError, ValueError):  # no ent_seq, an empty one, or one that is not a number
                raise ValueError(f'an entry has no numeric ent_seq (found {elem.findtext("ent_seq")!r})') from None
            root.remove(elem)
            if seq in ids:
                wanted[seq] = elem
    except ET.ParseError as e:
        raise ValueError(f'the dump is not well-formed JMdict: {e}') from None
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


def _texts(elems, entry_id):
    """The text of each element; an empty element is a malformed dump, not a None for later code to trip on."""
    out = [e.text for e in elems]
    if None in out:
        raise ValueError(f'entry {entry_id}: an empty <{elems[out.index(None)].tag}> element')
    return out


def _check_pin(entry, item):
    kebs = _texts(entry.findall('k_ele/keb'), item['id'])
    rebs = _texts(entry.findall('r_ele/reb'), item['id'])
    # A kana headword pins an entry only when that entry has no kanji form at all; otherwise pin its kanji form.
    ok_headword = item['headword'] in kebs or (not kebs and item['headword'] == item['reading'])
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
    """One L1 word from a JMdict entry. Glosses and parts of speech come from the senses the list
    entry chooses (`senses`, 1-based, in the wanted order; the first sense by default)."""
    ident = item['id']
    _check_pin(entry, item)
    available = entry.findall('sense')
    wanted = item.get('senses', [1])
    chosen = []
    for n in wanted:
        if not 1 <= n <= len(available):
            raise ValueError(f'entry {ident}: it has no sense {n} (it has {len(available)})')
        if not available[n - 1].findall('pos'):
            raise ValueError(f'entry {ident}: sense {n} has no part of speech')
        chosen.append(available[n - 1])
    codes = list(dict.fromkeys(_texts([p for sense in chosen for p in sense.findall('pos')], ident)))
    try:
        group = group_of(codes)
    except ValueError as e:
        raise ValueError(f'entry {ident} ({item["headword"]}): {e}') from None
    glosses = list(dict.fromkeys(_texts([g for sense in chosen for g in sense.findall('gloss')], ident)))
    if not glosses or len(glosses) > MAX_GLOSSES or any(not g or len(g) > MAX_GLOSS_CHARS for g in glosses):
        raise ValueError(f'entry {ident}: the chosen senses need 1-{MAX_GLOSSES} glosses of at most {MAX_GLOSS_CHARS} characters')
    pri = []
    for k in entry.findall('k_ele'):
        if k.findtext('keb') == item['headword']:
            pri += _texts(k.findall('ke_pri'), ident)
    for r in entry.findall('r_ele'):
        if r.findtext('reb') == item['reading']:
            pri += _texts(r.findall('re_pri'), ident)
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


JMDICT_CREDIT = {
    'id': 'jmdict',
    'name': 'JMdict',
    'licence': 'CC BY-SA 4.0',
    'attribution': 'Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.',
    'url': 'https://www.edrdg.org/jmdict/j_jmdict.html',
}
REQUIRED = {'id': int, 'headword': str, 'reading': str, 'masu': str}


def build_links(words):
    """One `word-kanji` link per distinct kanji (U+4E00-U+9FFF) in each word's `written` form.

    Derived from `written` alone, so the lexicon never links a character its word does not contain."""
    links = []
    for word in words:
        for ch in dict.fromkeys(word.get('written', '')):
            if '一' <= ch <= '鿿':
                links.append({'type': 'word-kanji', 'from': word['id'], 'to': f'kj-{ord(ch):x}'})
    return links


def build_lexicon(items, entries, date, revision):
    """The lexicon document: words in list order, `meta.rank` the list position."""
    words = []
    for rank, item in enumerate(items):
        if item['id'] not in entries:
            raise ValueError(f'entry {item["id"]} ({item["headword"]}) is not in the dump')
        word = build_word(entries[item['id']], item)
        word['meta'] = {'rank': rank}
        words.append(word)
    lex = {
        'format': 'kotoburst-lexicon',
        'version': 1,
        'source': {
            'id': 'core',
            'title': f'kotoburst core verbs (JMdict {date})',
            'revision': revision,
            'credits': [dict(JMDICT_CREDIT)],
        },
        'words': words,
    }
    links = build_links(words)
    if links:
        lex['links'] = links
    return lex


def check_items(items):
    if not isinstance(items, list) or not items:
        raise ValueError('the list must be a non-empty array')
    seen = set()
    for n, item in enumerate(items):
        if not isinstance(item, dict):
            raise ValueError(f'list[{n}]: must be an object')
        for key, kind in REQUIRED.items():
            if not isinstance(item.get(key), kind) or isinstance(item.get(key), bool) or item.get(key) in ('', 0):
                raise ValueError(f'list[{n}].{key}: required, a non-empty {kind.__name__}')
        for key in ('written', 'legacy'):
            if item.get(key) is not None and not isinstance(item[key], str):
                raise ValueError(f'list[{n}].{key}: must be a string')
        if 'senses' in item:
            sn = item['senses']
            if (not isinstance(sn, list) or not 1 <= len(sn) <= 3 or len(set(sn)) != len(sn)
                    or any(not isinstance(x, int) or isinstance(x, bool) or x < 1 for x in sn)):
                raise ValueError(f'list[{n}].senses: must be 1-3 distinct sense numbers starting at 1')
        if item['id'] in seen:
            raise ValueError(f'list[{n}]: duplicate id {item["id"]}')
        seen.add(item['id'])


def _inside(path, directory):
    path, directory = os.path.realpath(path), os.path.realpath(directory)
    return os.path.commonpath([path, directory]) == directory


def main(argv):
    ap = argparse.ArgumentParser(description='Build the core verb lexicon from JMdict and a curated list.')
    ap.add_argument('--jmdict', required=True)
    ap.add_argument('--list', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--revision', type=int, default=1)
    args = ap.parse_args(argv)
    tmp = None
    try:
        if _inside(args.out, os.path.dirname(os.path.abspath(args.jmdict))):
            raise ValueError('--out is inside the directory of the JMdict dump; write outside it')
        with open(args.list, encoding='utf-8') as f:
            items = json.load(f)
        check_items(items)
        entries, date = read_entries(args.jmdict, {i['id'] for i in items})
        lex = build_lexicon(items, entries, date, args.revision)
        out_dir = os.path.dirname(os.path.abspath(args.out))
        fd, tmp = tempfile.mkstemp(dir=out_dir, prefix='.build-core-', suffix='.tmp')
        with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(lex, f, ensure_ascii=False, indent=2)
            f.write('\n')
        os.replace(tmp, args.out)
        tmp = None
    except (ValueError, OSError, json.JSONDecodeError, ET.ParseError) as e:
        print(f'build_core: {e}', file=sys.stderr)
        return 1
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
