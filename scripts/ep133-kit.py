#!/usr/bin/env python3
"""Offline, append-only sample-kit preparation. Never opens or writes a device.

Audio and private recipes belong outside every Git checkout. Uses installed
FFmpeg plus Python's standard library; machine gate is shared with the worker.
"""
from __future__ import annotations

import argparse
from array import array
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import wave

ROOT = Path(__file__).resolve().parents[1]
RATE = 46875
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*\Z")


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def write_json(path, value):
    with Path(path).open("x", encoding="utf-8") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2, allow_nan=False)
        stream.write("\n")


def sha(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def outside_git(path):
    path = Path(path).resolve()
    if any((parent / ".git").exists() for parent in [path, *path.parents]):
        raise ValueError("audio/kit destination must be outside every Git checkout")
    return path


def number(value, lower, upper, label):
    if isinstance(value, bool) or not isinstance(value, (float, int)):
        raise ValueError(f"{label}: expected a number")
    if not math.isfinite(value) or not lower <= value <= upper:
        raise ValueError(f"{label}: outside {lower}..{upper}")
    return value


def local_file(value, base):
    if not isinstance(value, str) or "://" in value or value.startswith(("\\\\", "//")):
        raise ValueError("only local file paths are accepted")
    path = (base / value).resolve()
    if not path.is_file():
        raise ValueError(f"missing local input: {path}")
    return path


def validate_recipe(recipe, base):
    if recipe.get("schema_version") != 1:
        raise ValueError("unknown recipe schema")
    for key in ("kit_id", "parent_work_id"):
        if not SLUG.fullmatch(recipe.get(key, "")):
            raise ValueError(f"invalid {key}")
    if not isinstance(recipe.get("intent"), str) or not recipe["intent"].strip():
        raise ValueError("intent is required")
    bpm = number(recipe.get("bpm"), 20, 300, "bpm")
    beats = number(recipe.get("beats_per_bar"), 1, 16, "beats_per_bar")
    sources = {}
    for name, source in recipe["sources"].items():
        path = local_file(source["path"], base)
        if sha(path) != source["sha256"]:
            raise ValueError(f"source hash mismatch: {name}")
        with wave.open(str(path), "rb") as wav:
            duration = wav.getnframes() / wav.getframerate()
            if wav.getnchannels() not in (1, 2) or wav.getsampwidth() not in (2, 3, 4):
                raise ValueError("input must be mono/stereo PCM WAV")
        sources[name] = {"path": str(path), "sha256": source["sha256"], "seconds": duration}
    entries = recipe["entries"]
    if not 1 <= len(entries) <= 12:
        raise ValueError("a first-pass kit must contain 1..12 sounds")
    seen = set()
    for entry in entries:
        sample_id = entry["sample_id"]
        if not SLUG.fullmatch(sample_id) or sample_id in seen:
            raise ValueError("duplicate or invalid sample_id")
        seen.add(sample_id)
        if entry["kind"] not in ("loop", "chop", "one-shot", "phrase"):
            raise ValueError("unknown sample kind")
        source = sources[entry["source"]]
        start = number(entry["start_seconds"], 0, source["seconds"], "start")
        duration = number(entry["seconds"], 0.02, 30, "seconds")
        if start + duration > source["seconds"] + 1e-7:
            raise ValueError("crop extends beyond source; refusing silent padding")
        number(entry.get("gain_db", 0), -24, 24, "gain_db")
        number(entry.get("fade_ms", 2), 0, min(50, duration * 250), "fade_ms")
        if entry["kind"] == "loop":
            bars = number(entry.get("bars"), 0.25, 8, "bars")
            if abs(duration - bars * beats * 60 / bpm) > 1 / RATE:
                raise ValueError("loop duration does not match bars/BPM")
    return sources


def pcm_info(path):
    with wave.open(str(path), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, RATE):
            raise ValueError("expected 46875 Hz mono PCM16 transfer file")
        frames = wav.getnframes()
        data = wav.readframes(frames)
    samples = array("h", data)
    if sys.byteorder != "little":
        samples.byteswap()
    peak = max(map(abs, samples), default=0)
    if not peak or peak >= 32767:
        raise ValueError(f"silent or clipped transfer file: {path}")
    rms = math.sqrt(sum(x * x for x in samples) / len(samples))
    return {"frames": frames, "seconds": frames / RATE, "peak_dbfs": 20 * math.log10(peak / 32768),
            "rms_dbfs": 20 * math.log10(rms / 32768), "bytes": Path(path).stat().st_size,
            "sha256": sha(path)}, data


def ffmpeg_run(executable, arguments):
    subprocess.run([executable, "-hide_banner", "-loglevel", "error", "-nostdin", "-n", *arguments],
                   check=True, timeout=90, capture_output=True)


def build(recipe_path, destination, ffmpeg):
    recipe_path = Path(recipe_path).resolve()
    recipe = read_json(recipe_path)
    sources = validate_recipe(recipe, recipe_path.parent)
    destination = outside_git(destination)
    # No --force: previous versions and partial attempts always survive.
    if destination.exists():
        raise ValueError("destination already exists; choose a new version")
    destination.mkdir(parents=True)
    transfer = destination / "transfer"
    transfer.mkdir()
    review = destination / "review"
    review.mkdir()
    entries, preview_data, cursor = [], bytearray(), 0
    for index, spec in enumerate(recipe["entries"], 1):
        duration = spec["seconds"]
        frames = round(duration * RATE)
        fade = spec.get("fade_ms", 2) / 1000
        filters = (f"atrim=start={spec['start_seconds']}:duration={duration},asetpts=PTS-STARTPTS,"
                   f"volume={spec.get('gain_db', 0)}dB,"
                   f"afade=t=in:st=0:d={fade},afade=t=out:st={duration-fade}:d={fade},"
                   f"aresample={RATE},atrim=end_sample={frames}")
        filename = f"{index:02d}_{spec['sample_id']}.wav"
        target = transfer / filename
        ffmpeg_run(ffmpeg, ["-i", sources[spec["source"]]["path"], "-af", filters,
                           "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", str(target)])
        metrics, data = pcm_info(target)
        if metrics["frames"] != frames:
            raise ValueError("FFmpeg crop length mismatch")
        entries.append({**spec, "slot": f"A{index:02d}", "slot_meaning": "proposed_pad_only_not_library_slot",
                        "file": filename, "path": f"transfer/{filename}", "channels": 1,
                        "source_path": sources[spec["source"]]["path"],
                        "source_sha256": sources[spec["source"]]["sha256"], **metrics,
                        "preview_start_seconds": cursor / RATE})
        preview_data.extend(data)
        # RATE is odd: use whole PCM16 frames for the approximately 0.5 s gap.
        preview_data.extend(bytes((RATE // 2) * 2))
        cursor = len(preview_data) // 2
    with wave.open(str(review / "audition.wav"), "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes(preview_data)
    ffmpeg_run(ffmpeg, ["-i", str(review / "audition.wav"), "-ar", "48000", "-c:a", "aac",
                       "-b:a", "160k", "-movflags", "+faststart", str(review / "audition.m4a")])
    # Make the bundled recipe replayable from the packet's new directory.
    # Relative paths were relative to the INPUT recipe, not the output packet.
    saved_recipe = {**recipe, "sources": {
        name: {**recipe["sources"][name], "path": source["path"]}
        for name, source in sources.items()
    }}
    write_json(destination / "recipe.json", saved_recipe)
    (destination / "preparation-source.py").write_bytes(Path(__file__).read_bytes())
    record = {"schema_version": 1, "kit_id": recipe["kit_id"], "backup_before_transfer": None,
              "installed_os": None, "operator": None, "observed_at": None,
              "placements": [{"sample_id": e["sample_id"], "status": "prepared",
                              "library_slot": None, "project": None, "group": None, "pad": None,
                              "transferred_at": None, "heard_at": None, "note": ""} for e in entries],
              "captures": [], "adoption": "undecided"}
    write_json(destination / "device-record.json", record)
    manifest = {"schema_version": 2, "kind": "ep133_original_kit", "complete": True,
                "created_at": datetime.now(timezone.utc).isoformat(), "kit_id": recipe["kit_id"],
                "parent_work_id": recipe["parent_work_id"], "intent": recipe["intent"],
                "bpm": recipe["bpm"], "beats_per_bar": recipe["beats_per_bar"],
                "format": {"sample_rate_hz": RATE, "sample_format": "PCM16 mono WAV"},
                "device_policy": "offline preparation only; no device access, transfer or audition performed",
                "script_sha256": sha(__file__), "recipe_sha256": sha(destination / "recipe.json"),
                "ffmpeg_version": subprocess.run([ffmpeg, "-version"], capture_output=True, text=True,
                                                  timeout=10, check=True).stdout.splitlines()[0],
                "entries": entries, "total_pcm_bytes": sum(e["frames"] * 2 for e in entries),
                "review": [{"path": f"review/{name}", "sha256": sha(review / name)}
                           for name in ("audition.wav", "audition.m4a")],
                "limitations": recipe.get("limitations", [])}
    # Manifest is the completion marker; failed attempts have no complete manifest.
    (destination / "ep133-transfer-pack.md").write_text(render_notes(manifest), encoding="utf-8")
    write_json(destination / "ep133-transfer-manifest.json", manifest)
    verify(destination)
    return manifest


def render_notes(manifest):
    lines = [f"# {manifest['kit_id']} — EP-133素材キット", "", manifest["intent"], "",
             f"親作品ID: `{manifest['parent_work_id']}` / {manifest['bpm']} BPM", "",
             "## 最初に聴く・遊ぶ", "", "[素材を収録順に聴く](review/audition.m4a) / [WAV](review/audition.wav)",
             "試聴は素材を順番に並べたもの。曲でもEP-133の演奏録音でもありません。",
             "まずドラムループのどちらか1つ。断片で置き換え、低音か上物を1つ追加する。全部同時に鳴らさない。",
             "配置は候補だけ。本体の既存グループAへ上書きする指示ではありません。", "",
             "| 候補 | 音・用途 | 長さ | 試聴開始秒 |", "|---|---|---|---|"]
    for entry in manifest["entries"]:
        lines.append(f"| {entry['slot']} | [{entry['sample_id']}]({entry['path']}) — {entry.get('note', entry['kind'])} | "
                     f"{entry['seconds']:.3f}秒 | {entry['preview_start_seconds']:.3f} |")
    lines += ["", "## 再現・管理", "", "- `recipe.json`: 切り出し元、hash、区間、gain、fade。元WAVは変更しない。",
              "- `ep133-transfer-manifest.json`: 完成したファイルとhash、音量測定、候補配置。変更しない。",
              "- `preparation-source.py`: 作成処理のソース保存（監査用）。単独起動せずMusicの道具を使う。",
              "- `device-record.json`: 実際の転送と配置、演奏録音との対応を人が記入。最初はすべて未転送。",
              "- 音を変えるときはrecipeを別版へコピーし、新しいkit_idと出力フォルダで作る。",
              "- 持ち出す時はフォルダ全体をコピー。移動先で `ep133-kit.py verify --pack <folder>`。",
              "- このフォルダはprivate。公開許可、Drive同期、別PC到着を意味しない。", "",
              "## 転送・録音は人の操作", "",
              "1. 接続するPCと本体OS、現在の空きsample番号とproject/group/padを確認。",
              "2. 現在の本体を手動バックアップし、保存先・確認日をdevice-recordへ記入。古いbackupで代用しない。",
              "3. 本人が選んだ少数のWAVだけを公式EP Sample Toolで手動転送。ブラウザ許可も本人操作。",
              "4. 実際のsample番号と配置、転送日を記入。鳴らして確認した後だけ `heard_on_device` にする。",
              "5. 録音は実配線・入力・レベルを確認して人が開始。capturesへ保存し、kit_idとtakeを対応づける。",
              "6. 採用は別判断。ファイル検証の合格を、聴感や本体動作の合格にしない。", "",
              "公式: https://teenage.engineering/apps/ep-sample-tool", "", "## 制約", ""]
    lines += [f"- {note}" for note in manifest["limitations"]]
    return "\n".join(lines) + "\n"


def verify(pack):
    pack = Path(pack).resolve()
    manifest = read_json(pack / "ep133-transfer-manifest.json")
    if manifest.get("schema_version") != 2 or manifest.get("complete") is not True:
        raise ValueError("not a complete v2 kit; legacy packs are not silently upgraded")
    if sha(pack / "recipe.json") != manifest["recipe_sha256"]:
        raise ValueError("recipe changed; build a new kit version")
    if sha(pack / "preparation-source.py") != manifest["script_sha256"]:
        raise ValueError("preparation source snapshot mismatch")
    for entry in [*manifest["entries"], *manifest["review"]]:
        path = (pack / entry["path"]).resolve()
        if not path.is_relative_to(pack) or sha(path) != entry["sha256"]:
            raise ValueError("unsafe path or artifact hash mismatch")
        if entry in manifest["entries"]:
            info, _ = pcm_info(path)
            if info["frames"] != entry["frames"]:
                raise ValueError("frame count mismatch")
    record = read_json(pack / "device-record.json")
    if record.get("schema_version") != 1 or record.get("kit_id") != manifest["kit_id"]:
        raise ValueError("device record belongs to another kit")
    expected = {entry["sample_id"] for entry in manifest["entries"]}
    rows = record["placements"]
    if len(rows) != len(expected) or {row["sample_id"] for row in rows} != expected:
        raise ValueError("device record sample IDs differ from manifest")
    for row in rows:
        state = row["status"]
        actual = ("library_slot", "project", "group", "pad", "transferred_at", "heard_at")
        if state == "prepared":
            if any(row.get(key) is not None for key in actual):
                raise ValueError("prepared is not a verified device placement")
        elif state in ("transferred", "heard_on_device"):
            if not all(record.get(key) for key in ("backup_before_transfer", "installed_os", "operator", "observed_at")):
                raise ValueError("transfer requires manually recorded backup/OS/operator/date")
            if any(row.get(key) in (None, "") for key in actual[:-1]):
                raise ValueError("actual placement and transfer date are required")
            if state == "heard_on_device" and not row.get("heard_at"):
                raise ValueError("audible confirmation date is required")
        else:
            raise ValueError("unknown device state")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    prepare = sub.add_parser("build")
    prepare.add_argument("--recipe", type=Path, required=True)
    prepare.add_argument("--output", type=Path, required=True)
    check = sub.add_parser("verify")
    check.add_argument("--pack", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "build":
        spec = importlib.util.spec_from_file_location("worker_pipeline", ROOT / "scripts/worker-gaming-pipeline.py")
        worker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(worker)
        worker._assert_machine_command("ep133-pack")
        manifest = build(args.recipe, args.output, worker.resolve_ffmpeg())
    else:
        manifest = verify(args.pack)
    print(json.dumps({"kit_id": manifest["kit_id"], "files": len(manifest["entries"]),
                      "result": "file_checks_passed_not_device_verification"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
