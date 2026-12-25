// Purge Next 面板：只读的环境体检 / 更新来源 / 补丁解释 / Overlay 状态。
// 写入动作（下载安装、overlay apply/force）仍由 CLI 或维护系统执行，默认不在此处产生副作用。
import { h, useEffect, useState } from "../shared/react.js";
import { apiJson } from "../api/client.js";
import { Btn } from "./primitives.js";

const SUBTABS = [
  ["doctor", "环境体检", "envdoctor"],
  ["sources", "更新来源", "sources"],
  ["explain", "补丁解释", "explain"],
  ["overlay", "本地 Overlay", "overlay"],
  ["promptpacks", "软更新包", "promptpacks"],
  ["power", "安全开关", "power"],
];

function panelBox(children) {
  return h("div", { className: "dshpp-card", style: { padding: "16px", display: "grid", gap: "12px" } }, children);
}

function StatusRow({ c }) {
  const mark = c.status === "ok" ? "✓" : c.status === "info" ? "ℹ" : c.status === "warn" ? "⚠" : "✗";
  return h(
    "div",
    { style: { padding: "10px 0", borderTop: "1px solid var(--dsh-border, rgba(127,127,127,.25))" } },
    h("div", { style: { fontWeight: 600 } }, mark + " " + c.title),
    h("div", { style: { opacity: 0.86, marginTop: 2 } }, c.summary),
    ...(c.detail?.missing?.length ? [h("div", { key: "missing", className: "dshpp-muted", style: { fontSize: 12, marginTop: 4 } }, "缺失：" + c.detail.missing.join("、"))] : []),
    ...(c.detail?.incompatible?.length ? c.detail.incompatible.map((p) => h("div", { key: p.name, className: "dshpp-muted", style: { fontSize: 12, marginTop: 4 } }, "• " + p.name + "@" + p.version + "：" + p.requirements.join("; "))) : []),
    ...(c.fixes || []).map((f, i) => h("div", { key: "fix" + i, className: "dshpp-muted", style: { fontSize: 12, marginTop: 4 } }, "→ " + f)),
  );
}

function DoctorView({ data }) {
  return panelBox([
    h("div", { className: "dshpp-muted" }, "只读体检 · DSH " + data.hostVersion + " · " + data.generatedAt),
    h("div", { style: { fontWeight: 600 } }, "汇总：ok " + data.summary.ok + " · warn " + data.summary.warn + " · fail " + data.summary.fail + " · info " + data.summary.info),
    ...(data.checks || []).map((c) => h(StatusRow, { key: c.id, c })),
    ...(data.next?.length ? [h("div", { key: "next", className: "dshpp-muted", style: { fontSize: 12 } }, "建议下一步：" + data.next.join(" ｜ "))] : []),
  ]);
}

function SourcesView({ data }) {
  const cs = data.candidates || [];
  return panelBox([
    h("div", { className: "dshpp-muted" }, "当前 DSH：" + data.currentDsh + "；推荐依据：适配当前版本 > 声明范围 > 未验证；同级别按来源优先级/日期。"),
    h("div", { style: { fontWeight: 600 } }, "推荐：" + (data.recommended?.candidate ? data.recommended.candidate.source.name + " " + data.recommended.candidate.version : "无") + " — " + (data.recommended?.reason || "")),
    ...cs.map((c) => h("div", { key: c.sourceId + "@" + c.version, style: { padding: "10px 0", borderTop: "1px solid var(--dsh-border, rgba(127,127,127,.25))" } },
      h("div", { style: { fontWeight: 600 } }, "[" + c.level + "] " + c.source.name + " " + c.version),
      h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "仓库：" + c.source.repo + " · 作者：" + (c.author || c.source.author) + " · 发布日期：" + (c.publishedAt ? (c.publishedAtApprox ? "约 " + c.publishedAt : c.publishedAt) : "未知")),
      h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "适配：" + (c.dshRange || "未声明") + " · tested：" + ((c.testedDsh || []).join(", ") || "无")),
      h("div", { style: { fontSize: 13, marginTop: 4 } }, c.reason + (c.notes ? "；" + c.notes : "")),
      c.assetUrl ? h("div", { style: { fontSize: 12, marginTop: 4 } }, h("a", { href: c.assetUrl, target: "_blank", rel: "noreferrer" }, "打开 Release 资产")) : h("div", { className: "dshpp-muted", style: { fontSize: 12, marginTop: 4 } }, "未内置资产地址：请到对应仓库 Release 手动选择"),
    )),
    h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "下载/安装请用 CLI：purge-next update [--to source@version] [--download]；写回 profile 仍由维护系统/插件管理器执行。"),
  ]);
}

function ExplainView({ data, dry, onDryRun, dryBusy }) {
  const cards = data.cards || [];
  return panelBox([
    h("div", { className: "dshpp-muted" }, "共 " + cards.length + " 条补丁（只读说明）。点击展开看原意、目标与验证方式；每条可做「只读试运行」：复用上游补丁检查器报告当前命中/漂移，不写入任何文件。修改算法前先读 PATCH_INTENTS.md。"),
    ...cards.map((c) => h("details", { key: c.id, style: { padding: "8px 0", borderTop: "1px solid var(--dsh-border, rgba(127,127,127,.25))" } },
      h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "#" + c.id + " " + c.name + (c.optional ? " [可选]" : "") + " — " + c.desc),
      h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: 8 } }, [
        h(Btn, { key: "dry", tiny: true, disabled: dryBusy === String(c.id), onClick: () => onDryRun(String(c.id)) }, dryBusy === String(c.id) ? "检查中…" : "只读试运行"),
        dry && dry.id === c.id && dry.ok ? h("span", { key: "res", style: { fontSize: 12, fontWeight: 600 } }, "预测：" + dry.prediction + " · 状态：" + dry.state) : null,
      ]),
      dry && dry.id === c.id && dry.ok ? h("div", { style: { fontSize: 12, marginTop: 6, padding: "8px", borderRadius: 6, background: "rgba(127,127,127,.10)" } }, [
        h("div", { key: "s", style: { fontWeight: 600 } }, dry.summary),
        h("div", { key: "w", className: "dshpp-muted" }, "写入：" + (dry.writes ? "是" : "否（只读试运行）")),
        ...(dry.files || []).map((f) => h("div", { key: "f" + f.key + f.path, className: "dshpp-muted" }, "• [" + f.status + "] " + (f.key || "?") + " " + f.path + (f.error ? " — " + f.error : ""))),
        ...(dry.anchors || []).map((a, i) => h("div", { key: "a" + i, className: "dshpp-muted" }, "⚠ " + (a.reason || a.status || "?") + " @ " + (a.file || "?") + (a.index !== undefined ? " #" + a.index : "") + (a.head ? " · " + a.head : "") + (a.suggestion?.line ? " → 可能落点第 " + a.suggestion.line + " 行" : ""))),
      ]) : null,
      dry && dry.id === c.id && !dry.ok ? h("div", { className: "dshpp-warn", style: { fontSize: 12, marginTop: 6 } }, "试运行失败：" + (dry.error || "未知错误")) : null,
      h("div", { style: { whiteSpace: "pre-wrap", fontSize: 13, marginTop: 8, lineHeight: 1.6 } },
        "它意味着什么：" + c.intent + "\n目标文件键：" + (c.targets.join(", ") || "—") + (c.rel.length ? " · rel=" + c.rel.join("/") : "") + "\n片段数：" + c.replacementCount + " · marker 数：" + c.markerCount + "\n怎么验证：" + c.verify + "\n说明来源：" + c.intentSource,
      ),
    )),
  ]);
}

function OverlayView({ data }) {
  return panelBox([
    h("div", { className: "dshpp-muted" }, "Overlay 账本（本地修补）：根目录 " + data.root),
    h("div", { style: { fontWeight: 600 } }, "总计：" + data.summary.overlays + " 个 overlay / " + data.summary.entries + " 条目 · 已应用 " + data.summary.applied + " · 冲突 " + data.summary.conflict + " · 目标缺失 " + data.summary.missingTarget),
    ...(((data.overlays || []).length ? data.overlays : [{ id: "(空)", name: "尚未登记 overlay", entries: [] }])).map((o) => h("div", { key: o.id, style: { padding: "10px 0", borderTop: "1px solid var(--dsh-border, rgba(127,127,127,.25))" } },
      h("div", { style: { fontWeight: 600 } }, o.id + "（" + o.name + "）" + (o.dshVersion ? " · DSH " + o.dshVersion : "")),
      ...(o.entries || []).map((e) => h("div", { key: e.target, className: "dshpp-muted", style: { fontSize: 12 } }, "[" + e.status + "] " + e.target)),
    )),
    h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "登记/重放/备份用 CLI：purge-next overlay add|status|apply [--force]|remove。面板只显示状态。"),
  ]);
}

function PromptPacksView({ data, onToggle, busy }) {
  const enabled = new Set(data.enabled || []);
  return panelBox([
    h("div", { className: "dshpp-muted" }, "提示词软更新包（全部默认关闭；开关持久化在 $DSH_HOME/dsh-purge-next/prompt-packs.json，不改 prompt-inject.md）。启用后作为独立段 dsh-purge-next-soft 追加到运行时提示词组装；停用后下一次组装即消失。也可用 CLI：purge-next promptpacks enable|disable <id>。"),
    h("div", { style: { fontWeight: 600 } }, "当前已启用：" + (enabled.size ? [...enabled].join(", ") : "（无）")),
    ...(data.errors?.length ? data.errors.map((e, i) => h("div", { key: "perr" + i, className: "dshpp-warn", style: { fontSize: 12 } }, "本地包错误：" + e)) : []),
    ...(data.packs || []).map((p) => h("div", { key: p.id, style: { padding: "10px 0", borderTop: "1px solid var(--dsh-border, rgba(127,127,127,.25))" } },
      h("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, [
        h("div", { key: "t", style: { fontWeight: 600, flex: "1 1 auto" } }, (enabled.has(p.id) ? "● " : "○ ") + p.title + "  v" + p.version),
        h(Btn, { key: "b", tiny: true, kind: enabled.has(p.id) ? undefined : "primary", disabled: busy === p.id, onClick: () => onToggle(p.id, !enabled.has(p.id)) }, busy === p.id ? "处理中…" : (enabled.has(p.id) ? "停用" : "启用")),
      ]),
      h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, p.id + " · 作者 " + p.author + " · 更新 " + p.updatedAt + " · " + (p.dshRange || "未声明") + " · 模型 " + (p.models || ["*"]).join("/") + " · 预设 " + (p.presets || ["*"]).join("/")),
      h("div", { style: { fontSize: 13, marginTop: 4 } }, p.description || ""),
      ...(p.items || []).map((it) => h("div", { key: it.id, className: "dshpp-muted", style: { fontSize: 12, marginTop: 3 } }, "• " + it.id + "：" + it.text)),
    )),
  ]);
}

function PowerView({ data, onSwitch, busy }) {
  const suspended = data.mode === "suspended";
  return panelBox([
    h("div", { className: "dshpp-muted" }, "Purge Next 运行开关（默认正常；独立状态文件，不改宿主补丁、不删规则/技能、不改 prompt-inject.md、不自动重启）。"),
    h("div", { style: { fontWeight: 600, fontSize: 15 } }, suspended ? "⏸ 已停用（suspended）" : "▶ 正常运行（active）"),
    h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "最近切换：" + (data.updatedAt || "从未切换") + (data.by ? " · by " + data.by : "") + (data.reason ? " · 原因：" + data.reason : "")),
    h("div", { style: { fontSize: 13, lineHeight: 1.6 } }, suspended
      ? "停用中：主注入、软更新包、能力协议、强化段、探针与受注入开关约束的拒答救援等运行时钩子都不会生效。已经写入宿主文件的补丁保持原样。"
      : "正常：按现有配置运行各项注入。停用只影响运行时注入，不会替你还原宿主补丁。"),
    h("div", { style: { display: "flex", gap: "8px" } }, [
      h(Btn, { key: "toggle", tiny: false, kind: suspended ? "primary" : undefined, disabled: busy === "power", onClick: () => onSwitch(suspended ? "active" : "suspended") }, busy === "power" ? "处理中…" : (suspended ? "恢复运行" : "停用运行时注入")),
    ]),
    ...((data.audit || []).length ? [
      h("div", { key: "audit-title", className: "dshpp-muted", style: { fontSize: 12, marginTop: 8 } }, "最近切换记录："),
      ...data.audit.slice(-8).map((a, i) => h("div", { key: "a" + i, className: "dshpp-muted", style: { fontSize: 12 } }, (a.at || "?") + "  " + (a.from || "?") + " → " + (a.to || "?") + (a.by ? " · " + a.by : "") + (a.reason ? " · " + a.reason : ""))),
    ] : []),
  ]);
}

export function NextSection() {
  const [sub, setSub] = useState("doctor");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [dry, setDry] = useState(null);
  const [dryBusy, setDryBusy] = useState("");
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(""); setData(null);
    apiJson("/dsh-purge-next/" + sub, { method: "GET" })
      .then((r) => { if (!alive) return; if (!r || r.ok === false) throw new Error((r && r.error) || "请求失败"); setData(r); })
      .catch((e) => { if (alive) setError(String((e && e.message) || e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [sub, tick]);
  const postJson = async (path, body) => {
    const r = await apiJson(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r || r.ok === false) throw new Error((r && r.error) || "操作失败");
    return r;
  };
  const togglePack = async (id, enabled) => {
    setBusy(id); setActionError("");
    try { await postJson("/dsh-purge-next/promptpacks", { id, enabled }); setTick((v) => v + 1); }
    catch (e) { setActionError(String((e && e.message) || e)); }
    finally { setBusy(""); }
  };
  const switchPower = async (mode) => {
    setBusy("power"); setActionError("");
    try { await postJson("/dsh-purge-next/power", { mode, reason: mode === "suspended" ? "用户在面板停用运行时注入" : "用户在面板恢复" }); setTick((v) => v + 1); }
    catch (e) { setActionError(String((e && e.message) || e)); }
    finally { setBusy(""); }
  };
  const runDry = async (id) => {
    setDryBusy(String(id)); setActionError("");
    try {
      const r = await apiJson("/dsh-purge-next/explain?dryRun=" + encodeURIComponent(id), { method: "GET" });
      if (!r || typeof r !== "object") throw new Error("试运行返回无效");
      setDry(r);
    } catch (e) { setActionError(String((e && e.message) || e)); }
    finally { setDryBusy(""); }
  };
  const current = SUBTABS.find((x) => x[0] === sub) || SUBTABS[0];
  let body;
  if (loading) body = panelBox([h("p", { className: "dshpp-muted" }, "正在读取 " + current[1] + "……")]);
  else if (error) body = panelBox([h("p", { className: "dshpp-warn" }, "读取失败：" + error), h("div", { className: "dshpp-muted", style: { fontSize: 12 } }, "如果刚升级过插件，请刷新页面或完整退出重开 DSH，让新的只读接口上线。")]);
  else if (sub === "doctor" && data) body = h(DoctorView, { data });
  else if (sub === "sources" && data) body = h(SourcesView, { data });
  else if (sub === "explain" && data) body = h(ExplainView, { data, dry, onDryRun: runDry, dryBusy });
  else if (sub === "overlay" && data) body = h(OverlayView, { data });
  else if (sub === "promptpacks" && data) body = h(PromptPacksView, { data, onToggle: togglePack, busy });
  else if (sub === "power" && data) body = h(PowerView, { data, onSwitch: switchPower, busy });
  return h("div", { style: { display: "grid", gap: "12px" } }, [
    h("div", { key: "head", style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } }, [
      ...SUBTABS.map(([id, label]) => h(Btn, { key: id, tiny: true, kind: sub === id ? "primary" : undefined, onClick: () => { setSub(id); setDry(null); setActionError(""); } }, label)),
      h("span", { key: "spacer", style: { flex: "1 1 auto" } }),
      h(Btn, { key: "reload", tiny: true, onClick: () => setTick((v) => v + 1) }, "刷新"),
    ]),
    ...(actionError ? [h("div", { key: "action-error", className: "dshpp-warn", style: { fontSize: 12 } }, "操作失败：" + actionError)] : []),
    h("div", { key: "body" }, body),
  ]);
}
