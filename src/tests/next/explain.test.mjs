import test from "node:test";
import assert from "node:assert/strict";
import { buildExplainCards, findExplainCard, formatExplainCard } from "../../lib/next/explain.mjs";

test("explain builds cards for all baseline patches and finds by id/name", () => {
  const cards = buildExplainCards();
  assert.equal(cards.length, 73);
  const c71 = findExplainCard(cards, "71");
  assert.equal(c71.name, "LIANGSHEN_IDENTITY_LINE");
  assert.match(c71.intent, /config\.text/);
  const c57 = findExplainCard(cards, "DEEPSEEK_SYSTEM_ROLE");
  assert.equal(c57.id, 57);
  const text = formatExplainCard(c57);
  assert.match(text, /它意味着什么/);
  assert.match(text, /pi-ai 1\.9\.0/);
});
