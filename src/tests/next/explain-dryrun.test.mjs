import test from "node:test";
import assert from "node:assert/strict";
import { explainDryRunFor, formatExplainDryRun } from "../../lib/next/explain-dryrun.mjs";

const PATCH = { id: 7, name: "Demo Patch", layer: "core", desc: "demo", file: "lib/index.js" };

function fakeCore({ status, files = [], drift = {} } = {}) {
  const calls = [];
  return {
    calls,
    ALL_PATCHES: [PATCH],
    async patchStatusDetail(aiBase, patches, options) {
      calls.push(["patchStatusDetail", patches.map((p) => p.id), options]);
      const detail = {};
      for (const p of patches) detail[p.id] = files;
      return { status: { [PATCH.id]: status }, files: detail };
    },
    async patchDrift(aiBase, patches, options) {
      calls.push(["patchDrift", patches.map((p) => p.id), options]);
      return { drifted: [], optionalDrift: [], missing: [], chained: [], checked: 1, ...drift };
    },
  };
}

test("explain dry-run: applied patch predicts noop and never writes", async () => {
  const core = fakeCore({ status: "applied", files: [{ key: "idx", path: "/host/a.js", status: "applied" }] });
  const r = await explainDryRunFor({ core, aiBase: "/host", dshHome: "/home", query: "7" });
  assert.equal(r.ok, true);
  assert.equal(r.dryRun, true);
  assert.equal(r.writes, false);
  assert.equal(r.state, "applied");
  assert.equal(r.prediction, "noop");
  assert.equal(r.files[0].path, "/host/a.js");
  assert.deepEqual(core.calls.map((c) => c[0]), ["patchStatusDetail", "patchDrift"]);
  assert.equal(core.calls.every((c) => c[1].length === 1 && c[1][0] === 7), true);
  const text = formatExplainDryRun(r);
  assert.match(text, /只读试运行/);
  assert.match(text, /未写入/);
  assert.match(text, /#7 Demo Patch/);
});

test("explain dry-run: pending visible anchors predict would-apply; drifted anchors are reported read-only", async () => {
  const pending = await explainDryRunFor({
    core: fakeCore({ status: "pending", files: [{ key: "idx", path: "/host/a.js", status: "pending" }] }),
    aiBase: "/host", query: "demo",
  });
  assert.equal(pending.prediction, "would-apply");
  assert.equal(pending.state, "pending");
  assert.match(pending.summary, /命中 1 个目标文件/);

  const driftResult = {
    drifted: [{ id: 7, name: "Demo Patch", reason: "anchor_drift", anchors: [{ file: "/host/a.js", index: 0, reason: "anchor_not_found", head: "const old = 1", suggestion: { line: 42, matched: 3, tokenCount: 4 } }] }],
  };
  const drifted = await explainDryRunFor({ core: fakeCore({ status: "drifted", files: [{ key: "idx", path: "/host/a.js", status: "drifted" }], drift: driftResult }), aiBase: "/host", query: 7 });
  assert.equal(drifted.prediction, "blocked");
  assert.equal(drifted.state, "drifted");
  assert.equal(drifted.anchors.length, 1);
  assert.equal(drifted.anchors[0].suggestion.line, 42);
  const text = formatExplainDryRun(drifted);
  assert.match(text, /可能落点：第 42 行/);
  assert.match(text, /锚点与当前宿主源码不匹配/);
});

test("explain dry-run: missing target / partial without pending rows / not applicable are blocked or noop; unknown id fails cleanly", async () => {
  const missing = await explainDryRunFor({ core: fakeCore({ status: "missing_file", files: [] }), aiBase: "/host", query: 7 });
  assert.equal(missing.prediction, "blocked");
  assert.match(missing.summary, /目标文件缺失/);

  const partial = await explainDryRunFor({ core: fakeCore({ status: "partial", files: [{ key: "idx", path: "/host/a.js", status: "drifted" }] }), aiBase: "/host", query: 7 });
  assert.equal(partial.prediction, "blocked");
  assert.match(partial.summary, /部分目标/);

  const na = await explainDryRunFor({ core: fakeCore({ status: "na", files: [] }), aiBase: "/host", query: 7 });
  assert.equal(na.prediction, "noop");

  const unknown = await explainDryRunFor({ core: fakeCore({ status: "applied" }), aiBase: "/host", query: 999 });
  assert.equal(unknown.ok, false);
  assert.match(unknown.error, /未找到补丁/);
  await assert.rejects(() => explainDryRunFor({ core: fakeCore({ status: "applied" }), aiBase: "", query: 7 }), /未定位当前 DSH 宿主/);
  await assert.rejects(() => explainDryRunFor({ core: {}, aiBase: "/host", query: 7 }), /缺少可用的核心补丁检查器/);
});
