const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const test = require("node:test");
const download = require("../pull-request-validation-downloader");

function fixture(conclusion, artifacts = []) {
  const failures = [];
  const outputs = [];
  return {
    runID: 123,
    context: {
      repo: { owner: "tupleapp", repo: "community-triggers" },
      payload: { workflow_run: { conclusion } },
    },
    core: {
      setFailed: (message) => failures.push(message),
      setOutput: (...output) => outputs.push(output),
    },
    github: {
      rest: {
        actions: {
          listWorkflowRunArtifacts: async () => ({ data: { artifacts } }),
          downloadArtifact: async ({ artifact_id }) => {
            assert.equal(artifact_id, 456);
            return { data: Buffer.from("validation results") };
          },
        },
      },
    },
    failures,
    outputs,
  };
}

test("makes a validation artifact available to the commenter", async (t) => {
  const cwd = process.cwd();
  const directory = mkdtempSync(join(tmpdir(), "validation-results-"));
  t.after(() => {
    process.chdir(cwd);
    rmSync(directory, { recursive: true, force: true });
  });
  process.chdir(directory);
  const args = fixture("failure", [{ name: "validation-results.json", id: 456 }]);

  await download(args);

  assert.equal(readFileSync("validation-results.zip", "utf8"), "validation results");
  assert.deepEqual(args.outputs, [["found", true]]);
  assert.deepEqual(args.failures, []);
});

test("does not fail when successful validation produces no artifact", async () => {
  const args = fixture("success");

  await download(args);

  assert.deepEqual(args.outputs, []);
  assert.deepEqual(args.failures, []);
});

test("reports missing artifacts after failed validation", async () => {
  const args = fixture("failure");

  await download(args);

  assert.deepEqual(args.outputs, []);
  assert.deepEqual(args.failures, ["No validation artifacts found"]);
});
