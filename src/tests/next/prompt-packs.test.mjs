import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUILTIN_PACKS, validatePack, resolveSoftPromptLayers, loadLocalPacks, readPromptPackPrefs, setPackEnabled, softPromptTextFor, routeFromContext, localPacksDir, allPacksFor, promptPackStatus } from "../../lib/next/prompt-packs.mjs";

test("built-in soft prompt packs are valid and default off", () => {
  assert.ok(BUILTIN_PACKS.length >= 3);
  for (const p of BUILTIN_PACKS) assert.deepEqual(validatePack(p), []);
  const none = resolveSoftPromptLayers({});
  assert.equal(none.packs.length, 0);
  assert.deepEqual(none.texts, []);
  const on = resolveSoftPromptLayers({ enabledPackIds: ["clarity-soft-2026-12"], model: "deepseek-chat", preset: "standard" });
  assert.equal(on.packs[0].id, "clarity-soft-2026-12");
  assert.ok(on.texts.length >= 2);
  const otherModel = resolveSoftPromptLayers({ enabledPackIds: ["clarity-soft-2026-12"], model: "other", preset: "standard" });
  assert.equal(otherModel.packs.length, 1); // models:["*"]
});

test("prefs persistence: default off, enable/disable only touches switch file", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-packs-"));
  try {
    assert.deepEqual(readPromptPackPrefs(home), { enabled: [] });
    assert.deepEqual(setPackEnabled(home, "clarity-soft-2026-12", true).enabled, ["clarity-soft-2026-12"]);
    assert.equal(readPromptPackPrefs(home).enabled.length, 1);
    assert.deepEqual(setPackEnabled(home, "clarity-soft-2026-12", false).enabled, []);
    assert.throws(() => setPackEnabled(home, "no-such-pack", true), /未知的提示词包/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("pack validation rejects bad ids / empty items; local loader collects errors", () => {
  assert.ok(validatePack({ id: "x", title: "bad", version: "1", items: [] }).length > 0);
  assert.ok(validatePack({ id: "ok-pack", title: "t", version: "1", items: [{ id: "a", text: " " }] }).length > 0);
  assert.ok(validatePack({ id: "ok-pack", title: "t", version: "1", items: [{ id: "a", text: "hello" }], models: "x" }).length > 0);
});

test("softPromptTextFor: adds nothing by default; enabled pack becomes runtime text; disabling removes it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-packs-text-"));
  try {
    assert.equal(softPromptTextFor(home), "");
    setPackEnabled(home, "clarity-soft-2026-12", true);
    const text = softPromptTextFor(home, { model: "deepseek-chat", preset: "standard" });
    assert.match(text, /软更新提示层/);
    assert.match(text, /clarity-soft-2026-12@2026\.12\.1/);
    assert.match(text, /先给出直接结论/);
    // 用户本地新增的 prompt-inject.md 或开关文件之外的任何内容都不会被写
    assert.equal(fs.existsSync(path.join(home, "prompt-inject.md")), false);
    setPackEnabled(home, "clarity-soft-2026-12", false);
    assert.equal(softPromptTextFor(home), "");
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("local soft packs: loaded from DSH_HOME packs dir, can add packs and override builtin; invalid ones are reported", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-packs-local-"));
  try {
    const dir = localPacksDir(home);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "model-pack.json"), JSON.stringify({
      id: "model-only-pack", title: "模型专属", version: "1.0.0", author: "local", updatedAt: "2026-12-26",
      models: ["deepseek-chat"], presets: ["standard"], items: [{ id: "one", text: "只在指定模型与预设下生效。" }],
    }));
    fs.writeFileSync(path.join(dir, "bad.json"), "{ not-json");
    const all = allPacksFor(home);
    assert.ok(all.packs.some((p) => p.id === "model-only-pack"));
    assert.equal(all.errors.length, 1);
    const status = promptPackStatus(home);
    assert.equal(status.packs.find((p) => p.id === "model-only-pack").builtin, false);
    setPackEnabled(home, "model-only-pack", true);
    assert.equal(softPromptTextFor(home, { model: "deepseek-chat", preset: "standard" }).includes("只在指定模型与预设下生效"), true);
    assert.equal(softPromptTextFor(home, { model: "other-model", preset: "standard" }), "");
    assert.deepEqual(routeFromContext({ modelSelection: { model: "deepseek-chat", provider: "deepseek" }, preset: "standard" }), { model: "deepseek-chat", preset: "standard" });
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
