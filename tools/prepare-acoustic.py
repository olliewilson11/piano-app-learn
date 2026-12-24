"""Build private, repeatable inputs for benchmark-acoustic.mjs. See hearing-lab/README.md."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
import wave
import zipfile

# MAESTRO v3.0.0, Hawthorne et al., CC BY-NC-SA 4.0. Use only in offline research.
MIDI = 'https://storage.googleapis.com/magentadata/datasets/maestro/v3.0.0/maestro-v3.0.0-midi.zip'
MIDI_HASH = '70470ee253295c8d2c71e6d9d4a815189e35c89624b76d22fce5a019d5dde12c'
AUDIO = ('https://huggingface.co/datasets/ddPn08/maestro-v3.0.0/resolve/'
         '67e586b1dcf5925c94a6729fcd5eb7f23d504fac/')
CHORDS = {'C': [48, 60, 64, 67], 'F': [41, 53, 57, 60], 'G': [43, 55, 59, 62]}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_range(path, start, end):
    with urlopen(Request(AUDIO + path, headers={'Range': f'bytes={start}-{end}'}), timeout=60) as r:
        if r.status != 206 or not r.headers['Content-Range'].startswith(f'bytes {start}-{end}/'):
            raise ValueError(f'Expected a partial WAV response for {path}')
        data = r.read()
        if len(data) != end - start + 1:
            raise ValueError(f'Incomplete audio for {path}')
        return data


def matches(score):
    # Label key-downs independently of any audio detector. Keep the two
    # negative controls separate, since a previously held key can still ring.
    notes = sorted((n.time, n.pitch, n.duration) for tr in score.tracks for n in tr.notes)
    for i, (t, _, _) in enumerate(notes):
        before = t - notes[i-1][0] if i else t
        if round(before, 3) < .30:
            continue
        j = i + 1
        while j < len(notes) and notes[j][0] - t < .12:
            j += 1
        after = round(notes[j][0] - t, 3) if j < len(notes) else 5
        if after < .55 or j-i not in (3, 4):
            continue
        played = sorted(n[1] for n in notes[i:j])
        for name, keys in CHORDS.items():
            if played == keys:
                kind = 'complete'
            elif played == keys[:-1]:
                held = any(k == keys[-1] and start + length > t for start, k, length in notes[:i])
                kind = 'held' if held else 'no top'
            else:
                continue
            yield name, kind, round(t, 4), after


def midi_archive(root):
    archive = root / 'midi.zip'
    if not archive.exists():
        with urlopen(MIDI, timeout=180) as r:
            data = r.read()
        if digest(data) != MIDI_HASH:
            raise ValueError('Unexpected MAESTRO archive')
        archive.write_bytes(data)
    if digest(archive.read_bytes()) != MIDI_HASH:
        raise ValueError('Check the local MIDI archive')
    return archive


def maestro(root):
    from symusic import Score
    archive = midi_archive(root)
    with zipfile.ZipFile(archive) as z:
        prefix = 'maestro-v3.0.0/'
        rows = csv.DictReader(io.TextIOWrapper(z.open(prefix + 'maestro-v3.0.0.csv')))
        for index, row in enumerate(rows):
            score = Score.from_midi(z.read(prefix + row['midi_filename'])).to('second')
            events = list(matches(score))
            if not events:
                continue
            path = row['audio_filename']
            header = read_range(path, 0, 1023)
            with wave.open(io.BytesIO(header)) as wav:
                if wav.getnchannels() != 2 or wav.getsampwidth() != 2:
                    raise ValueError('Expected stereo PCM16')
                sr = wav.getframerate()
            offset = header.index(b'data') + 8
            for group, kind, t, after in events:
                first = offset + 4 * round(sr * (t - 1.26))
                last = offset + 4 * round(sr * (t + min(.79, after - .01))) - 1
                yield dict(file=f'{index}-{t}.pcm', path=path, split=row['split'], t=t, sr=sr,
                           keys=CHORDS[group], group=group, kind=kind, onsetMs=1260), read_range(path, first, last)


# A fixed, paired challenge. Keep whole performances apart, including
# recordings already used for the original three-chord experiment.
def attacks(score, duration):
    notes = sorted((n.time, n.pitch, n.velocity, n.duration)
                   for tr in score.tracks for n in tr.notes)
    yield from attack_groups(notes, duration)


def attack_groups(notes, duration):
    releases = {}
    for i, (t, _, _, _) in enumerate(notes):
        if i:
            start, key, _, length = notes[i-1]
            releases[key] = start + length
        if t < 1.3 or t > duration - 1:
            continue
        if i and round(t - notes[i-1][0], 4) < .30:
            continue
        j = i + 1
        while j < len(notes) and notes[j][0] - t < .12:
            j += 1
        after = round(notes[j][0] - t, 4) if j < len(notes) else 2
        if not 2 <= j-i <= 5 or after < .55:
            continue
        keys = sorted(n[1] for n in notes[i:j])
        if keys[0] < 36 or keys[-1] > 88 or len(set(keys)) < len(keys):
            continue
        held = sorted(p for p, end in releases.items()
                      if end > t + 1e-9 and p not in keys and 36 <= p <= 88)
        # Repeated attacks and keys already held down are different tests.
        # Leave 300 ms of context before the first strike in the excerpt.
        repeated = sorted({p for start, p, _, _ in notes[max(0, i-100):i]
                           if start >= t - .96 and p in keys})
        yield round(t, 5), after, keys, held, repeated, melody_before(notes, i, round(t, 5))


def contrast(name, keys, held):
    # Fix the control before decoding any audio. If the score drops a
    # played key the performance has an extra, and vice versa.
    h = hashlib.sha256(name.encode()).digest()
    key = keys[h[0] % len(keys)]
    rest = [n for n in keys if n != key]
    choice = h[3] % 4
    if choice == 0:
        return 'extra', rest
    if choice == 1:
        step = 1 if h[1] % 2 else -1
        other = next(key + d * step for n in range(1, 6) for d in (n, -n)
                     if key + d * step not in keys and key + d * step >= 36)
        return 'substitute', sorted(rest + [other])
    if choice == 3 and held:
        return 'held', sorted(keys + held[:1])
    options = list(dict.fromkeys(k+d for k in keys for d in (3, 4, 7, 12, 19, -12, -7, -3, -4)
                                 if 36 <= k+d <= 88 and k+d not in keys))
    other = options[h[2] % len(options)]
    return ('held' if other in held else 'omit'), sorted(keys + [other])


def phone_notes(path, duration):
    """Read physical key-down/up times already aligned to the recording clock."""
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.reader(f)
        if next(reader, []) != ['down_ms', 'up_ms', 'key']:
            raise ValueError('Expected down_ms,up_ms,key in each key log')
        events = sorted(tuple(map(int, row)) for row in reader)
    last = {}
    notes = []
    for start, end, key in events:
        if not (21 <= key <= 108 and last.get(key, 0) <= start < end <= duration * 1000):
            raise ValueError('Invalid key, overlapping press or timestamp outside the WAV')
        last[key] = end
        notes.append((start / 1000, key, None, (end - start) / 1000))
    return notes


def prepare_phone_pairs(recordings, output, holdout=False, exclude=()):
    """Offline only. Take one labelled attack per session before running either listener."""
    if output.exists() or Path(__file__).resolve().parents[1] in output.resolve().parents:
        raise ValueError('Choose a new private output directory outside the repository')
    sources = sorted(recordings.glob('*.wav'))
    if not sources or {p.stem for p in sources} != {p.stem for p in recordings.glob('*.csv')}:
        raise ValueError('Supply one .wav and matching .csv per session')
    seen = set()
    for prior in exclude:
        for row in json.loads((prior / 'manifest.json').read_text()):
            seen.update([row['path'], row['sha256'], row['sourceHash'], row['logHash']])
    records = []
    with TemporaryDirectory(dir=output.parent) as scratch:
        root = Path(scratch)
        (root / 'excerpts').mkdir()
        for path in sources:
            session = digest(path.stem.encode())
            with wave.open(str(path), 'rb') as wav:
                sr, count, channels = wav.getframerate(), wav.getnframes(), wav.getnchannels()
                if channels not in (1, 2) or wav.getsampwidth() != 2 or sr not in (44100, 48000):
                    raise ValueError('Use a mono or stereo PCM16 WAV at 44100 or 48000 Hz')
                notes = phone_notes(path.with_suffix('.csv'), count / sr)
                choices = list(attack_groups(notes, count / sr))
                if not choices:
                    raise ValueError('No eligible chord in session ' + session[:12])
                # Select by log alone. A rename or format conversion cannot reroll the target.
                token = digest(json.dumps(notes).encode())
                t, after, keys, held, _, _ = choices[int(token[:16], 16) % len(choices)]
                error, control = contrast(token, keys, held)
                source = hashlib.sha256()
                while block := wav.readframes(sr):
                    source.update(block)
                if wav.tell() != count:
                    raise ValueError('Truncated phone recording')
                first = round((t - 1.26) * sr)
                last = round((t + min(.79, after - .01)) * sr)
                wav.setpos(first)
                data = wav.readframes(last - first)
                if channels == 1:
                    data = b''.join(data[i:i+2] * 2 for i in range(0, len(data), 2))
            ids = {session, source.hexdigest(), digest(data), token}
            if ids & seen:
                raise ValueError('Reused phone session, key log, recording or excerpt')
            seen.update(ids)
            name = session + '.pcm'
            (root / 'excerpts' / name).write_bytes(data)
            records.append(dict(file=name, path=session, sourceHash=source.hexdigest(), sha256=digest(data), logHash=token,
                                split='test' if holdout else 'train', group='phone', sr=sr, onsetMs=1260,
                                kind='complete', keys=keys, held=held, control=control, error=error))
        (root / 'manifest.json').write_text(json.dumps(records, indent=2))
        root.rename(output)
    print(f'Prepared {len(records)} private phone pairs')


# David Roberts, Piano Triads Wavset, Kaggle version 13, CC0.
# These are isolated digital piano chords. Never use them for the
# independent performance gate or as a proxy for a phone microphone.
TRIADS_URL = ('https://www.kaggle.com/api/v1/datasets/download/'
              'davidbroberts/piano-triads-wavset?datasetVersionNumber=13')
TRIADS_HASH = '8826a6aadbc57793ff0c7e53adbd2b881ab2b6b6b5264172511c1e629b8eb830'


def digital_triads(root):
    import numpy as np
    from scipy.io import wavfile

    path = root / 'piano-triads-v13.zip'
    if not path.exists():
        with urlopen(TRIADS_URL, timeout=180) as response:
            raw = response.read(211840238)
        if digest(raw) != TRIADS_HASH:
            raise ValueError('Unexpected digital piano archive')
        path.write_bytes(raw)
        del raw
    elif digest(path.read_bytes()) != TRIADS_HASH:
        raise ValueError('Unexpected digital piano archive')

    # The author's octave 5 starts on middle C (MIDI 60).
    names = 'C Cs D Eb E F Fs G Gs A Bb B'.split()

    def pitch(note):
        name, octave = note.split('_')
        return 12 * int(octave) + names.index(name)

    seen = set()
    with zipfile.ZipFile(path) as archive:
        rows = csv.DictReader(archive.read('triads.csv').decode().splitlines())
        for row in rows:
            name = row['Chord']
            note, quality, octave, inversion = name.split('_')
            base = pitch(note + '_' + octave)
            expected = [base + 12 * int(inversion), base + (4 if quality == 'maj' else 3),
                        base + (6 if quality == 'dim' else 7)]
            notes = [pitch(row['Note' + str(i)]) for i in (1, 2, 3)]
            if notes != expected or min(notes) < 36 or max(notes) > 88:
                continue
            keys = sorted(notes)
            source = name + '.wav'
            error, control = contrast(source, keys, [])
            sr, audio = wavfile.read(io.BytesIO(archive.read('piano_triads/' + source)))
            if sr != 44100 or audio.shape != (3 * sr,) or not np.isfinite(audio).all():
                raise ValueError('Unexpected recording format in ' + source)
            start = np.flatnonzero(np.abs(audio) > .001)
            pcm = np.rint(audio * 32768).clip(-32768, 32767).astype('<i2')
            data = bytes(sr) + pcm.repeat(2).tobytes()  # prepend 250 ms of stereo PCM16 silence
            key = digest(data)
            if not len(start) or key in seen:
                raise ValueError('Silent or duplicate digital triad in ' + source)
            seen.add(key)
            yield dict(file=name + '.pcm', group=quality + ' ' + inversion, kind='complete',
                       keys=keys, sr=sr, error=error, control=control,
                       onsetMs=250 + round(1000 * int(start[0]) / sr)), data


# Riccardo Simionato, Piano Recordings Single Notes, Kaggle version 5,
# CC BY-SA 4.0. Use the recorded trichords only, never the summed samples.
DISK_URL = ('https://www.kaggle.com/api/v1/datasets/download/riccardosimionato/'
            'pianorecordingssinglenotes/Chords%2FDiskChordUpright_split.pickle?datasetVersionNumber=5')
DISK_HASH = 'd68a11e33c426a685f24fdc8d873fa6a10f94063e7e6c5dda3bd4b1352a83bc9'


def disklavier(root):
    import numpy as np
    from pickletools import genops
    path = root / 'DiskChordUpright_split.pickle'
    if not path.exists():
        with urlopen(DISK_URL, timeout=180) as response:
            raw = response.read(342726368)
        if digest(raw) != DISK_HASH:
            raise ValueError('Unexpected Disklavier archive')
        path.write_bytes(raw)
        del raw
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != DISK_HASH:
            raise ValueError('Check the cached Disklavier archive')

    # No pickle.load or object construction. Inspect only the key names
    # and references in the two label lists of the digest-pinned file.
    labels, pitches = [], {}
    names = 'C C# D D# E F F# G G# A A# B'.split()
    memo = 0
    with path.open('rb') as stream:
        for op, value, pos in genops(stream):
            if op.name == 'MEMOIZE':
                memo += 1
            if not (62784254 <= pos < 62785430 or 319685516 <= pos < 319685620):
                continue
            if op.name == 'SHORT_BINUNICODE':
                pitches[memo] = 12 * (int(value[-1]) + 1) + names.index(value[:-1])
                labels.append(pitches[memo])
            elif op.name == 'BINGET' and value in pitches:
                labels.append(pitches[value])
    if len(labels) != 119 * 3:
        raise ValueError('Expected 119 pitch triples')

    # In v5 the stored 36,000-sample clips are at 24 kHz. The studio
    # acquisition rate is 48 kHz. The first array in each split is y
    # (actual microphone), the second is y_sum (not used).
    sr = 24000
    for start, count, audio_at, pitch_at in [(0, 109, 162, 62786402), (109, 10, 313925458, 319685760)]:
        audio = np.memmap(path, '<f8', 'r', audio_at, shape=(count, 36000))
        ref = np.memmap(path, '<f8', 'r', pitch_at, shape=(count, 3))
        for i, wave in enumerate(audio):
            index = start + i
            keys = sorted(labels[3*index:3*index+3])
            if sorted(np.rint(69 + 12 * np.log2(ref[i] / 440)).astype(int)) != keys:
                raise ValueError('Inconsistent note labels')
            name = f'disk-{index:03d}'
            kind, control = contrast(name, keys, [])
            # Leave the level of every key intact. Add 250 ms of silence
            # so the stream is listening before the attack at clip start.
            pcm = np.rint(np.clip(wave, -1, 1) * 32767).astype('<i2')
            data = bytes(sr) + np.repeat(pcm, 2).tobytes()
            yield dict(file=name+'.pcm', group='upright', kind='complete', keys=keys, sr=sr, held=[],
                       error=kind, control=control, onsetMs=250), data


def melody_before(notes, chord, t):
    """The last separated melody note before the chord, if there is one."""
    for i in range(chord - 1, -1, -1):
        start, pitch = notes[i][:2]
        offset = start - (t - 1.26)
        if offset <= .32:
            break
        if offset >= .96 or not 36 <= pitch <= 88:
            continue
        if i and start - notes[i-1][0] < .18:
            continue
        after = notes[i+1][0] - start
        if after >= .24:
            return dict(onsetMs=round(1000 * offset), pitch=pitch,
                        adjacent=i+1 == chord)


def paired(root, split):
    from symusic import Score
    from random import Random
    archive = midi_archive(root)
    candidates = {}
    with zipfile.ZipFile(archive) as z:
        prefix = 'maestro-v3.0.0/'
        rows = csv.DictReader(io.TextIOWrapper(z.open(prefix + 'maestro-v3.0.0.csv')))
        for index, row in enumerate(rows):
            if row['split'] != split:
                continue
            score = Score.from_midi(z.read(prefix + row['midi_filename'])).to('second')
            if any(matches(score)):
                continue
            choices = list(attacks(score, float(row['duration'])))
            if choices:
                candidates[index] = (row['audio_filename'], choices)

    rng = Random({'train': 8127, 'validation': 7331, 'test': 9797}[split])
    indices = sorted(candidates)
    rng.shuffle(indices)
    for index in indices[:640]:
        path, choices = candidates[index]
        t, after, keys, held, repeated, melody = rng.choice(choices)
        name = f'{index}-{t}'
        kind, control = contrast(name, keys, held)
        header = read_range(path, 0, 1023)
        with wave.open(io.BytesIO(header)) as wav:
            if wav.getnchannels() != 2 or wav.getsampwidth() != 2:
                raise ValueError('Expected stereo PCM16')
            sr = wav.getframerate()
        offset = header.index(b'data') + 8
        first = offset + 4 * round(sr * (t - 1.26))
        last = offset + 4 * round(sr * (t + min(.79, after - .01))) - 1
        data = read_range(path, first, last)
        label = dict(file=name+'.pcm', path=path, split=split, t=t, sr=sr, keys=keys,
                     group=split, kind='complete', held=held, control=control, error=kind, onsetMs=1260)
        if split == 'train':
            label['repeated'] = repeated
            if melody:
                label['melody'] = melody
        yield label, data


# Time in seconds and candidate pitches from an independent spectrum inspection.
# These have NO reference MIDI. An agreement is a diagnostic only.
FIELD = {
    # xtrgamr, PIANO LOOP, CC BY 4.0, iPhone Voice Memos.
    '256684_4157918': [([55, 59], [2.465, 4.865, 7.315]), ([67], [1.275, 3.665, 8.565]), ([69], [6.145])],
    # DeVern, Old Piano - Somber Chords, CC0, unspecified phone.
    '427307_2866779': [([53, 57, 60, 64, 71], [2.255, 3.345, 11.155]),
                      ([45, 57, 60, 64], [19.035]), ([55, 59, 62], [24.075])],
    # starvingpony, Newcombe Piano 3, CC0, smartphone.
    '411801_3553350': [([45, 52], [11.985, 19.265, 43.185]), ([50], [15.695]),
                      ([48], [37.805]), ([59], [41.815])],
}
# Tesabob2001, Piano Keys C3-C6, CC0. Only the first four specifically
# mention an iPhone. The type of instrument in this pack is unconfirmed.
SINGLES = {54:203501, 58:203502, 66:203500, 78:203499, 48:203479, 60:203478, 64:203471,
           67:203492, 55:203493, 59:203463, 62:203472, 53:203468, 57:203458}


def phones(root, repeats=False):
    import numpy as np
    sr = 44100
    hashes = json.loads(Path(__file__).with_name('phone-previews.json').read_text())

    def read(key):
        src = root / (key.split('_')[0] + '.mp3')
        if not src.exists():
            with urlopen(f'https://cdn.freesound.org/previews/{key[:3]}/{key}-hq.mp3', timeout=90) as r:
                data = r.read()
            if digest(data) != hashes[key]:
                raise ValueError('Unexpected preview for ' + key)
            src.write_bytes(data)
        if digest(src.read_bytes()) != hashes[key]:
            raise ValueError('Check the cached preview for ' + key)
        raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(src),
                                       '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'])
        return np.frombuffer(raw, dtype='<f4')

    def clip(file, x, group, keys, kind, onset=260):
        data = np.repeat(np.rint(np.clip(x, -1, 1) * 32767).astype('<i2'), 2).tobytes()
        return dict(file=file, group=group, keys=keys, sr=sr, kind=kind, onsetMs=onset), data

    if not repeats:
        for source, events in FIELD.items():
            x = read(source)
            name = source.split('_')[0]
            for keys, times in events:
                for t in times:
                    yield clip(f'{name}-{t}.pcm', x[round((t-.26)*sr):round((t+.72)*sr)], name, keys, 'field')

    singles = {key: read(f'{number}_1622584') for key, number in SINGLES.items()}
    for group, keys in [('iPhone F#', [54, 58, 66, 78]), ('pack C', CHORDS['C']),
                        ('pack G', CHORDS['G'][1:]), ('pack F', CHORDS['F'][1:])]:
        if repeats:
            # Compare a repeat, a softer repeat and the same decaying
            # recording alone. The first strike is identical in all three.
            for prior in keys:
                for kind, gain in [('repeat', 1), ('soft', .3), ('omit', 0)]:
                    x = np.zeros(round(sr * 1.6))
                    first, chord = round(.38 * sr), round(.72 * sr)
                    x[first:first+len(singles[prior])] = singles[prior] * .15
                    for key in keys:
                        scale = gain if key == prior else 1
                        x[chord:chord+len(singles[key])] += singles[key] * (.15 * scale)
                    yield clip(f'{keys[0]}-{prior}-{kind}.pcm', x, group, keys, kind, 720)
            continue
        for n in (len(keys), len(keys)-1):
            for delay in (0, .12, -.12):
                x = np.zeros(round(sr * 1.1))
                for j, key in enumerate(keys[:n]):
                    start = round((.26 + max(0, delay if j else -delay)) * sr)
                    x[start:start+len(singles[key])] += singles[key] * .15
                yield clip(f'{keys[0]}-{delay}-{n}.pcm', x, group, keys, 'complete' if n == len(keys) else 'no top')


def piano_waves(names, sr, mono):
    import numpy as np
    folder = Path(__file__).resolve().parents[1] / 'samples'
    waves = {}
    # Web Audio examples use the first channel. Also test a mono downmix
    # to check how sensitive the outcome is to a different signal path.
    channels = ['-ac', '1'] if mono else ['-af', 'pan=mono|c0=c0']
    for key, name in names.items():
        raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(folder / (name + '.mp3')),
                                       *channels, '-ar', str(sr), '-f', 'f32le', '-'])
        waves[key] = np.frombuffer(raw, dtype='<f4')
    return waves


def octave_drills(root):
    """A single bass key followed by a two-hand octave, using the app samples."""
    import numpy as np
    sr = 44100
    names = {48: 'C3', 51: 'Ds3', 54: 'Fs3', 57: 'A3', 60: 'C4', 63: 'Ds4',
             66: 'Fs4', 69: 'A4', 72: 'C5', 75: 'Ds5'}
    for channel in ('mono', 'left'):
        waves = piano_waves(names, sr, mono=channel == 'mono')

        def strike(key, length):
            base = min(waves, key=lambda n: abs(n - key))
            times = np.arange(length) * 2**((key - base) / 12)
            x = np.interp(times, np.arange(len(waves[base])), waves[base], right=0)
            fade = round(.1 * sr)
            x[-fade:] *= np.linspace(1, 0, fade)
            return x * .4

        for low in range(48, 64):
            for offset in (0, 16):
                first = 250 + offset
                second = first + 680
                start, retry = (round(ms * sr / 1000) for ms in (first, second))
                length = round(.48 * sr)
                lower, upper = strike(low, length), strike(low + 12, length)
                for kind in ('together', 'soft', 'spread', 'no-upper', 'no-lower', 'held'):
                    samples = np.zeros(retry + round(.7 * sr))
                    lead = strike(low, retry - start + length) if kind == 'held' else lower
                    samples[start:start+len(lead)] += lead
                    if kind not in ('no-lower', 'held'):
                        samples[retry:retry+length] += lower
                    if kind != 'no-upper':
                        t = retry + (round(.09 * sr) if kind == 'spread' else 0)
                        samples[t:t+length] += upper * (10**(-9/20) if kind == 'soft' else 1)
                    pcm = np.rint(samples * 32767).clip(-32768, 32767).astype('<i2')
                    yield dict(file=f'{channel}-{low}-{offset}-{kind}.pcm', sr=sr, group=channel,
                               kind=kind, keys=[low, low + 12], onsetMs=first, nextMs=second), pcm.repeat(2).tobytes()


def inner_balance(root, interval):
    for mono in (True, False):
        yield from balance(root, interval=interval, mono=mono)


def octave_interruptions(root):
    """One simulated input fault per chord. The lower right-hand key varies."""
    import numpy as np
    sr = 44100
    names = {36:'C2', 45:'A2', 48:'C3', 51:'Ds3', 54:'Fs3', 57:'A3',
             60:'C4', 63:'Ds4', 66:'Fs4'}
    for channel in ('mono', 'left'):
        waves = piano_waves(names, sr, mono=channel == 'mono')
        for bass in range(36, 49):
            keys = [bass, bass+12, bass+16, bass+19]
            for fault, delay, at, size in [('lost', 4, 111, 128), ('silence', 12, 173, 512),
                                           ('repeat', 20, 207, 1024)]:
                onset = 650 + delay
                start = round(onset * sr / 1000)
                cut = start + round(at * sr / 1000)
                for mode in ('normal', 'soft', 'omit', 'held', 'restrike', 'quiet-restrike'):
                    samples = np.zeros(start + 3 * sr // 4)

                    def strike(key, t, gain=1):
                        base = min(waves, key=lambda n: abs(n-key))
                        wave = waves[base]
                        times = np.arange(len(samples)-t) * 2**((key-base)/12)
                        samples[t:] += gain * np.interp(times, np.arange(len(wave)), wave, right=0) / 4

                    # Keep the same ringing string in both the held control
                    # and its positive controls. Only the new strike differs.
                    if mode in ('held', 'restrike', 'quiet-restrike'):
                        strike(keys[1], start - round(.4 * sr))
                    for key in keys:
                        if key == keys[1] and mode in ('omit', 'held'):
                            continue
                        quiet = key == keys[1] and mode in ('soft', 'quiet-restrike')
                        strike(key, start, 10**(-9/20) if quiet else 1)
                    if fault == 'lost':
                        samples = np.delete(samples, slice(cut, cut+size))
                    elif fault == 'repeat':
                        samples[cut:cut+size] = samples[cut-size:cut]
                    else:
                        samples[cut:cut+size] = 0
                    pcm = np.rint(samples * 32767).clip(-32768, 32767).astype('<i2')
                    kind = mode if mode in ('omit', 'held') else 'complete'
                    yield dict(file=f'{channel}-{bass}-{fault}-{mode}.pcm', sr=sr, keys=keys,
                               group=f'{fault} {mode}', kind=kind, onsetMs=onset), pcm.repeat(2).tobytes()


def balance(root, *, interval=19, mono=True):
    """Test one right-hand key at normal level, 9 dB softer and absent."""
    import numpy as np
    channel = 'mono' if mono else 'left'
    sr = 44100
    waves = piano_waves({36:'C2', 45:'A2', 48:'C3', 51:'Ds3', 54:'Fs3', 57:'A3',
                         60:'C4', 63:'Ds4', 66:'Fs4'}, sr, mono=mono)
    for bass in range(36, 49):
        keys = [bass, bass+12, bass+16, bass+19]
        varied = bass + interval
        # Preserve the existing top-key control's exact one-second clips.
        inner = varied != keys[-1]
        for delay in range(0, 32, 8):
            start = round((250+delay) * sr / 1000)
            length = start + 3 * sr // 4 if inner else sr
            for group, gain in [('normal', 1), ('soft', 10**(-9/20)), ('absent', 0)]:
                samples = np.zeros(length)
                for key in keys:
                    base = min(waves, key=lambda n: abs(n-key))
                    times = np.arange(length-start) * 2**((key-base)/12)
                    wave = waves[base]
                    samples[start:] += np.interp(times, np.arange(len(wave)), wave, right=0) / 4 * (
                        gain if key == varied else 1)
                data = np.repeat(np.clip(np.rint(samples * 32767), -32768, 32767).astype('<i2'), 2).tobytes()
                name = f'{bass}-{group}-{delay}ms.pcm'
                if inner:
                    name = f'{channel}-{name}'
                    group = f'{channel} {group}'
                yield dict(file=name, group=group, keys=keys, sr=sr,
                           kind='complete' if gain else 'omit', onsetMs=250+delay), data


def tuning(root, mono=False, alignment_hz=None):
    """Same notes, source samples and interpolation as hearing-lab/examples.js."""
    import numpy as np
    sr = 44100
    names = {45:'A2', 48:'C3', 54:'Fs3', 57:'A3', 60:'C4', 63:'Ds4', 66:'Fs4'}
    waves = piano_waves(names, sr, mono)
    offsets = [0] if alignment_hz else range(-40, 41, 10)
    for name, keys in CHORDS.items():
        for variant in ('whole', 'top', 'omitted'):
            for cents in offsets:
                if variant == 'top' and cents == 0:
                    continue  # identical to the whole chord at zero
                samples = np.zeros(sr, dtype=np.float32)
                for key in (keys[:-1] if variant == 'omitted' else keys):
                    base = min(names, key=lambda n: abs(n-key))
                    shift = cents if variant != 'top' or key == keys[-1] else 0
                    speed = 2 ** ((key-base)/12 + shift/1200)
                    if alignment_hz:
                        speed *= alignment_hz / 440
                    wave = waves[base]
                    times = np.arange(sr - sr//4) * speed
                    samples[sr//4:] += np.interp(times, np.arange(len(wave)), wave, right=0) / 4
                data = np.repeat(np.rint(np.clip(samples, -1, 1) * 32767).astype('<i2'), 2).tobytes()
                if alignment_hz:
                    # Move the exact same strike across one 32 ms frame.
                    # Only the silence before it and the scoring time move.
                    for delay in range(0, 32, 2):
                        prefix = bytes(round(delay * sr / 1000) * 4)
                        yield dict(file=f'{name}-{variant}-{delay}ms.pcm',
                                   group=f'{name} {alignment_hz}Hz', keys=keys, sr=sr,
                                   kind='complete' if variant == 'whole' else 'omit',
                                   onsetMs=250+delay), prefix + data
                    continue
                yield dict(file=f'{name}-{variant}-{cents}.pcm', group=f'{variant} {cents:+d}c',
                           keys=keys, sr=sr, kind=name, onsetMs=250), data


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    sources = {'paired-train': (lambda root: paired(root, 'train'), 640),
               'paired-validation': (lambda root: paired(root, 'validation'), 125),
               'paired-test': (lambda root: paired(root, 'test'), 152),
               'disklavier': (disklavier, 119),
               'digital-triads': (digital_triads, 224),
               'octave-drills': (octave_drills, 384),
               'balance': (balance, 156),
               'octave-balance': (lambda root: inner_balance(root, 12), 312),
               'octave-interruptions': (octave_interruptions, 468),
               'middle-balance': (lambda root: inner_balance(root, 16), 312),
               'alignment': (lambda root: tuning(root, alignment_hz=440), 96),
               'alignment-432': (lambda root: tuning(root, alignment_hz=432), 96),
               'alignment-mono': (lambda root: tuning(root, mono=True, alignment_hz=440), 96),
               'phone-repeats': (lambda root: phones(root, repeats=True), 42),
               'maestro': (maestro, 71), 'phones': (phones, 42), 'tuning': (tuning, 78),
               'tuning-mono': (lambda root: tuning(root, mono=True), 78)}
    parser.add_argument('source', choices=[*sources, 'phone-pairs'])
    parser.add_argument('directory', type=Path, help='Use separate directories outside the published site')
    parser.add_argument('--recordings', type=Path, help='Private directory of aligned phone WAV and key CSV pairs')
    parser.add_argument('--holdout', action='store_true', help='Reserve previously unused phone sessions for testing')
    parser.add_argument('--exclude', type=Path, action='append', default=[], help='Previous phone-pairs output to exclude')
    args = parser.parse_args()
    root = args.directory
    if args.source == 'phone-pairs':
        if not args.recordings:
            parser.error('phone-pairs needs --recordings')
        prepare_phone_pairs(args.recordings, root, args.holdout, args.exclude)
        raise SystemExit
    if args.recordings or args.holdout or args.exclude:
        parser.error('Use --recordings, --holdout and --exclude only with phone-pairs')
    (root / 'excerpts').mkdir(parents=True, exist_ok=True)
    records = []
    prepare, expected = sources[args.source]
    for row, data in prepare(root):
        (root / 'excerpts' / row['file']).write_bytes(data)
        records.append(dict(row, sha256=digest(data)))
    if len(records) != expected:
        raise ValueError(f'Expected {expected} examples, found {len(records)}')
    (root / 'manifest.json').write_text(json.dumps(records, indent=2))
    print(f'Prepared {expected} {args.source} examples')
