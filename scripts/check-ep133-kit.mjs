// Offline fixture regressions; no device, playback or network access.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("..", import.meta.url));
const result = spawnSync("python", ["-X", "utf8", "-m", "unittest", "discover", "-s", "scripts/tests", "-p", "test_ep133_kit.py", "-v"], {
  cwd, encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024
});
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
if (result.error) console.error(result.error.message);
process.exit(result.status === 0 && !result.error ? 0 : 1);
