// Explain-lite：把补丁表翻译成人话卡片（只读）。
// 意图说明来自上游补丁自带的 desc / 字段；带 curated 标记的是根据版本适配经验手写的备注。
import { ALL_PATCHES } from "../patches/index.mjs";

export const CURATED_NOTES = Object.freeze({
  57: {
    note: "上游 pi-ai 1.9.0 已在两个目标里原生实现 nativeGate（仅 Codex/OpenAI/Azure 用 developer 角色）；新宿主上此补丁是可选且通常无需再打。旧 profile 残留的 pi-ai 0.82.x 不应作为新版行为依据。",
    verify: "检查真实运行版本的 pi-ai 里是否已含 model.api === \"openai-codex-responses\" 的原生判断；旧目标文件只作兼容参考。",
  },
  71: {
    note: "为 liangshen 预设剥离官方身份句；DSH 0.3.0 起 dsh-persona 可能用 config.text 而非 config.prefix，检测/补丁需同时支持两种字段，不能把字段漂移误报成补丁失败。",
    verify: "在真实预设文件上查看剩余 persona 文本与 marker；用 selfcheck 的 #71 明细核对。",
  },
  17: {
    note: "观察策略放行：使 edit/delete 不再先要求 read，并取消版本冲突门。默认随核心补丁应用，属于高风险/高收益层，改前需回归。",
    verify: "对 fs-observation-policy 的目标方法做搜索；用 selfcheck 的观察策略层核对。",
  },
  5: {
    note: "审批提示句改写：让会话在 full-access 下不被“必须审批/不能提权”的句子限制。属于策略文本层，必须与宿主实际 permission 选择一起验证。",
    verify: "查看当前 policy 文本 marker；运行中面板核对权限层的 sandbox/approval 是否 full/never。",
  },
});

function targetsOf(patch) {
  const f = patch.file;
  if (Array.isArray(f)) return f.slice();
  if (typeof f === "string" && f) return [f];
  return [];
}

function patternCount(patch) {
  if (Array.isArray(patch.replacements)) return patch.replacements.length;
  if (Array.isArray(patch.patterns)) return patch.patterns.length;
  return 0;
}

export function buildExplainCards(patches = ALL_PATCHES) {
  return (patches || []).map((patch) => {
    const curated = CURATED_NOTES[patch.id] || null;
    return {
      id: patch.id,
      name: patch.name,
      layer: patch.layer || "",
      layerEn: patch.layer_en || "",
      desc: patch.desc || "",
      optional: Boolean(patch.optional),
      softSettle: Boolean(patch.softSettle),
      skipIfMarked: Boolean(patch.skipIfMarked),
      targets: targetsOf(patch),
      rel: Array.isArray(patch.rel) ? patch.rel : (patch.rel ? [patch.rel] : []),
      markerCount: Array.isArray(patch.markers) ? patch.markers.length : 0,
      replacementCount: patternCount(patch),
      intent: curated ? curated.note : (patch.desc || "（上游未提供说明）"),
      intentSource: curated ? "curated + upstream" : "upstream desc",
      verify: curated?.verify || "对照目标文件锚点；确认应用/还原均通过并查看 selfcheck 对应层。",
      // 不在卡片里直接放整段 replace 正则，避免泄成大 HTML；--json 里保留 marker 便于审计。
      markers: Array.isArray(patch.markers) ? patch.markers : [],
    };
  });
}

export function findExplainCard(cards, query) {
  const q = String(query ?? "").trim();
  if (!q) return null;
  const asId = Number(q);
  if (Number.isInteger(asId)) return cards.find((c) => c.id === asId) || null;
  const lower = q.toLowerCase();
  return cards.find((c) => c.name.toLowerCase() === lower) || cards.find((c) => c.name.toLowerCase().includes(lower)) || null;
}

export function formatExplainCard(card) {
  if (!card) return "未找到对应补丁。";
  return [
    `#${card.id} ${card.name}`,
    `层：${card.layer}${card.optional ? " · 可选" : ""}${card.softSettle ? " · 软结算" : ""}${card.skipIfMarked ? " · 已标记跳过" : ""}`,
    `原始说明：${card.desc || "（无）"}`,
    `它意味着什么：${card.intent}`,
    `目标文件键：${card.targets.join(", ") || "（未声明）"}${card.rel.length ? " · 相对路径：" + card.rel.join("/") : ""}`,
    `补丁片段数：${card.replacementCount} · marker 数：${card.markerCount}`,
    `怎么验证：${card.verify}`,
    `说明来源：${card.intentSource}`,
  ].join("\n");
}

export function formatExplainList(cards) {
  const byLayer = new Map();
  for (const c of cards) {
    if (!byLayer.has(c.layer)) byLayer.set(c.layer, []);
    byLayer.get(c.layer).push(c);
  }
  const lines = [`共 ${cards.length} 条补丁（只读速览；详情用 explain <id>）`];
  for (const [layer, list] of byLayer) {
    lines.push("", `【${layer}】`);
    for (const c of list) lines.push(`  #${c.id} ${c.name}${c.optional ? " [可选]" : ""} — ${c.desc}`);
  }
  return lines.join("\n");
}
