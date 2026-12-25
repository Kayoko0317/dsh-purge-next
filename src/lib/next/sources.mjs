// 更新来源注册表 + 兼容性排序（R1 纯逻辑层，可离线运行）。
// 内置快照：2026-12-26。后续可接在线 GitHub Release 刷新；这里不联网、不写盘。
import { compareVersions, satisfies } from "./semver.mjs";

export const SOURCES = Object.freeze([
  {
    id: "community",
    name: "Purge Community（社区主线）",
    repo: "kingcharleslzy-ai/dsh-purge",
    author: "kingcharleslzy-ai",
    defaultBranch: "master",
    priority: 100,
    trust: "builtin",
    note: "当前本机基线；持续适配新版 DSH，更新与回滚机制最完整。",
  },
  {
    id: "zxeb",
    name: "ZXEB/dsh-purge（原版 1.1 线）",
    repo: "ZXEB/dsh-purge",
    author: "ZXEB",
    defaultBranch: "master",
    priority: 70,
    trust: "community",
    note: "原版线活跃延续：锚点重校、流式工具兼容、总开关、离线安装。",
  },
  {
    id: "devinwu66",
    name: "DevinWu66/dsh-purge-022（行为增强线）",
    repo: "DevinWu66/dsh-purge-022",
    author: "DevinWu66",
    defaultBranch: "main",
    priority: 60,
    trust: "community",
    note: "022 线：推脱判定、历史净化、回退清理；仅声明到 0.3.0-rc.2。",
  },
  {
    id: "thekshy",
    name: "Thekshy/dsh-purge",
    repo: "Thekshy/dsh-purge",
    author: "Thekshy",
    defaultBranch: "master",
    priority: 40,
    trust: "community",
    note: "原版线的 0.3.0-rc.2 早期移植。",
  },
  {
    id: "mortyandtimo",
    name: "mortyandtimo/dsh-purge-plus（旧线增强）",
    repo: "mortyandtimo/dsh-purge-plus",
    author: "mortyandtimo",
    defaultBranch: "main",
    priority: 30,
    trust: "community",
    note: "TUN fake-ip、persona prefix 变体、Node 24、幂等锚点；目标很旧。",
  },
  {
    id: "jeffkeeping",
    name: "JeffKeeping/dsh-purge-plus（旧线增强）",
    repo: "JeffKeeping/dsh-purge-plus",
    author: "JeffKeeping",
    defaultBranch: "main",
    priority: 20,
    trust: "community",
    availability: "unknown",
    note: "最后已知 1.4.4 / 0.2.1-rc.2；GitHub 当前可能 404。",
  },
]);

// 内置候选快照。assetUrl 为 null 表示需要用户手填/前往该仓库 Release 选择资产。
export const CANDIDATES = Object.freeze([
  {
    sourceId: "community",
    version: "1.8.27",
    ref: "v1.8.27",
    publishedAt: "2026-12-26",
    dshRange: ">=0.2.1-rc.1 <0.4.0-0",
    testedDsh: ["0.3.0-rc.5", "0.4.0-alpha.1"],
    assetUrl: "https://github.com/kingcharleslzy-ai/dsh-purge/releases/download/v1.8.27/dsh-purge-community-1.8.27.tgz",
    notes: "默认推荐；新增可选梁神模式（默认关闭）。",
  },
  {
    sourceId: "community",
    version: "1.8.26",
    ref: "v1.8.26",
    publishedAt: "2026-12-25",
    dshRange: ">=0.2.1-rc.1 <0.4.0-0",
    testedDsh: ["0.3.0-rc.5"],
    assetUrl: "https://github.com/kingcharleslzy-ai/dsh-purge/releases/download/v1.8.26/dsh-purge-community-1.8.26.tgz",
    notes: "本机当前使用；含本地修补，升级时由 Overlay 保留。",
  },
  {
    sourceId: "zxeb",
    version: "1.1.85",
    ref: "v1.1.85",
    publishedAt: "2026-12-19",
    publishedAtApprox: true,
    dshRange: ">=0.2.0-rc.1 <0.4.0",
    testedDsh: ["0.3.0-rc.4"],
    assetUrl: null,
    notes: "仓库 dshTarget 为 0.3.0-rc.4；rc.5 未单独验证。",
  },
  {
    sourceId: "devinwu66",
    version: "1.3.0",
    ref: "v1.3.0",
    publishedAt: null,
    dshRange: ">=0.3.0-rc.2 <0.3.1-0",
    testedDsh: ["0.3.0-rc.2"],
    assetUrl: null,
    notes: "行为增强线；rc.2 以外未验证。",
  },
  {
    sourceId: "thekshy",
    version: "1.2.1",
    ref: "v1.2.1",
    publishedAt: null,
    dshRange: null,
    testedDsh: ["0.3.0-rc.2"],
    assetUrl: null,
    notes: "旧移植；仅对 0.3.0-rc.2 有声明。",
  },
]);

export function getSource(sourceId, sources = SOURCES) {
  return sources.find((s) => s.id === sourceId) || null;
}

export function compatibilityOf(candidate, currentDsh) {
  const tested = Array.isArray(candidate.testedDsh) ? candidate.testedDsh : [];
  if (tested.includes(currentDsh)) {
    return { level: "recommended", reason: `已声明验证/适配当前 DSH ${currentDsh}` };
  }
  if (candidate.dshRange && satisfies(currentDsh, candidate.dshRange)) {
    return { level: "compatible", reason: `在声明范围 ${candidate.dshRange} 内，但未单独验证 ${currentDsh}` };
  }
  if (!candidate.dshRange) {
    return { level: "unverified", reason: "未声明 DSH 兼容范围" };
  }
  return { level: "incompatible", reason: `不在声明范围 ${candidate.dshRange} 内` };
}

const LEVEL_WEIGHT = { recommended: 4, compatible: 3, unverified: 2, incompatible: 1 };

function timeValue(value) {
  if (!value) return -Infinity;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : -Infinity;
}

function compareVersionText(a, b) {
  try { return compareVersions(a, b); } catch { return a < b ? -1 : a > b ? 1 : 0; }
}

export function rankCandidates(currentDsh, options = {}) {
  const sources = options.sources || SOURCES;
  const preferredSource = options.preferredSource || "community";
  const candidates = (options.candidates || CANDIDATES).map((c) => {
    const source = getSource(c.sourceId, sources) || {
      id: c.sourceId || "unknown", name: c.sourceId || "unknown", repo: "", author: c.author || "",
      priority: 0, trust: "unknown", note: "",
    };
    return { ...c, source, ...compatibilityOf(c, currentDsh) };
  });
  candidates.sort((a, b) => {
    const lw = (LEVEL_WEIGHT[b.level] || 0) - (LEVEL_WEIGHT[a.level] || 0);
    if (lw) return lw;
    const pw = (b.source.priority || 0) - (a.source.priority || 0);
    if (pw) return pw;
    if (a.source.id === preferredSource && b.source.id !== preferredSource) return -1;
    if (b.source.id === preferredSource && a.source.id !== preferredSource) return 1;
    const tw = timeValue(b.publishedAt) - timeValue(a.publishedAt);
    if (tw) return tw;
    return compareVersionText(b.version, a.version);
  });
  return candidates;
}

export function recommendCandidate(currentDsh, options = {}) {
  const ranked = rankCandidates(currentDsh, options);
  const top = ranked[0] || null;
  if (!top) return { candidate: null, reason: "没有可用候选" };
  if (top.level === "incompatible") return { candidate: top, reason: "没有适配当前 DSH 的候选；请手动选择其他版本/分支或等待适配" };
  return { candidate: top, reason: `${top.level}：${top.source.name} ${top.version}（${top.reason}）` };
}

export function formatCandidatesText(currentDsh, ranked) {
  const lines = [`当前 DSH：${currentDsh}`, "兼容级别：recommended（已适配当前版本） > compatible（范围匹配但未验证） > unverified > incompatible", ""];
  if (!ranked.length) return lines.concat("没有候选").join("\n");
  ranked.forEach((c, i) => {
    const date = c.publishedAt ? (c.publishedAtApprox ? `约 ${c.publishedAt}` : c.publishedAt) : "未知";
    lines.push(
      `${i + 1}. [${c.level}] ${c.source.name} ${c.version}`,
      `   仓库：${c.source.repo} · 作者：${c.author || c.source.author} · 发布日期：${date}`,
      `   适配：${c.dshRange || "未声明"} · tested: ${(c.testedDsh || []).join(", ") || "无"}`,
      `   说明：${c.reason}${c.notes ? "；" + c.notes : ""}`,
      `   资产：${c.assetUrl || "未内置，请在对应 Release 选择 tgz/资产"}`,
    );
  });
  return lines.join("\n");
}
