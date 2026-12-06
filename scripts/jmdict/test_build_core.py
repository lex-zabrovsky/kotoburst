import gzip
import importlib.util
import os
import shutil
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
FRAGMENT = os.path.join(HERE, 'fixtures', 'fragment.xml')


def load():
    spec = importlib.util.spec_from_file_location('build_core', os.path.join(HERE, 'build_core.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bc = load()


def first_sense_pos(entry):
    return [p.text for p in entry.find('sense').findall('pos')]


class ReadEntries(unittest.TestCase):
    def test_returns_only_the_requested_entries_with_tag_codes_kept(self):
        entries, _ = bc.read_entries(FRAGMENT, {1358280})
        self.assertEqual(list(entries), [1358280])
        self.assertEqual(first_sense_pos(entries[1358280]), ['v1', 'vt'])

    def test_reports_the_dump_date(self):
        _, date = bc.read_entries(FRAGMENT, {1358280})
        self.assertEqual(date, '2026-12-06')

    def test_a_gzip_copy_reads_the_same(self):
        with tempfile.TemporaryDirectory() as d:
            gz = os.path.join(d, 'fragment.xml.gz')
            with open(FRAGMENT, 'rb') as src, gzip.open(gz, 'wb') as out:
                out.write(src.read())
            entries, date = bc.read_entries(gz, {1578850, 1296400})
        self.assertEqual(sorted(entries), [1296400, 1578850])
        self.assertEqual(date, '2026-12-06')

    def test_a_missing_id_is_simply_absent(self):
        entries, _ = bc.read_entries(FRAGMENT, {42})
        self.assertEqual(entries, {})

    def _hostile(self, dtd_extra, body):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, ignore_errors=True)
        secret = os.path.join(d, 'secret.txt')
        with open(secret, 'w') as f:
            f.write('root:secret-content')
        text = (
            '<?xml version="1.0"?>\n<!DOCTYPE JMdict [\n<!ENTITY v1 "Ichidan verb">\n'
            + dtd_extra.replace('SECRET', secret)
            + ']>\n<JMdict>\n<!-- JMdict created: 2026-12-06 -->\n<entry><ent_seq>1</ent_seq>'
            '<r_ele><reb>あ</reb></r_ele><sense><pos>&v1;</pos><gloss>'
            + body + '</gloss></sense></entry>\n</JMdict>\n'
        )
        path = os.path.join(d, 'hostile.xml')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
        return path, d

    def test_an_external_entity_is_refused_and_nothing_is_read(self):
        path, d = self._hostile('<!ENTITY x SYSTEM "file://SECRET">\n', '&x;')
        with self.assertRaises(ValueError):
            bc.read_entries(path, {1})

    def test_an_expansion_bomb_does_not_expand(self):
        bomb = '<!ENTITY a "aaaaaaaaaa">\n' + ''.join(
            f'<!ENTITY {n} "{("&" + p + ";") * 10}">\n' for p, n in zip('abcdefghij', 'bcdefghijk')
        )
        path, d = self._hostile(bomb, '&k;')
        start = time.time()
        try:
            entries, _ = bc.read_entries(path, {1})
            text = ''.join(entries[1].itertext()) if 1 in entries else ''
            self.assertLess(len(text), 10_000)
        except ValueError:
            pass
        self.assertLess(time.time() - start, 5)


if __name__ == '__main__':
    unittest.main()
