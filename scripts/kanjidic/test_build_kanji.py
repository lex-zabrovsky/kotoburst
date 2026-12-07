import gzip
import importlib.util
import json
import os
import shutil
import tempfile
import unittest
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
FRAGMENT = os.path.join(HERE, 'fixtures', 'fragment.xml')


def load():
    spec = importlib.util.spec_from_file_location('build_kanji', os.path.join(HERE, 'build_kanji.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bk = load()

HEADER = (
    '<header><file_version>4</file_version><database_version>2026-341</database_version>'
    '<date_of_creation>2026-12-07</date_of_creation></header>'
)
CHARACTER = '<character><literal>食</literal><misc><grade>2</grade><freq>328</freq></misc></character>'


def doc(dtd='', body_extra='', header=HEADER):
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE kanjidic2 [\n{dtd}]>\n<kanjidic2>\n{header}\n{CHARACTER}{body_extra}</kanjidic2>\n'


class ReadKanji(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def write(self, text, name='dump.xml'):
        path = os.path.join(self.dir, name)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
        return path

    def test_returns_only_the_wanted_characters(self):
        found, _ = bk.read_kanji(FRAGMENT, {'食', '生', '鬱'})
        self.assertEqual(sorted(found), ['生', '食'])
        self.assertEqual(found['食'].findtext('misc/freq'), '328')

    def test_reports_the_database_version_and_creation_date(self):
        _, header = bk.read_kanji(FRAGMENT, {'食'})
        self.assertEqual(header, {'database_version': '2026-341', 'date_of_creation': '2026-12-07'})

    def test_a_gzip_copy_reads_the_same(self):
        gz = os.path.join(self.dir, 'dump.xml.gz')
        with open(FRAGMENT, 'rb') as f, gzip.open(gz, 'wb') as g:
            g.write(f.read())
        self.assertEqual(bk.read_kanji(gz, {'食'})[1], bk.read_kanji(FRAGMENT, {'食'})[1])
        self.assertEqual(sorted(bk.read_kanji(gz, {'食', '行'})[0]), ['行', '食'])

    def test_an_absent_character_is_simply_absent(self):
        self.assertEqual(bk.read_kanji(FRAGMENT, {'鬱'})[0], {})

    def refused(self, text):
        with self.assertRaises(ValueError):
            bk.read_kanji(self.write(text), {'食'})

    def test_a_plain_entity_declaration_is_refused(self):
        self.refused(doc('<!ENTITY x "y">\n', '<note>&x;</note>'))

    def test_an_external_entity_is_refused(self):
        self.refused(doc('<!ENTITY x SYSTEM "file:///etc/passwd">\n', '<note>&x;</note>'))

    def test_an_expansion_bomb_is_refused(self):
        dtd = '<!ENTITY lol0 "lol">\n' + ''.join(
            f'<!ENTITY lol{n} "' + f'&lol{n - 1};' * 10 + '">\n' for n in range(1, 10)
        )
        self.refused(doc(dtd, '<note>&lol9;</note>'))

    def test_an_undefined_entity_in_the_body_is_refused(self):
        self.refused(doc('', '<note>&nope;</note>'))

    def test_a_doctype_or_entity_declaration_after_the_root_is_refused(self):
        self.refused(doc('', '<!DOCTYPE x [<!ENTITY y "z">]>'))
        self.refused(doc('', '<!ENTITY y "z">'))

    def test_a_fake_root_inside_a_dtd_comment_does_not_hide_a_declaration(self):
        self.refused(doc('<!-- <kanjidic2> -->\n<!ENTITY x "boom">\n', '<note>&x;</note>'))

    def test_a_file_with_no_kanjidic2_element_is_refused(self):
        self.refused('<?xml version="1.0"?>\n<other/>\n')

    def test_a_missing_header_field_is_refused(self):
        self.refused(doc(header='<header><file_version>4</file_version></header>'))
        self.refused(doc(header=''))

    def test_a_malformed_file_is_refused(self):
        self.refused(doc()[:-30])


CREDIT = {
    'id': 'kanjidic2', 'name': 'KANJIDIC2', 'licence': 'CC BY-SA 4.0',
    'attribution': 'Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group.',
    'url': 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
}
ALL = {'食', '飲', '行', '生'}


def element(xml):
    return ET.fromstring(xml)


def rare(extra=''):
    """A <character> with one English meaning and one on-reading, plus `extra` inside <misc> or the group."""
    return element(
        '<character><literal>鬱</literal><misc>' + extra + '</misc><reading_meaning><rmgroup>'
        '<reading r_type="ja_on">ウツ</reading><meaning>gloom</meaning></rmgroup></reading_meaning></character>'
    )


class FreqTag(unittest.TestCase):
    def test_bands_are_500_wide_from_kd1_to_kd5(self):
        for rank, tag in [(1, 'kd1'), (500, 'kd1'), (501, 'kd2'), (1000, 'kd2'), (1001, 'kd3'), (2500, 'kd5')]:
            self.assertEqual(bk.freq_tag(rank), tag, msg=rank)

    def test_a_rank_outside_1_to_2500_fails(self):
        for rank in (0, 2501, -1):
            with self.assertRaises(ValueError, msg=rank):
                bk.freq_tag(rank)


class BuildKanji(unittest.TestCase):
    def setUp(self):
        self.found, _ = bk.read_kanji(FRAGMENT, ALL)

    def test_taberu_s_kanji_from_the_dump(self):
        k = bk.build_kanji('食', self.found['食'])
        self.assertEqual(list(k), ['id', 'char', 'meanings', 'on', 'kun', 'tags'])
        self.assertEqual((k['id'], k['char']), ('kj-98df', '食'))
        self.assertEqual(k['meanings'], ['eat', 'food'])
        self.assertEqual(k['on'], ['ショク', 'ジキ'])
        self.assertEqual(k['kun'][:4], ['く.う', 'く.らう', 'た.べる', 'は.む'])
        self.assertEqual(k['tags'], [{'t': 'grade:2', 'src': 'kanjidic2'}, {'t': 'freq:kd1', 'src': 'kanjidic2'}])

    def test_only_english_meanings_count(self):
        self.assertEqual(
            bk.build_kanji('行', self.found['行'])['meanings'],
            ['going', 'journey', 'carry out', 'conduct', 'act', 'line', 'row', 'bank'],
        )

    def test_grade_and_band_follow_the_dump(self):
        tags = lambda c: [t['t'] for t in bk.build_kanji(c, self.found[c])['tags']]
        self.assertEqual(tags('飲'), ['grade:3', 'freq:kd2'])
        self.assertEqual(tags('生'), ['grade:1', 'freq:kd1'])

    def test_a_kanji_with_no_freq_grade_or_kun_gets_no_tags_and_no_kun(self):
        k = bk.build_kanji('鬱', rare())
        self.assertEqual(k, {'id': 'kj-9b31', 'char': '鬱', 'meanings': ['gloom'], 'on': ['ウツ']})

    def test_a_kanji_with_no_english_meaning_fails_naming_it(self):
        el = element('<character><literal>鬱</literal><reading_meaning><rmgroup><meaning m_lang="fr">x</meaning></rmgroup></reading_meaning></character>')
        with self.assertRaisesRegex(ValueError, '鬱'):
            bk.build_kanji('鬱', el)

    def test_more_than_20_meanings_or_readings_fails_naming_it(self):
        many = lambda tag, attr: ''.join(f'<{tag}{attr}>x{n}</{tag}>' for n in range(21))
        for inner in (many('meaning', ''), '<meaning>a</meaning>' + many('reading', ' r_type="ja_kun"')):
            el = element(f'<character><literal>鬱</literal><reading_meaning><rmgroup>{inner}</rmgroup></reading_meaning></character>')
            with self.assertRaisesRegex(ValueError, '鬱'):
                bk.build_kanji('鬱', el)

    def test_a_rank_or_grade_outside_its_range_fails_naming_it(self):
        for misc in ('<freq>2501</freq>', '<grade>11</grade>', '<grade>0</grade>'):
            with self.assertRaisesRegex(ValueError, '鬱'):
                bk.build_kanji('鬱', rare(misc))


    def test_a_present_but_malformed_rank_or_grade_fails_instead_of_being_dropped(self):
        for misc in ('<freq>-5</freq>', '<freq></freq>', '<freq>12a</freq>', '<freq>\u00b2</freq>', '<grade>two</grade>', '<grade></grade>'):
            with self.assertRaisesRegex(ValueError, '鬱', msg=misc):
                bk.build_kanji('鬱', rare(misc))


class BuildLexicon(unittest.TestCase):
    def test_shape_source_and_codepoint_order(self):
        found, header = bk.read_kanji(FRAGMENT, ALL)
        lex = bk.build_lexicon(sorted(ALL), found, header, 1)
        self.assertEqual(list(lex), ['format', 'version', 'source', 'kanji'])
        self.assertEqual((lex['format'], lex['version']), ('kotoburst-lexicon', 1))
        self.assertEqual(lex['source'], {'id': 'kanji', 'title': 'kotoburst kanji (KANJIDIC2 2026-341)', 'revision': 1, 'credits': [CREDIT]})
        self.assertEqual([k['id'] for k in lex['kanji']], ['kj-751f', 'kj-884c', 'kj-98df', 'kj-98f2'])

    def test_a_kanji_missing_from_the_dump_fails_naming_it(self):
        found, header = bk.read_kanji(FRAGMENT, ALL)
        with self.assertRaisesRegex(ValueError, '鬱'):
            bk.build_lexicon(['食', '鬱'], found, header, 1)


class CoreKanji(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.core = os.path.join(self.dir, 'core.json')

    def write_core(self, writtens):
        with open(self.core, 'w', encoding='utf-8') as f:
            json.dump({'words': [{'id': f'jm{n}', **({'written': w} if w else {})} for n, w in enumerate(writtens)]}, f, ensure_ascii=False)

    def test_sorted_distinct_kanji_of_the_written_forms(self):
        self.write_core(['食べる', '飲み食い', None, '々ー行く'])
        self.assertEqual(bk.core_kanji(self.core), ['行', '食', '飲'])

    def test_no_kanji_at_all_fails(self):
        self.write_core([None, 'する'])
        with self.assertRaises(ValueError):
            bk.core_kanji(self.core)


class Assemble(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.core = os.path.join(self.dir, 'core.json')
        self.out = os.path.join(self.dir, 'out', 'kanji.json')
        os.makedirs(os.path.dirname(self.out))
        self.write_core(['食べる', '飲む', '行く', '生まれる'])

    def write_core(self, writtens):
        with open(self.core, 'w', encoding='utf-8') as f:
            json.dump({'words': [{'id': f'jm{n}', 'written': w} for n, w in enumerate(writtens)]}, f, ensure_ascii=False)

    def read_out(self):
        with open(self.out, 'rb') as f:
            return f.read()

    def run_main(self, *extra, out=None):
        return bk.main(['--kanjidic', FRAGMENT, '--core', self.core, '--out', out or self.out, *extra])

    def test_main_writes_a_deterministic_utf8_file(self):
        self.assertEqual(self.run_main(), 0)
        first = self.read_out()
        self.assertTrue(first.endswith(b'\n'))
        text = first.decode('utf-8')
        self.assertIn('食', text)  # not \u-escaped
        self.assertEqual(len(json.loads(text)['kanji']), 4)
        self.assertEqual(self.run_main('--revision', '2'), 0)
        second = self.read_out()
        self.assertEqual(json.loads(second.decode('utf-8'))['source']['revision'], 2)
        self.assertEqual(self.run_main('--revision', '2'), 0)
        self.assertEqual(self.read_out(), second)

    def test_a_kanji_the_dump_lacks_fails_naming_it_and_leaves_no_file(self):
        self.write_core(['食べる', '憂鬱'])
        self.assertNotEqual(self.run_main(), 0)
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])

    def test_a_failure_keeps_a_previous_output(self):
        self.assertEqual(self.run_main(), 0)
        before = self.read_out()
        self.write_core(['鬱'])
        self.assertNotEqual(self.run_main(), 0)
        self.assertEqual(self.read_out(), before)

    def test_an_output_inside_the_dump_directory_is_refused(self):
        inside = os.path.join(os.path.dirname(FRAGMENT), 'should-not-exist.json')
        self.addCleanup(lambda: os.path.exists(inside) and os.remove(inside))
        self.assertNotEqual(self.run_main(out=inside), 0)
        self.assertFalse(os.path.exists(inside))


if __name__ == '__main__':
    unittest.main()
