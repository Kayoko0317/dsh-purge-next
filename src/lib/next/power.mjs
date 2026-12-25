// ZXEB“总开关”思路的安全版（R3）：只控制 Purge 运行时提示词注入/由注入开关约束的 LLM 钩子，
// 不改宿主文件、不删补丁、不动 prompt-inject.md 或用户数据；关闭后随时可恢复。
// 状态独立保存在 $DSH_HOME/dsh-purge-next/power.json；文件不存在 = active（不改变既有行为）。
import fs from "node:fs";
import path from "node:path";

const MODES = new Set(["active", "suspended"]);

export function powerFile(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "power.json");
}

export function powerAuditPath(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "power-audit.jsonl");
}

function normalizeMode(mode) {
  return MODES.has(mode) ? mode : "active";
}

export function readPowerState(dshHome) {
  const fallback = { mode: "active", reason: "", by: "", updatedAt: null, error: "" };
  try {
    const raw = JSON.parse(fs.readFileSync(powerFile(dshHome), "utf8"));
    if (!raw || typeof raw !== "object") return fallback;
    return {
      mode: normalizeMode(raw.mode),
      reason: typeof raw.reason === "string" ? raw.reason : "",
      by: typeof raw.by === "string" ? raw.by : "",
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
      error: raw.mode && !MODES.has(raw.mode) ? `未知模式 ${String(raw.mode)}，按 active 处理` : "",
    };
  } catch (e) {
    if (e?.code === "ENOENT") return fallback;
    return { ...fallback, error: `无法读取 power.json：${e?.message || e}` };
  }
}

/** 运行时唯一判定：文件缺失/损坏都按 active 处理，避免意外停掉用户正在用的 Purge。 */
export function isRuntimeSuspended(dshHome) {
  return readPowerState(dshHome).mode === "suspended";
}

export function readPowerAudit(dshHome, limit = 50) {
  try {
    const lines = fs.readFileSync(powerAuditPath(dshHome), "utf8").split("\n").filter((l) => l.trim());
    return lines.slice(-Math.max(1, limit)).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } });
  } catch { return []; }
}

function appendAudit(dshHome, entry) {
  try {
    fs.mkdirSync(path.dirname(powerAuditPath(dshHome)), { recursive: true });
    fs.appendFileSync(powerAuditPath(dshHome), JSON.stringify(entry) + "\n", "utf8");
  } catch { /* 审计失败不影响开关本身 */ }
}

/**
 * 切换运行模式并写审计。重复设置同一模式也幂等，但只在模式变化时追加审计。
 * 只写 Next 自己的状态文件；不会自动应用/还原宿主补丁，也不会重启。
 */
export function setPowerState(dshHome, mode, { reason = "", by = "cli", now = new Date().toISOString() } = {}) {
  if (!MODES.has(mode)) throw new Error(`未知的 Purge 运行模式：${mode}（只支持 active / suspended）`);
  const before = readPowerState(dshHome);
  const next = { mode, reason: String(reason || ""), by: String(by || ""), updatedAt: now };
  const file = powerFile(dshHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
  if (before.mode !== mode) appendAudit(dshHome, { at: now, from: before.mode, to: mode, reason: next.reason, by: next.by });
  return readPowerState(dshHome);
}

export function formatPowerState(state, audit = []) {
  const lines = [
    state.mode === "suspended" ? "Purge 运行模式：已停用（suspended）" : "Purge 运行模式：正常运行（active）",
    `更新于：${state.updatedAt || "从未切换"}${state.by ? " · by " + state.by : ""}${state.reason ? " · 原因：" + state.reason : ""}`,
  ];
  if (state.error) lines.push(`注意：${state.error}`);
  lines.push(
    "",
    "停用范围：Purge 运行时提示词注入（主注入、软更新包、能力协议、强化段、探针）以及受注入开关约束的拒答救援等 LLM 钩子。",
    "停用不会：修改/还原已写入的宿主补丁、删除规则/技能/提示词、改 prompt-inject.md、自动重启。",
    "恢复：purge-next power on（立即生效，无需重启；进行中的请求可能仍带上一轮的段）。",
  );
  if (audit.length) {
    lines.push("", "最近切换记录：");
    for (const a of audit.slice(-10)) lines.push(`  ${a.at || "?"}  ${a.from || "?"} → ${a.to || "?"}${a.by ? "  by " + a.by : ""}${a.reason ? "  原因：" + a.reason : ""}`);
  }
  return lines.join("\n");
}
