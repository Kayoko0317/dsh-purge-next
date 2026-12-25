// 轻量 semver 解析/比较/范围匹配（无第三方依赖）。
// 说明：DSH 的插件兼容判定使用 includePrerelease 语义（例如 >=0.2.1-rc.2 接受 0.3.0-rc.5）；
// 本实现按 semver 排序规则做原始比较，不再额外排除不同 tuple 的 prerelease。

const NUM = /^\d+$/;

export function parseSemver(input) {
  const text = String(input ?? "").trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split(".") : [],
  };
}

function compareIdentifiers(a, b) {
  const an = NUM.test(a);
  const bn = NUM.test(b);
  if (an && bn) return Number(a) - Number(b);
  if (an && !bn) return -1; // numeric < alphanumeric
  if (!an && bn) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVersions(a, b) {
  const pa = typeof a === "object" && a ? a : parseSemver(a);
  const pb = typeof b === "object" && b ? b : parseSemver(b);
  if (!pa || !pb) throw new Error(`invalid semver: ${a} / ${b}`);
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  const ap = pa.prerelease;
  const bp = pb.prerelease;
  if (ap.length === 0 && bp.length === 0) return 0;
  if (ap.length === 0) return 1; // release > prerelease
  if (bp.length === 0) return -1;
  const len = Math.max(ap.length, bp.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= ap.length) return -1;
    if (i >= bp.length) return 1;
    const c = compareIdentifiers(ap[i], bp[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function nextVersion(v, kind) {
  if (kind === "major") return { major: v.major + 1, minor: 0, patch: 0, prerelease: ["0"] };
  if (kind === "minor") return { major: v.major, minor: v.minor + 1, patch: 0, prerelease: ["0"] };
  return { major: v.major, minor: v.minor, patch: v.patch + 1, prerelease: ["0"] };
}

function caretUpper(v) {
  if (v.major > 0) return nextVersion(v, "major");
  if (v.minor > 0) return nextVersion(v, "minor");
  return nextVersion(v, "patch");
}

function testComparator(version, token) {
  if (!token || token === "*" || token === "x" || token === "X") return true;
  if (token.startsWith("^") || token.startsWith("~")) {
    const lower = parseSemver(token.slice(1));
    if (!lower) return false;
    const upper = token[0] === "^" ? caretUpper(lower) : nextVersion(lower, "minor");
    return compareVersions(version, lower) >= 0 && compareVersions(version, upper) < 0;
  }
  const m = /^(>=|<=|>|<|=)?(.+)$/.exec(token);
  if (!m) return false;
  const op = m[1] || "=";
  const target = parseSemver(m[2]);
  if (!target) return false;
  const c = compareVersions(version, target);
  if (op === ">=") return c >= 0;
  if (op === "<=") return c <= 0;
  if (op === ">") return c > 0;
  if (op === "<") return c < 0;
  return c === 0;
}

/**
 * 判定版本是否落在范围内。支持：||、空格 AND、>= <= > < =、^、~、*、精确版本、A - B。
 * 无效版本/范围返回 false。
 */
export function satisfies(version, range) {
  const v = typeof version === "object" && version ? version : parseSemver(version);
  if (!v || typeof range !== "string") return false;
  for (const rawClause of range.split("||")) {
    const clause = rawClause.trim();
    if (!clause) continue;
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(clause);
    const tokens = hyphen ? [`>=${hyphen[1]}`, `<=${hyphen[2]}`] : clause.split(/\s+/).filter(Boolean);
    if (tokens.every((token) => testComparator(v, token))) return true;
  }
  return false;
}

export function maxSatisfying(versions, range) {
  const valid = (versions || []).filter((v) => parseSemver(v) && satisfies(v, range));
  valid.sort((a, b) => compareVersions(b, a));
  return valid[0] ?? null;
}
