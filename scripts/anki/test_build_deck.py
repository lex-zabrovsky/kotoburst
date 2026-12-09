import contextlib
import gzip
import hashlib
import importlib.util
import io
import json
import os
import shutil
import sqlite3
import tempfile
import time
import sys
import unittest
import unittest.mock
import zipfile
from compression import zstd

HERE = os.path.dirname(os.path.abspath(__file__))
JMDICT = os.path.join(HERE, 'fixtures', 'jmdict-fragment.xml')
SAMPLE = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'anki', 'kaishi-sample.json')
SAMPLE_MEDIA = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'anki', 'kaishi-media-sample.zip')


def load():
    spec = importlib.util.spec_from_file_location('build_deck', os.path.join(HERE, 'build_deck.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bd = load()

FIELDS = [
    'Word', 'Word Reading', 'Word Meaning', 'Word Furigana', 'Word Audio', 'Sentence', 'Sentence Meaning',
    'Sentence Furigana', 'Sentence Audio', 'Notes', 'Pitch Accent', 'Pitch Accent Notes', 'Frequency', 'Picture',
]
WELCOME = {'id': 1, 'due': 0, 'fields': {'Word': 'Welcome to Kaishi 1.5k! (version 2.4.3)<br>', 'Sentence': 'Hello'}}


def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def field(num, payload):
    """One protobuf field: a varint for ints, length-delimited for bytes."""
    if isinstance(payload, int):
        return varint(num << 3) + varint(payload)
    return varint(num << 3 | 2) + varint(len(payload)) + payload


def media_map(entries):
    """The zstd-compressed protobuf media map: entries are (name, size, sha1 hex)."""
    body = b''.join(field(1, field(1, n.encode()) + field(2, s) + field(3, bytes.fromhex(h))) for n, s, h in entries)
    return zstd.compress(body)


def collection(notes, *, drop_word=False, other_note=True, wal=False, hostile=None, rename=None):
    db = sqlite3.connect(':memory:')
    db.executescript(
        'create table notetypes (id integer primary key, name text);'
        'create table fields (ntid integer, ord integer, name text);'
        'create table notes (id integer primary key, mid integer, flds text);'
        'create table cards (id integer primary key, nid integer, due integer);'
    )
    names = [(rename or {}).get(n, n) for n in FIELDS if not (drop_word and n == 'Word')]
    db.execute("insert into notetypes values (10, 'Kaishi 1.5k'), (11, 'Basic')")
    db.executemany('insert into fields values (10, ?, ?)', list(enumerate(names)))
    db.executemany('insert into fields values (11, ?, ?)', [(0, 'Front'), (1, 'Back')])
    for n in notes:
        flds = '\x1f'.join(n['fields'].get(f, '') for f in names)
        db.execute('insert into notes values (?, 10, ?)', (n['id'], flds))
        db.execute('insert into cards (nid, due) values (?, ?)', (n['id'], n['due']))
    if other_note:
        db.execute("insert into notes values (999, 11, 'front\x1fback')")
        db.execute('insert into cards (nid, due) values (999, -5)')
    if hostile == 'view':  # `notes` as a view instead of a table
        db.executescript("alter table notes rename to notes_real; create view notes as select id, mid, flds from notes_real;")
    elif hostile == 'virtual':
        db.executescript("drop table cards; create virtual table cards using fts5(nid, due);")
    db.commit()
    data = db.serialize()
    db.close()
    if wal:  # Anki saves its collection with the WAL flag set in the file header
        data = bytearray(data)
        data[18] = data[19] = 2
        data = bytes(data)
    return data


MAGIC = {
    'audio/mpeg': b'ID3', 'audio/ogg': b'OggS', 'audio/mp4': b'\0\0\0\x18ftypmp42', 'image/webp': b'RIFF\0\0\0\0WEBP',
    'image/png': b'\x89PNG\r\n\x1a\n', 'image/jpeg': b'\xff\xd8\xff\xe0',
}


def fake_file(mime, size, tag=b''):
    """Invented bytes of one type: its valid magic number, then `tag`, padded to `size`."""
    head = MAGIC[mime] + tag
    return (head + b'~' * size)[:size]


def make_apkg(path, notes, media=(), *, version_byte=3, collection_bytes=None, media_bytes=None, extra_members=0,
              members=None, **kw):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        z.writestr('meta', bytes([0x08, version_byte]))
        z.writestr('collection.anki21b', collection_bytes if collection_bytes is not None else zstd.compress(collection(notes, **kw)))
        z.writestr('collection.anki2', b'stub')
        z.writestr('media', media_bytes if media_bytes is not None else media_map(media))
        for i in range(len(media) + extra_members):
            z.writestr(str(i), zstd.compress(members[i]) if members is not None and i in members else b'x')


def damaged_collection(notes, sql, **kw):
    """A collection (as `collection()` builds it) after `sql` has been run on it, to plant a value of the wrong type."""
    db = sqlite3.connect(':memory:')
    db.deserialize(collection(notes, **kw))
    db.executescript(sql)
    db.commit()
    data = db.serialize()
    db.close()
    return data


def patch_member(path, name, *, flags=None, method=None):
    """Rewrite the central-directory entry of one zip member: set flag bits, or claim another compression
    method than the one the bytes are in (the bytes stay as they are)."""
    with open(path, 'rb') as f:
        raw = bytearray(f.read())
    with zipfile.ZipFile(path) as z:
        at = z.start_dir
    while raw[at:at + 4] == b'PK\x01\x02':
        n, m, k = (int.from_bytes(raw[at + o:at + o + 2], 'little') for o in (28, 30, 32))
        if bytes(raw[at + 46:at + 46 + n]) == name.encode():
            if flags is not None:
                raw[at + 8:at + 10] = flags.to_bytes(2, 'little')
            if method is not None:
                raw[at + 10:at + 12] = method.to_bytes(2, 'little')
            with open(path, 'wb') as f:
                f.write(raw)
            return
        at += 46 + n + m + k
    raise AssertionError(f'no member {name}')


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.apkg = os.path.join(self.dir, 'deck.apkg')


class ReadDeck(Base):
    def test_notes_come_back_in_due_order_with_their_field_names(self):
        make_apkg(self.apkg, [
            {'id': 3, 'due': 20, 'fields': {'Word': '私', 'Word Reading': 'わたし'}},
            {'id': 1, 'due': 10, 'fields': {'Word': 'あなた'}},
            {'id': 2, 'due': 30, 'fields': {'Word': '食べる'}},
        ])
        deck = bd.read_deck(self.apkg)
        self.assertEqual([n['id'] for n in deck['notes']], [1, 3, 2])
        self.assertEqual(deck['notes'][1]['fields']['Word'], '私')
        self.assertEqual(deck['notes'][1]['fields']['Word Reading'], 'わたし')
        self.assertEqual(sorted(deck['notes'][0]['fields']), sorted(FIELDS))

    def test_a_collection_saved_in_wal_mode_reads_the_same(self):
        make_apkg(self.apkg, [WELCOME], wal=True)
        self.assertEqual([n['id'] for n in bd.read_deck(self.apkg)['notes']], [1])

    def test_notes_of_other_note_types_are_ignored(self):
        make_apkg(self.apkg, [WELCOME])
        self.assertEqual([n['id'] for n in bd.read_deck(self.apkg)['notes']], [1])

    def test_the_media_map_gives_name_size_and_sha1(self):
        sha = 'b6bfadc70ff4fca5d787d6846d276902f435c9ec'
        make_apkg(self.apkg, [WELCOME], [('私_ワタシ.mp3', 13284, sha), ('x.webp', 5, 'aa' * 20)])
        media = bd.read_deck(self.apkg)['media']
        self.assertEqual(media['私_ワタシ.mp3'], {'size': 13284, 'sha1': sha, 'index': 0})
        self.assertEqual(media['x.webp']['index'], 1)
        self.assertEqual(set(media), {'私_ワタシ.mp3', 'x.webp'})

    def test_an_overlong_version_string_is_not_taken_as_the_version(self):
        make_apkg(self.apkg, [{'id': 1, 'due': 0, 'fields': {'Word': 'Welcome (version ' + '1.' * 100 + '2)'}}])
        self.assertEqual(bd.read_deck(self.apkg)['version'], 'unknown')

    def test_the_version_comes_from_the_welcome_note_else_unknown(self):
        make_apkg(self.apkg, [WELCOME])
        self.assertEqual(bd.read_deck(self.apkg)['version'], '2.4.3')
        make_apkg(self.apkg, [{'id': 2, 'due': 1, 'fields': {'Word': '私'}}])
        self.assertEqual(bd.read_deck(self.apkg)['version'], 'unknown')

    def refused(self, **kw):
        limits = kw.pop('limits', {})
        make_apkg(self.apkg, kw.pop('notes', [WELCOME]), **kw)
        with self.assertRaises(ValueError):
            bd.read_deck(self.apkg, **limits)

    def test_a_deck_in_another_package_version_is_refused(self):
        self.refused(version_byte=2)

    def test_a_notes_table_that_is_a_view_or_a_virtual_table_is_refused(self):
        self.refused(hostile='view')
        self.refused(hostile='virtual')

    def test_a_query_that_runs_past_the_step_budget_is_refused(self):
        make_apkg(self.apkg, [WELCOME])
        with self.assertRaises(ValueError):
            bd.read_deck(self.apkg, max_steps=1)

    def test_a_note_type_missing_any_field_the_script_reads_is_refused_naming_it(self):
        make_apkg(self.apkg, [WELCOME], rename={'Word Reading': 'Reading'})
        with self.assertRaisesRegex(ValueError, 'Word Reading'):
            bd.read_deck(self.apkg)

    def test_a_note_type_without_a_word_field_is_refused(self):
        self.refused(drop_word=True)

    def test_a_collection_over_the_cap_is_refused_by_declared_size_and_by_decompressed_size(self):
        self.refused(limits={'max_collection': 100})
        big = zstd.compress(b'\0' * 5_000_000)  # a few bytes in the zip, a bomb once decompressed
        self.refused(collection_bytes=big, limits={'max_collection': 1_000_000})

    def test_too_many_members_are_refused(self):
        self.refused(extra_members=5, limits={'max_members': 4})

    def test_a_media_map_over_the_cap_is_refused(self):
        self.refused(media=[('a.mp3', 1, 'aa' * 20)] * 50, limits={'max_media_map': 100})

    def test_a_truncated_zstd_stream_is_refused(self):
        whole = zstd.compress(collection([WELCOME]))
        self.refused(collection_bytes=whole[: len(whole) // 2])

    def test_a_collection_that_is_not_sqlite_is_refused(self):
        self.refused(collection_bytes=zstd.compress(b'this is not a database' * 100))

    def test_a_file_that_is_not_a_zip_is_refused(self):
        with open(self.apkg, 'wb') as f:
            f.write(b'not a zip')
        with self.assertRaises(ValueError):
            bd.read_deck(self.apkg)

    def test_a_repeated_media_name_is_refused(self):
        self.refused(media=[('a.mp3', 1, 'aa' * 20), ('a.mp3', 2, 'bb' * 20)])

    def test_a_hostile_media_name_is_data_and_never_a_path(self):
        make_apkg(self.apkg, [WELCOME], [('../evil.mp3', 3, 'aa' * 20)])
        before = sorted(os.listdir(os.path.dirname(self.dir)))
        self.assertIn('../evil.mp3', bd.read_deck(self.apkg)['media'])
        self.assertEqual(sorted(os.listdir(os.path.dirname(self.dir))), before)
        self.assertEqual(sorted(os.listdir(self.dir)), ['deck.apkg'])


def note(nid, word, reading, meaning, **more):
    return {'id': nid, 'fields': {'Word': word, 'Word Reading': reading, 'Word Meaning': meaning, **more}}


def mini_jm(*entries):
    """A tiny JMdict structure: entries are (ent_seq, [(spelling or None, reading)], [[gloss, ...] per sense])."""
    jm = {'entries': {}, 'forms': {}, 'date': '2026-12-06'}
    for seq, forms, senses in entries:
        jm['entries'][seq] = {
            'kebs': list(dict.fromkeys(k for k, _ in forms if k)), 'rebs': list(dict.fromkeys(r for _, r in forms)), 'pri': {},
            'senses': [{'pos': ['v1'], 'glosses': g} for g in senses],
        }
        for k, r in forms:
            for spelling in {k or r, r}:
                jm['forms'].setdefault((spelling, r), []).append(seq)
    return jm


class MediaMembers(Base):
    def deck(self, data, *, size=None, sha1=None, name='a.mp3'):
        """A one-file deck; returns the zip, the media map entry and the name."""
        info_size = len(data) if size is None else size
        sha = hashlib.sha1(data).hexdigest() if sha1 is None else sha1
        make_apkg(self.apkg, [WELCOME], [(name, info_size, sha)], members={0: data})
        z = zipfile.ZipFile(self.apkg)
        self.addCleanup(z.close)
        return z, bd.read_deck(self.apkg)['media'][name], name

    def refused(self, word, *args, **kw):
        z, info, name = self.deck(*args, **kw)
        with self.assertRaises(ValueError) as cm:
            bd.read_media_file(z, name, info)
        self.assertIn(word, str(cm.exception))

    def test_the_media_map_entries_carry_their_position(self):
        make_apkg(self.apkg, [WELCOME], [('a.mp3', 1, 'aa' * 20), ('b.mp3', 1, 'bb' * 20)])
        media = bd.read_deck(self.apkg)['media']
        self.assertEqual([media['a.mp3']['index'], media['b.mp3']['index']], [0, 1])

    def test_read_media_file_returns_the_decompressed_bytes(self):
        data = fake_file('audio/mpeg', 3000, b'one')
        z, info, name = self.deck(data)
        self.assertEqual(bd.read_media_file(z, name, info), data)

    def test_a_missing_member_is_refused(self):
        make_apkg(self.apkg, [WELCOME], [('a.mp3', 5, 'aa' * 20)])
        with zipfile.ZipFile(self.apkg) as z:
            info = {'size': 5, 'sha1': 'aa' * 20, 'index': 7}
            with self.assertRaises(ValueError) as cm:
                bd.read_media_file(z, 'a.mp3', info)
        self.assertIn('no "7" member', str(cm.exception))

    def test_a_member_damaged_in_the_package_is_refused_not_raised(self):
        data = fake_file('audio/mpeg', 100)
        z, info, name = self.deck(data)
        z.close()
        raw = bytearray(open(self.apkg, 'rb').read())
        packed = zstd.compress(data)
        at = bytes(raw).find(packed)
        self.assertGreater(at, 0)
        raw[at + len(packed) // 2] ^= 0xFF  # the zip's own CRC-32 no longer matches
        open(self.apkg, 'wb').write(bytes(raw))
        with zipfile.ZipFile(self.apkg) as damaged:
            with self.assertRaises(ValueError) as cm:
                bd.read_media_file(damaged, name, info)
        self.assertIn('corrupt', str(cm.exception))

    def test_a_wrong_size_is_refused(self):
        self.refused('size', fake_file('audio/mpeg', 100), size=101)

    def test_a_wrong_sha1_is_refused(self):
        self.refused('SHA-1', fake_file('audio/mpeg', 100), sha1='cc' * 20)

    def test_a_truncated_zstd_member_is_refused(self):
        packed = zstd.compress(os.urandom(2000))
        make_apkg(self.apkg, [WELCOME], [('a.mp3', 2000, 'aa' * 20)])
        with zipfile.ZipFile(self.apkg) as old:
            kept = [(i, old.read(i)) for i in old.infolist() if i.filename != '0']
        with zipfile.ZipFile(self.apkg, 'w', zipfile.ZIP_STORED) as z:
            for i, data in kept:
                z.writestr(i, data)
            z.writestr('0', packed[:len(packed) // 2])
        with zipfile.ZipFile(self.apkg) as z:
            with self.assertRaises(ValueError) as cm:
                bd.read_media_file(z, 'a.mp3', {'size': 2000, 'sha1': 'aa' * 20, 'index': 0})
        self.assertIn('zstd', str(cm.exception))

    def test_a_member_decompressing_past_its_size_is_refused(self):
        data = b'\0' * 1_000_000
        z, info, name = self.deck(data, size=10)
        with self.assertRaises(ValueError) as cm:
            bd.read_media_file(z, name, info)
        self.assertIn('cap', str(cm.exception))

    def test_the_wrong_magic_number_is_refused(self):
        data = b'not an mp3 at all' * 4
        self.refused('type', data)

    def test_sniff_ok_follows_the_table(self):
        ok, bad = bd.sniff_ok, lambda m, b: not bd.sniff_ok(m, b)
        self.assertTrue(ok('audio/mpeg', b'ID3\x04\0'))
        self.assertTrue(ok('audio/mpeg', b'\xff\xfb\x90\x00'))
        self.assertTrue(bad('audio/mpeg', b'\xff\x1b\x90\x00'))
        self.assertTrue(bad('audio/mpeg', b'ID'))
        self.assertTrue(ok('audio/ogg', b'OggS\0'))
        self.assertTrue(bad('audio/ogg', b'Ogg'))
        self.assertTrue(ok('audio/mp4', b'\0\0\0\x18ftypmp42'))
        self.assertTrue(bad('audio/mp4', b'ftyp\0\0\0\x18'))
        self.assertTrue(ok('image/webp', b'RIFF\x01\x02\x03\x04WEBPVP8 '))
        self.assertTrue(bad('image/webp', b'RIFF\x01\x02\x03\x04WAVEfmt '))
        self.assertTrue(ok('image/png', b'\x89PNG\r\n\x1a\n\0'))
        self.assertTrue(bad('image/png', b'\x89PNG\r\n\x1a'))
        self.assertTrue(ok('image/jpeg', b'\xff\xd8\xff\xe0'))
        self.assertTrue(bad('image/jpeg', b'\xff\xd8\xfe'))
        self.assertTrue(bad('image/gif', b'GIF89a'))


class CleanText(unittest.TestCase):
    def test_tags_entities_and_whitespace_are_cleaned(self):
        self.assertEqual(bd.clean_text('<b>私</b>は&nbsp;<br>x'), '私は x')
        self.assertEqual(bd.clean_text('to&nbsp;open &amp; close'), 'to open & close')
        self.assertEqual(bd.clean_text('  a \n b\u00a0c '), 'a b c')
        self.assertEqual(bd.clean_text(''), '')

    def test_tag_stripping_keeps_its_results(self):
        for raw, want in (
            ('a<b', 'a<b'), ('a < b > c', 'a c'), ('<<b>>x', '>x'), ('1<2 and <i>3</i>', '13'), ('a<b<c', 'a<b<c'), ('<!-- x --> y', 'y'),
            ('<a href="x>y">z</a>', 'y">z'), ('x<br/>y<BR>z', 'x y z'), ('<', '<'), ('a<b<c>d', 'ad'), ('<>', ''),
        ):
            self.assertEqual(bd.clean_text(raw), want, raw)

    def test_a_field_of_many_open_angle_brackets_takes_linear_time(self):
        def seconds(n):
            start = time.perf_counter()
            self.assertEqual(bd.clean_text('<' * n), '<' * n)
            return time.perf_counter() - start
        seconds(1000)
        small, big = min(seconds(25_000) for _ in range(3)), seconds(200_000)
        self.assertLess(big, 5)
        self.assertLess(big, small * 8 * 4 + 0.05)  # 8x the size: linear is about 8x, quadratic about 64x


class MatchNotes(unittest.TestCase):
    def setUp(self):
        self.jm = bd.read_jmdict(JMDICT)

    def test_a_reading_that_is_not_kana_is_ignored_with_the_reason(self):
        r = self.one(note(1, '食べる', 'taberu', 'to eat'))
        self.assertEqual((r['status'], r['reason']), ('ignored', 'reading is not kana'))

    def one(self, n, overrides=None, core=()):
        return bd.match_notes([n], self.jm, overrides or {}, set(core))[0]

    def test_a_note_without_a_reading_or_a_meaning_is_ignored_with_the_reason(self):
        self.assertEqual((self.one(note(1, 'Welcome', '', ''))['status'], self.one(note(1, 'Welcome', '', ''))['reason']), ('ignored', 'no reading'))
        r = self.one(note(2, '食べる', 'たべる', ''))
        self.assertEqual((r['status'], r['reason']), ('ignored', 'no meaning'))

    def test_one_candidate_is_matched_and_the_best_sense_is_chosen(self):
        r = self.one(note(1, '食べる', 'たべる', 'to eat'))
        self.assertEqual((r['status'], r['entry'], r['sense'], r['candidates']), ('matched', 1358280, 0, [1358280]))
        self.assertEqual(self.one(note(2, '聞く', 'きく', 'to ask'))['sense'], 1)
        self.assertEqual(self.one(note(3, '聞く', 'きく', 'nothing in common'))['sense'], 0)

    def test_several_candidates_are_settled_by_the_meaning_when_it_clearly_wins(self):
        r = self.one(note(1, 'いる', 'いる', 'to need'))
        self.assertEqual((r['status'], r['entry'], r['candidates']), ('meaning', 9000003, [9000002, 9000003]))
        self.assertEqual(self.one(note(2, 'いる', 'いる', 'to be (of animate objects)'))['entry'], 9000002)

    def test_no_clear_winner_is_an_own_word_listing_every_candidate(self):
        r = self.one(note(1, 'いる', 'いる', 'something unrelated'))
        self.assertEqual((r['status'], r['reason'], r['entry'], r['candidates']), ('own', 'ambiguous', None, [9000002, 9000003]))

    def test_no_candidate_is_an_own_word(self):
        r = self.one(note(1, 'ほげ', 'ほげ', 'nothing'))
        self.assertEqual((r['status'], r['reason'], r['candidates']), ('own', 'no JMdict entry', []))

    def test_a_reading_with_a_middle_dot_is_tried_per_part_and_counts_one_entry(self):
        r = self.one(note(1, '何', 'なに・なん', 'what'))
        self.assertEqual((r['status'], r['entry']), ('matched', 1188430))

    def test_katakana_and_hiragana_spellings_meet(self):
        jm = mini_jm((7, [(None, 'パン')], [['bread']]))
        r = bd.match_notes([note(1, 'パン', 'ぱん', 'bread')], jm, {}, set())[0]
        self.assertEqual((r['status'], r['entry']), ('matched', 7))

    def test_bracketed_text_still_tells_two_entries_apart_at_half_weight(self):
        jm = mini_jm(
            (1, [('上げる', 'あげる')], [['to give (to an equal or inferior)']]),
            (2, [('挙げる', 'あげる')], [['to give (to a superior)']]),
        )
        r = bd.match_notes([note(1, 'あげる', 'あげる', 'to give (to an equal or inferior)')], jm, {}, set())[0]
        self.assertEqual((r['status'], r['entry']), ('meaning', 1))

    def test_a_short_gloss_the_note_covers_settles_a_long_meaning(self):
        jm = mini_jm((1, [('貴方', 'あなた')], [['you']]), (2, [('彼方', 'あなた')], [['beyond', 'across', 'the other side']]))
        r = bd.match_notes([note(1, 'あなた', 'あなた', "you (used toward someone you do not know)")], jm, {}, set())[0]
        self.assertEqual((r['status'], r['entry']), ('meaning', 1))

    def test_two_entries_that_the_meaning_covers_equally_stay_ambiguous(self):
        jm = mini_jm((1, [('上げる', 'あげる')], [['to give']]), (2, [('呉れる', 'あげる')], [['to give', 'to let (one) have']]))
        r = bd.match_notes([note(1, 'あげる', 'あげる', 'to give (to someone)')], jm, {}, set())[0]
        self.assertEqual((r['status'], r['reason']), ('own', 'ambiguous'))

    def test_in_core_says_whether_a_candidate_is_already_a_core_verb(self):
        self.assertTrue(self.one(note(1, 'いる', 'いる', 'to need'), core={'jm9000003'})['in_core'])
        self.assertFalse(self.one(note(2, '食べる', 'たべる', 'to eat'), core={'jm9000003'})['in_core'])

    def test_an_override_wins_over_everything(self):
        r = self.one(note(1, 'いる', 'いる', 'to need'), overrides={1: 9000002})
        self.assertEqual((r['status'], r['entry'], r['candidates']), ('override', 9000002, [9000002]))


SHA = lambda c: c * 40
FILES = {  # the sample deck's usable media, as invented bytes
    '食べる.mp3': fake_file('audio/mpeg', 100, b'word'),
    's1.mp3': fake_file('audio/mpeg', 200, b'sentence'),
    'eat.webp': fake_file('image/webp', 300, b'picture'),
}
MEDIA = {name: {'size': len(data), 'sha1': hashlib.sha1(data).hexdigest()} for name, data in FILES.items()}
MEDIA['big.png'] = {'size': 6_000_000, 'sha1': SHA('d')}  # declared only: refused by size before it is read
MEDIA['anim.gif'] = {'size': 10, 'sha1': SHA('e')}
ID = {name: 'kaishi-' + ('a' if name.endswith('.mp3') else 'p') + m['sha1'][:16] for name, m in MEDIA.items()}
FILE_OF = {name: ('audio/' if name.endswith('.mp3') else 'img/') + m['sha1'][:16] + '.' + name.rsplit('.', 1)[1] for name, m in MEDIA.items()}


def n(nid, word, reading, meaning, **more):
    return note(nid, word, reading, meaning, **more)


NOTES = [
    n(1, 'Welcome', '', ''),
    n(101, '食べる', 'たべる', 'to eat', **{
        'Word Furigana': '食[た]べる', 'Word Audio': '[sound:食べる.mp3]', 'Picture': '<img src="eat.webp">',
        'Sentence': '<b>食べる</b>のが好きです。', 'Sentence Furigana': '<b>食[た]べる</b>のが 好[す]きです。',
        'Sentence Meaning': 'I like eating.', 'Sentence Audio': '[sound:s1.mp3]'}),
    n(102, '聞く', 'きく', 'to hear', **{'Word Furigana': '聞[き]く', 'Sentence': 'よく聞く。', 'Sentence Meaning': 'I often hear it.'}),
    n(103, '聞く', 'きく', 'to ask', **{'Sentence': '先生に聞く。', 'Sentence Meaning': 'I ask the teacher.', 'Sentence Audio': '[sound:s1.mp3]'}),
    n(104, '開く', 'あく', 'to open'),
    n(105, '空く', 'あく', 'to become available'),
    n(106, 'いる', 'いる', 'to need'),
    n(107, 'いる', 'いる', 'something unrelated'),
    n(108, 'ほげ', 'ほげ', 'a made-up word', **{'Picture': '<img src="big.png"><img src="anim.gif"><img src="nowhere.png">'}),
    n(109, 'いる', 'いる', 'zzz'),
    n(110, 'あなた', 'あなた', 'you', **{'Sentence': 'あなたは先生です。', 'Sentence Furigana': 'あなたは 先[せん] 生[せい]です。X'}),
]


def build(notes=NOTES, overrides=None, core=('jm9000002',)):
    deck = {'notes': notes, 'media': MEDIA, 'version': '9.9.9'}
    jm = bd.read_jmdict(JMDICT)
    return bd.build_lexicon(bd.match_notes(notes, jm, overrides or {109: 9000002}, set(core)), deck, jm, 3)


class BuildLexicon(unittest.TestCase):
    def setUp(self):
        self.lex, self.report = build()
        self.words = {w['id']: w for w in self.lex['words']}

    def test_the_source_and_its_credits(self):
        src = self.lex['source']
        self.assertEqual((src['id'], src['title'], src['revision']), ('kaishi', 'Kaishi 1.5k (9.9.9)', 3))
        self.assertEqual([c['id'] for c in src['credits']], ['kaishi', 'jmdict'])
        self.assertEqual(src['credits'][0]['licence'], 'not stated')
        self.assertEqual(list(self.lex), ['format', 'version', 'source', 'words', 'sentences', 'media', 'links'])

    def test_a_matched_word_has_the_notes_forms_and_jmdicts_facts(self):
        w = self.words['jm1358280']
        self.assertEqual((w['reading'], w['written'], w['furigana']), ('たべる', '食べる', [['食', 'た'], ['べる']]))
        self.assertEqual(w['glosses'], ['to eat', 'to live on (e.g. a salary)'])
        self.assertEqual(w['tags'], [{'t': 'pos:v1', 'src': 'jmdict'}] + [{'t': f'freq:{m}', 'src': 'jmdict'} for m in ('ichi1', 'news2', 'nf25')])
        self.assertEqual(w['meta'], {'origin': 'anki:101', 'rank': 0, 'note': 'to eat'})
        self.assertNotIn('alt', w)

    def test_a_kana_only_word_has_no_written_form_and_furigana_that_does_not_fit_is_omitted_and_listed(self):
        w = self.words['jm9000001']
        self.assertNotIn('written', w)
        self.assertNotIn('furigana', w)
        self.assertIn((110, 'Sentence Furigana'), {(o['note'], o['field']) for o in self.report['furigana_omitted']})
        self.assertNotIn('furigana', {x['id']: x for x in self.lex['sentences']}['kaishi-s110'])

    def test_notes_on_one_entry_become_one_word_with_every_sentence_linked(self):
        ids = [w['id'] for w in self.lex['words']]
        self.assertEqual(len(ids), len(set(ids)))
        w = self.words['jm1591110']
        self.assertEqual(w['glosses'], ['to hear', 'to listen (to)', 'to ask', 'to enquire'])
        self.assertEqual(w['meta'], {'origin': 'anki:102', 'rank': 1, 'note': 'to hear; to ask'})
        links = [(l['type'], l['from'], l['to']) for l in self.lex['links']]
        self.assertIn(('word-sentence', 'jm1591110', 'kaishi-s102'), links)
        self.assertIn(('word-sentence', 'jm1591110', 'kaishi-s103'), links)
        merged = {m['entry']: m['notes'] for m in self.report['merged']}
        self.assertEqual(merged[1591110], [102, 103])
        self.assertEqual(merged[1586270], [104, 105])

    def test_the_entrys_other_spellings_go_to_alt(self):
        w = self.words['jm1586270']
        self.assertEqual((w['written'], w['reading']), ('開く', 'あく'))
        self.assertEqual(w['alt'], [{'written': '空く', 'reading': 'あく'}])
        self.assertEqual(self.words['jm1591110']['alt'], [{'written': '聴く', 'reading': 'きく'}])

    def test_meaning_and_override_decide_the_entry_and_are_reported(self):
        self.assertEqual(self.words['jm9000003']['glosses'], ['to need', 'to be required'])
        self.assertEqual([m['note'] for m in self.report['meaning']], [106])
        self.assertEqual([o['note'] for o in self.report['override']], [109])
        self.assertEqual(self.words['jm9000002']['meta']['origin'], 'anki:109')

    def test_an_own_word_carries_the_deck_meaning_a_marker_and_a_core_warning(self):
        w = self.words['kaishi-107']
        self.assertEqual((w['reading'], w['glosses']), ('いる', ['something unrelated']))
        self.assertEqual(w['tags'], [{'t': 'x-kaishi:unmatched', 'src': 'kaishi'}])
        own = {o['note']: o for o in self.report['own']}
        self.assertEqual(own[107]['reason'], 'ambiguous')
        self.assertEqual(own[107]['candidates'], [9000002, 9000003])
        self.assertIn('core', own[107]['warning'])
        self.assertEqual(own[108]['reason'], 'no JMdict entry')
        self.assertNotIn('warning', own[108])

    def test_sentences_hang_off_their_word_with_their_translation_and_furigana(self):
        s = {x['id']: x for x in self.lex['sentences']}['kaishi-s101']
        self.assertEqual((s['text'], s['translation']), ('食べるのが好きです。', 'I like eating.'))
        self.assertEqual(s['furigana'], [['食', 'た'], ['べるのが'], ['好', 'す'], ['きです。']])
        self.assertEqual(s['meta'], {'origin': 'anki:101'})
        self.assertIn({'type': 'word-sentence', 'from': 'jm1358280', 'to': 'kaishi-s101'}, self.lex['links'])

    def test_shared_audio_is_one_entity_with_two_links_and_skipped_media_have_no_link(self):
        media = {m['id']: m for m in self.lex['media']}
        self.assertEqual(sorted(media), sorted(ID[n] for n in FILES))
        audio_links = [l for l in self.lex['links'] if l['type'] == 'sentence-audio']
        self.assertEqual([(l['from'], l['to']) for l in audio_links], [('kaishi-s101', ID['s1.mp3']), ('kaishi-s103', ID['s1.mp3'])])
        self.assertIn({'type': 'word-audio', 'from': 'jm1358280', 'to': ID['食べる.mp3']}, self.lex['links'])
        self.assertIn({'type': 'word-image', 'from': 'jm1358280', 'to': ID['eat.webp']}, self.lex['links'])
        skipped = {(m['note'], m['name']): m['reason'] for m in self.report['media_skipped']}
        self.assertEqual(sorted(skipped), [(108, 'anim.gif'), (108, 'big.png'), (108, 'nowhere.png')])
        self.assertTrue(all(l['to'] in media or l['to'].startswith('jm') or l['to'].startswith('kaishi-s') for l in self.lex['links']))

    def test_a_deck_with_nothing_to_import_fails_instead_of_writing_an_empty_lexicon(self):
        with self.assertRaisesRegex(ValueError, 'no note'):
            build([NOTES[0]])

    def test_the_ignored_note_is_listed_and_counts_add_up(self):
        self.assertEqual(self.report['ignored'], [{'note': 1, 'word': 'Welcome', 'reason': 'no reading'}])
        c = self.report['counts']
        self.assertEqual(c['notes'], len(NOTES))
        self.assertEqual(c['ignored'] + c['matched'] + c['meaning'] + c['override'] + c['own'], c['notes'])
        self.assertEqual((c['words'], c['sentences'], c['media'], c['links']), (len(self.lex['words']), len(self.lex['sentences']), len(self.lex['media']), len(self.lex['links'])))

    def test_the_same_input_gives_the_same_output_and_every_id_is_unique(self):
        self.assertEqual(build(), (self.lex, self.report))
        ids = [e['id'] for sec in ('words', 'sentences', 'media') for e in self.lex[sec]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_alt_follows_jmdicts_restrictions_search_only_forms_and_kana_only_readings(self):
        notes = [n(20, '私', 'わたし', 'I'), n(21, 'ありがとう', 'ありがとう', 'thanks')]
        lex, report = build(notes)
        words = {w['id']: w for w in lex['words']}
        # わし belongs to 儂 only, ワタシ is the word's own reading in katakana, ﾜﾀｼ is search-only
        self.assertEqual(words['jm9000004']['alt'], [{'written': '儂', 'reading': 'わたし'}, {'written': '儂', 'reading': 'わし'}])
        self.assertEqual(words['jm9000005']['alt'], [{'written': '有難う', 'reading': 'ありがとう'}, {'reading': 'ありがと'}])
        self.assertEqual(report['alt_skipped'], [])

    def test_alt_cut_at_16_is_listed(self):
        jm = mini_jm((5, [(f'漢{i}', 'かん') for i in range(18)], [['x']]))
        notes = [n(7, '漢0', 'かん', 'x')]
        lex, report = bd.build_lexicon(bd.match_notes(notes, jm, {}, set()), {'notes': notes, 'media': {}, 'version': 'x'}, jm, 1)
        self.assertEqual(len(lex['words'][0]['alt']), 16)
        self.assertEqual(report['truncated'], [{'word': 'jm5', 'field': 'alt', 'note': 7}])

    def test_a_spelling_the_lexicon_cannot_hold_stays_out_of_alt_and_is_listed(self):
        jm = mini_jm((5, [('死ぬ', 'しぬ'), ('死ぬ', 'ﾀﾋぬ'), ('死ぬ', 'すご〜い'), ('死ぬ', 'しぬる')], [['to die']]))
        notes = [n(1, '死ぬ', 'しぬ', 'to die')]
        lex, report = bd.build_lexicon(bd.match_notes(notes, jm, {}, set()), {'notes': notes, 'media': {}, 'version': 'x'}, jm, 1)
        self.assertEqual(lex['words'][0]['alt'], [{'written': '死ぬ', 'reading': 'しぬる'}])
        self.assertEqual(report['alt_skipped'], [{'word': 'jm5', 'written': '死ぬ', 'reading': 'ﾀﾋぬ'}, {'word': 'jm5', 'written': '死ぬ', 'reading': 'すご〜い'}])

    def test_meanings_joined_past_500_characters_are_cut_and_listed(self):
        lex, report = build([n(i, '聞く', 'きく', 'to hear ' + c * 200) for i, c in ((1, 'x'), (2, 'y'), (3, 'z'))])
        self.assertEqual(len(lex['words']), 1)
        self.assertEqual(len(lex['words'][0]['meta']['note']), 500)
        self.assertEqual(report['truncated'], [{'word': 'jm1591110', 'field': 'meta.note', 'note': 1}])

    def test_a_value_over_a_lexicon_limit_fails_the_run_naming_the_note(self):
        for bad in (
            n(7, '漢' * 70, 'かん', 'a long written form'),                      # written over 64
            n(7, '漢', 'あ' * 40 + '・' + 'い' * 40, 'a long reading'),          # reading over 64 as a whole
            n(7, 'ほげ', 'ほげ', 'x' * 100, Sentence='文' * 1001),                # sentence over 1000
        ):
            with self.assertRaisesRegex(ValueError, 'anki:7|note 7'):
                build([bad])

    def test_a_sense_with_no_gloss_fails_naming_the_note(self):
        jm = mini_jm((1, [('犬', 'いぬ')], [[]]))
        notes = [n(7, '犬', 'いぬ', 'dog')]
        with self.assertRaisesRegex(ValueError, 'anki:7'):
            bd.build_lexicon(bd.match_notes(notes, jm, {}, set()), {'notes': notes, 'media': {}, 'version': 'x'}, jm, 1)

    def test_the_table_and_size_limits_are_checked(self):
        lex, _ = build()
        bd.check_limits(lex)
        for key in ('words', 'sentences', 'media', 'links', 'media_bytes'):
            with self.assertRaisesRegex(ValueError, key):
                bd.check_limits(lex, {**bd.LIMITS, key: 1})

    def test_an_own_word_whose_meaning_is_over_200_characters_fails_naming_the_note(self):
        with self.assertRaisesRegex(ValueError, 'note 7'):
            build([n(7, 'ほげ', 'ほげ', 'x' * 201)])


def synthetic_apkg(path, bad=None):
    """The sample deck: a welcome note with a version, then NOTES, due in list order. `bad` names a file
    whose SHA-1 in the media map is wrong."""
    welcome = {'id': 1, 'due': 0, 'fields': {'Word': 'Welcome to Kaishi 1.5k! (version 9.9.9)<br>', 'Sentence': 'Hello'}}
    notes = [welcome] + [{'id': x['id'], 'due': i + 1, 'fields': x['fields']} for i, x in enumerate(NOTES[1:])]
    entries = [(name, m['size'], SHA('f') if name == bad else m['sha1']) for name, m in MEDIA.items()]
    make_apkg(path, notes, entries, members={i: FILES[name] for i, name in enumerate(MEDIA) if name in FILES})


class Main(Base):
    def setUp(self):
        super().setUp()
        self.apkg = os.path.join(self.dir, 'deck', 'deck.apkg')
        os.makedirs(os.path.dirname(self.apkg))
        synthetic_apkg(self.apkg)
        self.out = os.path.join(self.dir, 'out', 'kaishi.json')
        self.report = os.path.join(self.dir, 'out', 'report.json')
        self.bundle = os.path.join(self.dir, 'out', 'media.zip')
        os.makedirs(os.path.dirname(self.out))
        self.overrides = os.path.join(self.dir, 'overrides.json')
        with open(self.overrides, 'w') as f:
            f.write('{"109": 9000002}')
        self.core = os.path.join(self.dir, 'core.json')
        with open(self.core, 'w') as f:
            json.dump({'words': [{'id': 'jm9000002'}]}, f)

    def run_main(self, *extra, out=None, report=None, overrides=None, jmdict=None):
        args = ['--apkg', self.apkg, '--jmdict', jmdict or JMDICT, '--out', out or self.out, '--report', report or self.report,
                '--overrides', overrides or self.overrides, '--core', self.core, *extra]
        err, outbuf = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(outbuf):
            code = bd.main(args)
        self.stdout, self.stderr = outbuf.getvalue(), err.getvalue()
        return code

    def read(self, path):
        with open(path, 'rb') as f:
            return f.read()

    def assertRefusedCleanly(self, **kw):
        """The run fails with a `build_deck:` line and no traceback, and writes nothing (not even a temp file)."""
        self.assertEqual(self.run_main(**kw), 1)
        self.assertRegex(self.stderr, r'\Abuild_deck: [^\n]+\n\Z')
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])

    def two_notes(self):
        return [WELCOME, {'id': 2, 'due': 1, 'fields': {'Word': '私', 'Word Reading': 'わたし', 'Word Meaning': 'I'}}]

    def test_a_blob_in_the_flds_column_is_refused_with_a_message(self):
        data = damaged_collection(self.two_notes(), 'update notes set flds = cast(flds as blob) where id = 2')
        make_apkg(self.apkg, [], collection_bytes=zstd.compress(data))
        self.assertRefusedCleanly()
        self.assertIn('note 2', self.stderr)

    def test_a_text_or_blob_due_is_refused_with_a_message(self):
        for value in ("'soon'", "x'00ff'", '1.5'):
            with self.subTest(due=value):
                data = damaged_collection(self.two_notes(), f'update cards set due = {value} where nid = 2')
                make_apkg(self.apkg, [], collection_bytes=zstd.compress(data))
                self.assertRefusedCleanly()
                self.assertIn('note 2', self.stderr)

    def test_a_single_note_with_a_text_due_is_refused_too(self):
        data = damaged_collection([WELCOME], "update cards set due = 'soon' where nid = 1")
        make_apkg(self.apkg, [], collection_bytes=zstd.compress(data))
        self.assertRefusedCleanly()

    def test_a_package_member_that_cannot_be_read_is_refused_with_a_message(self):
        for label, member, kw in (
            ('encrypted', 'collection.anki21b', {'flags': 0x1}),
            ('unknown method', 'collection.anki21b', {'method': 99}),
            ('bad deflate', 'collection.anki21b', {'method': zipfile.ZIP_DEFLATED}),
            ('bad lzma', 'media', {'method': zipfile.ZIP_LZMA}),
            ('bad bzip2', 'meta', {'method': zipfile.ZIP_BZIP2}),
            ('encrypted media map', 'media', {'flags': 0x1}),
        ):
            with self.subTest(label):
                make_apkg(self.apkg, self.two_notes())
                patch_member(self.apkg, member, **kw)
                self.assertRefusedCleanly()
                self.assertIn(member, self.stderr)

    def test_a_media_member_that_cannot_be_read_is_skipped_not_raised(self):
        data = fake_file('audio/mpeg', 100)
        for kw in ({'flags': 0x1}, {'method': 99}, {'method': zipfile.ZIP_DEFLATED}):
            make_apkg(self.apkg, [WELCOME], [('a.mp3', len(data), hashlib.sha1(data).hexdigest())], members={0: data})
            patch_member(self.apkg, '0', **kw)
            info = bd.read_deck(self.apkg)['media']['a.mp3']
            with zipfile.ZipFile(self.apkg) as z, self.assertRaises(ValueError):
                bd.read_media_file(z, 'a.mp3', info)

    def jmdict_file(self, text=None, *, data=None, gz=False):
        path = os.path.join(self.dir, 'jm', 'JMdict_e')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        body = data if data is not None else text.encode('utf-8')
        with open(path, 'wb') as f:
            f.write(gzip.compress(body) if gz else body)
        return path

    def entry(self, inner):
        return (
            '<?xml version="1.0"?>\n<!DOCTYPE JMdict [\n<!ENTITY v1 "Ichidan verb">\n]>\n<JMdict>\n'
            '<!-- JMdict created: 2026-12-06 -->\n<entry>' + inner + '</entry>\n</JMdict>\n'
        )

    def test_a_malformed_jmdict_is_refused_with_a_message(self):
        sense = '<sense><pos>&v1;</pos><gloss>to eat</gloss></sense>'
        for label, text in (
            ('no ent_seq', self.entry('<r_ele><reb>あ</reb></r_ele>' + sense)),
            ('empty ent_seq', self.entry('<ent_seq/><r_ele><reb>あ</reb></r_ele>' + sense)),
            ('ent_seq not a number', self.entry('<ent_seq>x</ent_seq><r_ele><reb>あ</reb></r_ele>' + sense)),
            ('empty reb', self.entry('<ent_seq>1</ent_seq><r_ele><reb/></r_ele>' + sense)),
            ('empty keb', self.entry('<ent_seq>1</ent_seq><k_ele><keb/></k_ele><r_ele><reb>あ</reb></r_ele>' + sense)),
        ):
            with self.subTest(label):
                self.assertRefusedCleanly(jmdict=self.jmdict_file(text))
                self.assertIn('JMdict', self.stderr)

    def test_a_truncated_or_damaged_jmdict_gz_or_non_utf8_dump_is_refused_with_a_message(self):
        with open(JMDICT, 'rb') as f:
            good = f.read()
        whole = gzip.compress(good)
        for label, kw in (
            ('truncated gz', {'data': whole[:len(whole) // 2]}),
            ('gz missing its trailer', {'data': whole[:-8]}),
            ('damaged gz', {'data': whole[:20] + bytes(b ^ 0xFF for b in whole[20:60]) + whole[60:]}),
            ('not utf-8', {'data': good.replace(b'JMdict created', b'JMdict created\xff')}),
        ):
            with self.subTest(label):
                self.assertRefusedCleanly(jmdict=self.jmdict_file(**kw))

    def test_it_writes_both_files_deterministically(self):
        self.assertEqual(self.run_main(), 0)
        first = (self.read(self.out), self.read(self.report))
        self.assertTrue(first[0].endswith(b'\n') and first[1].endswith(b'\n'))
        self.assertIn('食べる', first[0].decode('utf-8'))  # not \u-escaped
        self.assertIn('notes', self.stdout)
        self.assertEqual(self.run_main(), 0)
        self.assertEqual((self.read(self.out), self.read(self.report)), first)
        self.assertEqual(self.run_main('--revision', '4'), 0)
        self.assertEqual(json.loads(self.read(self.out))['source']['revision'], 4)

    def test_the_report_carries_the_input_hashes_and_the_core_warning(self):
        self.assertEqual(self.run_main(), 0)
        report = json.loads(self.read(self.report))
        self.assertEqual(report['inputs']['apkg_sha256'], hashlib.sha256(self.read(self.apkg)).hexdigest())
        self.assertEqual(report['jmdict']['date'], '2026-12-06')
        self.assertIn('core', {o['note']: o for o in report['own']}[107]['warning'])

    def test_a_revision_below_1_is_refused(self):
        self.assertEqual(self.run_main('--revision', '0'), 1)
        self.assertIn('revision', self.stderr)

    def test_a_failing_run_exits_1_leaves_no_file_and_keeps_a_previous_output(self):
        self.assertEqual(self.run_main(), 0)
        before = (self.read(self.out), self.read(self.report))
        with open(self.overrides, 'w') as f:
            f.write('{"424242": 9000002}')
        self.assertEqual(self.run_main(), 1)
        self.assertTrue(self.stderr.startswith('build_deck:'))
        self.assertEqual((self.read(self.out), self.read(self.report)), before)
        os.remove(self.out)
        os.remove(self.report)
        self.assertEqual(self.run_main(), 1)
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])

    def test_an_output_or_overrides_file_inside_an_input_directory_is_refused(self):
        fixtures = os.path.dirname(JMDICT)
        inside = os.path.join(fixtures, 'should-not-exist.json')
        self.addCleanup(lambda: os.path.exists(inside) and os.remove(inside))
        self.assertEqual(self.run_main(out=inside), 1)
        self.assertEqual(self.run_main(report=inside), 1)
        self.assertFalse(os.path.exists(inside))
        also_inside = os.path.join(self.dir, 'deck', 'overrides-in-the-deck-dir.json')
        shutil.copy(self.overrides, also_inside)
        self.assertEqual(self.run_main(overrides=also_inside), 1)
        self.assertEqual(self.run_main(out=os.path.join(self.dir, 'deck', 'x.json')), 1)

    def test_the_output_is_the_committed_sample(self):
        self.assertEqual(self.run_main(), 0)
        self.assertEqual(self.read(self.out), self.read(SAMPLE))

    def test_bundle_members_are_named_by_file_in_lexicon_order(self):
        self.assertEqual(self.run_main('--media-out', self.bundle), 0, self.stderr)
        lex = json.loads(self.read(self.out))
        with zipfile.ZipFile(self.bundle) as z:
            self.assertEqual(z.namelist(), [m['file'] for m in lex['media']])
            self.assertTrue(all(i.compress_type == zipfile.ZIP_STORED for i in z.infolist()))
            self.assertTrue(all(i.date_time == (1980, 1, 1, 0, 0, 0) for i in z.infolist()))
            self.assertEqual({n: z.read(FILE_OF[n]) for n in FILES}, FILES)

    def test_shared_audio_is_one_member(self):
        self.assertEqual(self.run_main('--media-out', self.bundle), 0)
        with zipfile.ZipFile(self.bundle) as z:
            self.assertEqual(sorted(z.namelist()), sorted(FILE_OF[n] for n in FILES))

    def test_a_failing_member_is_skipped_listed_and_unlinked(self):
        synthetic_apkg(self.apkg, bad='食べる.mp3')
        self.assertEqual(self.run_main('--media-out', self.bundle), 0, self.stderr)
        lex, report = json.loads(self.read(self.out)), json.loads(self.read(self.report))
        ids = {m['id'] for m in lex['media']}
        self.assertEqual(ids, {ID['s1.mp3'], ID['eat.webp']})
        self.assertTrue(all(l['to'] in ids or not l['to'].startswith('kaishi-a') and not l['to'].startswith('kaishi-p') for l in lex['links']))
        skipped = [m for m in report['media_skipped'] if m['name'] == '食べる.mp3']
        self.assertEqual(len(skipped), 1)
        self.assertIn('SHA-1', skipped[0]['reason'])
        with zipfile.ZipFile(self.bundle) as z:
            self.assertEqual(sorted(z.namelist()), sorted([FILE_OF['s1.mp3'], FILE_OF['eat.webp']]))

    def test_the_bundle_is_deterministic(self):
        other = os.path.join(self.dir, 'out', 'again.zip')
        self.assertEqual(self.run_main('--media-out', self.bundle), 0)
        self.assertEqual(self.run_main('--media-out', other), 0)
        self.assertEqual(self.read(self.bundle), self.read(other))

    def test_a_run_that_fails_leaves_no_bundle_and_no_temp_file(self):
        self.assertEqual(self.run_main('--media-out', self.bundle, '--revision', '0'), 1)
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])
        with unittest.mock.patch.object(bd, '_write_pair', side_effect=OSError('disk full')):  # fails with the bundle written
            self.assertEqual(self.run_main('--media-out', self.bundle), 1)
        self.assertIn('disk full', self.stderr)
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])

    def test_media_out_inside_an_input_directory_or_equal_to_another_output_is_refused(self):
        inside = os.path.join(os.path.dirname(JMDICT), 'should-not-exist.zip')
        self.addCleanup(lambda: os.path.exists(inside) and os.remove(inside))
        for path in (inside, os.path.join(self.dir, 'deck', 'x.zip'), self.out, self.report):
            self.assertEqual(self.run_main('--media-out', path), 1, path)
            self.assertIn('--media-out', self.stderr)
        self.assertFalse(os.path.exists(inside))

    def test_a_damaged_member_is_skipped_and_listed_not_a_failed_run(self):
        raw = bytearray(self.read(self.apkg))
        packed = zstd.compress(FILES['s1.mp3'])
        raw[bytes(raw).find(packed) + len(packed) // 2] ^= 0xFF
        with open(self.apkg, 'wb') as f:
            f.write(raw)
        self.assertEqual(self.run_main('--media-out', self.bundle), 0, self.stderr)
        report = json.loads(self.read(self.report))
        self.assertTrue(any(m['name'] == 's1.mp3' and 'corrupt' in m['reason'] for m in report['media_skipped']))
        with zipfile.ZipFile(self.bundle) as z:
            self.assertNotIn(FILE_OF['s1.mp3'], z.namelist())

    def test_without_media_out_the_lexicon_is_the_same_when_every_file_passes(self):
        self.assertEqual(self.run_main(), 0)
        plain = self.read(self.out)
        self.assertEqual(self.run_main('--media-out', self.bundle), 0)
        self.assertEqual(self.read(self.out), plain)

    def test_the_committed_bundle_is_the_script_output(self):
        self.assertEqual(self.run_main('--media-out', self.bundle), 0)
        self.assertEqual(self.read(self.bundle), self.read(SAMPLE_MEDIA))


class ParseFurigana(unittest.TestCase):
    def test_a_base_is_the_run_of_kanji_before_its_reading_and_delimiter_spaces_go(self):
        self.assertEqual(bd.parse_furigana(' 食[た]べます', '食べます'), [['食', 'た'], ['べます']])
        self.assertEqual(bd.parse_furigana('<b>犬[いぬ]</b>は 庭[にわ]にいます。', '犬は庭にいます。'), [['犬', 'いぬ'], ['は'], ['庭', 'にわ'], ['にいます。']])
        self.assertEqual(
            bd.parse_furigana('猫[ねこ]は 魚[さかな]を<b>食[た]べます</b>。', '猫は魚を食べます。'),
            [['猫', 'ねこ'], ['は'], ['魚', 'さかな'], ['を'], ['食', 'た'], ['べます。']],
        )
        self.assertEqual(bd.parse_furigana('山[やま] 田[だ]さんの<b>本[ほん]</b>を', '山田さんの本を'),
                         [['山', 'やま'], ['田', 'だ'], ['さんの'], ['本', 'ほん'], ['を']])
        self.assertEqual(bd.parse_furigana('1000[せん] 円[えん]', '1000円'), [['1000', 'せん'], ['円', 'えん']])
        self.assertEqual(bd.parse_furigana('求[もと]める', '求める'), [['求', 'もと'], ['める']])

    def test_a_tag_between_kana_and_a_base_does_not_swallow_the_kana(self):
        self.assertEqual(bd.parse_furigana('花[はな]が<b>大[おお]きい</b>。', '花が大きい。'),
                         [['花', 'はな'], ['が'], ['大', 'おお'], ['きい。']])

    def test_furigana_that_does_not_rebuild_the_text_or_is_not_kana_gives_none(self):
        self.assertIsNone(bd.parse_furigana('私[わたし]は', '僕は'))
        self.assertIsNone(bd.parse_furigana('私[watashi]は', '私は'))
        self.assertIsNone(bd.parse_furigana('', '私は'))
        self.assertIsNone(bd.parse_furigana('私[わたし', '私'))


class MediaRefs(unittest.TestCase):
    def test_names_come_from_sound_tags_and_image_sources(self):
        self.assertEqual(bd.media_refs('[sound:私_ワタシ━_0_NHK-2016.mp3]'), ['私_ワタシ━_0_NHK-2016.mp3'])
        self.assertEqual(bd.media_refs('<img alt="x" src="pose.webp">'), ['pose.webp'])
        self.assertEqual(bd.media_refs("<img src='a&amp;b.png'>"), ['a&b.png'])
        self.assertEqual(bd.media_refs('[sound:a.mp3][sound:a.mp3]<img src="b.jpg">'), ['a.mp3', 'b.jpg'])
        self.assertEqual(bd.media_refs('no media here'), [])


class MediaEntity(unittest.TestCase):
    SHA = 'b6bfadc70ff4fca5d787d6846d276902f435c9ec'

    def entity(self, name, size=13284, sha=SHA):
        return bd.media_entity(name, {name: {'size': size, 'sha1': sha}} if size is not None else {})

    def test_audio_and_images_get_stable_ids_paths_and_mime_types(self):
        e, why = self.entity('私_ワタシ.mp3')
        self.assertEqual(e, {'id': 'kaishi-ab6bfadc70ff4fca5', 'kind': 'audio', 'mime': 'audio/mpeg', 'file': 'audio/b6bfadc70ff4fca5.mp3', 'bytes': 13284})
        self.assertIsNone(why)
        for name, mime, ext in (('x.webp', 'image/webp', 'webp'), ('x.png', 'image/png', 'png'), ('x.jpg', 'image/jpeg', 'jpg')):
            e, _ = self.entity(name)
            self.assertEqual((e['id'], e['kind'], e['mime'], e['file']), ('kaishi-pb6bfadc70ff4fca5', 'image', mime, f'img/b6bfadc70ff4fca5.{ext}'), msg=name)

    def test_a_file_that_cannot_be_declared_returns_the_reason(self):
        for args, word in (
            (('x.gif',), 'type'),
            (('x.mp3', 5_000_001), 'bytes'),
            (('x.mp3', 0), 'empty'),
            (('x.mp3', None), 'media map'),
            (('x.mp3', 10, 'not-a-sha'), 'SHA'),
        ):
            e, why = self.entity(*args)
            self.assertIsNone(e, msg=args)
            self.assertIn(word, why, msg=args)


class LoadOverrides(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.jm = bd.read_jmdict(JMDICT)
        self.notes = [note(10, 'いる', 'いる', 'to need'), note(11, '食べる', 'たべる', 'to eat')]

    def load(self, text):
        path = os.path.join(self.dir, 'overrides.json')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
        return bd.load_overrides(path, self.notes, self.jm)

    def test_a_valid_file_maps_note_ids_to_entries(self):
        self.assertEqual(self.load('{"10": 9000002, "11": 1358280}'), {10: 9000002, 11: 1358280})
        self.assertEqual(self.load('{}'), {})

    def test_every_mistake_fails_naming_the_offender(self):
        for text, word in [
            ('{"99": 9000002}', '99'),            # not a note of the deck
            ('{"10": 424242}', '424242'),         # not in JMdict
            ('{"10": 1358280}', '1358280'),       # an entry with neither the word nor the reading
            ('{"10": "9000002"}', '10'),          # not an integer
            ('{"ten": 9000002}', 'ten'),          # not a note id
            ('[1, 2]', 'object'),
            ('not json', 'overrides'),
        ]:
            with self.assertRaisesRegex(ValueError, word, msg=text):
                self.load(text)


class ReadJmdict(unittest.TestCase):
    def setUp(self):
        self.jm = bd.read_jmdict(JMDICT)

    def test_every_entry_is_kept_with_its_forms_and_senses(self):
        self.assertEqual(len(self.jm['entries']), 10)
        e = self.jm['entries'][1358280]
        self.assertEqual((e['kebs'], e['rebs']), (['食べる'], ['たべる']))
        self.assertEqual(e['senses'], [{'pos': ['v1'], 'glosses': ['to eat', 'to live on (e.g. a salary)']}])

    def test_a_sense_without_pos_inherits_the_previous_senses(self):
        senses = self.jm['entries'][1591110]['senses']
        self.assertEqual([s['pos'] for s in senses], [['v5k'], ['v5k']])
        self.assertEqual(senses[1]['glosses'], ['to ask', 'to enquire'])

    def test_priority_markers_belong_to_the_form_that_carries_them(self):
        self.assertEqual(self.jm['entries'][1358280]['pri'], {'食べる': ['ichi1', 'news2', 'nf25'], 'たべる': ['ichi1']})
        self.assertEqual(self.jm['entries'][1586270]['pri'], {})

    def test_forms_index_every_kanji_and_kana_spelling_with_every_reading(self):
        forms = self.jm['forms']
        self.assertEqual(forms[('食べる', 'たべる')], [1358280])
        self.assertEqual(forms[('たべる', 'たべる')], [1358280])
        self.assertEqual(forms[('聴く', 'きく')], [1591110])
        self.assertEqual(forms[('空く', 'あく')], [1586270])
        self.assertEqual((forms[('何', 'なに')], forms[('何', 'なん')], forms[('なん', 'なん')]), ([1188430], [1188430], [1188430]))
        self.assertEqual(sorted(forms[('いる', 'いる')]), [9000002, 9000003])
        self.assertEqual(forms[('あなた', 'あなた')], [9000001])

    def test_the_dump_date_is_reported(self):
        self.assertEqual(self.jm['date'], '2026-12-06')

    def test_a_gzip_copy_reads_the_same(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, ignore_errors=True)
        gz = os.path.join(d, 'JMdict_e.gz')
        with open(JMDICT, 'rb') as f, gzip.open(gz, 'wb') as g:
            g.write(f.read())
        self.assertEqual(bd.read_jmdict(gz), self.jm)

    def hostile(self, dtd_extra, body, late=''):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, ignore_errors=True)
        path = os.path.join(d, 'hostile.xml')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(
                '<?xml version="1.0"?>\n<!DOCTYPE JMdict [\n<!ENTITY v1 "Ichidan verb">\n' + dtd_extra + ']>\n<JMdict>\n'
                '<!-- JMdict created: 2026-12-06 -->\n' + late + '<entry><ent_seq>1</ent_seq><r_ele><reb>あ</reb></r_ele>'
                '<sense><pos>&v1;</pos><gloss>' + body + '</gloss></sense></entry>\n</JMdict>\n'
            )
        return path

    def expanded(self, path):
        start = time.time()
        try:
            text = ' '.join(g for s in bd.read_jmdict(path)['entries'][1]['senses'] for g in s['glosses'])
        except (ValueError, KeyError):
            text = ''
        self.assertLess(time.time() - start, 5)
        return text

    def test_an_external_entity_is_refused_and_nothing_is_read(self):
        secret = os.path.join(tempfile.mkdtemp(), 'secret.txt')
        self.addCleanup(shutil.rmtree, os.path.dirname(secret), ignore_errors=True)
        with open(secret, 'w') as f:
            f.write('root:secret-content')
        path = self.hostile(f'<!ENTITY x SYSTEM "file://{secret}">\n', '&x;')
        with self.assertRaises(ValueError):
            bd.read_jmdict(path)

    def test_a_fake_dtd_close_inside_a_comment_lets_no_later_declaration_through(self):
        self.assertNotIn('INJECTED', self.expanded(self.hostile('<!-- ]> -->\n<!ENTITY q "INJECTED">\n', '&q;')))

    def test_a_bomb_does_not_expand(self):
        bomb = '<!ENTITY a "aaaaaaaaaa">\n' + ''.join(
            f'<!ENTITY {n} "{("&" + p + ";") * 10}">\n' for p, n in zip('abcdefghij', 'bcdefghijk')
        )
        self.assertLess(len(self.expanded(self.hostile(bomb, '&k;'))), 10_000)

    def test_a_declaration_after_the_root_is_refused(self):
        with self.assertRaises(ValueError):
            bd.read_jmdict(self.hostile('', 'x', late='<!ENTITY late "LATE">'))

    def test_a_file_that_is_not_jmdict_or_has_no_date_is_refused(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, ignore_errors=True)
        for name, text in (('a.xml', '<other/>'), ('b.xml', '<JMdict><entry><ent_seq>1</ent_seq></entry></JMdict>')):
            path = os.path.join(d, name)
            with open(path, 'w') as f:
                f.write(text)
            with self.assertRaises(ValueError):
                bd.read_jmdict(path)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--write-sample']:  # regenerate tests/fixtures/anki/kaishi-sample.json [and kaishi-media-sample.zip]
        work = tempfile.mkdtemp()
        os.makedirs(os.path.join(work, 'deck'))
        synthetic_apkg(os.path.join(work, 'deck', 'deck.apkg'))
        with open(os.path.join(work, 'overrides.json'), 'w') as f:
            f.write('{"109": 9000002}')
        with open(os.path.join(work, 'core.json'), 'w') as f:
            json.dump({'words': [{'id': 'jm9000002'}]}, f)
        code = bd.main(['--apkg', os.path.join(work, 'deck', 'deck.apkg'), '--jmdict', JMDICT, '--out', sys.argv[2], '--report',
                        os.path.join(work, 'report.json'), '--overrides', os.path.join(work, 'overrides.json'),
                        '--core', os.path.join(work, 'core.json'), *(['--media-out', sys.argv[3]] if len(sys.argv) > 3 else [])])
        shutil.rmtree(work, ignore_errors=True)
        sys.exit(code)
    unittest.main()
