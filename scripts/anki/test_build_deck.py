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


def note(nid, word, reading, meaning, **more):
    return {'id': nid, 'fields': {'Word': word, 'Word Reading': reading, 'Word Meaning': meaning, **more}}


def mini_jm(*entries):
    """A tiny JMdict structure: entries are (ent_seq, [(spelling or None, reading)], [[gloss, ...] per sense])."""
    jm = {'entries': {}, 'forms': {}, 'date': '2026-12-06'}
    for seq, forms, senses in entries:
        jm['entries'][seq] = {
            'kebs': [k for k, _ in forms if k], 'rebs': [r for _, r in forms], 'pri': {},
            'senses': [{'pos': ['v1'], 'glosses': g} for g in senses],
        }
        for k, r in forms:
            for spelling in {k or r, r}:
                jm['forms'].setdefault((spelling, r), []).append(seq)
    return jm


class CleanText(unittest.TestCase):
    def test_tags_entities_and_whitespace_are_cleaned(self):
        self.assertEqual(bd.clean_text('<b>私</b>は&nbsp;<br>x'), '私は x')
        self.assertEqual(bd.clean_text('to&nbsp;open &amp; close'), 'to open & close')
        self.assertEqual(bd.clean_text('  a \n b\u00a0c '), 'a b c')
        self.assertEqual(bd.clean_text(''), '')


class MatchNotes(unittest.TestCase):
    def setUp(self):
        self.jm = bd.read_jmdict(JMDICT)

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

    def test_in_core_says_whether_a_candidate_is_already_a_core_verb(self):
        self.assertTrue(self.one(note(1, 'いる', 'いる', 'to need'), core={'jm9000003'})['in_core'])
        self.assertFalse(self.one(note(2, '食べる', 'たべる', 'to eat'), core={'jm9000003'})['in_core'])

    def test_an_override_wins_over_everything(self):
        r = self.one(note(1, 'いる', 'いる', 'to need'), overrides={1: 9000002})
        self.assertEqual((r['status'], r['entry'], r['candidates']), ('override', 9000002, [9000002]))


class ParseFurigana(unittest.TestCase):
    def test_a_base_is_the_run_of_kanji_before_its_reading_and_delimiter_spaces_go(self):
        self.assertEqual(bd.parse_furigana(' 食[た]べます', '食べます'), [['食', 'た'], ['べます']])
        self.assertEqual(bd.parse_furigana('<b>私[わたし]</b>はアンです。', '私はアンです。'), [['私', 'わたし'], ['はアンです。']])
        self.assertEqual(
            bd.parse_furigana('子[こ] 供[ども]は 親[おや]の 愛[あい]を<b>求[もと]めます</b>。', '子供は親の愛を求めます。'),
            [['子', 'こ'], ['供', 'ども'], ['は'], ['親', 'おや'], ['の'], ['愛', 'あい'], ['を'], ['求', 'もと'], ['めます。']],
        )
        self.assertEqual(bd.parse_furigana('1000[せん] 円[えん]', '1000円'), [['1000', 'せん'], ['円', 'えん']])
        self.assertEqual(bd.parse_furigana('求[もと]める', '求める'), [['求', 'もと'], ['める']])

    def test_a_tag_between_kana_and_a_base_does_not_swallow_the_kana(self):
        self.assertEqual(bd.parse_furigana('彼[かの] 女[じょ]は<b>人[にん] 形[ぎょう]</b>を', '彼女は人形を'),
                         [['彼', 'かの'], ['女', 'じょ'], ['は'], ['人', 'にん'], ['形', 'ぎょう'], ['を']])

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
