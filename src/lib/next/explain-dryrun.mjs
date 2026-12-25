// Explain 试运行（R1）：只读检查某个补丁在当前宿主的命中/漂移情况，绝不写盘。
// 复用上游 core.patchStatusDetail + core.patchDrift 的真实判定，不复制补丁算法。
import { buildExplainCards, findExplainCard, formatExplainCard } from "./explain.mjs";

const WOULD_APPLY_STATES = new Set(["pending", "partial"]);
const NOOP_STATES = new Set(["applied", "already", "na", "disabled", "skipped", "not_needed"]);
const BLOCKED_STATES = new Set(["drifted", "unmatched", "missing_file"]);

function rowsOf(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * @param {{core:any, aiBase:string, dshHome?:string, surface?:string, query:string|number, patches?:any[]}} opts
 * @returns 只读试运行结果；不调用任何 apply/write 函数。
 */
export async function explainDryRunFor({ core, aiBase, dshHome, surface, query, patches } = {}) {
  if (!core || typeof core.patchStatusDetail !== "function") throw new Error("缺少可用的核心补丁检查器");
  if (!aiBase) throw new Error("未定位当前 DSH 宿主，无法读取补丁目标文件；可传 --ai-base");
  const all = Array.isArray(patches) ? patches : (core.ALL_PATCHES || []);
  const cards = buildExplainCards(all);
  const card = findExplainCard(cards, query);
  if (!card) return { ok: false, error: `未找到补丁：${query}` };
  const patch = all.find((p) => p.id === card.id);
  if (!patch) return { ok: false, error: `补丁定义缺失：#${card.id}` };
  const options = { surface, dshHome };

  const detail = await core.patchStatusDetail(aiBase, [patch], options);
  const state = detail?.status?.[patch.id] || "unknown";
  const files = rowsOf(detail?.files?.[patch.id]).map((r) => ({
    key: r.key || "", path: r.path || "", status: r.status || "unknown",
    ...(r.error ? { error: String(r.error) } : {}),
  }));

  let drift = null;
  let driftError = "";
  try { drift = await core.patchDrift(aiBase, [patch], options); }
  catch (e) { driftError = String(e?.message || e); }
  const anchorEntries = drift
    ? [...rowsOf(drift.drifted), ...rowsOf(drift.optionalDrift), ...rowsOf(drift.missing), ...rowsOf(drift.chained)].filter((x) => x.id === patch.id)
    : [];
  const anchors = [];
  for (const entry of anchorEntries) {
    if (Array.isArray(entry.anchors) && entry.anchors.length) {
      for (const a of entry.anchors) anchors.push({ ...a, reason: a.reason || entry.reason || "", status: entry.status || "", entryReason: entry.reason || "" });
    } else {
      anchors.push({ reason: entry.reason || "chained", status: entry.status || "", file: "", after: entry.after });
    }
  }

  const pendingRows = files.filter((r) => r.status === "pending");
  const problemRows = files.filter((r) => ["drifted", "unmatched", "unreadable", "missing_file"].includes(r.status));
  let prediction = "unknown";
  let summary = "状态无法确定；试运行没有写入任何文件。";
  if (NOOP_STATES.has(state)) {
    prediction = "noop";
    summary = state === "applied" || state === "already"
      ? "当前宿主目标文件已包含本补丁标记；试运行不会写入。"
      : "该补丁在当前宿主/表面不适用或未启用；试运行不会写入。";
  } else if (WOULD_APPLY_STATES.has(state)) {
    if (pendingRows.length) {
      prediction = "would-apply";
      summary = `将命中 ${pendingRows.length} 个目标文件；若真正执行「应用」会改写它们。本次只读试运行没有写入。`;
      if (problemRows.length) summary += ` 另有 ${problemRows.length} 个目标状态需要人工关注（见 files/anchors）。`;
    } else if (state === "pending") {
      prediction = "blocked";
      summary = "状态为 pending 但没有可写的 pending 目标文件（可能被文件可选规则/漂移影响）；试运行没有写入，请查看 files 与 anchors。";
    } else if (state === "partial") {
      prediction = "blocked";
      summary = "补丁只有部分目标已应用，且没有可写的 pending 目标；试运行没有写入，请查看 files/anchors。";
    }
  } else if (BLOCKED_STATES.has(state)) {
    prediction = "blocked";
    summary = state === "missing_file"
      ? "补丁目标文件缺失；试运行不会写入。"
      : "锚点与当前宿主源码不匹配（上游可能已改）；试运行不会写入。查看 anchors 的旧锚点首行与可能落点，确认后再用 diagnose/reanchor。";
  }
  if (driftError) summary += `（漂移检查附加信息不可用：${driftError}）`;

  return {
    ok: true,
    dryRun: true, writes: false,
    id: patch.id, name: patch.name, layer: patch.layer || "",
    state, prediction, summary,
    files, anchors,
    driftError: driftError || "",
    note: "这是只读试运行：没有调用应用/写入函数；真正应用仍需用户在面板确认并重启生效。",
    card,
  };
}

export function formatExplainDryRun(result) {
  if (!result) return "试运行没有结果。";
  if (!result.ok) return `试运行失败：${result.error || "未知错误"}`;
  const lines = [
    `#${result.id} ${result.name} · 只读试运行`,
    `原始状态：${result.state} · 预测：${result.prediction}`,
    `说明：${result.summary}`,
    `写入：${result.writes ? "是" : "否（未写入任何文件）"}`,
    `目标文件（${result.files.length}）：`,
    ...result.files.map((f) => `  - [${f.status}] ${f.key || "?"} ${f.path}${f.error ? " — " + f.error : ""}`),
  ];
  if (result.anchors.length) {
    lines.push(`锚点证据（${result.anchors.length}）：`);
    for (const a of result.anchors) {
      lines.push(`  - ${a.reason || a.status || "?"} @ ${a.file || "?"}${a.index !== undefined ? " #" + a.index : ""}${a.head ? " · " + a.head : ""}`);
      if (a.suggestion?.line) lines.push(`      可能落点：第 ${a.suggestion.line} 行（匹配 ${a.suggestion.matched}/${a.suggestion.tokenCount}）`);
    }
  }
  lines.push("", result.note, "", "—— 补丁说明卡 ——", formatExplainCard(result.card));
  return lines.join("\n");
}
