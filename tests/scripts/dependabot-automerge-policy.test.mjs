// Policy tests for .github/workflows/dependabot-automerge.yml.
//
// The eligibility logic lives inline in the workflow (it must stay
// metadata-only and never check out PR code), so this test extracts the
// github-script body from the YAML and runs it against mocked inputs. It
// guards the security-relevant rules: what may and may not be auto-merged.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const workflowPath = fileURLToPath(
  new URL("../../.github/workflows/dependabot-automerge.yml", import.meta.url)
);
const workflow = readFileSync(workflowPath, "utf8");

function extractEvaluateScript(source) {
  const lines = source.split("\n");
  const stepIndex = lines.findIndex((line) => line.includes("name: Evaluate conservative eligibility"));
  assert.notEqual(stepIndex, -1, "evaluate step not found");
  const scriptIndex = lines.findIndex((line, index) => index > stepIndex && /^\s*script: \|\s*$/.test(line));
  assert.notEqual(scriptIndex, -1, "evaluate script block not found");

  const indent = lines[scriptIndex].match(/^\s*/)[0].length;
  const body = [];
  for (const line of lines.slice(scriptIndex + 1)) {
    if (line.trim() !== "" && line.match(/^\s*/)[0].length <= indent) break;
    body.push(line);
  }
  return body.join("\n");
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const evaluateScript = new AsyncFunction(
  "github",
  "context",
  "core",
  "process",
  extractEvaluateScript(workflow)
);

function dep(name, { type = "direct:development", update = "version-update:semver-minor" } = {}) {
  return { dependencyName: name, dependencyType: type, updateType: update };
}

const TYPE_PRIORITY = ["direct:production", "direct:development", "indirect"];
const UPDATE_PRIORITY = [
  "version-update:semver-major",
  "version-update:semver-minor",
  "version-update:semver-patch",
];

// Mirrors how dependabot/fetch-metadata derives its aggregate outputs: the
// highest-priority value present wins and unknown values are ignored.
function aggregate(values, priority) {
  return priority.find((value) => values.includes(value)) ?? "";
}

async function evaluate({
  dependencies,
  ecosystem = "npm",
  group = "",
  files = ["package.json", "package-lock.json"],
  pr = {},
  dependenciesJson,
}) {
  const outputs = {};
  const summary = {
    addHeading: () => summary,
    addCodeBlock: () => summary,
    addRaw: () => summary,
    write: async () => {},
  };
  const core = { setOutput: (key, value) => (outputs[key] = value), summary };
  const github = {
    paginate: async () => files.map((filename) => ({ filename })),
    rest: { pulls: { listFiles: () => {} } },
  };
  const context = {
    repo: { owner: "wleonhardt", repo: "YASP" },
    payload: { pull_request: { number: 1, draft: false, labels: [], body: "", title: "bump", ...pr } },
  };
  const env = {
    PACKAGE_ECOSYSTEM: ecosystem,
    DEPENDENCY_NAMES: dependencies.map((dependency) => dependency.dependencyName).join(", "),
    DEPENDENCY_TYPE: aggregate(
      dependencies.map((dependency) => dependency.dependencyType),
      TYPE_PRIORITY
    ),
    UPDATE_TYPE: aggregate(
      dependencies.map((dependency) => dependency.updateType),
      UPDATE_PRIORITY
    ),
    DEPENDENCY_GROUP: group,
    UPDATED_DEPENDENCIES_JSON: dependenciesJson ?? JSON.stringify(dependencies),
  };

  await evaluateScript(github, context, core, { env });
  return outputs;
}

describe("Dependabot auto-merge policy", () => {
  describe("single-dependency PRs (unchanged behavior)", () => {
    it("allows a devDependency minor update", async () => {
      const result = await evaluate({ dependencies: [dep("prettier")] });
      assert.equal(result.eligible, "true", result.reason);
    });

    it("rejects a major update", async () => {
      const result = await evaluate({
        dependencies: [dep("prettier", { update: "version-update:semver-major" })],
      });
      assert.equal(result.eligible, "false");
    });

    it("rejects a non-security production dependency update", async () => {
      const result = await evaluate({ dependencies: [dep("ws", { type: "direct:production" })] });
      assert.equal(result.eligible, "false");
    });

    it("rejects a denylisted dependency, including the dev-group exemptions", async () => {
      for (const name of ["vitest", "eslint-plugin-jsx-a11y", "vite"]) {
        const result = await evaluate({ dependencies: [dep(name)] });
        assert.equal(result.eligible, "false", name);
        assert.match(result.reason, /denylist/);
      }
    });

    it("allows a GitHub Actions patch update outside the deploy workflows", async () => {
      const result = await evaluate({
        ecosystem: "github-actions",
        dependencies: [
          dep("actions/checkout", { type: "direct:production", update: "version-update:semver-patch" }),
        ],
        files: [".github/workflows/ci.yml"],
      });
      assert.equal(result.eligible, "true", result.reason);
    });
  });

  describe("grouped PRs", () => {
    const devGroup = [
      dep("prettier"),
      dep("knip", { update: "version-update:semver-patch" }),
      dep("globals"),
    ];

    it("allows a grouped npm PR when every dependency is a devDependency patch/minor", async () => {
      const result = await evaluate({ dependencies: devGroup, group: "dev" });
      assert.equal(result.eligible, "true", result.reason);
    });

    it("rejects a group that contains a major update", async () => {
      const result = await evaluate({
        dependencies: [...devGroup, dep("jsdom", { update: "version-update:semver-major" })],
        group: "dev",
      });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /jsdom/);
    });

    it("rejects a group that contains a production dependency", async () => {
      const result = await evaluate({
        dependencies: [...devGroup, dep("ws", { type: "direct:production" })],
        group: "production",
      });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /not a devDependency: ws/);
    });

    it("rejects a grouped production PR even when it is a security update", async () => {
      const result = await evaluate({
        dependencies: [
          dep("ws", { type: "direct:production" }),
          dep("ioredis", { type: "direct:production" }),
        ],
        group: "production",
        pr: { labels: [{ name: "security" }] },
      });
      assert.equal(result.eligible, "false");
    });

    it("rejects a group that contains a denylisted dependency", async () => {
      for (const name of ["vite", "typescript", "eslint", "@eslint/js", "@typescript-eslint/parser"]) {
        const result = await evaluate({ dependencies: [...devGroup, dep(name)], group: "dev" });
        assert.equal(result.eligible, "false", name);
        assert.match(result.reason, /denylist hit/);
      }
    });

    it("allows Vitest and ESLint plugins inside a qualifying dev group", async () => {
      const result = await evaluate({
        dependencies: [
          ...devGroup,
          dep("vitest"),
          dep("eslint-plugin-jsx-a11y"),
          dep("eslint-plugin-react-hooks"),
        ],
        group: "dev",
      });
      assert.equal(result.eligible, "true", result.reason);
    });

    it("still rejects a major Vitest or ESLint plugin update in a dev group", async () => {
      for (const name of ["vitest", "eslint-plugin-react-hooks"]) {
        const result = await evaluate({
          dependencies: [...devGroup, dep(name, { update: "version-update:semver-major" })],
          group: "dev",
        });
        assert.equal(result.eligible, "false", name);
      }
    });

    it("does not apply the dev-group exemption when the group does not qualify", async () => {
      const result = await evaluate({
        dependencies: [dep("vitest"), dep("ws", { type: "direct:production" })],
        group: "production",
      });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /denylist hit: vitest/);
    });

    it("rejects a group whose dependency has no update type instead of ignoring it", async () => {
      const result = await evaluate({
        dependencies: [...devGroup, dep("tsx", { update: "" })],
        group: "dev",
      });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /not a patch\/minor update: tsx/);
    });

    it("rejects an indirect dependency in a group", async () => {
      const result = await evaluate({
        dependencies: [...devGroup, dep("semver", { type: "indirect" })],
        group: "dev",
      });
      assert.equal(result.eligible, "false");
    });

    it("rejects a multi-dependency PR that is not a Dependabot group", async () => {
      const result = await evaluate({ dependencies: devGroup, group: "" });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /without a Dependabot group/);
    });

    it("fails closed when per-dependency metadata is missing or unparseable", async () => {
      for (const dependenciesJson of ["", "not json", "{}", JSON.stringify(devGroup.slice(0, 2))]) {
        const result = await evaluate({ dependencies: devGroup, group: "dev", dependenciesJson });
        assert.equal(result.eligible, "false", `metadata: ${dependenciesJson}`);
      }
    });

    it("rejects a grouped GitHub Actions PR", async () => {
      const result = await evaluate({
        ecosystem: "github-actions",
        dependencies: [dep("actions/checkout"), dep("actions/setup-node")],
        group: "actions",
        files: [".github/workflows/ci.yml"],
      });
      assert.equal(result.eligible, "false");
    });

    it("rejects a dev group that touches cdk/", async () => {
      const result = await evaluate({
        dependencies: [dep("@types/node"), dep("aws-cdk")],
        group: "dev",
        files: ["cdk/package.json", "cdk/package-lock.json"],
      });
      assert.equal(result.eligible, "false");
      assert.match(result.reason, /risky path/);
    });
  });
});
