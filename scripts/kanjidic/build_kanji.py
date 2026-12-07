#!/usr/bin/env python3
"""Build content/lexicon/kanji.json from a KANJIDIC2 dump and the kanji used by core.json.

Run as:  python3 -I scripts/kanjidic/build_kanji.py --kanjidic PATH --core PATH --out PATH [--revision N]

The dump is untrusted data. It is read from a path given as an argument, never from the
repo, and nothing but --out is written. Standard library only; `-I` keeps the current
directory and this directory off sys.path, so this file has no sibling imports.
See docs/superpowers/specs/2026-12-07-kanjidic2-kanji-links-design.md.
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

HEADER_FIELDS = ('database_version', 'date_of_creation')
MAX_LIST = 20  # the lexicon validator's cap on meanings and on readings
MAX_RANK = 2500
BAND = 500
CREDIT = {
    'id': 'kanjidic2',
    'name': 'KANJIDIC2',
    'licence': 'CC BY-SA 4.0',
    'attribution': 'Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group.',
    'url': 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
}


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


def is_kanji(ch):
    return '\u4e00' <= ch <= '\u9fff'


def core_kanji(core_path):
    """The sorted distinct kanji of the `written` forms of the words in core.json."""
    with open(core_path, encoding='utf-8') as f:
        core = json.load(f)
    words = core.get('words') if isinstance(core, dict) else None
    if not isinstance(words, list):
        raise ValueError('the core lexicon has no words array')
    chars = {ch for w in words if isinstance(w, dict) and isinstance(w.get('written'), str) for ch in w['written'] if is_kanji(ch)}
    if not chars:
        raise ValueError('the core lexicon has no kanji in any written form')
    return sorted(chars)


def freq_tag(rank):
    """`kd1`..`kd5`: the 500-wide band of a KANJIDIC2 frequency rank (1-2500)."""
    if not 1 <= rank <= MAX_RANK:
        raise ValueError(f'frequency rank {rank} is outside 1-{MAX_RANK}')
    return f'kd{(rank - 1) // BAND + 1}'


def _int(char, element, path):
    """The integer in `path`, or None when the element is absent. A present element must be plain digits."""
    node = element.find(path)
    if node is None:
        return None
    text = (node.text or '').strip()
    if not re.fullmatch(r'[0-9]+', text):
        raise ValueError(f'{char}: {path.split("/")[-1]} "{text}" is not a number')
    return int(text)


def build_kanji(char, element):
    """One L1 kanji from a KANJIDIC2 <character>. Empty `on`, `kun` and `tags` are left out."""
    meanings, on, kun = [], [], []
    for group in element.findall('reading_meaning/rmgroup'):
        meanings += [m.text.strip() for m in group.findall('meaning') if m.get('m_lang') in (None, 'en') and m.text and m.text.strip()]
        on += [r.text.strip() for r in group.findall('reading') if r.get('r_type') == 'ja_on' and r.text and r.text.strip()]
        kun += [r.text.strip() for r in group.findall('reading') if r.get('r_type') == 'ja_kun' and r.text and r.text.strip()]
    meanings, on, kun = (list(dict.fromkeys(x)) for x in (meanings, on, kun))
    for name, values in (('meanings', meanings), ('on readings', on), ('kun readings', kun)):
        if len(values) > MAX_LIST:
            raise ValueError(f'{char}: {len(values)} {name}, the lexicon allows {MAX_LIST}')
    if not meanings:
        raise ValueError(f'{char}: no English meaning')
    tags = []
    grade, rank = _int(char, element, 'misc/grade'), _int(char, element, 'misc/freq')
    if grade is not None:
        if not 1 <= grade <= 10:
            raise ValueError(f'{char}: grade {grade} is outside 1-10')
        tags.append({'t': f'grade:{grade}', 'src': 'kanjidic2'})
    if rank is not None:
        try:
            tags.append({'t': f'freq:{freq_tag(rank)}', 'src': 'kanjidic2'})
        except ValueError as e:
            raise ValueError(f'{char}: {e}') from None
    kanji = {'id': f'kj-{ord(char):x}', 'char': char, 'meanings': meanings}
    for key, values in (('on', on), ('kun', kun), ('tags', tags)):
        if values:
            kanji[key] = values
    return kanji


def build_lexicon(chars, elements, header, revision):
    """The lexicon document: kanji sorted by codepoint, one credit, the dump's version in the title."""
    kanji = []
    for ch in sorted(chars):
        if ch not in elements:
            raise ValueError(f'{ch} (U+{ord(ch):04X}) is not in the dump')
        kanji.append(build_kanji(ch, elements[ch]))
    return {
        'format': 'kotoburst-lexicon',
        'version': 1,
        'source': {
            'id': 'kanji',
            'title': f'kotoburst kanji (KANJIDIC2 {header["database_version"]})',
            'revision': revision,
            'credits': [dict(CREDIT)],
        },
        'kanji': kanji,
    }


def _inside(path, directory):
    path, directory = os.path.realpath(path), os.path.realpath(directory)
    return os.path.commonpath([path, directory]) == directory


def main(argv):
    ap = argparse.ArgumentParser(description='Build the kanji lexicon from KANJIDIC2 and the kanji of core.json.')
    ap.add_argument('--kanjidic', required=True)
    ap.add_argument('--core', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--revision', type=int, default=1)
    args = ap.parse_args(argv)
    tmp = None
    try:
        if _inside(args.out, os.path.dirname(os.path.abspath(args.kanjidic))):
            raise ValueError('--out is inside the directory of the KANJIDIC2 dump; write outside it')
        chars = core_kanji(args.core)
        elements, header = read_kanji(args.kanjidic, set(chars))
        lex = build_lexicon(chars, elements, header, args.revision)
        out_dir = os.path.dirname(os.path.abspath(args.out))
        fd, tmp = tempfile.mkstemp(dir=out_dir, prefix='.build-kanji-', suffix='.tmp')
        with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(lex, f, ensure_ascii=False, indent=2)
            f.write('\n')
        os.replace(tmp, args.out)
        tmp = None
    except (ValueError, OSError, json.JSONDecodeError, ET.ParseError) as e:
        print(f'build_kanji: {e}', file=sys.stderr)
        return 1
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
