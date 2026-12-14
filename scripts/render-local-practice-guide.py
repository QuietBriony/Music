"""Render a quiet melody or rhythm guide from a local, owner-supplied score."""
import argparse
import json
import wave
from pathlib import Path

import numpy as np

RATE = 22050


def main():
    if not __debug__:
        raise RuntimeError('Run without -O so input validation remains enabled.')
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("bank", type=Path)
    cli.add_argument("song")
    cli.add_argument("output", type=Path)
    cli.add_argument("--rhythm", action="store_true", help="use dry timing ticks instead of melody")
    args = cli.parse_args()
    bank = args.bank.resolve(strict=True)
    output = args.output.resolve()
    root = Path(__file__).resolve().parents[1]
    if output.is_relative_to(root) or any((parent / ".git").exists() for parent in output.parents):
        cli.error("Save the private guide outside Git worktrees.")
    if output.exists() or output.suffix.lower() != ".wav":
        cli.error("Choose a new WAV file.")
    if bank.stat().st_size > 16 * 1024 * 1024:
        cli.error("Score file is too large.")
    try:
        data = json.loads(bank.read_text(encoding="utf-8"))
        assert data["format"] == "band-room-english/1" and data["rate"] == RATE
        duration = float(data["full"][args.song])
        assert 1 <= duration <= 420
        sections = sorted((r for r in data["regions"] if r["song"] == args.song), key=lambda r: r["start"])
        assert 1 < len(sections) <= 64
        notes = []
        last = 0
        for region in sections:
            assert last <= region["start"] < region["end"] <= duration
            last = region["start"]
            assert len(region["lines"]) == 2
            for line in region["lines"]:
                assert 1 <= len(line) <= 16
                for note in line:
                    start, end = float(note["start"]), float(note["end"])
                    assert last <= start < end <= region["end"] and .12 <= end-start <= 12
                    hz = np.array(note["pitch"], dtype=float)
                    assert 3 <= hz.size <= 1204 and np.isfinite(hz).all() and np.all((hz >= 75) & (hz <= 680))
                    notes.append((start, end, hz))
                    last = end
            last = region["end"]
    except (AssertionError, KeyError, TypeError, ValueError, OverflowError):
        cli.error("Use a valid full-song score with in-range timing and pitch.")
    audio = np.zeros(round(duration * RATE), dtype=np.float64)
    last_end = 0
    for start, end, hz in notes:
        lo, hi = round(start * RATE), round(end * RATE)
        assert lo >= last_end
        last_end = hi
        n = min(hi-lo, round(.054*RATE)) if args.rhythm else hi-lo
        t = np.arange(n) / RATE
        pitch = np.full(n, 720.) if args.rhythm else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, hz.size), hz)
        phase = 2*np.pi*np.cumsum(pitch) / RATE
        env = np.minimum(1, t/.013) * np.minimum(1, (t[-1]-t)/.041)
        tone = np.sin(phase) + .12*np.sin(2*phase)
        audio[lo:lo+n] = .22*env*tone
    assert np.isfinite(audio).all() and 0 < max(abs(audio)) < .28
    with output.open("xb") as fifo, wave.open(fifo, "wb") as result:
        result.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        result.writeframes(np.rint(audio*32767).astype("<i2").tobytes())
    print(f"{len(sections)} sections, {len(notes)} note cues, {len(audio)/RATE:.3f} s")


if __name__ == "__main__":
    main()
