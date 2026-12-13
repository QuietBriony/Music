#!/usr/bin/env python3
"""Rebuild the Tabasco native ensemble annotations from the shipped recordings.

CPU only. Needs ffmpeg, NumPy, SciPy and librosa. No audio export. Without
--write this only prints diagnostics. Use --baseline-ref with the original
commit after publication. Index-based decisions also store the original row.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy.signal import butter, find_peaks, sosfiltfilt
from scipy.ndimage import uniform_filter1d

ROOT = Path(__file__).resolve().parents[1]
SR = 22050
METHOD = 'arcb-ensemble-v1'
# Actual isolated native crunch strokes failed to improve agreement with
# both references at these indices. See docs/arcb-ensemble-20261213.json.
WITHHELD = {'hey': {3, 678}, 'human-fly': {509, 654}, 'i-got-a-feeling': {91, 1065}}


def decode(path):
    pcm = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path),
                                   '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'])
    x = np.frombuffer(pcm, '<f4').reshape(-1, 2)
    if not len(x) or not np.isfinite(x).all():
        raise ValueError(path)
    return x


def db(x):
    return 10 * np.log10(1e-14 + np.mean(x ** 2))


def onset(row):
    return row[0] * 16 + row[1]


def make_row(seconds, step, duration, note, velocity):
    t = round(seconds / step, 2)
    return [int(t // 16), round(t % 16, 2), round(duration / step, 2),
            int(note), round(float(velocity), 2)]


def quiet_notes(line, x, step, limit):
    # The old transcription maps even digital silence to a minimum velocity.
    # Protect short attacks, tails and either channel by testing the entire
    # note plus surrounding context. Never delete rows from the source score.
    result = []
    for i, row in enumerate(line['events']):
        if row[4] > .16:
            continue
        t = onset(row) * step
        y = x[max(0, round((t-.035)*SR)):round((t+row[2]*step+.035)*SR)]
        if len(y) and db(y) < limit and np.max(abs(y)) < 10**((limit+14)/20):
            result.append([i, row])
    return result


def spectrum(x):
    return np.linalg.norm(np.fft.rfft(x * np.hanning(len(x))[:, None], 8192, axis=0), axis=1)


def cosine(a, b):
    return float(a @ b / (np.linalg.norm(a)*np.linalg.norm(b) + 1e-12))


def partial_melody(song, paths, sources, step, offset):
    # Chants can be unpitched for most of a song. Require stable pYIN runs
    # with audible harmonics in the original. Do not fill unvoiced beats.
    import librosa
    rate, hop = SR // 2, 160
    x = np.frombuffer(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(paths['vocals']),
                     '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-']), '<f4')
    f0, _, prob = librosa.pyin(x, sr=rate, fmin=85, fmax=700, frame_length=1024,
                              hop_length=hop, resolution=.2)
    midi = librosa.hz_to_midi(f0)
    level = 20*np.log10(librosa.feature.rms(y=x, frame_length=512, hop_length=hop)[0]+1e-10)
    peak = float(np.percentile(level, 98))
    usable = np.isfinite(midi) & (level > max(-40, peak-20)) & (prob >= .045)
    bins = np.fft.rfftfreq(8192, 1/SR)
    events = []
    i = 0
    while i < len(f0):
        if not usable[i]:
            i += 1
            continue
        note = round(float(midi[i]))
        j = i + 1
        while j < len(f0) and usable[j] and abs(midi[j] - note) <= .62:
            j += 1
        start, duration = i * hop / rate, (j-i) * hop / rate
        prob_peak = np.max(prob[i:j])
        loud = float(np.percentile(level[i:j], 75))
        i = j
        if duration < .072 or prob_peak < .15 or loud < -37:
            continue
        centre = round((start + duration*.5)*SR)
        half = round(min(.075, duration*.5)*SR)
        if centre-half < offset:
            continue
        v, other, mix = [spectrum(sources[key][centre-half-d:centre+half-d])
                         for key, d in [('vocals', 0), ('other', 0), ('premix', offset)]]
        harmonic = bins / (440*2**((note-69)/12))
        mask = (abs(harmonic - np.round(harmonic)) < .12) & (harmonic > .8) & (harmonic < 7.5)
        if cosine(v[mask], mix[mask]) < .68 or np.linalg.norm(v[mask]) < .4*np.linalg.norm(other[mask]):
            continue
        vel = np.clip(.8 + (loud-peak)*.03, .24, .92)
        events.append(make_row(start, step, duration, note, vel))
    if events:
        # An isolated two-octave excursion in a narrow chant is often an
        # overtone. Withhold it rather than transposing it into the phrase.
        middle = np.median([r[3] for r in events])
        events = [row for row in events if abs(row[3] - middle) <= 9]
    print(song, 'supported chant notes', len(events), events[:2])
    return events


def envelope(x, low, high):
    sos = butter(3, [low, high], btype='bandpass', fs=SR, output='sos')
    power = np.mean(sosfiltfilt(sos, x, axis=0)**2, axis=1)
    return np.sqrt(np.maximum(0, uniform_filter1d(power, 221)[::110]))


def high_flux(x):
    # Independent time check for candidate hats. Stereo magnitude flux at
    # 4–10 kHz, with bounded batches and centres halfway between FFT frames.
    spectra = []
    for k in range(0, len(x)-511, 440000):
        frames = np.lib.stride_tricks.sliding_window_view(x[k:k+440402], 512, axis=0)[::110]
        fft = np.fft.rfft(frames*np.hanning(512), axis=2)
        spectra.append(np.linalg.norm(fft[:, :, 93:233], axis=1))
    flux = np.maximum(np.diff(np.concatenate(spectra), axis=0), 0).mean(axis=1)
    scale = np.percentile(flux, 85)
    peaks = find_peaks(flux, prominence=scale*.6, height=scale*.85, distance=10)[0]
    return (peaks*110+311)/SR


def cymbals(line, sources, step, offset):
    # Seek high-frequency attacks including simultaneous kick + hat.
    # Reject short broadband clicks and snare wire, and require a second
    # rise in the aligned, unseparated recording. Use the existing soft hat.
    h = envelope(sources['drums'], 6800, 10200)
    wire = envelope(sources['drums'], 1400, 4600)
    mix = envelope(sources['premix'], 6800, 10200)
    rise = np.maximum(0, h[3:] - h[:-3])
    if not np.any(rise > 0):
        return []
    threshold = np.percentile(rise[rise > 0], 92)
    peaks = find_peaks(rise, height=threshold, prominence=threshold*.65, distance=18)[0]+3
    limit = np.percentile(h, 94)
    rows = line['events']
    avoid = [onset(r)*step for r in rows if r[3] in (2, 3)]
    snares = [onset(r)*step for r in rows if r[3] == 1]
    counts = Counter(r[0] for r in rows)
    result = []
    for f in peaks:
        g = f - round(offset/110)
        if g < 12 or g+20 > len(mix) or f+20 > len(h):
            continue
        before = np.median(h[f-10:f-3])
        peak = np.max(h[f-1:f+5])
        decay = np.mean(h[f+5:f+15])
        if peak < max(.001, limit*.65, 2.2*before) or decay < max(peak*.22, before*1.2):
            continue
        if peak < np.max(wire[f-1:f+6])*.32:
            continue
        if np.max(mix[g-2:g+5]) < 1.45*np.median(mix[g-10:g-3]):
            continue
        first = f
        while first > f-4 and h[first-1] > before + .2*(peak-before):
            first -= 1
        t = first*110/SR
        if any(abs(t-time) < .085 for time in avoid):
            continue
        # A sustained, bright tail over a snare can contain a simultaneous
        # cymbal. Require much stronger evidence, and keep it underneath.
        snare = any(abs(t-time) < .085 for time in snares)
        if snare and (peak < np.max(wire[f-1:f+6])*.82 or decay < peak*.5):
            continue
        row = make_row(t, step, step, 2, np.clip(.32*peak/limit, .18, .36 if snare else .55))
        if counts[row[0]] < 24:
            result.append(row)
            counts[row[0]] += 1
            avoid.append(t)
    strikes = high_flux(sources['drums'])
    return [row for row in result if np.any(abs(strikes - onset(row)*step) <= .030)]


def chroma(spec):
    # Interpolated log-frequency peaks. Do not turn a bass drum or diffuse
    # distortion into harmony. Align the comparison to the same time span.
    freq = np.fft.rfftfreq(8192, 1/SR)
    ix = find_peaks(spec)[0]
    ix = ix[(freq[ix] > 115) & (freq[ix] < 1400)]
    out = np.zeros(12)
    if len(ix):
        note = 69 + 12*np.log2(freq[ix]/440)
        cents = abs(note - np.round(note))
        out = np.bincount(np.round(note).astype(int) % 12,
                          weights=spec[ix]*np.exp(-3*cents**2), minlength=12)
    return out / (np.linalg.norm(out)+1e-12)


def guitar(line, sources, step, offset):
    # Keep all previously reviewed single notes and measured chords.
    taken = {r[0] for r in line['attack_voicings']['attacks']}
    taken.update(r[0] for r in line.get('single_note_voicings', {}).get('entries', []))
    bars = {r[0] for r in line['harmonic_voicings']['bars']}
    result = []
    rows = line['events']
    for i, row in enumerate(rows):
        if i in taken or row[0] in bars:
            continue
        a = round((onset(row)*step+.013)*SR)
        b = min(a+round(.27*SR), round((onset(row)+row[2])*step*SR))
        if i+1 < len(rows):
            b = min(b, round(onset(rows[i+1])*step*SR))
        if a < offset or b-a < .135*SR:
            continue
        other = sources['other'][a:b]
        if db(other) < -37 or db(other) < db(sources['vocals'][a:b])+3:
            continue
        # A new power chord needs a strong tonic AND fifth, also in the
        # original. Disagreement between the attack and release is a veto.
        mix = chroma(spectrum(sources['premix'][a-offset:b-offset]))
        stem = chroma(spectrum(other))
        third = len(other)//3
        left, right = [chroma(spectrum(y)) for y in (other[:-third], other[third:])]
        def scores(v):
            return (v+.72*np.roll(v, -7))/np.hypot(1,.72)
        votes = [scores(v) for v in (stem, left, right, mix)]
        root = int(np.argmax(votes[0]))
        previous = row[3] % 12
        if root == previous or any(np.argmax(v) != root for v in votes):
            continue
        if min(stem[root], stem[(root+7)%12]) < .30 or mix[(root+7)%12] < .17:
            continue
        if votes[0][root] < .8 or votes[0][root]-np.partition(votes[0], -2)[-2] < .115:
            continue
        if votes[0][root]-votes[0][previous] < .22 or votes[-1][root]-votes[-1][previous] < .15:
            continue
        # Retain the register of the unannotated rock guitar.
        result.append([i, row, 48+root])
    return result


def render_metadata(data, song):
    base = ROOT/'presets'
    paths = {part: base/'tabasco-stems'/song/(part+'.mp3')
             for part in ('drums', 'bass', 'other', 'vocals')}
    paths['premix'] = base/'tabasco-premix'/(song+'.m4a')
    hashes = {part: sha256(p.read_bytes()).hexdigest() for part, p in paths.items()}
    if data['premix_reference']['sha256'] != hashes['premix']:
        raise ValueError('Original recording changed')
    bpm = data['drum_line']['bpm_fit']
    step = 15/bpm
    offset = round(data['premix_reference']['stem_offset_s']*SR)
    x = {part: decode(path) for part, path in paths.items()}
    meta = dict(method=METHOD, bpm_fit=bpm, source_sha256=hashes,
                hats=cymbals(data['drum_line'], x, step, offset),
                bass_rests=quiet_notes(data['bass_line'], x['bass'], step, -51),
                guitar_roots=[entry for entry in guitar(data['guitar_line'], x, step, offset)
                              if entry[0] not in WITHHELD.get(song, ())],
                melody_rests=[])
    added = {}
    if 'vocal_melody' in data:
        meta['melody_rests'] = quiet_notes(data['vocal_melody'], x['vocals'], step, -46)
    else:
        notes = partial_melody(song, paths, x, step, offset)
        if len(notes) >= 30 and np.median([r[4] for r in notes]) >= .3:
            added['vocal_melody'] = dict(granularity=16, bpm_fit=bpm, partial=True,
                source='pYIN on vocals.mp3 with premix and other harmonic checks', events=notes)
    meta['event_counts'] = {k: len(added.get(k, data.get(k, {})).get('events', []))
                            for k in ('drum_line', 'guitar_line', 'bass_line', 'vocal_melody')}
    added['ensemble_refinement'] = meta
    print(song, {k: len(v) for k, v in meta.items() if isinstance(v, list)}, flush=True)
    return added


def encode(raw, additions):
    # Keep the old transcriptions byte-for-byte, with one new annotation per line.
    lines = [raw[:raw.rindex('}')].rstrip()]
    for name, obj in additions.items():
        fields = []
        for key, value in obj.items():
            text = json.dumps(value, allow_nan=False)
            if isinstance(value, list) and value:
                text = '[\n   ' + ',\n   '.join(json.dumps(row, allow_nan=False) for row in value) + '\n  ]'
            fields.append(f'  "{key}": {text}')
        lines.append(f' "{name}": {{\n' + ',\n'.join(fields) + '\n }')
    return ',\n'.join(lines)+'\n}\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--song')
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--baseline-ref')
    args = parser.parse_args()
    ref = None
    if args.baseline_ref:
        ref = subprocess.check_output(['git', 'rev-parse', '--verify', '--end-of-options',
             args.baseline_ref+'^{commit}'], cwd=ROOT, text=True).strip()
    paths = sorted((ROOT/'presets').glob('drum-frames-tabasco-*.json'))
    if args.song and not any(p.stem == 'drum-frames-tabasco-' + args.song for p in paths):
        parser.error('Unknown Tabasco song')
    for path in paths:
        song = path.stem.removeprefix('drum-frames-tabasco-')
        if args.song and args.song != song:
            continue
        raw = (subprocess.check_output(['git', 'show', ref+':presets/'+path.name], cwd=ROOT).decode()
               if ref else path.read_text('utf8'))
        data = json.loads(raw)
        if 'ensemble_refinement' in data:
            raise ValueError('Use the original --baseline-ref to reproduce')
        added = render_metadata(data, song)
        updated = encode(raw, added)
        if args.write:
            if path.read_text('utf8') not in (raw, updated):
                raise ValueError(f'{path.name}: refusing to overwrite unrelated changes')
            path.write_text(updated, 'utf8')
        elif ref and json.loads(updated) != json.loads(path.read_text('utf8')):
            raise ValueError(f'{path.name}: derived score differs')


if __name__ == '__main__':
    main()
