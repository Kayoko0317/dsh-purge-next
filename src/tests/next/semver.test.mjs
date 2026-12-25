import test from "node:test";
import assert from "node:assert/strict";
import { compareVersions, satisfies, parseSemver } from "../../lib/next/semver.mjs";

test("semver compare: prerelease ordering", () => {
  assert.equal(compareVersions("0.3.0-rc.5", "0.3.0-rc.4") > 0, true);
  assert.equal(compareVersions("0.3.0", "0.3.0-rc.5") > 0, true);
  assert.equal(compareVersions("0.3.0-rc.5", "0.4.0-0") < 0, true);
  assert.equal(compareVersions("1.0.0-alpha", "1.0.0-alpha.1") < 0, true);
  assert.equal(compareVersions("1.0.0-1", "1.0.0-alpha") < 0, true);
  assert.equal(parseSemver("v0.3.0-rc.5+build")?.prerelease[0], "rc");
});

test("semver ranges: DSH compatibility semantics", () => {
  assert.equal(satisfies("0.3.0-rc.5", ">=0.2.1-rc.1 <0.4.0-0"), true);
  assert.equal(satisfies("0.3.0-rc.5", ">=0.3.0-rc.2 <0.3.1-0"), true);
  assert.equal(satisfies("0.3.0-rc.5", ">=0.2.1-rc.3 <0.3.0-0"), false);
  assert.equal(satisfies("0.3.0-rc.5", ">=0.2.1-rc.3 <0.3.0-0 || =0.3.0-rc.4"), false);
  assert.equal(satisfies("0.3.0-rc.4", ">=0.2.1-rc.3 <0.3.0-0 || =0.3.0-rc.4"), true);
  assert.equal(satisfies("0.3.0-rc.5", ">=0.2.0-rc.1 <0.4.0"), true);
  assert.equal(satisfies("0.3.0-rc.5", "^0.3.0-alpha.1"), true);
  assert.equal(satisfies("0.4.0-alpha.1", "^0.3.0-alpha.1"), false);
  assert.equal(satisfies("0.2.1-rc.2", ">=0.2.1-rc.1"), true);
});
