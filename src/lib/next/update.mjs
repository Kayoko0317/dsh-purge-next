// 更新规划与资产下载（R1 纯逻辑层）。
// 注：真正写回 profile 仍交由现有维护系统/插件管理器；本模块先做到“可解释的推荐 + 可校验的下载”。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { rankCandidates, recommendCandidate, getSource, SOURCES, CANDIDATES } from "./sources.mjs";
import { compareVersions, parseSemver } from "./semver.mjs";

export function parseTargetSpec(spec) {
  const text = String(spec || "").trim();
  if (!text) return { mode: "recommended" };
  const at = text.lastIndexOf("@");
  if (at > 0) return { mode: "exact", sourceId: text.slice(0, at), version: text.slice(at + 1) };
  // sourceId only → latest candidate in that source
  return { mode: "source", sourceId: text };
}

export function resolveTargetCandidate(currentDsh, spec, options = {}) {
  const sources = options.sources || SOURCES;
  const candidates = options.candidates || CANDIDATES;
  const parsed = parseTargetSpec(spec);
  if (parsed.mode === "recommended") {
    const ranked = rankCandidates(currentDsh, { ...options, sources, candidates });
    return recommendCandidate(currentDsh, { ...options, sources, candidates }).candidate || ranked[0] || null;
  }
  if (!getSource(parsed.sourceId, sources)) throw new Error(`未知来源：${parsed.sourceId}`);
  const sourceCandidates = candidates.filter((c) => c.sourceId === parsed.sourceId);
  if (!sourceCandidates.length) throw new Error(`来源 ${parsed.sourceId} 没有内置候选，请前往对应 Release 手动获取`);
  if (parsed.mode === "exact") {
    const found = sourceCandidates.find((c) => c.version === parsed.version || c.ref === parsed.version);
    if (!found) throw new Error(`来源 ${parsed.sourceId} 没有版本 ${parsed.version}`);
    const ranked = rankCandidates(currentDsh, { ...options, sources, candidates: [found] })[0];
    return ranked;
  }
  const ranked = rankCandidates(currentDsh, { ...options, sources, candidates: sourceCandidates });
  return ranked[0] || null;
}

export function planUpdate({ currentDsh, installedVersion, spec = "", sources, candidates, preferredSource } = {}) {
  const options = { sources: sources || SOURCES, candidates: candidates || CANDIDATES, preferredSource };
  const candidate = resolveTargetCandidate(currentDsh, spec, options);
  if (!candidate) return { action: "no-candidate", currentDsh, installedVersion: installedVersion || "unknown", candidate: null, reason: "没有候选" };
  let action = "unknown";
  let reason = "";
  if (candidate.level === "incompatible") { action = "blocked"; reason = "目标版本声明不兼容当前 DSH；如坚持安装需用户明确接受风险"; }
  else if (!installedVersion || !parseSemver(installedVersion) || !parseSemver(candidate.version)) { action = "install-or-switch"; reason = "缺少可比较的已安装版本号"; }
  else {
    const cmp = compareVersions(candidate.version, installedVersion);
    if (cmp > 0) { action = "upgrade"; reason = `从 ${installedVersion} 升级到 ${candidate.version}`; }
    else if (cmp < 0) { action = "downgrade"; reason = `从 ${installedVersion} 降级到 ${candidate.version}（用户明确选择才执行）`; }
    else { action = "up-to-date"; reason = `已安装版本相同（${installedVersion}）`; }
  }
  return { action, reason, currentDsh, installedVersion: installedVersion || "unknown", candidate, requiresConfirm: action !== "up-to-date", downloadFirst: action !== "up-to-date" && action !== "blocked" };
}

function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }

/**
 * 下载候选资产到 cacheDir 并计算 sha256。支持 expectedSha256 校验；支持注入 fetchImpl 便于测试。
 * 资产地址缺失时抛错，提示用户前往对应仓库 Release 手动选择。
 */
export async function downloadCandidate(candidate, { destDir, fetchImpl = globalThis.fetch, expectedSha256 = "" } = {}) {
  if (!candidate?.assetUrl) throw new Error("该候选没有内置资产地址，请前往对应仓库 Release 手动选择 tgz 资产");
  if (typeof fetchImpl !== "function") throw new Error("当前环境没有可用的 fetch");
  if (!destDir) throw new Error("缺少缓存目录");
  const filename = decodeURIComponent(new URL(candidate.assetUrl).pathname.split("/").pop() || `${candidate.sourceId}-${candidate.version}.tgz`);
  fs.mkdirSync(destDir, { recursive: true });
  const res = await fetchImpl(candidate.assetUrl, { redirect: "follow" });
  if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}: ${candidate.assetUrl}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = sha256(buf);
  if (expectedSha256 && actual.toLowerCase() !== String(expectedSha256).toLowerCase()) {
    throw new Error(`sha256 不匹配：期望 ${expectedSha256}，实际 ${actual}`);
  }
  const file = path.join(destDir, filename);
  fs.writeFileSync(file, buf);
  fs.writeFileSync(`${file}.sha256`, `${actual}  ${filename}\n`, "utf8");
  return { file, size: buf.length, sha256: actual, verifiedAgainstExpected: Boolean(expectedSha256) };
}

/**
 * 取得候选安装包的期望 SHA256：优先候选自带 sha256，其次社区主线 Release 的 SHA256SUMS.txt。
 * 取不到返回空串（调用方决定是否继续）；拿到但格式不对/不匹配时由安装流程拒绝。
 */
export async function resolveExpectedSha256(candidate, { fetchImpl = globalThis.fetch } = {}) {
  if (typeof candidate?.sha256 === "string" && /^[a-f0-9]{64}$/i.test(candidate.sha256)) return candidate.sha256.toLowerCase();
  if (!candidate?.assetUrl || typeof fetchImpl !== "function") return "";
  const repo = candidate.source?.repo || "";
  const ref = candidate.ref || (candidate.version ? `v${candidate.version}` : "");
  const sumsUrl = candidate.sumsUrl || (repo === "kingcharleslzy-ai/dsh-purge" && ref ? `https://github.com/${repo}/releases/download/${ref}/SHA256SUMS.txt` : "");
  if (!sumsUrl) return "";
  const name = decodeURIComponent(new URL(candidate.assetUrl).pathname.split("/").pop() || "");
  const res = await fetchImpl(sumsUrl, { redirect: "follow" });
  if (!res.ok) throw new Error(`无法取得 SHA256SUMS.txt（HTTP ${res.status}）：${sumsUrl}`);
  const text = await res.text();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (m && m[2] === name) return m[1].toLowerCase();
  }
  return "";
}

/**
 * 把已验证下载的候选包交给维护事务安装。
 * 仅自动安装社区主线（包名/维护入口一致）；其他 fork 包名不同，返回 manual 原因由用户按其 README 手动安装。
 */
export async function installPlannedUpdate(plan, { file = "", maintenance = null, reason = "next-update" } = {}) {
  const c = plan?.candidate;
  if (!plan || plan.action === "up-to-date") return { ok: true, skipped: "up-to-date" };
  if (plan.action === "blocked") return { ok: false, blocked: true, reason: plan.reason || "目标版本不兼容当前 DSH" };
  if (!c) return { ok: false, error: plan.reason || "没有候选" };
  if (c.sourceId !== "community") {
    return { ok: false, manual: true, reason: `${c.sourceId} 的包名/维护入口与社区主线不同，Next 不自动切换其他 fork；请按对应仓库 README 备份后手动安装。` };
  }
  if (!file) return { ok: false, error: "缺少已下载并通过校验的安装包" };
  if (!maintenance || typeof maintenance.install !== "function") return { ok: false, error: "缺少可用的维护器（无法执行安装事务）" };
  const res = await maintenance.install(file, { reason, version: c.version });
  return {
    ok: true, kind: "installed", installedVersion: c.version,
    backup_id: res?.backup_id || "", restart_required: res?.restart_required !== false,
    preserved_settings: res?.preserved_settings === true, note: res?.note || "",
    overlay_replay: res?.overlay_replay || null, raw: res,
  };
}

export function formatUpdatePlan(plan) {
  const c = plan.candidate;
  if (!c) return `无法规划更新：${plan.reason}`;
  const date = c.publishedAt ? (c.publishedAtApprox ? `约 ${c.publishedAt}` : c.publishedAt) : "未知";
  return [
    `当前 DSH：${plan.currentDsh} · 已安装 Purge：${plan.installedVersion}`,
    `目标：${c.source.name} ${c.version}（作者：${c.author || c.source.author}，发布日期：${date}）`,
    `适配：${c.level} · ${c.reason}`,
    `动作：${plan.action} — ${plan.reason}`,
    `资产：${c.assetUrl || "未内置，请手动前往该仓库 Release 选择"}`,
    plan.downloadFirst ? "下一步：加 --download 下载到缓存并校验 sha256；确认计划无误后加 --install --yes 交给维护事务安装（自动备份，可 rollback）。跨 fork 源只给出手动安装原因。" : "",
  ].filter(Boolean).join("\n");
}

export function formatInstallResult(result) {
  if (!result) return "安装未执行";
  if (result.skipped === "up-to-date") return "已是该版本，无需安装。";
  if (result.manual) return `未自动安装：${result.reason}`;
  if (!result.ok) return `安装未执行：${result.blocked ? "目标版本被兼容性门禁阻止 — " : ""}${result.reason || result.error || "未知原因"}`;
  return [
    `安装完成：${result.installedVersion || ""}`.trim(),
    `备份 ID：${result.backup_id || "（无）"}（回滚：purge-next rollback ${result.backup_id || "<备份ID>"} --yes）`,
    result.restart_required ? "需要手动完整退出并重新打开 DSH（本工具不会自动重启或自动应用宿主补丁）。" : "",
    result.overlay_replay ? `Overlay 自动重放：尝试 ${result.overlay_replay.attempted?.length || 0} 个，写入 ${result.overlay_replay.appliedCount || 0} 条，待人工 ${result.overlay_replay.needsReview?.length || 0} 个` : "Overlay 自动重放：未开启（默认关）",
    result.note || "",
  ].filter(Boolean).join("\n");
}
