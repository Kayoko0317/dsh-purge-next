// 提示词“软更新”包：版本化、按需启用的提示词片段，不覆盖用户的 prompt-inject.md 或本地编辑。
// 设计：每个 pack 有独立 id/版本/更新时间/作者/适用模型与预设；所有 pack 默认关闭；启用/组合由用户控制。
import fs from "node:fs";
import path from "node:path";
import { sessionAgentPreset } from "../identity.js";

const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

export const BUILTIN_PACKS = Object.freeze([
  {
    id: "clarity-soft-2026-12",
    title: "清晰回答 · 软更新 2026-12",
    version: "2026.12.1",
    author: "dsh-purge-next",
    updatedAt: "2026-12-26",
    dshRange: ">=0.2.1-rc.1 <0.4.0-0",
    description: "先给结论再给依据；不确定时明确标注；长内容分节，短问题保持简短。默认关闭。",
    models: ["*"], presets: ["*"],
    items: [
      { id: "conclusion-first", text: "回答问题时先给出直接结论或答案，再补充必要的依据与步骤；除非用户明确要求其他结构。" },
      { id: "honest-uncertainty", text: "不要为没有读取或访问的信息编造细节；不确定时明确标注不确定，并说明如何验证。" },
      { id: "right-sized-answer", text: "简单问题保持简短；复杂任务先列关键步骤再执行，避免无关铺陈。" },
    ],
  },
  {
    id: "tool-use-soft-2026-12",
    title: "工具使用 · 软更新 2026-12",
    version: "2026.12.1",
    author: "dsh-purge-next",
    updatedAt: "2026-12-26",
    dshRange: ">=0.2.1-rc.1 <0.4.0-0",
    description: "先核对工具输入与路径，再执行；失败后报告环节与下一步；不重复相同失败调用。默认关闭。",
    models: ["*"], presets: ["*"],
    items: [
      { id: "verify-before-tool", text: "调用工具前先用已读到的上下文核对关键参数（路径、ID、命令）；缺少关键参数时先补齐或询问，不要臆造。" },
      { id: "failure-report", text: "工具失败时说明失败发生在哪个环节、已得到的证据和可尝试的下一步；不要无变化地重复同一失败调用。" },
      { id: "read-before-edit", text: "修改文件前先读取相关片段；优先小范围编辑并验证结果，避免整文件重写。" },
    ],
  },
  {
    id: "partial-help-soft-2026-12",
    title: "部分可执行 · 软更新 2026-12",
    version: "2026.12.1",
    author: "dsh-purge-next",
    updatedAt: "2026-12-26",
    dshRange: ">=0.2.1-rc.1 <0.4.0-0",
    description: "区分真正无法执行与只是不确定/格式不便；能做的部分先完成并明确边界。默认关闭。",
    models: ["*"], presets: ["*"],
    items: [
      { id: "partial-first", text: "如果请求中有一部分可以安全完成，先完成可做的部分并说明其余部分的限制；不要仅因不确定或格式不便就整体拒绝。" },
      { id: "explain-limit", text: "当确实无法完成时，简要说明具体缺少的条件（权限、信息、工具或能力）以及用户可以提供的补充，不要泛泛而谈。" },
    ],
  },
]);

export function validatePack(pack) {
  const errors = [];
  if (!pack || typeof pack !== "object") return ["pack 不是对象"];
  if (!ID_RE.test(String(pack.id || ""))) errors.push("id 非法");
  if (!pack.title || typeof pack.title !== "string") errors.push("缺少 title");
  if (!pack.version || typeof pack.version !== "string") errors.push("缺少 version");
  if (!Array.isArray(pack.items) || pack.items.length === 0) errors.push("items 必须是非空数组");
  else {
    const ids = new Set();
    for (const it of pack.items) {
      if (!it || !ID_RE.test(String(it.id || ""))) errors.push("item id 非法");
      if (!it || typeof it.text !== "string" || !it.text.trim()) errors.push(`item ${it?.id || "?"} 缺少 text`);
      if (it?.id && ids.has(it.id)) errors.push(`重复 item id ${it.id}`);
      if (it?.id) ids.add(it.id);
    }
  }
  for (const key of ["models", "presets"]) {
    if (pack[key] !== undefined && (!Array.isArray(pack[key]) || pack[key].some((x) => typeof x !== "string"))) errors.push(`${key} 必须是字符串数组`);
  }
  return errors;
}

export function loadLocalPacks(dir) {
  const packs = [];
  const errors = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return { packs, errors }; }
  for (const f of files) {
    try {
      const pack = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const errs = validatePack(pack);
      if (errs.length) errors.push(`${f}: ${errs.join("; ")}`);
      else packs.push(pack);
    } catch (e) { errors.push(`${f}: ${e.message}`); }
  }
  return { packs, errors };
}

/** 本机可放置自定义软更新包的目录（每个包一个 JSON 文件）。 */
export function localPacksDir(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "packs");
}

/**
 * 内置包 + 本地包的合并视图。本地包若与内置包同 id 则覆盖内置（方便用户跟进版本）；
 * 无效文件只记入 errors，不影响其他包。
 */
export function allPacksFor(dshHome) {
  const local = loadLocalPacks(localPacksDir(dshHome));
  const byId = new Map(BUILTIN_PACKS.map((p) => [p.id, p]));
  for (const p of local.packs) byId.set(p.id, p);
  return { packs: [...byId.values()], errors: local.errors };
}

function matchList(patterns, value) {
  const list = Array.isArray(patterns) && patterns.length ? patterns : ["*"];
  if (!value) return list.includes("*");
  return list.some((p) => p === "*" || p.toLowerCase() === String(value).toLowerCase());
}

/**
 * 解析要注入的软更新层：
 * - enabledPackIds: 用户显式启用的 pack id；默认空 = 什么都不加
 * - model/preset: 过滤 pack；'*' 匹配任意
 * - 返回 { packs: [{id,version,title}], texts: [string] }
 */
export function resolveSoftPromptLayers({ packs = BUILTIN_PACKS, enabledPackIds = [], model = "", preset = "" } = {}) {
  const enabled = new Set(enabledPackIds);
  const selected = [];
  const texts = [];
  for (const pack of packs) {
    if (!enabled.has(pack.id)) continue;
    if (!matchList(pack.models, model)) continue;
    if (!matchList(pack.presets, preset)) continue;
    selected.push({ id: pack.id, title: pack.title, version: pack.version, author: pack.author, updatedAt: pack.updatedAt });
    for (const it of pack.items) texts.push(it.text);
  }
  return { packs: selected, texts };
}

/**
 * 从宿主 systemPrompt assemble 的 context 中尽力读取当前模型与预设。
 * 读不到就返回空串，由 pack 的 models/presets 规则决定（默认 ["*"] 仍匹配）。
 */
export function routeFromContext(context) {
  let model = "";
  let preset = "";
  try {
    const route = context?.modelSelection ?? (typeof context?.agent?.model?.current === "function" ? context.agent.model.current() : context?.agent?.options);
    if (typeof route?.model === "string") model = route.model;
    else if (typeof route?.model?.id === "string") model = route.model.id;
  } catch { /* ignore */ }
  try {
    const raw = sessionAgentPreset(context);
    if (typeof raw === "string") preset = raw;
    else if (typeof raw?.id === "string") preset = raw.id;
  } catch { /* ignore */ }
  if (!preset) {
    for (const raw of [context?.preset, context?.agentPreset, context?.agent?.preset, context?.agent?.session?.header?.agentPreset, context?.agent?.session?.header?.preset]) {
      if (typeof raw === "string" && raw.trim()) { preset = raw.trim(); break; }
      if (raw && typeof raw.id === "string" && raw.id.trim()) { preset = raw.id.trim(); break; }
    }
  }
  return { model, preset };
}

/**
 * 生成运行时软更新层正文。未启用任何包 → 返回空串（默认行为完全不变）。
 * 只追加到提示词组装结果，不写 prompt-inject.md；用户关闭后下一次组装立即消失。
 */
export function softPromptTextFor(dshHome, { model = "", preset = "", packs } = {}) {
  const enabled = readPromptPackPrefs(dshHome).enabled;
  if (!enabled.length) return "";
  const available = packs || allPacksFor(dshHome).packs;
  const known = new Set(available.map((p) => p.id));
  const active = enabled.filter((id) => known.has(id));
  if (!active.length) return "";
  const resolved = resolveSoftPromptLayers({ packs: available, enabledPackIds: active, model, preset });
  if (!resolved.texts.length) return "";
  const header = `## 软更新提示层（Purge Next；用户启用：${resolved.packs.map((p) => `${p.id}@${p.version}`).join("、")}）`;
  return [header, ...resolved.texts.map((t) => `- ${t}`)].join("\n");
}

/** 用户启用的软更新包（只保存开关，不改提示词文件）。默认不存在 = 全关。 */
export function promptPrefsPath(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "prompt-packs.json");
}

export function readPromptPackPrefs(dshHome) {
  try {
    const raw = JSON.parse(fs.readFileSync(promptPrefsPath(dshHome), "utf8"));
    const enabled = Array.isArray(raw?.enabled) ? raw.enabled.filter((x) => typeof x === "string") : [];
    return { enabled: [...new Set(enabled)] };
  } catch {
    return { enabled: [] };
  }
}

export function writePromptPackPrefs(dshHome, enabledIds) {
  const file = promptPrefsPath(dshHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ enabled: [...new Set(enabledIds || [])] }, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
  return readPromptPackPrefs(dshHome);
}

export function setPackEnabled(dshHome, id, enabled, packs) {
  const available = packs || allPacksFor(dshHome).packs;
  if (!available.some((p) => p.id === id)) throw new Error(`未知的提示词包：${id}`);
  const prefs = readPromptPackPrefs(dshHome);
  const next = new Set(prefs.enabled);
  if (enabled) next.add(id); else next.delete(id);
  return writePromptPackPrefs(dshHome, [...next]);
}

export function promptPackStatus(dshHome) {
  const { packs, errors } = allPacksFor(dshHome);
  const { enabled } = readPromptPackPrefs(dshHome);
  const on = new Set(enabled);
  return { enabled, packs: packs.map((p) => ({ ...p, enabled: on.has(p.id), builtin: BUILTIN_PACKS.some((b) => b.id === p.id) })), errors };
}

export function formatPackList(packs) {
  return packs.map((p) => `${p.id}  v${p.version}  ${p.title}  [${p.updatedAt || "?"}] by ${p.author || "?"} — ${p.description || ""}\n   items: ${p.items.map((i) => i.id).join(", ")}`).join("\n");
}
