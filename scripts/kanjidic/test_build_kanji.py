import gzip
import importlib.util
import os
import shutil
import tempfile
import unittest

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


if __name__ == '__main__':
    unittest.main()
