// 从 1.8.27 补丁表生成 PATCH_INTENTS.md（原始意图元数据 + 已整理备注）。
// 用法：node scripts/next/generate-intents.mjs [output.md]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_PATCHES } from "../../lib/patches/index.mjs";
import { CURATED_NOTES } from "../../lib/next/explain.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "docs", "PATCH_INTENTS.md");

function esc(s) { return String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " "); }
function targets(p) {
  const f = p.file;
  if (Array.isArray(f)) return f.join(", ");
  if (typeof f === "string") return f;
  return "";
}

const lines = [];
lines.push("# PATCH_INTENTS — 补丁意图账本（基线 dsh-purge-community 1.8.27）", "");
lines.push("> 本文件由 `scripts/next/generate-intents.mjs` 从 `lib/patches/index.mjs` 的 73 条定义自动生成。");
lines.push("> 「原始说明」来自上游 `desc`；「人工备注」只覆盖经验证的少数补丁，其余原意仍需逐条阅读原实现确认。", "");
lines.push(`- 生成时间：${new Date().toISOString()}`);
lines.push(`- 补丁总数：${ALL_PATCHES.length}`);
lines.push("- 修改原则：先做锚点回归与意图确认，再改匹配/替换算法；不得随意改 patch id、markers 与回退语义。", "");
lines.push("| ID | 名称 | 层 | 类型 | 原始说明 | 目标文件键 | 人工备注 / 原意提醒 |");
lines.push("|---:|---|---|---|---|---|---|");
for (const p of [...ALL_PATCHES].sort((a, b) => Number(a.id) - Number(b.id))) {
  const kind = [p.optional ? "可选" : "核心", p.softSettle ? "软结算" : "", p.skipIfMarked ? "已标记跳过" : ""].filter(Boolean).join(" / ");
  const note = CURATED_NOTES[p.id]?.note || "";
  lines.push(`| ${p.id} | ${esc(p.name)} | ${esc(p.layer)} | ${esc(kind)} | ${esc(p.desc)} | ${esc(targets(p))} | ${esc(note)} |`);
}
lines.push("", "## 待逐条确认的原意问题", "");
lines.push("- 对每个**核心**补丁：它保护的是哪条宿主行为？不变量是什么？删除/绕过会带来什么副作用？");
lines.push("- 对每个**可选/软结算**补丁：在 0.3.0-rc.5 / 未来 0.3.1-rcX 上目标是否还存在？是否已被上游原生吸收（例如 #57）？");
lines.push("- 锚点改动必须在真实目标文件上用应用/还原幂等测试验证，不以“匹配不到就算过”为由放宽。");

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join("\n") + "\n", "utf8");
console.log(`wrote ${out} (${ALL_PATCHES.length} patches)`);
