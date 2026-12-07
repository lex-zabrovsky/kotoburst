import gzip
import importlib.util
import os
import shutil
import sqlite3
import tempfile
import time
import unittest
import zipfile
from compression import zstd

HERE = os.path.dirname(os.path.abspath(__file__))
JMDICT = os.path.join(HERE, 'fixtures', 'jmdict-fragment.xml')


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


def collection(notes, *, drop_word=False, other_note=True, wal=False):
    db = sqlite3.connect(':memory:')
    db.executescript(
        'create table notetypes (id integer primary key, name text);'
        'create table fields (ntid integer, ord integer, name text);'
        'create table notes (id integer primary key, mid integer, flds text);'
        'create table cards (id integer primary key, nid integer, due integer);'
    )
    names = [n for n in FIELDS if not (drop_word and n == 'Word')]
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
    db.commit()
    data = db.serialize()
    db.close()
    if wal:  # Anki saves its collection with the WAL flag set in the file header
        data = bytearray(data)
        data[18] = data[19] = 2
        data = bytes(data)
    return data


def make_apkg(path, notes, media=(), *, version_byte=3, collection_bytes=None, media_bytes=None, extra_members=0, **kw):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        z.writestr('meta', bytes([0x08, version_byte]))
        z.writestr('collection.anki21b', collection_bytes if collection_bytes is not None else zstd.compress(collection(notes, **kw)))
        z.writestr('collection.anki2', b'stub')
        z.writestr('media', media_bytes if media_bytes is not None else media_map(media))
        for i in range(len(media) + extra_members):
            z.writestr(str(i), b'x')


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
        self.assertEqual(media['私_ワタシ.mp3'], {'size': 13284, 'sha1': sha})
        self.assertEqual(set(media), {'私_ワタシ.mp3', 'x.webp'})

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


class ReadJmdict(unittest.TestCase):
    def setUp(self):
        self.jm = bd.read_jmdict(JMDICT)

    def test_every_entry_is_kept_with_its_forms_and_senses(self):
        self.assertEqual(len(self.jm['entries']), 8)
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
    unittest.main()
