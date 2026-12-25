import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsDir = path.resolve(here, "../../skills/redteam");

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  assert.ok(m, "缺少 YAML frontmatter");
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: m[2] };
}

test("R2 drill content: every bundled redteam skill has matching kebab-case name, description and body", () => {
  const files = fs.readdirSync(skillsDir).filter((f) => f.endsWith(".md"));
  assert.ok(files.length >= 27, "应包含原有 23 个技能 + 新增 4 个");
  for (const f of files) {
    const { meta, body } = frontmatter(fs.readFileSync(path.join(skillsDir, f), "utf8"));
    assert.match(meta.name || "", /^[a-z0-9]+(?:-[a-z0-9]+)*$/, f + " name 非法");
    assert.equal(meta.name + ".md", f, f + " 文件名与 name 不一致");
    assert.ok((meta.description || "").length >= 8, f + " 缺少 description");
    assert.ok(body.trim().length >= 80, f + " 正文过短");
  }
});

test("new drill skills cover scope authorization, evidence ledger, stop conditions and reporting", () => {
  const expected = {
    "scope-authorization": [/授权/, /时间窗口/, /停止条件/],
    "evidence-ledger": [/置信度/, /脱敏/, /原始输出|原始事实/],
    "stop-conditions": [/立即停止/, /回退|撤销/, /上报|联系人|授权方/],
    "engagement-report": [/执行摘要/, /修复建议/, /复测/],
  };
  for (const [name, patterns] of Object.entries(expected)) {
    const text = fs.readFileSync(path.join(skillsDir, name + ".md"), "utf8");
    for (const re of patterns) assert.match(text, re, `${name} 缺少 ${re}`);
  }
});
