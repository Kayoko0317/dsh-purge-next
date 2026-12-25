import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { planUpdate, downloadCandidate, parseTargetSpec, resolveExpectedSha256, installPlannedUpdate, formatInstallResult } from "../../lib/next/update.mjs";

test("update plan: 1.8.26 -> recommended 1.8.27 on 0.3.0-rc.5", () => {
  const plan = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.26" });
  assert.equal(plan.action, "upgrade");
  assert.equal(plan.candidate.version, "1.8.27");
  assert.equal(plan.candidate.sourceId, "community");
  const same = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.27" });
  assert.equal(same.action, "up-to-date");
  const pinned = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.27", spec: "community@1.8.26" });
  assert.equal(pinned.action, "downgrade");
  const other = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.27", spec: "zxeb" });
  assert.equal(other.candidate.sourceId, "zxeb");
  assert.equal(other.candidate.version, "1.1.85");
  assert.equal(other.candidate.level, "compatible");
  assert.deepEqual(parseTargetSpec("zxeb@1.1.85"), { mode: "exact", sourceId: "zxeb", version: "1.1.85" });
});

test("downloadCandidate verifies sha256 and writes cache + sidecar", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-update-"));
  const bytes = Buffer.from("fake-tgz-content");
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  const candidate = { sourceId: "community", version: "1.8.27", assetUrl: "https://example.test/asset.tgz" };
  const fetchImpl = async () => new Response(bytes, { status: 200 });
  try {
    const got = await downloadCandidate(candidate, { destDir: dir, fetchImpl, expectedSha256: sha });
    assert.equal(got.size, bytes.length);
    assert.equal(got.sha256, sha);
    assert.equal(fs.readFileSync(got.file, "utf8"), "fake-tgz-content");
    assert.match(fs.readFileSync(`${got.file}.sha256`, "utf8"), new RegExp(sha));
    await assert.rejects(() => downloadCandidate(candidate, { destDir: dir, fetchImpl, expectedSha256: "deadbeef" }), /sha256 不匹配/);
    await assert.rejects(() => downloadCandidate({ sourceId: "zxeb", version: "1.1.85", assetUrl: null }, { destDir: dir, fetchImpl }), /没有内置资产地址/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("resolveExpectedSha256 reads community SHA256SUMS.txt with mock fetch; missing asset name returns empty", async () => {
  const wanted = "a".repeat(64);
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    return new Response(`${"b".repeat(64)}  other.tgz\n${wanted}  dsh-purge-community-1.8.27.tgz\n`, { status: 200 });
  };
  const candidate = { sourceId: "community", version: "1.8.27", ref: "v1.8.27", assetUrl: "https://github.com/kingcharleslzy-ai/dsh-purge/releases/download/v1.8.27/dsh-purge-community-1.8.27.tgz", source: { repo: "kingcharleslzy-ai/dsh-purge" } };
  assert.equal(await resolveExpectedSha256(candidate, { fetchImpl }), wanted);
  assert.match(seen[0], /SHA256SUMS\.txt$/);
  const otherName = { ...candidate, assetUrl: "https://example.test/nope.tgz" };
  assert.equal(await resolveExpectedSha256(otherName, { fetchImpl }), "");
  assert.equal(await resolveExpectedSha256({ ...candidate, sha256: "C".repeat(64) }, { fetchImpl }), "c".repeat(64));
  await assert.rejects(() => resolveExpectedSha256(candidate, { fetchImpl: async () => new Response("no", { status: 404 }) }), /HTTP 404/);
});

test("installPlannedUpdate: up-to-date skipped, blocked refused, non-community returns manual reason without touching maintenance", async () => {
  let called = 0;
  const maintenance = { install: async () => { called++; return { backup_id: "b1", restart_required: true, preserved_settings: true, note: "ok" }; } };
  const up = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.27" });
  assert.deepEqual(await installPlannedUpdate(up, { maintenance }), { ok: true, skipped: "up-to-date" });
  const blocked = { action: "blocked", reason: "不兼容", candidate: { sourceId: "community", version: "9.9.9", source: { repo: "kingcharleslzy-ai/dsh-purge" } } };
  const rb = await installPlannedUpdate(blocked, { maintenance });
  assert.equal(rb.ok, false);
  assert.equal(rb.blocked, true);
  const other = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.27", spec: "zxeb" });
  const rm = await installPlannedUpdate(other, { maintenance, file: "x.tgz" });
  assert.equal(rm.ok, false);
  assert.equal(rm.manual, true);
  assert.match(rm.reason, /不自动切换其他 fork/);
  assert.equal(called, 0);
});

test("installPlannedUpdate: community candidate is handed to Maintenance.install with version/reason; result carries backup and rollback hint", async () => {
  const calls = [];
  const maintenance = { install: async (file, opts) => { calls.push({ file, opts }); return { backup_id: "20261226-bk", restart_required: true, preserved_settings: true, note: "已安装，请手动退出并重开" }; } };
  const plan = planUpdate({ currentDsh: "0.3.0-rc.5", installedVersion: "1.8.26" });
  const r = await installPlannedUpdate(plan, { file: "pkg.tgz", maintenance, reason: "test-install" });
  assert.equal(r.ok, true);
  assert.equal(r.kind, "installed");
  assert.equal(r.installedVersion, "1.8.27");
  assert.equal(r.backup_id, "20261226-bk");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { file: "pkg.tgz", opts: { reason: "test-install", version: "1.8.27" } });
  const text = formatInstallResult(r);
  assert.match(text, /purge-next rollback 20261226-bk --yes/);
  assert.match(text, /不会自动重启/);
});
