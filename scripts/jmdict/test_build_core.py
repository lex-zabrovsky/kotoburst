import contextlib
import gzip
import io
import json
import importlib.util
import os
import shutil
import tempfile
import time
import unittest
import xml.etree.ElementTree as ET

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

    def test_entity_names_with_capital_letters_read_as_their_code(self):
        entries, _ = bc.read_entries(FRAGMENT, {1358280})
        self.assertEqual([e.text for e in entries[1358280].iter('ke_inf')], ['sK'])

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

    def test_a_close_of_the_dtd_inside_a_comment_does_not_let_later_declarations_through(self):
        path, d = self._hostile('<!-- ]> -->\n<!ENTITY q "INJECTED">\n', '&q;')
        try:
            entries, _ = bc.read_entries(path, {1})
            text = ''.join(entries[1].itertext()) if 1 in entries else ''
        except ValueError:
            text = ''
        self.assertNotIn('INJECTED', text)

    def test_a_bomb_hidden_behind_a_comment_does_not_expand(self):
        bomb = '<!-- ]> -->\n<!ENTITY a "aaaaaaaaaa">\n' + ''.join(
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

    def test_a_doctype_or_entity_declaration_in_the_body_is_refused(self):
        path, d = self._hostile('', 'x')
        with open(path, encoding='utf-8') as f:
            text = f.read().replace('<entry>', '<!ENTITY late "LATE"><entry>', 1)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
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


def tag(t):
    return {'t': t, 'src': 'jmdict'}


def item(**over):
    base = {'id': 1358280, 'headword': '食べる', 'reading': 'たべる', 'written': '食べる', 'masu': 'たべます', 'legacy': 'taberu'}
    base.update(over)
    return base


def word(it):
    entries, _ = bc.read_entries(FRAGMENT, {it['id']})
    return bc.build_word(entries[it['id']], it)


class GroupOf(unittest.TestCase):
    def test_maps_codes_to_groups(self):
        self.assertEqual(bc.group_of(['v1', 'vt']), 'ru')
        self.assertEqual(bc.group_of(['v1-s']), 'ru')
        self.assertEqual(bc.group_of(['v5k-s', 'vi']), 'u')
        self.assertEqual(bc.group_of(['v5r-i']), 'u')
        self.assertEqual(bc.group_of(['vk']), 'irr')
        self.assertEqual(bc.group_of(['vs-i']), 'irr')

    def test_refuses_what_it_cannot_group(self):
        for codes in (['v5aru'], ['v5uru'], ['n'], [], ['v1', 'v5u']):
            with self.assertRaises(ValueError, msg=str(codes)):
                bc.group_of(codes)


class BuildWord(unittest.TestCase):
    def test_taberu_from_its_first_sense_only(self):
        w = word(item())
        self.assertEqual(w['id'], 'jm1358280')
        self.assertEqual(w['reading'], 'たべる')
        self.assertEqual(w['written'], '食べる')
        self.assertEqual(w['glosses'], ['to eat'])  # the second sense is not shipped
        self.assertEqual(w['tags'], [tag('pos:v1'), tag('pos:vt'), tag('freq:ichi1'), tag('freq:news2'), tag('freq:nf25')])
        self.assertEqual(w['requires'], {'conjugation': 'ru-verbs'})
        self.assertEqual(w['legacyIds'], ['core:taberu'])

    def test_no_legacy_id_and_no_written_when_the_item_has_none(self):
        w = word(item(id=1296400, headword='有る', reading='ある', written=None, legacy=None, masu='あります'))
        self.assertNotIn('legacyIds', w)
        self.assertNotIn('written', w)
        self.assertEqual(w['tags'][0], tag('pos:v5r-i'))

    def test_groups_and_sections_of_the_exceptions(self):
        self.assertEqual(word(item(id=1578850, headword='行く', reading='いく', written='行く', legacy='iku'))['requires'], {'conjugation': 'u-verbs'})
        self.assertEqual(word(item(id=1547720, headword='来る', reading='くる', written='来る', legacy='kuru'))['requires'], {'conjugation': 'irregulars'})
        self.assertEqual(word(item(id=1157170, headword='為る', reading='する', written=None, legacy='suru'))['requires'], {'conjugation': 'irregulars'})

    def test_freq_markers_come_from_the_listed_kanji_form_and_reading_only(self):
        # 行く has ichi1 on both the kanji form and the いく reading: once, not twice.
        w = word(item(id=1578850, headword='行く', reading='いく', written='行く', legacy='iku'))
        self.assertEqual([t for t in w['tags'] if t['t'].startswith('freq:')], [tag('freq:ichi1')])

    def test_a_pin_that_does_not_match_the_entry_fails_naming_it(self):
        with self.assertRaisesRegex(ValueError, '1358280'):
            word(item(headword='飲む'))
        with self.assertRaisesRegex(ValueError, '1358280'):
            word(item(reading='のむ'))

    def test_senses_choose_which_senses_supply_glosses_and_pos(self):
        base = dict(id=9000003, headword='試す', reading='ためす', written=None, legacy=None)
        self.assertEqual(word(item(**base))['glosses'], ['first'])  # absent means [1]
        self.assertEqual(word(item(**base, senses=[1]))['glosses'], ['first'])
        w = word(item(**base, senses=[2, 1]))
        self.assertEqual(w['glosses'], ['second', 'second b', 'first'])
        self.assertEqual([t['t'] for t in w['tags'] if t['t'].startswith('pos:')], ['pos:v5u'])

    def test_senses_that_do_not_work_fail_naming_the_entry(self):
        base = dict(id=9000003, headword='試す', reading='ためす', written=None, legacy=None)
        for senses in ([2, 3], [4], [5]):  # group changes; no pos; no such sense
            with self.assertRaisesRegex(ValueError, '9000003', msg=str(senses)):
                word(item(**base, senses=senses))

    def test_a_kana_headword_pins_only_an_entry_that_has_no_kanji_form(self):
        # ある has the kanji form 有る, so pinning it as 'ある' is too loose: any entry reading ある would pass.
        with self.assertRaisesRegex(ValueError, '1296400'):
            word(item(id=1296400, headword='ある', reading='ある', written=None, legacy=None))

    def test_entries_that_cannot_be_grouped_fail(self):
        with self.assertRaisesRegex(ValueError, '9000001'):
            word(item(id=9000001, headword='為さる', reading='なさる', written='為さる', legacy=None))
        with self.assertRaisesRegex(ValueError, '9000002'):
            word(item(id=9000002, headword='混ぜる', reading='まぜる', written='混ぜる', legacy=None))

    def test_a_gloss_over_200_characters_or_more_than_20_glosses_fails(self):
        entries, _ = bc.read_entries(FRAGMENT, {1358280})
        entry = entries[1358280]
        entry.find('sense/gloss').text = 'x' * 201
        with self.assertRaisesRegex(ValueError, '1358280'):
            bc.build_word(entry, item())
        entry.find('sense/gloss').text = 'ok'
        sense = entry.find('sense')
        for i in range(20):
            ET.SubElement(sense, 'gloss').text = f'g{i}'
        with self.assertRaisesRegex(ValueError, '1358280'):
            bc.build_word(entry, item())


class Furigana(unittest.TestCase):
    def test_okurigana_after_the_kanji(self):
        self.assertEqual(bc.align_furigana('食べる', 'たべる'), [['食', 'た'], ['べる']])
        self.assertEqual(bc.align_furigana('分かる', 'わかる'), [['分', 'わ'], ['かる']])
        self.assertEqual(bc.align_furigana('来る', 'くる'), [['来', 'く'], ['る']])
        self.assertEqual(bc.align_furigana('行く', 'いく'), [['行', 'い'], ['く']])

    def test_kana_between_kanji(self):
        self.assertEqual(bc.align_furigana('思い出す', 'おもいだす'), [['思', 'おも'], ['い'], ['出', 'だ'], ['す']])

    def test_a_repeated_kana_run_backtracks_to_a_consistent_split(self):
        # 'か' occurs in the kanji's own reading; the okurigana is the last か.
        self.assertEqual(bc.align_furigana('書かか', 'かかか'), [['書', 'か'], ['かか']])

    def test_katakana_okurigana_matches_a_hiragana_reading(self):
        self.assertEqual(bc.align_furigana('見セる', 'みせる'), [['見', 'み'], ['セる']])

    def test_pure_kanji_gets_the_whole_reading(self):
        self.assertEqual(bc.align_furigana('勉強', 'べんきょう'), [['勉強', 'べんきょう']])

    def test_segments_rebuild_the_reading(self):
        for written, reading in (('食べる', 'たべる'), ('思い出す', 'おもいだす'), ('分かる', 'わかる')):
            segs = bc.align_furigana(written, reading)
            self.assertEqual(''.join(seg[-1] for seg in segs), reading)
            self.assertEqual(''.join(seg[0] for seg in segs), written)

    def test_what_cannot_be_aligned_fails(self):
        for written, reading in (('食べる', 'のむ'), ('食べる', 'べる'), ('食べる', 'たべ')):
            with self.assertRaises(ValueError, msg=written + reading):
                bc.align_furigana(written, reading)

    def test_build_word_carries_the_furigana_only_when_there_is_a_written_form(self):
        self.assertEqual(word(item())['furigana'], [['食', 'た'], ['べる']])
        self.assertNotIn('furigana', word(item(id=1296400, headword='有る', reading='ある', written=None, legacy=None)))


ITEMS = [
    {'id': 1157170, 'headword': '為る', 'reading': 'する', 'masu': 'します', 'legacy': 'suru'},
    {'id': 1296400, 'headword': '有る', 'reading': 'ある', 'masu': 'あります', 'legacy': 'aru'},
    {'id': 1358280, 'headword': '食べる', 'reading': 'たべる', 'written': '食べる', 'masu': 'たべます', 'legacy': 'taberu'},
]
CREDIT = {
    'id': 'jmdict', 'name': 'JMdict', 'licence': 'CC BY-SA 4.0',
    'attribution': 'Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.',
    'url': 'https://www.edrdg.org/jmdict/j_jmdict.html',
}


def link(word, kanji_id):
    return {'type': 'word-kanji', 'from': word, 'to': kanji_id}


class Links(unittest.TestCase):
    def test_one_link_per_distinct_kanji_in_word_order_then_order_of_appearance(self):
        words = [{'id': 'jm1', 'written': '食べる'}, {'id': 'jm2', 'written': '飲み食い'}, {'id': 'jm3'}]
        self.assertEqual(
            bc.build_links(words),
            [link('jm1', 'kj-98df'), link('jm2', 'kj-98f2'), link('jm2', 'kj-98df')],
        )

    def test_a_repeated_kanji_links_once(self):
        self.assertEqual(bc.build_links([{'id': 'jm1', 'written': '食べる食'}]), [link('jm1', 'kj-98df')])

    def test_kana_the_long_vowel_mark_and_the_iteration_mark_get_no_link(self):
        self.assertEqual(bc.build_links([{'id': 'jm1', 'written': '々ー食'}]), [link('jm1', 'kj-98df')])

    def test_build_lexicon_carries_the_links_after_the_words(self):
        entries, date = bc.read_entries(FRAGMENT, {i['id'] for i in ITEMS})
        lex = bc.build_lexicon(ITEMS, entries, date, 1)
        self.assertEqual(lex['links'], [link('jm1358280', 'kj-98df')])
        self.assertEqual(list(lex)[-2:], ['words', 'links'])

    def test_build_lexicon_has_no_links_key_when_no_word_has_a_kanji(self):
        entries, date = bc.read_entries(FRAGMENT, {i['id'] for i in ITEMS[:2]})
        self.assertNotIn('links', bc.build_lexicon(ITEMS[:2], entries, date, 1))


class Assemble(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.list = os.path.join(self.dir, 'list.json')
        self.out = os.path.join(self.dir, 'out', 'core.json')
        os.makedirs(os.path.dirname(self.out))

    def write_list(self, items):
        with open(self.list, 'w', encoding='utf-8') as f:
            json.dump(items, f, ensure_ascii=False)

    def run_main(self, *extra, out=None):
        return bc.main(['--jmdict', FRAGMENT, '--list', self.list, '--out', out or self.out, *extra])

    def test_build_lexicon_shape_and_order(self):
        entries, date = bc.read_entries(FRAGMENT, {i['id'] for i in ITEMS})
        lex = bc.build_lexicon(ITEMS, entries, date, 3)
        self.assertEqual(lex['format'], 'kotoburst-lexicon')
        self.assertEqual(lex['version'], 1)
        self.assertEqual(lex['source'], {'id': 'core', 'title': 'kotoburst core verbs (JMdict 2026-12-06)', 'revision': 3, 'credits': [CREDIT]})
        self.assertEqual([w['id'] for w in lex['words']], ['jm1157170', 'jm1296400', 'jm1358280'])
        self.assertEqual([w['meta'] for w in lex['words']], [{'rank': 0}, {'rank': 1}, {'rank': 2}])

    def test_main_writes_a_deterministic_utf8_file(self):
        self.write_list(ITEMS)
        self.assertEqual(self.run_main('--revision', '2'), 0)
        first = open(self.out, 'rb').read()
        self.assertTrue(first.endswith(b'\n'))
        text = first.decode('utf-8')
        self.assertIn('食べる', text)  # not \u-escaped
        self.assertEqual(json.loads(text)['source']['revision'], 2)
        self.assertEqual(self.run_main('--revision', '2'), 0)
        self.assertEqual(open(self.out, 'rb').read(), first)

    def test_a_failing_item_returns_non_zero_and_leaves_no_file(self):
        self.write_list(ITEMS + [{'id': 1358280, 'headword': '飲む', 'reading': 'のむ', 'masu': 'のみます'}])
        self.assertNotEqual(self.run_main(), 0)
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])

    def test_a_failure_keeps_a_previous_output(self):
        self.write_list(ITEMS)
        self.assertEqual(self.run_main(), 0)
        before = open(self.out, 'rb').read()
        self.write_list([{'id': 42, 'headword': 'あ', 'reading': 'あ', 'masu': 'あ'}])
        self.assertNotEqual(self.run_main(), 0)
        self.assertEqual(open(self.out, 'rb').read(), before)

    def test_an_id_missing_from_the_dump_fails_naming_it(self):
        self.write_list([{'id': 42, 'headword': 'あ', 'reading': 'あ', 'masu': 'あ'}])
        self.assertNotEqual(self.run_main(), 0)

    def test_duplicate_ids_in_the_list_fail(self):
        self.write_list([ITEMS[0], ITEMS[0]])
        self.assertNotEqual(self.run_main(), 0)

    def test_an_item_missing_a_required_field_fails(self):
        self.write_list([{'id': 1157170, 'headword': '為る', 'reading': 'する'}])  # no masu
        self.assertNotEqual(self.run_main(), 0)

    def test_a_malformed_senses_value_fails(self):
        base = {'id': 9000003, 'headword': '試す', 'reading': 'ためす', 'masu': 'ためします'}
        for bad in ([], [1, 1], [1, 2, 3, 4], [0], [-1], [1.5], [True], '1', 1, None):
            self.write_list([dict(base, senses=bad)])
            self.assertNotEqual(self.run_main(), 0, msg=repr(bad))
        self.write_list([dict(base, senses=[2, 1])])
        self.assertEqual(self.run_main(), 0)

    def test_an_output_inside_the_dump_directory_is_refused(self):
        self.write_list(ITEMS)
        inside = os.path.join(os.path.dirname(FRAGMENT), 'should-not-exist.json')
        self.addCleanup(lambda: os.path.exists(inside) and os.remove(inside))
        self.assertNotEqual(self.run_main(out=inside), 0)
        self.assertFalse(os.path.exists(inside))


def fragment_bytes():
    with open(FRAGMENT, 'rb') as f:
        return f.read()


class Malformed(unittest.TestCase):
    """A hostile or damaged dump ends in a `build_core:` message, a non-zero exit and no output file."""
    ITEM = {'id': 1, 'headword': '食べる', 'reading': 'たべる', 'masu': 'たべます'}

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.list = os.path.join(self.dir, 'list.json')
        with open(self.list, 'w', encoding='utf-8') as f:
            json.dump([self.ITEM], f, ensure_ascii=False)
        self.out = os.path.join(self.dir, 'out', 'core.json')
        os.makedirs(os.path.dirname(self.out))

    def dump(self, entry, *, gz=False):
        text = (
            '<?xml version="1.0"?>\n<!DOCTYPE JMdict [\n<!ENTITY v1 "Ichidan verb">\n]>\n<JMdict>\n'
            '<!-- JMdict created: 2026-12-06 -->\n<entry>' + entry + '</entry>\n</JMdict>\n'
        )
        return self.write(text.encode('utf-8'), gz=gz)

    def write(self, data, *, gz=False):
        path = os.path.join(self.dir, 'dump', 'JMdict_e')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(gzip.compress(data) if gz else data)
        return path

    def entry(self, *, seq='<ent_seq>1</ent_seq>', keb='<keb>食べる</keb>', reb='<reb>たべる</reb>', pos='<pos>&v1;</pos>',
              gloss='<gloss>to eat</gloss>', kpri='', rpri=''):
        return f'{seq}<k_ele>{keb}{kpri}</k_ele><r_ele>{reb}{rpri}</r_ele><sense>{pos}{gloss}</sense>'

    def assertRefusedCleanly(self, jmdict):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            code = bc.main(['--jmdict', jmdict, '--list', self.list, '--out', self.out])
        self.assertEqual(code, 1)
        self.assertRegex(err.getvalue(), r'\Abuild_core: [^\n]+\n\Z')
        self.assertEqual(os.listdir(os.path.dirname(self.out)), [])
        return err.getvalue()

    def test_a_good_entry_builds(self):
        self.assertEqual(bc.main(['--jmdict', self.dump(self.entry()), '--list', self.list, '--out', self.out]), 0)

    def test_an_entry_without_a_usable_ent_seq_is_refused_with_a_message(self):
        for label, seq in (('missing', ''), ('empty', '<ent_seq/>'), ('not a number', '<ent_seq>x</ent_seq>')):
            with self.subTest(label):
                self.assertIn('ent_seq', self.assertRefusedCleanly(self.dump(self.entry(seq=seq))))

    def test_an_empty_element_in_the_wanted_entry_is_refused_with_a_message(self):
        for label, kw in (
            ('pos', {'pos': '<pos/>'}), ('keb', {'keb': '<keb/>'}), ('reb', {'reb': '<reb/>'}),
            ('ke_pri', {'kpri': '<ke_pri/>'}), ('re_pri', {'rpri': '<re_pri/>'}), ('gloss', {'gloss': '<gloss/>'}),
        ):
            with self.subTest(label):
                self.assertRefusedCleanly(self.dump(self.entry(**kw)))

    def test_a_truncated_or_damaged_gz_is_refused_with_a_message(self):
        whole = gzip.compress(fragment_bytes())
        for label, data in (
            ('truncated', whole[:len(whole) // 2]),
            ('no trailer', whole[:-8]),
            ('damaged', whole[:20] + bytes(b ^ 0xFF for b in whole[20:60]) + whole[60:]),
        ):
            with self.subTest(label):
                self.assertRefusedCleanly(self.write(data))

    def test_a_dump_that_is_not_utf8_is_refused_with_a_message(self):
        self.assertRefusedCleanly(self.write(fragment_bytes().replace(b'JMdict created', b'JMdict created\xff')))


if __name__ == '__main__':
    unittest.main()
