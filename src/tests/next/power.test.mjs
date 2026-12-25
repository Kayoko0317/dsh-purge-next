import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readPowerState, isRuntimeSuspended, setPowerState, readPowerAudit, powerFile, formatPowerState } from "../../lib/next/power.mjs";

function tempHome() { return fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-power-")); }

test("power switch defaults to active when state file is absent or corrupt (no behavior change)", () => {
  const home = tempHome();
  try {
    const initial = readPowerState(home);
    assert.equal(initial.mode, "active");
    assert.equal(initial.updatedAt, null);
    assert.equal(isRuntimeSuspended(home), false);
    assert.equal(readPowerAudit(home).length, 0);

    fs.mkdirSync(path.dirname(powerFile(home)), { recursive: true });
    fs.writeFileSync(powerFile(home), "{broken");
    const corrupt = readPowerState(home);
    assert.equal(corrupt.mode, "active");
    assert.match(corrupt.error, /无法读取/);
    assert.equal(isRuntimeSuspended(home), false);

    fs.writeFileSync(powerFile(home), JSON.stringify({ mode: "something-else" }));
    const unknown = readPowerState(home);
    assert.equal(unknown.mode, "active");
    assert.match(unknown.error, /未知模式/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("power off/on is persistent, idempotent, audited only on transitions, and touches only power.json", () => {
  const home = tempHome();
  try {
    const t1 = "2026-12-26T03:00:00.000Z";
    const off = setPowerState(home, "suspended", { reason: "升级排障", by: "test", now: t1 });
    assert.equal(off.mode, "suspended");
    assert.equal(off.reason, "升级排障");
    assert.equal(off.updatedAt, t1);
    assert.equal(isRuntimeSuspended(home), true);
    assert.equal(readPowerAudit(home).length, 1);
    assert.deepEqual(readPowerAudit(home)[0], { at: t1, from: "active", to: "suspended", reason: "升级排障", by: "test" });

    // 重复设置同模式：幂等，不追加审计
    const t2 = "2026-12-26T03:01:00.000Z";
    setPowerState(home, "suspended", { reason: "again", by: "test", now: t2 });
    assert.equal(readPowerAudit(home).length, 1);
    assert.equal(readPowerState(home).reason, "again");
    assert.equal(readPowerState(home).updatedAt, t2);

    const on = setPowerState(home, "active", { by: "test", now: "2026-12-26T03:02:00.000Z" });
    assert.equal(on.mode, "active");
    assert.equal(isRuntimeSuspended(home), false);
    const audit = readPowerAudit(home);
    assert.equal(audit.length, 2);
    assert.deepEqual([audit[1].from, audit[1].to], ["suspended", "active"]);
    assert.throws(() => setPowerState(home, "off", {}), /未知的 Purge 运行模式/);

    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(path.relative(home, p).replace(/\\/g, "/")); } };
    walk(home);
    assert.deepEqual(files.sort(), ["dsh-purge-next/power-audit.jsonl", "dsh-purge-next/power.json"]);
    assert.match(formatPowerState(on, audit), /正常运行/);
    assert.match(formatPowerState(off, audit), /已停用/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
