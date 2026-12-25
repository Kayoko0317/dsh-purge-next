import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addOverlay, statusOverlays, applyOverlay, removeOverlay, formatOverlayStatus, overlayRootFor, readOverlayPrefs, setOverlayAutoReplay, maybeAutoReplayOverlays, replayPendingOverlays, replayLogPath } from "../../lib/next/overlay.mjs";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-overlay-"));
  const targetDir = path.join(root, "target"); fs.mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, "example.js");
  fs.writeFileSync(target, "export const value = 'patched';\n");
  return { root: path.join(root, "store"), target, workdir: root };
}

test("overlay add -> applied when target matches; conflict after upstream changes; force backups", () => {
  const { root, target, workdir } = fixture();
  try {
    const record = addOverlay({ root, id: "local-fix", name: "Local fix", target, content: "export const value = 'patched';\n", reason: "unit test", dshVersion: "0.3.0-rc.5" });
    assert.equal(record.entries.length, 1);
    let st = statusOverlays(root);
    assert.equal(st.summary.applied, 1);
    assert.equal(st.summary.conflict, 0);

    // 上游/重装把它改回去了
    fs.writeFileSync(target, "export const value = 'upstream';\n");
    st = statusOverlays(root);
    assert.equal(st.summary.conflict, 1);
    assert.match(formatOverlayStatus(st), /conflict/);

    const dry = applyOverlay(root, "local-fix");
    assert.equal(dry.ok, false);
    assert.equal(dry.conflicts.length, 1);
    assert.equal(fs.readFileSync(target, "utf8"), "export const value = 'upstream';\n");

    const forced = applyOverlay(root, "local-fix", { force: true });
    assert.equal(forced.ok, true);
    assert.equal(forced.applied.length, 1);
    assert.equal(forced.backups.length, 1);
    assert.equal(fs.readFileSync(target, "utf8"), "export const value = 'patched';\n");
    assert.equal(fs.readFileSync(forced.backups[0], "utf8"), "export const value = 'upstream';\n");
    assert.equal(statusOverlays(root).summary.applied, 1);

    assert.equal(removeOverlay(root, "local-fix"), true);
    assert.equal(statusOverlays(root).summary.overlays, 0);
    assert.equal(fs.existsSync(target), true); // 移除账本不改目标文件
  } finally {
    fs.rmSync(workdir, { recursive: true, force: true });
  }
});

test("overlay with base: upstream non-overlapping change is three-way merged and re-recorded", () => {
  const { root, target, workdir } = fixture();
  try {
    const base = "line1\nline2\nline3\nline4\nline5\n";
    const desired = "line1\nline2-local\nline3\nline4\nline5\n";
    fs.writeFileSync(target, desired);
    addOverlay({ root, id: "merge-me", target, content: desired, baseContent: base });
    // upstream 更新改了 line4，与本地 line2 修改不重叠
    fs.writeFileSync(target, "line1\nline2\nline3\nline4-upstream\nline5\n");
    assert.equal(statusOverlays(root).summary.conflict, 1);
    const r = applyOverlay(root, "merge-me");
    assert.equal(r.ok, true, JSON.stringify(r.conflicts));
    assert.equal(r.merged.length, 1);
    const merged = fs.readFileSync(target, "utf8");
    assert.match(merged, /line2-local/);
    assert.match(merged, /line4-upstream/);
    assert.equal(r.backups.length, 1);
    // 合并结果成为新 desired，上游内容成为新 base，状态回到 applied
    assert.equal(statusOverlays(root).summary.applied, 1);
  } finally { fs.rmSync(workdir, { recursive: true, force: true }); }
});

test("overlay with base: conflicting upstream change is reported and not written without force", () => {
  const { root, target, workdir } = fixture();
  try {
    const base = "line1\nline2\nline3\n";
    const desired = "line1\nline2-local\nline3\n";
    fs.writeFileSync(target, desired);
    addOverlay({ root, id: "conflict-me", target, content: desired, baseContent: base });
    fs.writeFileSync(target, "line1\nline2-upstream\nline3\n");
    const before = fs.readFileSync(target, "utf8");
    const r = applyOverlay(root, "conflict-me");
    assert.equal(r.ok, false);
    assert.equal(r.merged.length, 0);
    assert.equal(r.conflicts.length, 1);
    assert.equal(fs.readFileSync(target, "utf8"), before); // 冲突时不写
    const forced = applyOverlay(root, "conflict-me", { force: true });
    assert.equal(forced.ok, true);
    assert.equal(fs.readFileSync(target, "utf8"), desired);
  } finally { fs.rmSync(workdir, { recursive: true, force: true }); }
});

test("missing target is restored from stored blob", () => {
  const { root, target, workdir } = fixture();
  try {
    addOverlay({ root, id: "restore-me", target, content: "v2\n" });
    fs.rmSync(target);
    const st = statusOverlays(root);
    assert.equal(st.summary.missingTarget, 1);
    const r = applyOverlay(root, "restore-me");
    assert.equal(r.ok, true);
    assert.equal(r.restored.length, 1);
    assert.equal(fs.readFileSync(target, "utf8"), "v2\n");
  } finally { fs.rmSync(workdir, { recursive: true, force: true }); }
});

test("auto replay is off by default; when enabled it replays pending after upgrade and logs the trigger", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-overlay-auto-"));
  const root = overlayRootFor(home);
  const target = path.join(home, "host.js");
  try {
    fs.writeFileSync(target, "v2-local\n");
    addOverlay({ root, id: "kept-fix", target, content: "v2-local\n", baseContent: "v1-upstream\n" });
    // 模拟插件被上游升级覆盖：目标回到 base
    fs.writeFileSync(target, "v1-upstream\n");
    assert.equal(statusOverlays(root).summary.pending, 1);
    assert.deepEqual(readOverlayPrefs(home), { autoReplay: false });
    const off = maybeAutoReplayOverlays(home, { trigger: "install" });
    assert.equal(off.enabled, false);
    assert.equal(fs.readFileSync(target, "utf8"), "v1-upstream\n");
    assert.equal(fs.existsSync(replayLogPath(home)), false);

    assert.deepEqual(setOverlayAutoReplay(home, true), { autoReplay: true });
    const on = maybeAutoReplayOverlays(home, { trigger: "install" });
    assert.equal(on.enabled, true);
    assert.equal(on.ok, true);
    assert.deepEqual(on.attempted, ["kept-fix"]);
    assert.equal(fs.readFileSync(target, "utf8"), "v2-local\n");
    assert.equal(statusOverlays(root).summary.applied, 1);
    const log = fs.readFileSync(replayLogPath(home), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(log.at(-1).trigger, "install");
    assert.equal(log.at(-1).ok, true);
    assert.deepEqual(log.at(-1).attempted, ["kept-fix"]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("auto replay never force-overwrites conflicts or restores missing targets without review", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-overlay-conflict-"));
  const root = overlayRootFor(home);
  const target = path.join(home, "host.js");
  try {
    fs.writeFileSync(target, "a\nb-local\nc\n");
    addOverlay({ root, id: "conflicted", target, content: "a\nb-local\nc\n", baseContent: "a\nb\nc\n" });
    fs.writeFileSync(target, "a\nb-upstream\nc\n");
    setOverlayAutoReplay(home, true);
    const r = replayPendingOverlays(root);
    assert.equal(r.ok, false);
    assert.deepEqual(r.attempted, []);
    assert.ok(r.needsReview.some((x) => x.id === "conflicted"));
    assert.equal(fs.readFileSync(target, "utf8"), "a\nb-upstream\nc\n");
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("overlay apply/replay are idempotent: second pass writes nothing and makes no new backup", () => {
  const { root, target, workdir } = fixture();
  try {
    fs.writeFileSync(target, "v1\n");
    addOverlay({ root, id: "idem", target, content: "v2\n", baseContent: "v1\n" });
    const real = path.join(workdir, "host.js");
    fs.writeFileSync(real, "v1\n");
    addOverlay({ root, id: "idem2", target: real, content: "v2\n", baseContent: "v1\n" });
    const first = replayPendingOverlays(root);
    assert.equal(first.ok, true);
    assert.equal(first.applied.length, 2);
    const backupsAfterFirst = fs.readdirSync(path.join(root, "backups")).reduce((n, id) => n + fs.readdirSync(path.join(root, "backups", id)).length, 0);
    const second = replayPendingOverlays(root);
    assert.equal(second.ok, true);
    assert.deepEqual(second.attempted, []);
    assert.equal(second.applied.length, 0);
    const backupsAfterSecond = fs.readdirSync(path.join(root, "backups")).reduce((n, id) => n + fs.readdirSync(path.join(root, "backups", id)).length, 0);
    assert.equal(backupsAfterSecond, backupsAfterFirst);
    assert.equal(fs.readFileSync(real, "utf8"), "v2\n");
  } finally { fs.rmSync(workdir, { recursive: true, force: true }); }
});
