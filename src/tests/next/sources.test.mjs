import test from "node:test";
import assert from "node:assert/strict";
import { rankCandidates, recommendCandidate, SOURCES, CANDIDATES } from "../../lib/next/sources.mjs";

test("DSH 0.3.0-rc.5 recommends community 1.8.27", () => {
  const ranked = rankCandidates("0.3.0-rc.5");
  assert.equal(ranked[0].sourceId, "community");
  assert.equal(ranked[0].version, "1.8.27");
  assert.equal(ranked[0].level, "recommended");
  const zxeb = ranked.find((c) => c.sourceId === "zxeb");
  assert.equal(zxeb.level, "compatible");
  const dw = ranked.find((c) => c.sourceId === "devinwu66");
  assert.equal(dw.level, "compatible");
  const top = recommendCandidate("0.3.0-rc.5");
  assert.equal(top.candidate.version, "1.8.27");
});

test("DSH 0.3.0-rc.4 prefers ZXEB because it is explicitly tested", () => {
  const ranked = rankCandidates("0.3.0-rc.4");
  assert.equal(ranked[0].sourceId, "zxeb");
  assert.equal(ranked[0].level, "recommended");
  const community = ranked.find((c) => c.sourceId === "community" && c.version === "1.8.27");
  assert.equal(community.level, "compatible");
});

test("no candidate is marked recommended for an unknown version", () => {
  const ranked = rankCandidates("9.9.9");
  assert.ok(ranked.every((c) => c.level !== "recommended"));
  assert.ok(SOURCES.length >= 3);
  assert.ok(CANDIDATES.length >= 3);
});
