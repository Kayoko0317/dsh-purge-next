import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runEnvDoctor, formatEnvDoctor } from "../../lib/next/doctor.mjs";

function touch(file, text = "") { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-doctor-"));
  const install = path.join(root, "install");
  touch(path.join(install, "DeepSeek Harness.exe"), "");
  touch(path.join(install, "resources/app/package.json"), JSON.stringify({ name: "@deepseek-ai/dsh-desktop", version: "0.3.0-rc.5" }));
  touch(path.join(install, "resources/app/dsh/package.json"), JSON.stringify({ name: "@deepseek-ai/dsh", version: "0.3.0-rc.5" }));
  const rt = path.join(install, "resources/runtime");
  touch(path.join(rt, "primary-runtime/dependencies/node/bin/node.exe"), "node");
  touch(path.join(rt, "primary-runtime/dependencies/pnpm/bin/pnpm.mjs"), "pnpm");
  touch(path.join(rt, "cli/command-manager.js"), "cli");
  touch(path.join(rt, "versions.json"), "{}");
  touch(path.join(rt, "bin/node.cmd"), "node");
  const home = path.join(root, "home");
  const profile = path.join(home, "profiles/desktop");
  touch(path.join(profile, "package.json"), JSON.stringify({
    dependencies: { "good-plugin": "1.0.0", "bad-plugin": "1.0.0" },
    dsh: { profile: { bundles: ["good-plugin", "bad-plugin"] } },
  }));
  touch(path.join(profile, "node_modules/good-plugin/package.json"), JSON.stringify({ name: "good-plugin", version: "1.0.0", engines: { dsh: ">=0.2.1-rc.1 <0.4.0-0" } }));
  touch(path.join(profile, "node_modules/bad-plugin/package.json"), JSON.stringify({ name: "bad-plugin", version: "1.0.0", engines: { dsh: ">=0.2.1-rc.3 <0.3.0-0" } }));
  return { root, install, home, profile };
}

test("envdoctor: healthy runtime/app layout, but catches one incompatible plugin", () => {
  const f = makeFixture();
  try {
    const env = { DSH_INSTALL_DIR: path.join(f.install, "resources/app/dsh/node_modules/@deepseek-ai/dsh"), DSH_PROFILE_DIR: f.profile };
    const r = runEnvDoctor({ env, installRoot: f.install, dshHome: f.home, profileDir: f.profile, platform: "win32" });
    const byId = Object.fromEntries(r.checks.map((c) => [c.id, c]));
    assert.equal(r.hostVersion, "0.3.0-rc.5");
    assert.equal(byId.runtime.status, "ok");
    assert.equal(byId.layout.status, "ok");
    assert.equal(byId.layout.detail.loadedFrom, "app-dir");
    assert.equal(byId.plugins.status, "warn");
    assert.deepEqual(byId.plugins.detail.incompatible.map((p) => p.name), ["bad-plugin"]);
    assert.equal(r.status, "warn");
    assert.match(formatEnvDoctor(r), /bad-plugin/);
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("envdoctor: missing pnpm runtime is a fail with repair hint", () => {
  const f = makeFixture();
  try {
    fs.rmSync(path.join(f.install, "resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs"));
    const r = runEnvDoctor({ env: { DSH_PROFILE_DIR: f.profile }, installRoot: f.install, dshHome: f.home, profileDir: f.profile, platform: "win32" });
    const rt = r.checks.find((c) => c.id === "runtime");
    assert.equal(rt.status, "fail");
    assert.ok(rt.fixes.join(" ").includes("app-64.7z"));
    assert.equal(r.status, "fail");
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});
