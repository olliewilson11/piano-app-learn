"""Offline checks for private phone benchmark preparation. No listener or network."""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import json
import runpy
import unittest
import wave


tools = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'tools/prepare-acoustic.py'))
prepare = tools['prepare_phone_pairs']


class PhonePairs(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.src = self.root / 'originals'
        self.src.mkdir()
        self.out = self.root / 'private'
        self.log = 'down_ms,up_ms,key\n1200,2600,48\n2000,2400,60\n2040,2400,64\n'

    def session(self, name, channels=1, log=None):
        # A single byte marker to check alignment and channels in a blank container.
        raw = bytearray(48000 * 4 * channels * 2)
        raw[2 * 48000 * channels * 2] = 17
        with wave.open(str(self.src / (name + '.wav')), 'wb') as wav:
            wav.setparams((channels, 2, 48000, 0, 'NONE', ''))
            wav.writeframes(raw)
        (self.src / (name + '.csv')).write_text(log or self.log)

    def test_private_pair(self):
        self.session('personal-name')
        prepare(self.src, self.out)
        manifest = (self.out / 'manifest.json').read_text()
        self.assertNotIn('personal-name', manifest)
        row, = json.loads(manifest)
        self.assertEqual((row['keys'], row['held'], row['split']), ([60, 64], [48], 'train'))
        clip = (self.out / 'excerpts' / row['file']).read_bytes()
        self.assertEqual(hashlib.sha256(clip).hexdigest(), row['sha256'])
        start = row['onsetMs'] * 48 * 4
        self.assertEqual(clip[start:start+4], bytes([17, 0, 17, 0]))
        with self.assertRaises(ValueError):
            prepare(self.src, self.out, True)

    def test_reused_take_and_log(self):
        self.session('first', 2)
        prepare(self.src, self.out, True)
        row, = json.loads((self.out / 'manifest.json').read_text())
        self.assertEqual(row['split'], 'test')
        clip = (self.out / 'excerpts' / row['file']).read_bytes()
        self.assertEqual(clip.count(bytes([17])), 1)
        new = self.root / 'other'
        self.src = self.root / 'renamed'
        self.src.mkdir()
        for channels, log in [(2, self.log.replace('2040', '2030')), (1, self.log)]:
            self.session('other', channels, log)
            with self.assertRaisesRegex(ValueError, 'Reused'):
                prepare(self.src, new, True, [self.out])
            self.assertFalse(new.exists())
        self.session('second')
        with self.assertRaisesRegex(ValueError, 'Reused'):
            prepare(self.src, new)
        self.assertFalse(new.exists())

    def test_invalid_or_unpaired_labels(self):
        for log in (self.log.replace('64', '60'), self.log.replace('2040', '2900'),
                    self.log.replace('2040', '2190'), self.log.replace('2600', '4100')):
            self.session('bad', log=log)
            with self.assertRaises(ValueError):
                prepare(self.src, self.out)
            self.assertFalse(self.out.exists())
        (self.src / 'bad.csv').unlink()
        with self.assertRaisesRegex(ValueError, 'matching'):
            prepare(self.src, self.out)

    def test_held_control_includes_incidental_matches(self):
        for i in range(100):
            kind, score = tools['contrast'](str(i), [60, 64], [])
            if kind == 'omit':
                held = list(set(score) - {60, 64})
                self.assertEqual(tools['contrast'](str(i), [60, 64], held)[0], 'held')


if __name__ == '__main__':
    unittest.main()
