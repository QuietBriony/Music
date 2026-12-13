#!/usr/bin/env python3
"""Measure the existing seven recordings for Band Room's live arrangement.

The score's fractional coordinates already contain performance timing. Never
swing or warp them a second time. An independent pulse guides accents, picking
and the optional click. All output is timing, playing and balance data.
Requires ffmpeg, NumPy and SciPy. Run without --write to verify the release.
"""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, uniform_filter1d
from scipy.signal import butter, find_peaks, sosfiltfilt
from scipy.sparse import diags
from scipy.sparse.linalg import spsolve

ROOT = Path(__file__).resolve().parents[1]
PRESETS = ROOT / 'presets'
DEST = PRESETS / 'arcb-groove'
SR = 24000
HOP = 120
FPS = SR // HOP
INSTRUMENTALS = {'tabasco', 'electric-sheep'}


def read(path, digest):
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f'Audio reference changed: {path.name}')
    pcm = subprocess.check_output(['ffmpeg', '-v', 'error', '-nostdin', '-i', str(path),
                                   '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'])
    x = np.frombuffer(pcm, '<f4')
    if not np.isfinite(x).all() or len(x) < SR:
        raise ValueError(path)
    return x


def rms_db(x):
    return 10 * np.log10(np.mean(x*x) + 1e-12)


def trim(x, target):
    blocks = x[:len(x)//6000*6000].reshape(-1, 6000)
    level = 10 * np.log10(np.mean(blocks**2, axis=1) + 1e-12)
    return round(float(np.clip(target-np.percentile(level, 90), -8, 6)), 2)


def envelope(x, lo, hi):
    sos = butter(3, [lo, hi], fs=SR, btype='bandpass', output='sos')
    band = sosfiltfilt(sos, x).reshape(-1)
    return np.sqrt(np.maximum(0, uniform_filter1d(band**2, HOP*2)[::HOP]))


def rise(env, delay=3):
    change = np.maximum(0, env - np.roll(env, delay))
    change[:delay] = 0
    return change / max(1e-5, np.percentile(change, 99.5))


def onset(r, step):
    return (r[0]*16+r[1])*step


def strongest(env, i, a, b):
    return float(np.max(env[max(0, i+a):max(0, i+b)], initial=0))


def attacks(drums, mix, offset):
    # A kick, a snare and a stick closing the hat can land together.
    # Work in separate bands rather than choosing one label per frame.
    drum_bands = [(38, 128), (150, 310), (720, 3650), (6400, 10700)]
    body, head, wire, metal = [envelope(drums, *band) for band in drum_bands]
    air = envelope(mix, 6000, 10800)
    snap = envelope(mix, 115, 315)
    mix_bass = envelope(mix, 38, 128)
    env = [body, head, wire, metal]
    low, mid, high, top = [rise(y) for y in env]
    backbeat = np.sqrt(mid * (.65*high+.35*top))
    return env, [low, backbeat, top], [mix_bass, snap, air], round(offset*FPS)


def expressive_drums(data, features, step, drums):
    env, peaks, comparison, off = features
    level = [np.percentile(x, 98) for x in env]
    rows = data['drum_line']['events'] + data['ensemble_refinement']['hats']
    # For the scored hits keep their exact observed time. Correct loud
    # cross-talk, e.g. a bright metallic click mistaken for a backbeat.
    original = []
    for row in sorted(rows, key=lambda r: onset(r, step)):
        t, cls, v = onset(row, step), row[3], row[4]
        i = round(t*FPS)
        low, skin, rattle, top = [strongest(x, i, -3, 9) / a for x, a in zip(env, level)]
        body, head, air = [strongest(x, i, -4, 7) for x in peaks]
        if cls == 0:
            v *= np.clip(.44 + .47*low, .36, 1.02)
        elif cls == 1:
            if skin < .26 and top > .45 and head < .22:
                cls, v = 2, min(.65, v*.76)
            else:
                v *= np.clip(.18 + .51*skin + .25*rattle, .23, 1.07)
        elif cls == 2:
            v = np.clip(.54*v+.28*top, .07, .85)
        elif cls == 3:
            v = min(.88, .6*v + .30*top)
        original.append((t, cls, float(np.clip(v, .06, 1))))
    used = Counter(int(t/step/16) for t, _, _ in original)
    positions = {j: [t for t, k, _ in original if (k == j or (j == 2 and k == 3))]
                 for j in range(3)}
    added = []
    for cls, response in enumerate(peaks):
        # Add only attacks supported by an independent rise before separation.
        ref = rise(comparison[cls])
        candidates = find_peaks(response, height=[.39, .41, .18][cls],
                                prominence=[.23, .25, .11][cls], distance=13)[0]
        for i in sorted(candidates, key=lambda n: -response[n]):
            i = int(i)
            t = (i - 1.2)/FPS
            bar = int(t/step/16)
            if t < 0 or t >= data['performance_duration_s'] or used[bar] >= 24:
                continue
            if any(abs(t-u) < (.085 if cls != 1 else .074) for u in positions[cls]):
                continue
            # A kick's upper harmonics can also excite the snare detector,
            # and a loud backbeat can excite the kick band. Don't stack them.
            if cls in (0, 1) and any(abs(t-u) < .058 for u in positions[1-cls]):
                continue
            if strongest(ref, i-off, -4, 5) < [.19, .23, .12][cls]:
                continue
            # The bright edge of a snare alone is not a cymbal. A simultaneous
            # metal layer needs an audible tail outside the wire transient.
            if cls == 2:
                snare = strongest(peaks[1], i, -5, 5)
                if snare > .24 and (response[i] < .52 or strongest(env[3], i, 7, 14) < level[3]*.45):
                    continue
            v = min([.8, .65, .56][cls], [.60, .51, .41][cls] * response[i]**.55)
            added.append((t, cls, float(v)))
            positions[cls].append(t)
            used[bar] += 1
    # A reclassified skin strike can coincide with a separate hat row.
    last = {}
    hits = []
    for t, k, v in sorted(original + added):
        ms = round(t*1000)
        velocity = int(round(v*100))
        if k in last and ms-last[k][0] < 35:
            last[k][2] = max(last[k][2], velocity)
            continue
        last[k] = [ms, k, velocity]
        hits.append(last[k])

    # Measure the cymbal ring *after* the transient. A short bright snare
    # is different from a half-open hat even if both have the same peak.
    # A fourth column selects the articulation, without adding a second
    # synthetic hit or moving the first one. Tom runs need evidence of a
    # low pitched shell in a cluster of nominal snare strikes.
    snare_ms = np.array([t for t, k, _ in hits if k == 1])

    def shell_pitch(ms):
        pos = int(ms * SR / 1000)
        part = drums[pos+SR//200:pos+round(SR*.091)]
        if len(part) < SR*.054:
            return 0
        spectrum = np.abs(np.fft.rfft(part*np.hanning(len(part)), 8192))
        hz = np.fft.rfftfreq(8192, 1/SR)
        band = (hz >= 85) & (hz < 350)
        return hz[band][np.argmax(spectrum[band])]

    # The snare on one recording can be pitched like the rack tom on
    # another. Compare each roll with the strong backbeats in its own take.
    pitches = {t: shell_pitch(t) for t in snare_ms}
    strong = [pitches[t] for t, k, v in hits if k == 1 and v > 68 and 123 <= pitches[t] < 235]
    usual = np.median(strong) if strong else 168
    for hit in hits:
        ms, k, velocity = hit
        i = round(ms * FPS / 1000)
        attack = [strongest(x, i, -3, 8)/ref for x, ref in zip(env, level)]
        low, head, wires, peak = attack
        articulation = 0
        if k == 2:
            def tail(a, b):
                chunk = env[3][i+a:i+b]
                return np.median(chunk)/level[3] if len(chunk) else 0
            after, ring = tail(7, 18), tail(19, 32)
            if after > .31 and ring > .23 and peak > .38:
                if after > .68 and ring > .53 and peak > .83 and head < .75:
                    articulation = 3
                elif after > .46 and ring > .32:
                    articulation = 2
                else:
                    articulation = 1
            if head > .84 and wires > .92:
                velocity *= .70
            elif articulation:
                velocity *= np.clip(.93 + .17*peak + .11*ring, .93, 1.24)
        elif k == 1:
            in_roll = np.count_nonzero(np.abs(snare_ms - ms) <= 235) > 1
            if in_roll and wires < 1.1 and head > .29 and low < 1.35:
                pitch = pitches[ms]
                # With a damper on the tom, the second mode may dominate.
                if 85 <= pitch < min(164, usual*.90) and wires < head*1.1:
                    articulation = 1 if pitch > 138 else 2 if pitch > 112 else 3
                elif 248 <= pitch < 342 and low > .14 and wires < head*1.08:
                    articulation = 1 if pitch > 302 else 2 if pitch > 270 else 3
            velocity *= np.clip(.70+.17*head+.07*wires, .68, 1.08)
        elif k == 0:
            velocity *= np.clip(.46+.28*low+.065*wires, .57, 1.05)
        hit[2] = int(np.clip(round(velocity), 5, 100))
        hit.append(articulation)
    return hits


def pulse_map(data, features, bass, guitar):
    # Dynamic programming on the original recording timeline. A local
    # tempo prior keeps the grid moving through rests without adding hits.
    _, (low, back, top), _, _ = features
    length = min(map(len, (low, bass, guitar)))
    x = (.81*np.minimum(low[:length], 1.3) + 1.12*np.minimum(back[:length], 1.3)
         + .19*np.minimum(top[:length], 1.2) + .4*np.minimum(bass[:length], 1)
         + .29*np.minimum(guitar[:length], 1))
    x = gaussian_filter1d(x, 2.3)
    x /= max(.01, np.percentile(x, 99))
    period = FPS * 60 / data['drum_line']['bpm_fit']
    delay = np.arange(round(period*.80), round(period*1.20)+1)
    penalty = np.log(delay/period)**2 * 44
    best = np.zeros(length)
    prev = np.zeros(length, dtype=int)
    for i in range(length):
        score = best[np.maximum(0, i-delay)] - penalty
        k = np.argmax(score)
        prev[i] = i-delay[k]
        best[i] = score[k]+min(2., x[i])
    i = length - 1 - int(np.argmax(best[-round(period):][::-1]))
    path = []
    while i >= 0:
        path.append(i)
        i = int(prev[i])
    path = np.array(path[::-1])
    # Low-confidence gaps interpolate between surrounding local landmarks.
    w = .025+np.minimum(2, x[path])**2
    n = len(w)
    d = diags([1., -2., 1.], [0, 1, 2], shape=(n-2, n))
    fit = spsolve((diags(w) + 5*d.T@d).tocsc(), w*path)
    guide = np.rint(np.maximum(0, fit-1.2)*1000/FPS).astype(int)
    strength = (low[path]-.64*back[path])
    phase = int(np.argmax([np.sum(strength[i::4]) for i in range(4)]))
    return guide.tolist(), phase

def measured_bass(data, x, full_mix, step, offset):
    rows = data['bass_line']['events']
    omitted = {i for i, _ in data['ensemble_refinement']['bass_rests']}
    count = Counter(r[0] for r in rows)
    support = np.ones(len(x)//480, bool)
    for i, row in enumerate(rows):
        if i in omitted:
            continue
        t = onset(row, step)
        a = max(0, int((t-.045)*50))
        b = round((t+step*row[2]+.055)*50)
        support[a:b] = False
    # Look for sustained, missing bass fundamentals. Require a single peak
    # supported both in the separated bass and in the original mix.
    def estimate(y, i):
        centre = i*480
        clip = y[centre-1920:centre+1920]
        if len(clip) != 3840:
            return -1
        power = np.abs(np.fft.rfft(clip*np.hanning(3840), 16384))
        k = int(25+power[25:135].argmax())
        if power[k] < 6 or power[k] < .28*np.linalg.norm(power[20:205]):
            return -1
        a, b, c = power[k-1:k+2]
        hz = (k+.5*(a-c)/(a-2*b+c+1e-12))*SR/16384
        return 69+12*np.log2(hz/440)
    f0 = np.full(len(support), -1.)
    for i in np.flatnonzero(support):
        tone = estimate(x, i)
        if tone >= 26 and abs(tone-estimate(full_mix, i-round(offset*50))) < .55:
            f0[i] = tone
    changes = np.r_[0, np.flatnonzero(np.abs(np.diff(f0)) > .65)+1, len(f0)]
    added = []
    for i, k in zip(changes, changes[1:]):
        t = i/50
        bar = int(t/(16*step))
        if k-i < 7 or f0[i] < 0 or count[bar] >= 16:
            continue
        centre = np.median(f0[i:k])
        if np.ptp(f0[i:k]) > 1.1 or abs(centre-round(centre)) > .39:
            continue
        amp = rms_db(x[i*480:k*480])
        if amp < -35:
            continue
        v = int(np.clip(55+(amp+24)*1.8, 30, 79))
        added.append([int(i*20), int((k-i)*20), round(float(centre)), v])
        count[bar] += 1
    return added


def bass_touches(data, bass, step):
    # Keep written holds. In the space after each one, use measured energy
    # to distinguish a short finger release from a ringing string.
    rows = data['bass_line']['events']
    level = gaussian_filter1d(envelope(bass, 35, 320), 3.)
    loud = max(1e-6, np.percentile(level, 96))
    result = []
    for i, row in enumerate(rows):
        start = onset(row, step)
        end = start+max(.5, row[2])*step
        next_note = onset(rows[i+1], step) if i+1 < len(rows) else len(bass)/SR
        first = max(0, round(FPS*start))
        last = min(len(level), round(FPS*min(end, start+.22)))
        attack = np.percentile(level[first:last], 72) if last > first else 0
        # Preserve the player's relative dynamics and reduce noise beneath
        # the quietest notes. Estimate the gain separately from the pitch.
        scale = np.clip(.74+.54*min(1.3, attack/loud)-.25*row[4], .66, 1.17)
        gap = min(1.4, next_note-end)
        tail = 1400
        if gap > .09:
            x = level[round(FPS*end):round(FPS*(end+gap))]
            low = x < max(attack*.27, loud*.092)
            if len(x) >= 9:
                quiet = np.flatnonzero(np.convolve(low.astype(int), np.ones(9), mode='valid') == 9)
                if len(quiet):
                    tail = min(1400, int(quiet[0])*5+80)
        result.append([int(round(scale*100)), tail])
    return result


def guitar_harmony(data, guitar, step):
    # Keep doubled strings in a register supported by the performance,
    # including single notes. Don't supply a major third to an ambiguous riff.
    events = data['guitar_line']['events']
    f = np.fft.rfftfreq(8192, 1/SR)
    bands = np.flatnonzero((f > 83) & (f < 1750))
    pitch = 69+12*np.log2(f[bands]/440)
    rounded = np.round(pitch).astype(int)
    weights = np.exp(-.5*((pitch-rounded)/.23)**2)
    result = []
    for i, row in enumerate(events):
        start = onset(row, step)
        stop = min(start+.31, onset(events[i+1], step) if i+1 < len(events) else start+.24)
        chunk = guitar[round((start+.007)*SR):round(stop*SR)]
        if len(chunk) < 1520 or rms_db(chunk) < -43:
            result.append([])
            continue
        spectrum = np.abs(np.fft.rfft(chunk*np.hanning(len(chunk)), 8192)[bands])
        power = np.bincount(rounded, weights=spectrum**2*weights, minlength=96)
        peak = np.max(power)
        notes = []
        for n in np.argsort(-power)[:9]:
            if n < 40 or n > 77 or power[n] < .12*peak:
                continue
            if any((n-a) % 12 in (0, 1, 11) for a in notes):
                continue
            notes.append(int(n))
            if len(notes) >= 3:
                break
        result.append(sorted(notes))
    return result


def guitar_touch(data, guitar, strings, step):
    # Note-level expression only. The outgoing hand can close a chord early.
    # A bend belongs to a stable, isolated upper string. Reuse neither the
    # waveform nor the contour of a nearby voice or a different string.
    rows = data['guitar_line']['events']
    env = gaussian_filter1d(envelope(guitar, 88, 4200), 2.)
    normal = max(1e-5, float(np.percentile(env, 91)))
    window = np.hanning(1680)
    out = []
    for i, row in enumerate(rows):
        start = onset(row, step)
        end = min(start+1.5, onset(rows[i+1], step) if i+1 < len(rows) else len(guitar)/SR)
        local = env[round(start*FPS):round(end*FPS)]
        attack = max(local[:24], default=0)
        pressure = int(np.clip(round(67 + 30*min(1.6, attack/normal)), 60, 112))
        release = 0
        if len(local) > 23:
            quiet = local[10:] < max(attack*.23, normal*.068)
            clean = np.flatnonzero(np.convolve(quiet.astype(int), np.ones(9), mode='valid') == 9)
            if len(clean):
                release = int(10+clean[0])*5 + 36
        bend = []
        if len(strings[i]) == 1 and strings[i][0] >= 54 and attack > .13*normal:
            hz = 440*2**((strings[i][0]-69)/12)
            for frame in range(12):
                t = frame*.045
                if start+t+.076 > end or (release and t*1000+60 > release):
                    break
                pos = round((start+t+.006)*SR)
                clip = guitar[pos:pos+len(window)]
                if len(clip) != len(window):
                    break
                power = np.abs(np.fft.rfft(clip*window, 8192))[:750]
                centre = hz*8192/SR
                a, b = int(.935*centre), int(1.065*centre)+1
                k = a + np.argmax(power[a:b])
                if k in (a, b-1) or power[k] < .59*np.max(power[26:]):
                    break
                left, middle, right = power[k-1:k+2]
                interp = k+.5*(left-right)/(left-2*middle+right+1e-10)
                cents = round(1200*np.log2(interp/centre))
                if abs(cents)>87 or (bend and abs(cents-bend[-1])>41):
                    break
                bend.append(cents)
        if len(bend) < 3 or max(bend)-min(bend) < 8:
            bend = []
        out.append([pressure, release, bend])
    return out


def read_guide(path):
    with path.open(encoding='utf-8-sig') as file:
        rows = list(csv.DictReader(file))
    if len(rows) != 832 or [int(r['quarter_index']) for r in rows] != list(range(-35, 797)):
        raise ValueError('Expected the full original performance grid, not an arrangement')
    # The first pickup and final tail have no confident musical pulse.
    return [round(1000*float(row['time_s'])) for row in rows[3:800]], 0


def score_key(data):
    # A fast revision check for index-aligned rows, including corrections
    # that change a single pitch but leave count, tempo and recording intact.
    value = 2166136261
    for name in ('drum_line', 'bass_line', 'guitar_line', 'vocal_melody'):
        events = data.get(name, {}).get('events', [])
        value = ((value ^ len(events)) * 16777619) & 0xffffffff
        for row in events:
            for field in row:
                value = ((value ^ int(field * 10000 + .5)) * 16777619) & 0xffffffff
    return value


def derive(path, guide):
    data = json.loads(path.read_text('utf-8'))
    song = data['song_id'].removeprefix('tabasco-')
    hashes = data['ensemble_refinement']['source_sha256']
    stem = PRESETS / 'tabasco-stems' / song
    if (song in INSTRUMENTALS) == bool(data.get('vocal_melody')):
        raise ValueError('Unexpected vocal assignment')
    mix = read(PRESETS/'tabasco-premix'/(song+'.m4a'), hashes['premix'])
    drums, bass, guitar = [read(stem/(part+'.mp3'), hashes[part])
                           for part in ('drums', 'bass', 'other')]
    offset = data['premix_reference']['stem_offset_s']
    bpm = data['drum_line']['bpm_fit']
    step = 15/bpm
    features = attacks(drums, mix, offset)
    if song == 'under-the-moon':
        # Rounding a supplied 832-point full-performance timing guide to
        # milliseconds. A shorter arrangement has a different time base.
        if guide:
            beats, phase = read_guide(guide)
        else:
            beats, phase = json.loads((DEST/(song+'.json')).read_text('utf-8'))['beats_ms'], 0
        if len(beats) != 797 or abs(beats[32]-13996) > 2 or abs(beats[-1]-301256) > 2:
            raise ValueError('Original timing landmarks do not match')
    else:
        beats, phase = pulse_map(data, features, rise(envelope(bass, 43, 239)),
                                 rise(envelope(guitar, 600, 3600)))
    if not all(220 < j-i < 790 for i, j in zip(beats, beats[1:])):
        raise ValueError('Implausible pulse')
    hits = expressive_drums(data, features, step, drums)
    added = measured_bass(data, bass, mix, step, offset)
    notes = guitar_harmony(data, guitar, step)
    gain = {'other': trim(guitar, -17)}
    if song not in INSTRUMENTALS:
        gain['vocals'] = trim(read(stem/'vocals.mp3', hashes['vocals']), -16)
    result = dict(version=1, song=song, score_key=score_key(data), premix=hashes['premix'], bpm=bpm,
                  length_ms=round(1000*data['performance_duration_s']), trim_db=gain,
                  downbeat=phase, beats_ms=beats, drums=hits, bass=added,
                  bass_touch=bass_touches(data, bass, step), strings=notes,
                  guitar_touch=guitar_touch(data, guitar, notes, step))
    print(song, 'beats', len(beats), 'hits', len(hits), 'max/bar',
          max(Counter(int(a/1000/step/16) for a, *_ in hits).values()),
          'sustain, fills', [sum(k == n and a > 0 for _, k, _, a in hits) for n in [2, 1]],
          'extra bass', len(added), 'balance', gain, flush=True)
    return result


def encode(data):
    lines = []
    for key, values in data.items():
        dump = lambda obj: json.dumps(obj, separators=(',', ':'), allow_nan=False)
        if isinstance(values, list) and len(values) > 16:
            chunks = [dump(values[k:k+16])[1:-1] for k in range(0, len(values), 16)]
            text = '[\n    '+',\n    '.join(chunks)+'\n  ]'
        else:
            text = dump(values)
        lines.append('  '+dump(key)+': '+text)
    return '{\n'+',\n'.join(lines)+'\n}\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--moon-guide', type=Path, help='Optional original performance CSV for Under the Moon')
    parser.add_argument('--song')
    args = parser.parse_args()
    if args.write:
        DEST.mkdir(exist_ok=True)
    paths = sorted(PRESETS.glob('drum-frames-tabasco-*.json'))
    if args.song:
        paths = [p for p in paths if p.stem == 'drum-frames-tabasco-'+args.song]
    if not paths:
        parser.error('No matching songs')
    for path in paths:
        data = derive(path, args.moon_guide)
        target = DEST/(data['song']+'.json')
        if args.write:
            target.write_text(encode(data), encoding='utf-8')
        elif data != json.loads(target.read_text(encoding='utf-8')):
            raise ValueError(f'{target.name} differs from the recorded input')
