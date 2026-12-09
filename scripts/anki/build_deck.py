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
import argparse
import gzip
import hashlib
import html
import io
import json
import lzma
import os
import re
import sqlite3
import sys
import tempfile
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
import zlib

try:
    from compression import zstd
except ImportError:  # Python before 3.14
    zstd = None

MAX_COLLECTION = 256 * 1024 * 1024
MAX_MEDIA_MAP = 16 * 1024 * 1024
MAX_MEMBERS = 100_000
MAX_STEPS = 500_000_000  # SQLite virtual-machine instructions one read of the collection may use
PACKAGE_VERSION = 3  # the newest .apkg format: zstd collection and media map
READ_FIELDS = (  # the note-type fields the script reads; a deck without any of them is not the deck it was written for
    'Word', 'Word Reading', 'Word Meaning', 'Word Furigana', 'Word Audio',
    'Sentence', 'Sentence Meaning', 'Sentence Furigana', 'Sentence Audio', 'Picture',
)
VERSION_RE = re.compile(r'\(version ([0-9][0-9.]{0,30}[0-9])\)')
ACCEPT_SCORE = 0.5  # a candidate must score at least this, and lead the next by MARGIN, to win by meaning
MARGIN = 0.2
BRACKET_WEIGHT = 0.5
STOPWORDS = frozenset('a an the to of or and in on for be is are with by as at it its e g etc one someone something'.split())
MAX_MEDIA_BYTES = 5_000_000
BASE_RE = re.compile(r'([\u4e00-\u9fff\u3005\u3006\u30f6\uff10-\uff190-9]+)\[([^\[\]]*)\]')
KANA_RE = re.compile(r'[\u3041-\u3096\u30a1-\u30fa\u30fc\u30fb\u309d\u309e\u30fd\u30fe]{1,64}')
MEDIA_REF_RE = re.compile(r'\[sound:([^\]]+)\]|<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|\'([^\']*)\')', re.I)
MEDIA_TYPES = {  # extension: (kind, mime, directory)
    'mp3': ('audio', 'audio/mpeg', 'audio'), 'webp': ('image', 'image/webp', 'img'),
    'png': ('image', 'image/png', 'img'), 'jpg': ('image', 'image/jpeg', 'img'), 'jpeg': ('image', 'image/jpeg', 'img'),
}
MAX_GLOSS, MAX_GLOSSES, MAX_ALT, MAX_NOTE, MAX_TEXT, MAX_FORM = 200, 20, 16, 500, 1000, 64
LIMITS = {  # the lexicon validator's limits (src/core/lexicon.ts), checked before anything is written
    'words': 50_000, 'sentences': 100_000, 'media': 100_000, 'links': 500_000, 'media_bytes': 500_000_000,
    'form': MAX_FORM, 'alt': MAX_ALT, 'tags': 32, 'glosses': MAX_GLOSSES, 'gloss': MAX_GLOSS, 'text': MAX_TEXT,
    'origin': 100, 'title': 120,
}
KANJI_RE = re.compile(r'[\u4e00-\u9fff\u3005\u3006]')
KAISHI_CREDIT = {
    'id': 'kaishi',
    'name': 'Kaishi 1.5k',
    'licence': 'not stated',
    'attribution': (
        'Kaishi 1.5k by donkuri and contributors. Sentences come from various Core decks, pictures from irasutoya, '
        'audio partly from NHK-2016, JLPT Tango and the AJT add-on.'
    ),
    'url': 'https://github.com/donkuri/kaishi',
}
JMDICT_CREDIT = {
    'id': 'jmdict',
    'name': 'JMdict',
    'licence': 'CC BY-SA 4.0',
    'attribution': 'Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.',
    'url': 'https://www.edrdg.org/jmdict/j_jmdict.html',
}
CODE_DECL = re.compile(r'<!ENTITY\s+([A-Za-z0-9_-]+)\s+(?:"[^"]*"|\'[^\']*\')\s*>')
CREATED = re.compile(r'<!--\s*JMdict created:\s*(\d{4}-\d{2}-\d{2})\s*-->')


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
    try:
        with z.open(info) as f:
            data = f.read(cap + 1)
    except (zipfile.BadZipFile, EOFError, OSError, RuntimeError, NotImplementedError, zlib.error, lzma.LZMAError) as e:
        # damaged, encrypted (RuntimeError) or compressed by a method zipfile cannot read (NotImplementedError)
        raise ValueError(f'"{name}" is corrupt or cannot be read ({e})') from None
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
    for index, (num, entry) in enumerate(_fields(raw)):
        if num != 1 or not isinstance(entry, bytes):
            raise ValueError('malformed media map')
        item = dict(_fields(entry))
        name, size, sha1 = item.get(1), item.get(2, 0), item.get(3, b'')
        if not isinstance(name, bytes) or not isinstance(size, int) or not isinstance(sha1, bytes):
            raise ValueError('malformed media map')
        name = name.decode('utf-8')
        if name in media:
            raise ValueError(f'the media map names "{name}" twice')
        media[name] = {'size': size, 'sha1': sha1.hex(), 'index': index}
    return media


def _notes(raw, max_steps=MAX_STEPS):
    if raw[18:20] == b'\x02\x02':
        # Anki saves the collection in WAL mode, which an in-memory database cannot open: read it as a
        # rollback-journal file (the bytes are our own copy; the package is untouched).
        raw = raw[:18] + b'\x01\x01' + raw[20:]
    db = sqlite3.connect(':memory:')
    try:
        db.deserialize(raw)
        db.execute('pragma query_only = on')
        db.execute('pragma trusted_schema = off')
        if hasattr(db, 'setconfig'):  # Python 3.12+: no unsafe SQL features, whatever the file's schema says
            db.setconfig(sqlite3.SQLITE_DBCONFIG_DEFENSIVE, True)
        period = max(1, min(1000, max_steps))
        calls = [0]

        def over_budget():
            calls[0] += 1
            return calls[0] * period > max_steps

        db.set_progress_handler(over_budget, period)
        # An attacker-made collection could hide a recursive view or a virtual table behind a table name.
        kinds = {name: (kind, sql or '') for name, kind, sql in db.execute(
            "select name, type, sql from sqlite_master where name in ('notes', 'fields', 'cards')")}
        for name in ('notes', 'fields', 'cards'):
            kind, sql = kinds.get(name, (None, ''))
            if kind != 'table' or sql.lstrip().upper().startswith('CREATE VIRTUAL'):
                raise ValueError(f'the collection\'s "{name}" is not an ordinary table')
        db.create_collation('unicase', lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower()))
        types = [r[0] for r in db.execute("select distinct ntid from fields where name = 'Word'")]
        if not types:
            raise ValueError('no note type has a "Word" field: this is not a Kaishi deck')
        notes = []
        for ntid in types:
            names = [r[0] for r in db.execute('select name from fields where ntid = ? order by ord', (ntid,))]
            missing = [f for f in READ_FIELDS if f not in names]
            if missing:
                raise ValueError(f'the note type lacks the field "{missing[0]}": this is not the Kaishi deck the script reads')
            rows = db.execute(
                'select n.id, n.flds, (select min(c.due) from cards c where c.nid = n.id) from notes n where n.mid = ?', (ntid,)
            ).fetchall()
            for nid, flds, due in rows:
                if not isinstance(nid, int) or not isinstance(flds, str) or not (due is None or isinstance(due, int)):
                    raise ValueError(f'note {nid!r} has an id of {type(nid).__name__}, fields of {type(flds).__name__} and a '
                                     f'due of {type(due).__name__}; Anki stores an integer, text and an integer')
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


def read_deck(path, *, max_collection=MAX_COLLECTION, max_media_map=MAX_MEDIA_MAP, max_members=MAX_MEMBERS, max_steps=MAX_STEPS):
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
    notes = _notes(collection, max_steps)
    version = next((m.group(1) for n in notes if (m := VERSION_RE.search(n['fields'].get('Word', '')))), 'unknown')
    return {'notes': notes, 'media': media, 'version': version}


def _read_bytes(path):
    with open(path, 'rb') as f:
        data = f.read()
    if data[:2] != b'\x1f\x8b':
        return data
    try:
        return gzip.decompress(data)
    except (EOFError, OSError, zlib.error) as e:  # truncated or damaged (BadGzipFile is an OSError)
        raise ValueError(f'the gzip file is truncated or damaged: {e}') from None


def _texts(elems):
    """The text of each element; an empty element is a malformed dump, not a None for later code to trip on."""
    out = [e.text for e in elems]
    if None in out:
        raise ValueError(f'an empty <{elems[out.index(None)].tag}> element')
    return out


def _entry(elem):
    pri = {}
    for tag, pri_tag, form in (('k_ele', 'ke_pri', 'keb'), ('r_ele', 're_pri', 'reb')):
        for e in elem.findall(tag):
            marks = _texts(e.findall(pri_tag))
            if marks:
                pri.setdefault(e.findtext(form), []).extend(m for m in marks if m not in pri.get(e.findtext(form), []))
    senses, pos = [], []
    for sense in elem.findall('sense'):
        pos = _texts(sense.findall('pos')) or pos  # a sense with no pos has the previous sense's
        senses.append({'pos': list(pos), 'glosses': [g.text for g in sense.findall('gloss') if g.text]})
    reb_info = {
        r.findtext('reb'): {
            'restr': _texts(r.findall('re_restr')),
            'nokanji': r.find('re_nokanji') is not None,
            'search_only': any(x.text == 'sk' for x in r.findall('re_inf')),
        }
        for r in elem.findall('r_ele')
    }
    return {
        'kebs': _texts(elem.findall('k_ele/keb')),
        'rebs': _texts(elem.findall('r_ele/reb')),
        'senses': senses,
        'pri': pri,
        'reb_info': reb_info,  # per reading: the spellings it is restricted to, kana-only, search-only
        'sk_kebs': [k.findtext('keb') for k in elem.findall('k_ele') if any(x.text == 'sK' for x in k.findall('ke_inf'))],
    }


def read_jmdict(path):
    """Return {'entries': {ent_seq: entry}, 'forms': {(spelling, reading): [ent_seq]}, 'date': 'YYYY-MM-DD'}.

    JMdict declares its tag codes as DTD entities whose text is a description. The dump's own DTD is never
    given to the XML parser: only the *names* of the declared codes are read from it, and a DTD written
    here makes each name expand to itself (`&v1;` reads `v1`). So nothing the dump's DTD says (a bomb, an
    external file, a declaration hidden behind a fake `]>`) can ever be expanded. Same approach as
    scripts/jmdict/build_core.py."""
    text = _read_bytes(path).decode('utf-8')
    root_at = text.find('<JMdict>')
    if root_at < 0:
        raise ValueError('no <JMdict> element found: this does not look like JMdict')
    prefix, body = text[:root_at], text[root_at:]
    if re.search(r'<!ENTITY\s+%', prefix) or re.search(r'<!ENTITY\s+\S+\s+(SYSTEM|PUBLIC)\b', prefix):
        raise ValueError('the DTD declares external or parameter entities')
    if '<!ENTITY' in body or '<!DOCTYPE' in body:
        raise ValueError('the body of the dump holds a doctype or an entity declaration')
    created = CREATED.search(text[: root_at + 200_000])
    if not created:
        raise ValueError('the dump has no "JMdict created" date')
    names = sorted(set(CODE_DECL.findall(prefix)))
    dtd = '<!DOCTYPE JMdict [\n' + ''.join(f'<!ENTITY {n} "{n}">\n' for n in names) + ']>\n'
    entries, forms = {}, {}
    try:
        for _, elem in ET.iterparse(io.BytesIO((dtd + body).encode('utf-8')), events=('end',)):
            if elem.tag != 'entry':
                continue
            seq_text = elem.findtext('ent_seq')
            if seq_text is None:
                raise ValueError('an entry has no ent_seq')
            seq = int(seq_text)
            entries[seq] = entry = _entry(elem)
            elem.clear()
            for reb in entry['rebs']:
                for spelling in dict.fromkeys([reb, *entry['kebs']]):
                    found = forms.setdefault((spelling, reb), [])
                    if seq not in found:
                        found.append(seq)
    except (ET.ParseError, ValueError) as e:
        raise ValueError(f'the dump is not well-formed JMdict: {e}') from None

    return {'entries': entries, 'forms': forms, 'date': created.group(1)}


def clean_text(raw):
    """Plain text from an Anki field: tags removed, entities decoded, whitespace folded."""
    text = _strip_tags(re.sub(r'<br\s*/?>', ' ', raw, flags=re.I))
    return ' '.join(html.unescape(text).split())


def _strip_tags(text):
    """`re.sub(r'<[^>]*>', '', text)` in one pass: the pattern retries at every `<` when no `>` follows, which is
    quadratic; once one `<` has no `>` after it none later has, so the rest of the text is kept as it is."""
    out, at = [], 0
    while (start := text.find('<', at)) >= 0:
        end = text.find('>', start + 1)
        if end < 0:
            break
        out.append(text[at:start])
        at = end + 1
    out.append(text[at:])
    return ''.join(out)


def fold(text):
    """NFKC, lower case, katakana to hiragana: how spellings and readings are compared."""
    text = unicodedata.normalize('NFKC', text).lower()
    return ''.join(chr(ord(c) - 0x60) if '\u30a1' <= c <= '\u30f6' else c for c in text)


def _weights(text):
    """Word tokens of an English text with weights: 1 outside brackets, BRACKET_WEIGHT inside them."""
    weights = {}
    for part in re.split(r'(\([^)]*\)|\[[^\]]*\])', text):
        weight = BRACKET_WEIGHT if part[:1] in '([' and part else 1.0
        for token in re.findall(r'[a-z0-9]+', part.lower()):
            if token not in STOPWORDS:
                weights[token] = max(weights.get(token, 0.0), weight)
    return weights


def _score(wanted, offered):
    total = sum(wanted.values())
    return sum(min(w, offered[t]) for t, w in wanted.items() if t in offered) / total if total else 0.0


def _sense_score(wanted, glosses):
    """How well a sense fits the note's meaning: the larger of two overlaps. Recall: the share of the note's
    words found in the sense's glosses. Coverage: the share of one gloss's words found in the note, which
    lets a long note meaning ("you (used toward someone you do not know)") settle on a short gloss ("you")."""
    recall = _score(wanted, _weights(' ; '.join(glosses)))
    coverage = 0.0
    for gloss in glosses:
        offered = _weights(gloss)
        if offered:
            coverage = max(coverage, sum(min(w, wanted.get(t, 0.0)) for t, w in offered.items()) / sum(offered.values()))
    return max(recall, coverage)


def _best_sense(entry, wanted):
    """(score, index) of the sense that fits the note's meaning best; the first on a tie."""
    scores = [_sense_score(wanted, sense['glosses']) for sense in entry['senses']]
    best = max(range(len(scores)), key=lambda i: (scores[i], -i))
    return scores[best], best


def match_notes(notes, jm, overrides, core_ids):
    """One result per note, in note order:
    {'note', 'status', 'entry', 'sense', 'reason', 'candidates', 'in_core', 'score'}.

    status: 'ignored' (no reading or no meaning), 'matched' (one entry), 'meaning' (several, settled by the
    meaning), 'override' (named by the owner), or 'own' (no entry, or several and no clear winner)."""
    folded = {}
    for (spelling, reading), seqs in jm['forms'].items():
        found = folded.setdefault((fold(spelling), fold(reading)), [])
        found.extend(q for q in seqs if q not in found)
    results = []
    for n in notes:
        fields = n['fields']
        word, reading, meaning = (clean_text(fields.get(k, '')) for k in ('Word', 'Word Reading', 'Word Meaning'))
        result = {'note': n, 'status': 'own', 'entry': None, 'sense': None, 'reason': None, 'candidates': [], 'in_core': False, 'score': None}
        results.append(result)
        if not reading or not meaning or not all(KANA_RE.fullmatch(part) for part in reading.split('・') if part):
            result.update(status='ignored', reason='no reading' if not reading else 'no meaning' if not meaning else 'reading is not kana')
            continue
        wanted = _weights(meaning)
        if n['id'] in overrides:
            entry = overrides[n['id']]
            result.update(status='override', entry=entry, candidates=[entry])
            result['score'], result['sense'] = _best_sense(jm['entries'][entry], wanted)
            result['in_core'] = f'jm{entry}' in core_ids
            continue
        candidates = sorted({q for part in reading.split('・') for q in folded.get((fold(word), fold(part)), [])})
        result['candidates'] = candidates
        result['in_core'] = any(f'jm{q}' in core_ids for q in candidates)
        if not candidates:
            result['reason'] = 'no JMdict entry'
        elif len(candidates) == 1:
            result.update(status='matched', entry=candidates[0])
            result['score'], result['sense'] = _best_sense(jm['entries'][candidates[0]], wanted)
        else:
            ranked = sorted(((*_best_sense(jm['entries'][q], wanted), q) for q in candidates), key=lambda r: (-r[0], r[2]))
            (top, sense, entry), runner_up = ranked[0], ranked[1][0]
            if top >= ACCEPT_SCORE and top - runner_up >= MARGIN:
                result.update(status='meaning', entry=entry, sense=sense, score=top)
            else:
                result['reason'] = 'ambiguous'
    return results


def load_overrides(path, notes, jm):
    """The owner's {note id: JMdict entry id} map, checked against the deck and the dump."""
    try:
        with open(path, encoding='utf-8') as f:
            raw = json.load(f)
    except json.JSONDecodeError as e:
        raise ValueError(f'the overrides file is not valid JSON: {e}') from None
    if not isinstance(raw, dict):
        raise ValueError('the overrides file must be a JSON object of note id to entry id')
    by_id = {n['id']: n for n in notes}
    overrides = {}
    for key, entry in raw.items():
        if not key.isdigit() or int(key) not in by_id:
            raise ValueError(f'overrides: "{key}" is not a note of the deck')
        if not isinstance(entry, int) or isinstance(entry, bool):
            raise ValueError(f'overrides: the entry for note {key} must be an integer')
        if entry not in jm['entries']:
            raise ValueError(f'overrides: note {key} names entry {entry}, which is not in the JMdict dump')
        fields = by_id[int(key)]['fields']
        spellings = {fold(f) for f in jm['entries'][entry]['kebs'] + jm['entries'][entry]['rebs']}
        wanted = {fold(clean_text(fields.get('Word', '')))} | {fold(p) for p in clean_text(fields.get('Word Reading', '')).split('・')}
        if not spellings & wanted:
            raise ValueError(f'overrides: entry {entry} has neither the word nor the reading of note {key}')
        overrides[int(key)] = entry
    return overrides


def parse_furigana(text, plain):
    """Anki furigana (`猫[ねこ]は`) as lexicon segments `[base]` / `[base, reading]`, or None.

    A base is the run of ideographs, digits or iteration marks right before `[reading]`; the single space
    before a base is Anki's delimiter and is dropped. None when a reading is not kana, a bracket is left
    over, or the bases and kana do not rebuild `plain` exactly (the caller omits furigana and lists it)."""
    text = clean_text(text)
    if not text:
        return None
    segments, pos = [], 0
    for m in BASE_RE.finditer(text):
        between = text[pos:m.start()]
        between = between[:-1] if between.endswith(' ') else between
        if between:
            segments.append([between])
        if not KANA_RE.fullmatch(m.group(2)):
            return None
        segments.append([m.group(1), m.group(2)])
        pos = m.end()
    if text[pos:]:
        segments.append([text[pos:]])
    if any('[' in seg[0] or ']' in seg[0] for seg in segments) or ''.join(seg[0] for seg in segments) != plain:
        return None
    return segments


def sniff_ok(mime, data):
    """Whether `data` starts the way a file of this MIME type must (the table is in the I2 design)."""
    if mime == 'audio/mpeg':
        return data[:3] == b'ID3' or (len(data) >= 2 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0)
    if mime == 'audio/ogg':
        return data[:4] == b'OggS'
    if mime == 'audio/mp4':
        return data[4:8] == b'ftyp'
    if mime == 'image/webp':
        return data[:4] == b'RIFF' and data[8:12] == b'WEBP'
    if mime == 'image/png':
        return data[:8] == b'\x89PNG\r\n\x1a\n'
    if mime == 'image/jpeg':
        return data[:3] == b'\xff\xd8\xff'
    return False


def read_media_file(z, name, info):
    """The bytes of deck file `name`, from member `info['index']` of the open package `z`.

    Raises ValueError, with a reason, unless the member exists, is valid zstd, decompresses to exactly the
    mapped size and SHA-1, and starts like a file of the type its extension names."""
    size = info['size']
    ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
    if ext not in MEDIA_TYPES:
        raise ValueError(f'unsupported type ".{ext}"')
    # zstd can grow incompressible data a little; the cap still stops a member declaring far more than the file.
    raw = _member(z, str(info['index']), size + size // 128 + 1024)
    data = _unzstd(raw, size, 'the member')
    if len(data) != size:
        raise ValueError(f'the member holds {len(data)} bytes, the media map says {size} (size)')
    if hashlib.sha1(data).hexdigest() != info['sha1']:
        raise ValueError('the member does not match the SHA-1 in the media map')
    if not sniff_ok(MEDIA_TYPES[ext][1], data):
        raise ValueError(f'the member does not start like a {MEDIA_TYPES[ext][1]} file (type)')
    return data


def media_refs(field):
    """The file names a field refers to, in order, without repeats: `[sound:name]` and `<img src="name">`."""
    names = (html.unescape(next(g for g in m.groups() if g is not None)) for m in MEDIA_REF_RE.finditer(field))
    return list(dict.fromkeys(names))


class MediaBundle:
    """The verified media files of a deck, written as a store-only zip named by each entity's `file`.

    Members are added in the order the lexicon first declares them, with a fixed timestamp, so the same deck
    gives the same bytes. The zip is written to a temp file beside `out_path`; `close()` returns its path."""

    def __init__(self, apkg_path, out_path):
        self.src = zipfile.ZipFile(apkg_path)
        fd, self.tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(out_path)), prefix='.build-deck-', suffix='.tmp')
        self.fh = os.fdopen(fd, 'wb')
        self.dst = zipfile.ZipFile(self.fh, 'w', zipfile.ZIP_STORED)
        self.results = {}  # file -> None (in the bundle) or the reason it is not
        self.files = self.bytes = 0

    def add(self, entity, name, info):
        """None when the entity's file is in the bundle, else the reason it is left out."""
        file = entity['file']
        if file not in self.results:
            try:
                data = read_media_file(self.src, name, info)
            except ValueError as e:
                self.results[file] = str(e)
            else:
                member = zipfile.ZipInfo(file, (1980, 1, 1, 0, 0, 0))
                member.compress_type, member.create_system, member.external_attr = zipfile.ZIP_STORED, 3, 0o644 << 16
                self.dst.writestr(member, data)
                self.results[file] = None
                self.files += 1
                self.bytes += len(data)
        return self.results[file]

    def close(self):
        self.src.close()
        self.dst.close()
        self.fh.close()
        return self.tmp

    def abort(self):
        self.close()
        if os.path.exists(self.tmp):
            os.remove(self.tmp)


def media_entity(name, deck_media, bundle=None):
    """(entity, None) for a file the lexicon can declare, else (None, the reason it is left out).

    With a `bundle`, the file must also pass `read_media_file` and is added to the bundle."""
    info = deck_media.get(name)
    if info is None:
        return None, 'not in the media map'
    ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
    if ext not in MEDIA_TYPES:
        return None, f'unsupported type ".{ext}"'
    if not isinstance(info['size'], int) or info['size'] < 1:
        return None, 'empty file'
    if info['size'] > MAX_MEDIA_BYTES:
        return None, f'{info["size"]} bytes, over the {MAX_MEDIA_BYTES} limit'
    if not re.fullmatch(r'[0-9a-f]{40}', info['sha1']):
        return None, 'no valid SHA-1 in the media map'
    kind, mime, directory = MEDIA_TYPES[ext]
    digest = info['sha1'][:16]
    entity = {
        'id': f'kaishi-{"a" if kind == "audio" else "p"}{digest}',
        'kind': kind,
        'mime': mime,
        'file': f'{directory}/{digest}.{"jpg" if ext == "jpeg" else ext}',
        'bytes': info['size'],
    }
    if bundle is not None:
        why = bundle.add(entity, name, info)
        if why is not None:
            return None, why
    return entity, None


def _own_forms(note):
    f = note['fields']
    return tuple(clean_text(f.get(k, '')) for k in ('Word', 'Word Reading', 'Word Meaning'))


def _word_furigana(note, word, reading, report):
    """The word's furigana when the deck has it, rebuilds `word` and spells `reading`; else None (listed)."""
    raw = note['fields'].get('Word Furigana', '')
    if not clean_text(raw):
        return None
    segments = parse_furigana(raw, word)
    reason = None
    if segments is None:
        reason = 'does not rebuild the word'
    elif fold(''.join(seg[-1] for seg in segments)) != fold(reading):
        reason = 'its readings do not spell the reading'
    if reason:
        report['furigana_omitted'].append({'note': note['id'], 'field': 'Word Furigana', 'reason': reason})
        return None
    return segments


def _alt(entry, word, reading, wid, note_id, report):
    """The entry's other spellings and readings as `{written?, reading}`, at most MAX_ALT.

    Only pairs JMdict allows: a reading restricted to some spellings (`re_restr`) is paired with those only, a
    kana-only reading (`re_nokanji`) stands alone, search-only forms (`sk`, `sK`) are not spellings. A pair equal
    to the word's own after folding katakana is left out. A form the lexicon cannot hold (half-width kana, a wave
    dash, an over-long spelling) is listed under `alt_skipped`, and a cut at MAX_ALT under `truncated`."""
    info, search_only_kebs = entry.get('reb_info', {}), set(entry.get('sk_kebs', []))
    kebs = [k for k in entry['kebs'] if k not in search_only_kebs]
    seen = {(fold(word) if KANJI_RE.search(word) else '', fold(part)) for part in reading.split('・')}
    pairs = []

    def offer(written, reb):
        key = (fold(written or ''), fold(reb))
        if key in seen:
            return
        seen.add(key)
        if not KANA_RE.fullmatch(reb) or len(written or '') > MAX_FORM:
            report['alt_skipped'].append({'word': wid, 'written': written, 'reading': reb} if written else {'word': wid, 'reading': reb})
        else:
            pairs.append({'written': written, 'reading': reb} if written else {'reading': reb})

    readings = [r for r in entry['rebs'] if not info.get(r, {}).get('search_only')]
    for keb in kebs:
        for reb in readings:
            i = info.get(reb, {})
            if not i.get('nokanji') and (not i.get('restr') or keb in i['restr']):
                offer(keb, reb)
    for reb in readings:
        if info.get(reb, {}).get('nokanji') or not kebs:
            offer(None, reb)
    if len(pairs) > MAX_ALT:
        report['truncated'].append({'word': wid, 'field': 'alt', 'note': note_id})
    return pairs[:MAX_ALT]


def _jmdict_word(wid, members, jm, report):
    (first, rank0) = members[0]
    note = first['note']
    word, reading, _ = _own_forms(note)
    entry = jm['entries'][first['entry']]
    glosses, codes, marks, meanings = [], [], [], []
    for r, _rank in members:
        w, rd, meaning = _own_forms(r['note'])
        sense = jm['entries'][r['entry']]['senses'][r['sense']]
        glosses += sense['glosses']
        codes += sense['pos']
        pri = jm['entries'][r['entry']]['pri']
        marks += [m for form in [w, *rd.split('・')] for m in pri.get(form, [])]
        meanings.append(meaning)
    glosses = list(dict.fromkeys(glosses))
    if any(len(g) > MAX_GLOSS for g in glosses):
        raise ValueError(f'entry {first["entry"]}: a gloss is over {MAX_GLOSS} characters')
    if len(glosses) > MAX_GLOSSES:
        glosses = glosses[:MAX_GLOSSES]
        report['truncated'].append({'word': wid, 'field': 'glosses', 'note': note['id']})
    out = {'id': wid, 'reading': reading}
    if KANJI_RE.search(word):
        out['written'] = word
        segments = _word_furigana(note, word, reading, report)
        if segments:
            out['furigana'] = segments
    alt = _alt(entry, word, reading, wid, note['id'], report)
    if alt:
        out['alt'] = alt
    out['glosses'] = glosses
    out['tags'] = [{'t': f'pos:{c}', 'src': 'jmdict'} for c in dict.fromkeys(codes)]
    out['tags'] += [{'t': f'freq:{m}', 'src': 'jmdict'} for m in dict.fromkeys(marks)]
    text = '; '.join(dict.fromkeys(meanings))
    if len(text) > MAX_NOTE:
        text = text[:MAX_NOTE]
        report['truncated'].append({'word': wid, 'field': 'meta.note', 'note': note['id']})
    out['meta'] = {'origin': f'anki:{note["id"]}', 'rank': rank0, 'note': text}
    return out


def _own_word(wid, member, report):
    r, rank = member
    note = r['note']
    word, reading, meaning = _own_forms(note)
    if len(meaning) > MAX_GLOSS:
        raise ValueError(f'note {note["id"]}: the meaning is over {MAX_GLOSS} characters')
    out = {'id': wid, 'reading': reading}
    if KANJI_RE.search(word):
        out['written'] = word
        segments = _word_furigana(note, word, reading, report)
        if segments:
            out['furigana'] = segments
    out['glosses'] = [meaning]
    out['tags'] = [{'t': 'x-kaishi:unmatched', 'src': 'kaishi'}]
    out['meta'] = {'origin': f'anki:{note["id"]}', 'rank': rank}
    return out


def check_limits(lexicon, limits=LIMITS):
    """Fail, naming the note, when a value is over a lexicon limit; the output then always passes parseLexicon."""
    def over(what, n, key):
        if n > limits[key]:
            raise ValueError(f'{what} is {n}, over the limit of {limits[key]}')
    for key in ('words', 'sentences', 'media', 'links'):
        over(f'the lexicon has {key}:', len(lexicon.get(key, [])), key)
    over('the lexicon has media_bytes:', sum(m['bytes'] for m in lexicon.get('media', [])), 'media_bytes')
    over('the source title length', len(lexicon['source']['title']), 'title')
    for w in lexicon['words']:
        who = w['meta']['origin']
        over(f'{who}: the reading length', len(w['reading']), 'form')
        over(f'{who}: the written form length', len(w.get('written', '')), 'form')
        over(f'{who}: the number of alt forms', len(w.get('alt', [])), 'alt')
        over(f'{who}: the number of tags', len(w['tags']), 'tags')
        over(f'{who}: the origin length', len(w['meta']['origin']), 'origin')
        if not w['glosses']:
            raise ValueError(f'{who}: the word has no gloss')
        over(f'{who}: the number of glosses', len(w['glosses']), 'glosses')
        for g in w['glosses']:
            over(f'{who}: a gloss length', len(g), 'gloss')
    for x in lexicon.get('sentences', []):
        who = x['meta']['origin']
        over(f'{who}: the sentence length', len(x['text']), 'text')
        over(f'{who}: the translation length', len(x.get('translation', '')), 'text')


def build_lexicon(results, deck, jm, revision):
    """The lexicon and the report for matched notes: (lexicon dict, report dict).

    Notes that reach the same JMdict entry become one word; notes with no clear entry become own-id words.
    Sentences, media and links follow the notes in deck order."""
    report = {
        'deck': {'version': deck['version']}, 'jmdict': {'date': jm['date']}, 'counts': {},
        'ignored': [], 'meaning': [], 'override': [], 'merged': [], 'own': [],
        'furigana_omitted': [], 'media_skipped': [], 'alt_skipped': [], 'truncated': [],
    }
    groups, order, rank = {}, [], 0
    for r in results:
        note = r['note']
        word, reading, meaning = _own_forms(note)
        if r['status'] == 'ignored':
            report['ignored'].append({'note': note['id'], 'word': word, 'reason': r['reason']})
            continue
        wid = f'jm{r["entry"]}' if r['entry'] is not None else f'kaishi-{note["id"]}'
        if wid not in groups:
            groups[wid] = []
            order.append(wid)
        groups[wid].append((r, rank))
        rank += 1
        line = {'note': note['id'], 'word': word, 'reading': reading, 'meaning': meaning}
        if r['status'] in ('meaning', 'override'):
            sense = jm['entries'][r['entry']]['senses'][r['sense']]
            line.update(entry=r['entry'], sense=r['sense'], glosses=sense['glosses'], score=r['score'])
            if r['status'] == 'meaning':
                line['candidates'] = r['candidates']
            report[r['status']].append(line)
        elif r['status'] == 'own':
            line.update(reason=r['reason'], candidates=r['candidates'])
            if r['in_core'] and r['reason'] == 'ambiguous':
                line['warning'] = 'ambiguous, a candidate is in core'
            report['own'].append(line)
    words = []
    for wid in order:
        members = groups[wid]
        if wid.startswith('jm'):
            words.append(_jmdict_word(wid, members, jm, report))
            if len(members) > 1:
                report['merged'].append({'entry': int(wid[2:]), 'word': wid, 'notes': [m[0]['note']['id'] for m in members]})
        else:
            words.append(_own_word(wid, members[0], report))
    if not words:
        raise ValueError('no note could be imported: every note was ignored')
    word_of = {m[0]['note']['id']: wid for wid in order for m in groups[wid]}
    sentences, media, links, seen = [], {}, [], set()

    def link(kind, a, b):
        if (kind, a, b) not in seen:
            seen.add((kind, a, b))
            links.append({'type': kind, 'from': a, 'to': b})

    def attach(note, field, kind, source):
        for name in media_refs(note['fields'].get(field, '')):
            entity, why = media_entity(name, deck['media'], deck.get('bundle')) if source else (None, 'no sentence')
            if entity is None:
                report['media_skipped'].append({'note': note['id'], 'field': field, 'name': name, 'reason': why})
                continue
            media.setdefault(entity['id'], entity)
            link(kind, source, entity['id'])

    for r in results:
        if r['status'] == 'ignored':
            continue
        note, wid = r['note'], word_of[r['note']['id']]
        fields = note['fields']
        text, translation = clean_text(fields.get('Sentence', '')), clean_text(fields.get('Sentence Meaning', ''))
        sid = f'kaishi-s{note["id"]}' if text else None
        if text:
            if len(text) > MAX_TEXT or len(translation) > MAX_TEXT:
                raise ValueError(f'note {note["id"]}: the sentence or its translation is over {MAX_TEXT} characters')
            sentence = {'id': sid, 'text': text}
            if translation:
                sentence['translation'] = translation
            if clean_text(fields.get('Sentence Furigana', '')):
                segments = parse_furigana(fields['Sentence Furigana'], text)
                if segments:
                    sentence['furigana'] = segments
                else:
                    report['furigana_omitted'].append({'note': note['id'], 'field': 'Sentence Furigana', 'reason': 'does not rebuild the sentence'})
            sentence['meta'] = {'origin': f'anki:{note["id"]}'}
            sentences.append(sentence)
            link('word-sentence', wid, sid)
        attach(note, 'Sentence Audio', 'sentence-audio', sid)
        attach(note, 'Word Audio', 'word-audio', wid)
        attach(note, 'Picture', 'word-image', wid)
    lexicon = {
        'format': 'kotoburst-lexicon',
        'version': 1,
        'source': {
            'id': 'kaishi',
            'title': f'Kaishi 1.5k ({deck["version"]})',
            'revision': revision,
            'credits': [dict(KAISHI_CREDIT), dict(JMDICT_CREDIT)],
        },
        'words': words,
    }
    for key, section in (('sentences', sentences), ('media', list(media.values())), ('links', links)):
        if section:
            lexicon[key] = section
    check_limits(lexicon)
    status = lambda name: sum(1 for r in results if r['status'] == name)
    report['counts'] = {
        'notes': len(results), 'ignored': len(report['ignored']), 'matched': status('matched'), 'meaning': status('meaning'),
        'override': status('override'), 'own': status('own'), 'merged': len(report['merged']), 'words': len(words),
        'sentences': len(sentences), 'media': len(media), 'media_skipped': len(report['media_skipped']), 'links': len(links),
    }
    return lexicon, report


def _inside(path, directory):
    path, directory = os.path.realpath(path), os.path.realpath(directory)
    return os.path.commonpath([path, directory]) == directory


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def _core_ids(path):
    with open(path, encoding='utf-8') as f:
        core = json.load(f)
    words = core.get('words') if isinstance(core, dict) else None
    if not isinstance(words, list) or not all(isinstance(w, dict) and isinstance(w.get('id'), str) for w in words):
        raise ValueError('the core lexicon has no words array of ids')
    return {w['id'] for w in words}


def _write_pair(files, bundle=None):
    """Write [(path, dict)] atomically as a pair: every temp file is complete before any is moved into place.
    `bundle` is an optional finished (temp path, final path) that is moved with them, all or none."""
    temps = []
    try:
        for path, data in files:
            fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(path)), prefix='.build-deck-', suffix='.tmp')
            temps.append((tmp, path))
            with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
                f.write('\n')
        if bundle:
            temps.append(bundle)
        for tmp, path in temps:
            os.replace(tmp, path)
        temps = []
    finally:
        for tmp, _ in temps:
            if os.path.exists(tmp):
                os.remove(tmp)


def main(argv):
    ap = argparse.ArgumentParser(description='Build the kaishi lexicon and a report from an Anki deck and a JMdict dump.')
    ap.add_argument('--apkg', required=True)
    ap.add_argument('--jmdict', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--report', required=True)
    ap.add_argument('--overrides')
    ap.add_argument('--core', help='core.json: its word ids feed the "a candidate is in core" warning')
    ap.add_argument('--revision', type=int, default=1)
    ap.add_argument('--media-out', help='write the deck\'s media, each file checked against the media map, as a store-only zip; '
                    'the lexicon then declares only files the zip holds, so raise --revision when you switch this on or off')
    args = ap.parse_args(argv)
    bundle, bundle_done = None, False
    try:
        if zstd is None:
            raise ValueError('Python 3.14 or newer is needed (compression.zstd)')
        if args.revision < 1:
            raise ValueError('--revision must be 1 or more')
        for name in ('out', 'report', 'overrides', 'media_out'):
            path = getattr(args, name)
            if path and any(_inside(path, os.path.dirname(os.path.abspath(i))) for i in (args.apkg, args.jmdict)):
                raise ValueError(f'--{name.replace("_", "-")} is inside the directory of an input; keep it elsewhere')
        outputs = [('out', args.out), ('report', args.report)] + ([('media-out', args.media_out)] if args.media_out else [])
        for i, (a, pa) in enumerate(outputs):
            for b, pb in outputs[i + 1:]:
                if os.path.realpath(pa) == os.path.realpath(pb):
                    raise ValueError(f'--{a} and --{b} are the same file')
        deck = read_deck(args.apkg)
        jm = read_jmdict(args.jmdict)
        overrides = load_overrides(args.overrides, deck['notes'], jm) if args.overrides else {}
        core_ids = _core_ids(args.core) if args.core else set()
        matched = match_notes(deck['notes'], jm, overrides, core_ids)
        if args.media_out:
            bundle = deck['bundle'] = MediaBundle(args.apkg, args.media_out)
        lexicon, report = build_lexicon(matched, deck, jm, args.revision)
        report['inputs'] = {'apkg_sha256': _sha256(args.apkg), 'apkg_bytes': os.path.getsize(args.apkg)}
        _write_pair([(args.out, lexicon), (args.report, report)], (bundle.close(), args.media_out) if bundle else None)
        bundle_done = True
    except (ValueError, OSError, json.JSONDecodeError, ET.ParseError, sqlite3.Error, zipfile.BadZipFile) as e:
        print(f'build_deck: {e}', file=sys.stderr)
        return 1
    finally:
        if bundle is not None and not bundle_done:
            bundle.abort()
    c = report['counts']
    print(f'build_deck: {c["notes"]} notes: {c["matched"]} matched, {c["meaning"]} by meaning, {c["override"]} by override, '
          f'{c["own"]} own words, {c["ignored"]} ignored; {c["merged"]} merged words; {c["words"]} words, {c["sentences"]} sentences, '
          f'{c["media"]} media ({c["media_skipped"]} skipped), {c["links"]} links')
    if bundle:
        print(f'build_deck: media bundle: {bundle.files} files, {bundle.bytes} bytes')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
