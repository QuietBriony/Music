"""Synthetic files only. No playback, device calls, network or personal inputs."""
from array import array
import copy
import importlib.util
import json
import math
from pathlib import Path
import shutil
import tempfile
import unittest
import wave

SPEC = importlib.util.spec_from_file_location("ep133_kit", Path(__file__).parents[1] / "ep133-kit.py")
kit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(kit)


class KitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="ep133-kit-test-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.source = self.root / "source.wav"
        with wave.open(str(self.source), "wb") as wav:
            wav.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
            wav.writeframes(array("h", [int(4000 * math.sin(i * 2 * math.pi * 220 / 8000))
                                        for i in range(32000)]).tobytes())
        self.recipe = {"schema_version": 1, "kit_id": "test-kit-v1", "parent_work_id": "test-work",
                       "intent": "fixture", "bpm": 120, "beats_per_bar": 4,
                       "sources": {"drums": {"path": "source.wav", "sha256": kit.sha(self.source)}},
                       "entries": [{"sample_id": "drum-loop", "source": "drums", "kind": "loop",
                                    "start_seconds": 1, "seconds": 2, "bars": 1, "fade_ms": 2}]}

    def validate(self):
        return kit.validate_recipe(self.recipe, self.root)

    def build(self):
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            self.skipTest("installed ffmpeg required for synthetic conversion integration test")
        path = self.root / "recipe.json"
        kit.write_json(path, self.recipe)
        output = self.root / "kit"
        return output, kit.build(path, output, ffmpeg)

    def test_valid_recipe(self):
        self.assertEqual(self.validate()["drums"]["seconds"], 4)

    def test_wrong_hash(self):
        self.recipe["sources"]["drums"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "hash"):
            self.validate()

    def test_crop_beyond_end(self):
        self.recipe["entries"][0]["start_seconds"] = 3
        with self.assertRaisesRegex(ValueError, "beyond"):
            self.validate()

    def test_loop_length(self):
        self.recipe["entries"][0]["bars"] = 2
        with self.assertRaisesRegex(ValueError, "BPM"):
            self.validate()

    def test_invalid_numbers(self):
        for value in (float("nan"), float("inf"), True, -1):
            with self.subTest(value=value):
                self.recipe["bpm"] = value
                with self.assertRaises(ValueError):
                    self.validate()

    def test_duplicate_and_path_ids(self):
        self.recipe["entries"].append(copy.deepcopy(self.recipe["entries"][0]))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.validate()
        self.recipe["entries"].pop()
        self.recipe["entries"][0]["sample_id"] = "../../escape"
        with self.assertRaises(ValueError):
            self.validate()

    def test_no_network_source(self):
        for value in ("https://example.com/source.wav", "//server/source.wav", "\\\\server\\source.wav"):
            self.recipe["sources"]["drums"]["path"] = value
            with self.assertRaisesRegex(ValueError, "local"):
                self.validate()

    def test_refuse_git_output_and_existing_folder(self):
        (self.root / ".git").mkdir()
        with self.assertRaisesRegex(ValueError, "Git"):
            kit.outside_git(self.root / "out")
        # No recursive cleanup outside TemporaryDirectory's generated fixture root.

    def test_roundtrip_portable_and_no_overwrite(self):
        output, manifest = self.build()
        self.assertEqual(manifest["entries"][0]["frames"], kit.RATE * 2)
        record = kit.read_json(output / "device-record.json")
        self.assertEqual(record["placements"][0]["status"], "prepared")
        self.assertIsNone(record["placements"][0]["library_slot"])
        with self.assertRaisesRegex(ValueError, "already exists"):
            kit.build(self.root / "recipe.json", output, shutil.which("ffmpeg"))
        copied = self.root / "copied"
        shutil.copytree(output, copied)
        saved_recipe = kit.read_json(copied / "recipe.json")
        self.assertEqual(Path(saved_recipe["sources"]["drums"]["path"]), self.source)
        reproduced = kit.build(copied / "recipe.json", self.root / "reproduced", shutil.which("ffmpeg"))
        self.assertEqual(reproduced["entries"][0]["sha256"], manifest["entries"][0]["sha256"])
        self.source.rename(self.root / "source-unavailable.wav")
        self.assertEqual(kit.verify(copied)["kit_id"], "test-kit-v1")

    def test_tamper_and_fabricated_status_rejected(self):
        output, manifest = self.build()
        path = output / "device-record.json"
        record = kit.read_json(path)
        record["placements"][0]["status"] = "heard_on_device"
        path.write_text(json.dumps(record), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "backup"):
            kit.verify(output)
        record["placements"][0]["status"] = "prepared"
        record["placements"][0]["library_slot"] = 10
        path.write_text(json.dumps(record), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "prepared"):
            kit.verify(output)
        record["placements"][0]["library_slot"] = None
        path.write_text(json.dumps(record), encoding="utf-8")
        (output / manifest["entries"][0]["path"]).write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "hash"):
            kit.verify(output)

    def test_legacy_does_not_become_verified(self):
        output = self.root / "legacy"
        output.mkdir()
        kit.write_json(output / "ep133-transfer-manifest.json", {"entries": []})
        with self.assertRaisesRegex(ValueError, "legacy"):
            kit.verify(output)


if __name__ == "__main__":
    unittest.main()
