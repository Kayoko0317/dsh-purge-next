import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { RULE_TEMPLATES, SKILL_TEMPLATES, uniqueTemplateId, templateById } from "../../packages/purge-panel/src/shared/templates.js";
import { parseSkillDocument, saveSkill } from "../../lib/skills.js";

test("rule templates: unique valid ids, non-empty content, AGENTS.md target", () => {
  assert.ok(RULE_TEMPLATES.length >= 3);
  const ids = new Set();
  for (const t of RULE_TEMPLATES) {
    assert.match(t.id, /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
    assert.equal(ids.has(t.id), false);
    ids.add(t.id);
    assert.ok(t.name && t.content.trim().length > 20);
    assert.equal(t.target, "AGENTS.md");
    assert.equal(templateById(RULE_TEMPLATES, t.id).name, t.name);
  }
});

test("skill templates parse as valid SKILL.md and can be saved without touching existing skills", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-templates-"));
  try {
    assert.ok(SKILL_TEMPLATES.length >= 2);
    for (const t of SKILL_TEMPLATES) {
      const parsed = parseSkillDocument(t.content);
      assert.equal(parsed.ok, true, JSON.stringify(parsed));
      assert.equal(parsed.name, t.id);
      assert.equal(parsed.description, t.description);
      const id = uniqueTemplateId(t.id, SKILL_TEMPLATES.map((x) => x.id));
      assert.notEqual(id, t.id);
      const body = t.content.replace(/^name:.*$/m, "name: " + id);
      await saveSkill(home, id, body, t.description);
      const file = path.join(home, "skills", id, "SKILL.md");
      assert.equal(fs.existsSync(file), true);
      assert.match(fs.readFileSync(file, "utf8"), new RegExp("name: " + id));
    }
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("uniqueTemplateId produces kebab-case ids and increments only on collision", () => {
  assert.equal(uniqueTemplateId("Code Review", []), "code-review");
  assert.equal(uniqueTemplateId("code-review", ["code-review"]), "code-review-2");
  assert.equal(uniqueTemplateId("code-review", ["code-review", "code-review-2"]), "code-review-3");
  assert.equal(uniqueTemplateId("", []), "new-item");
  assert.equal(uniqueTemplateId("x", new Set(["x"])), "x-2");
});
