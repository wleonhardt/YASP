import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
for (const workflow of ["ci", "knip", "lint-strict"]) {
  test(workflow + " preserves advisory and capture failures", () => {
    const body = readFileSync(join(root, ".github/workflows", workflow + ".yml"), "utf8");
    const step = body.match(
      /continue-on-error: true\n +shell: bash\n +run: (bash scripts\/advisory-summary\.sh .+)/
    );
    assert.ok(step);
    const tmp = mkdtempSync(join(tmpdir(), "advisory-"));
    const summary = join(tmp, "summary");
    try {
      for (const bin of ["npm", "npx"]) {
        writeFileSync(join(tmp, bin), '#!/bin/sh\necho fixture >&2\nexit "$CODE"\n', { mode: 0o755 });
      }
      for (const [code, capture] of [
        [0, 0],
        [1, 0],
        [42, 0],
        [0, 7],
        [42, 7],
      ]) {
        if (capture) {
          writeFileSync(join(tmp, "tee"), "#!/bin/sh\ncat\nexit 7\n", { mode: 0o755 });
        }
        writeFileSync(summary, "");
        const result = spawnSync("bash", ["-eo", "pipefail", "-c", step[1]], {
          cwd: root,
          env: { PATH: tmp + ":/usr/bin:/bin", CODE: String(code), GITHUB_STEP_SUMMARY: summary },
          encoding: "utf8",
        });
        const report = readFileSync(summary, "utf8");
        assert.equal(result.status, code || capture, result.stderr);
        assert.equal(report.includes("Clean"), !code && !capture);
        assert.match(report, capture ? /capture failed/ : /fixture/);
        if (code && !capture) assert.match(report, new RegExp("returned " + code));
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
}
