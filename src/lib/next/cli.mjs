// Purge Next CLI：envdoctor / sources / explain / overlay。独立于上游 community.js，便于渐进集成。
import fs from "node:fs";
import path from "node:path";
import { runEnvDoctor, formatEnvDoctor, defaultDshHome, defaultInstallRoot } from "./doctor.mjs";
import { rankCandidates, recommendCandidate, formatCandidatesText } from "./sources.mjs";
import { buildExplainCards, findExplainCard, formatExplainCard, formatExplainList } from "./explain.mjs";
import { overlayRootFor, addOverlay, statusOverlays, applyOverlay, removeOverlay, listOverlays, formatOverlayStatus, readOverlayPrefs, setOverlayAutoReplay, replayPendingOverlays, replayLogSummary } from "./overlay.mjs";
import { planUpdate, downloadCandidate, formatUpdatePlan, resolveExpectedSha256, installPlannedUpdate, formatInstallResult } from "./update.mjs";
import { BUILTIN_PACKS, formatPackList, resolveSoftPromptLayers, readPromptPackPrefs, setPackEnabled, allPacksFor, promptPackStatus } from "./prompt-packs.mjs";
import { readPowerState, setPowerState, readPowerAudit, formatPowerState } from "./power.mjs";

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } }
function valueAfter(args, flag) {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : "";
}
function detectDshVersion(env = process.env, explicit = "") {
  if (explicit) return explicit;
  if (env.DSH_HOST_VERSION) return env.DSH_HOST_VERSION;
  const root = defaultInstallRoot(env);
  for (const rel of ["resources/app/package.json", "resources/app.asar/package.json"]) {
    const pkg = readJson(path.join(root, rel));
    if (pkg?.version) return pkg.version;
  }
  const installDir = String(env.DSH_INSTALL_DIR || "");
  const m = /[\\/](?:app\.asar|app)[\\/]dsh[\\/]node_modules[\\/]@deepseek-ai[\\/]dsh$/.exec(installDir);
  if (m) return "unknown";
  return "unknown";
}

function cmdEnvDoctor(args, env) {
  const opts = { env };
  const dshVersion = valueAfter(args, "--dsh-version");
  if (dshVersion) opts.hostVersion = dshVersion;
  const installRoot = valueAfter(args, "--install-root");
  if (installRoot) opts.installRoot = installRoot;
  const dshHome = valueAfter(args, "--dsh-home");
  if (dshHome) opts.dshHome = dshHome;
  const profileDir = valueAfter(args, "--profile-dir");
  if (profileDir) opts.profileDir = profileDir;
  const report = runEnvDoctor(opts);
  if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
  else console.log(formatEnvDoctor(report));
  return report.status === "fail" ? 1 : 0;
}

function cmdSources(args, env) {
  const currentDsh = detectDshVersion(env, valueAfter(args, "--dsh"));
  const preferredSource = valueAfter(args, "--preferred") || "community";
  const ranked = rankCandidates(currentDsh, { preferredSource });
  if (args.includes("--json")) {
    console.log(JSON.stringify({ currentDsh, recommended: recommendCandidate(currentDsh, { preferredSource }), candidates: ranked }, null, 2));
  } else {
    console.log(formatCandidatesText(currentDsh, ranked));
  }
  return 0;
}

function detectInstalledPurgeVersion(env) {
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  const profile = env.DSH_PROFILE_DIR || path.join(dshHome, "profiles", env.DSH_PROFILE || "desktop");
  for (const name of ["dsh-purge-next", "dsh-purge-community"]) {
    const pkg = readJson(path.join(profile, "node_modules", name, "package.json"));
    if (pkg?.version) return pkg.version;
  }
  return "unknown";
}

async function cmdUpdate(args, env) {
  const currentDsh = detectDshVersion(env, valueAfter(args, "--dsh"));
  const installedVersion = valueAfter(args, "--installed") || detectInstalledPurgeVersion(env);
  const spec = valueAfter(args, "--to") || "";
  const plan = planUpdate({ currentDsh, installedVersion, spec });
  const json = args.includes("--json");
  const wantInstall = args.includes("--install");
  const wantDownload = args.includes("--download") || wantInstall;
  if (!json) console.log(formatUpdatePlan(plan));
  if (!wantDownload) { if (json) console.log(JSON.stringify(plan, null, 2)); return 0; }
  if (plan.action === "up-to-date") {
    const r = await installPlannedUpdate(plan, {});
    console.log(json ? JSON.stringify(r, null, 2) : formatInstallResult(r));
    return 0;
  }
  if (plan.action === "blocked") {
    const r = await installPlannedUpdate(plan, {});
    console.error(json ? JSON.stringify(r, null, 2) : formatInstallResult(r));
    return 1;
  }
  if (!plan.candidate?.assetUrl) {
    const msg = "该候选没有内置资产地址，请前往对应仓库 Release 手动选择 tgz 资产。";
    console.error(json ? JSON.stringify({ ok: false, error: msg }) : msg);
    return 1;
  }
  if (json) console.log(JSON.stringify(plan, null, 2));
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  const destDir = valueAfter(args, "--dest") || path.join(dshHome, "dsh-purge-next", "cache");
  let expected = valueAfter(args, "--sha256");
  if (!expected) {
    try { expected = await resolveExpectedSha256(plan.candidate); }
    catch (e) {
      if (wantInstall) { console.error(`无法取得可信 SHA256，已停止安装：${e.message}`); return 1; }
      console.error(`提示：无法取得 SHA256SUMS（${e.message}）；仅下载时按未校验记录实际 sha256。`);
    }
  }
  if (wantInstall && !expected) { console.error("安装需要可信 SHA256（Release SHA256SUMS.txt 或 --sha256 <64位hex>）；已停止，未下载/安装。"); return 1; }
  let got;
  try { got = await downloadCandidate(plan.candidate, { destDir, expectedSha256: expected || "" }); }
  catch (e) { console.error(`下载失败：${e.message}`); return 1; }
  if (!json) console.log(`已下载：${got.file}\n大小：${got.size} 字节\nsha256：${got.sha256}${got.verifiedAgainstExpected ? "（与期望一致）" : "（未提供期望值，仅记录）"}`);
  if (!wantInstall) { if (json) console.log(JSON.stringify({ downloaded: got }, null, 2)); return 0; }
  if (!args.includes("--yes")) {
    console.log("已下载并校验。安装会先由维护事务备份当前插件，再写入 profile 并替换当前依赖（可 rollback）。确认请重新运行并加 --yes --install。");
    return 0;
  }
  if (plan.candidate.sourceId !== "community") {
    const r = await installPlannedUpdate(plan, { file: got.file });
    console.log(json ? JSON.stringify(r, null, 2) : formatInstallResult(r));
    return r.ok ? 0 : 1;
  }
  let aiBase = valueAfter(args, "--ai-base");
  if (!aiBase) {
    try { const { currentHost } = await import("../instance.js"); aiBase = currentHost({ env }); }
    catch (e) { console.error(`无法定位 DSH 宿主：${e.message}；请传 --ai-base <宿主包目录>`); return 1; }
  }
  const { Maintenance } = await import("../community.js");
  const maintenance = new Maintenance({ home: dshHome, aiBase, ...(valueAfter(args, "--profile") ? { profile: valueAfter(args, "--profile") } : {}) });
  try {
    const result = await installPlannedUpdate(plan, { file: got.file, maintenance, reason: "next-update" });
    console.log(json ? JSON.stringify(result, null, 2) : formatInstallResult(result));
    return result.ok ? 0 : 1;
  } catch (e) { console.error(`安装失败（维护事务应已恢复原状态）：${e.message}`); return 1; }
}

async function cmdRollback(args, env) {
  const id = args.find((a) => !a.startsWith("--"));
  const json = args.includes("--json");
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  let aiBase = valueAfter(args, "--ai-base");
  if (!aiBase) {
    try { const { currentHost } = await import("../instance.js"); aiBase = currentHost({ env }); }
    catch (e) { console.error(`无法定位 DSH 宿主：${e.message}；请传 --ai-base <宿主包目录>`); return 1; }
  }
  const { Maintenance } = await import("../community.js");
  const maintenance = new Maintenance({ home: dshHome, aiBase, ...(valueAfter(args, "--profile") ? { profile: valueAfter(args, "--profile") } : {}) });
  if (!id) {
    const list = maintenance.list();
    console.log(json ? JSON.stringify(list, null, 2) : (list.length ? list.map((b) => `${b.id}  ${b.version || ""}  ${b.createdAt || b.at || ""}  plugins=${b.plugins?.length || 0}`).join("\n") : "没有可回滚的备份"));
    return 0;
  }
  if (!args.includes("--yes")) { console.error(`回滚会把插件恢复到备份 ${id} 并修改 profile 依赖；确认请加 --yes。`); return 2; }
  try {
    const r = await maintenance.rollback(id);
    console.log(json ? JSON.stringify(r, null, 2) : `已回滚到备份 ${id}（回滚前状态另存备份 ${r.backup_id}）。${r.restart_required ? "请手动完整退出并重开 DSH。" : ""}\n${r.note || ""}`);
    return r.ok ? 0 : 1;
  } catch (e) { console.error(`回滚失败：${e.message}`); return 1; }
}

function cmdPromptPacks(args, env) {
  const [sub = "list", id] = args.filter((a) => !a.startsWith("--"));
  const json = args.includes("--json");
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  if (sub === "list") {
    const { packs, errors } = allPacksFor(dshHome);
    const prefs = readPromptPackPrefs(dshHome);
    console.log(json ? JSON.stringify({ enabled: prefs.enabled, packs, errors }, null, 2) : `已启用：${prefs.enabled.length ? prefs.enabled.join(", ") : "（无，全部默认关闭）"}\n\n` + formatPackList(packs) + (errors.length ? `\n\n本地包错误：\n${errors.map((e) => "  - " + e).join("\n")}` : ""));
    return 0;
  }
  if (sub === "status") {
    const status = promptPackStatus(dshHome);
    console.log(json ? JSON.stringify(status, null, 2) : `已启用提示词包：${status.enabled.length ? status.enabled.join(", ") : "（无，全部默认关闭）"}` + (status.errors.length ? `\n本地包错误 ${status.errors.length} 个：\n${status.errors.map((e) => "  - " + e).join("\n")}` : ""));
    return 0;
  }
  if (sub === "enable" || sub === "disable") {
    if (!id) { console.error(`需要 pack id：promptpacks ${sub} <id>`); return 2; }
    const prefs = setPackEnabled(dshHome, id, sub === "enable");
    console.log(json ? JSON.stringify(prefs, null, 2) : `${id} 已${sub === "enable" ? "启用" : "停用"}；当前启用：${prefs.enabled.length ? prefs.enabled.join(", ") : "（无）"}（只记录开关并追加到运行时软更新层，不改 prompt-inject.md）`);
    return 0;
  }
  if (sub === "show") {
    const pack = allPacksFor(dshHome).packs.find((p) => p.id === id);
    if (!pack) { console.error(`未找到提示词包：${id || "(缺少 id)"}`); return 1; }
    console.log(json ? JSON.stringify(pack, null, 2) : formatPackList([pack]));
    return 0;
  }
  if (sub === "resolve") {
    const explicit = valueAfter(args, "--enabled");
    const enabled = explicit ? explicit.split(",").map((s) => s.trim()).filter(Boolean) : readPromptPackPrefs(dshHome).enabled;
    const out = resolveSoftPromptLayers({ packs: allPacksFor(dshHome).packs, enabledPackIds: enabled, model: valueAfter(args, "--model"), preset: valueAfter(args, "--preset") });
    console.log(json ? JSON.stringify(out, null, 2) : (out.texts.length ? out.texts.join("\n") : "未启用任何软更新包（默认全部关闭）"));
    return 0;
  }
  console.error("用法：purge-next promptpacks list | show <id> | enable <id> | disable <id> | status | resolve [--enabled id1,id2] [--model M] [--preset P] [--json]");
  return 2;
}

function firstPositional(args, valueFlags = new Set()) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a.startsWith("--")) { if (valueFlags.has(a)) i += 1; continue; }
    return a;
  }
  return "";
}

async function cmdExplain(args, env) {
  if (args.includes("--dry-run")) {
    const q = firstPositional(args, new Set(["--ai-base", "--dsh-home", "--surface"]));
    if (!q) { console.error("需要补丁 id 或名称：purge-next explain --dry-run <ID> [--ai-base PATH] [--json]"); return 2; }
    let aiBase = valueAfter(args, "--ai-base");
    if (!aiBase) {
      try { const { currentHost } = await import("../instance.js"); aiBase = currentHost({ env }); }
      catch (e) { console.error(`无法定位 DSH 宿主：${e.message}；请传 --ai-base <宿主包目录>`); return 1; }
    }
    try {
      const core = await import("../core.js");
      const { explainDryRunFor, formatExplainDryRun } = await import("./explain-dryrun.mjs");
      const result = await explainDryRunFor({ core, aiBase, dshHome: valueAfter(args, "--dsh-home") || env.DSH_HOME || defaultDshHome(env), surface: valueAfter(args, "--surface") || undefined, query: q });
      console.log(args.includes("--json") ? JSON.stringify(result, null, 2) : formatExplainDryRun(result));
      return result.ok ? 0 : 1;
    } catch (e) { console.error(`试运行失败：${e.message}`); return 1; }
  }
  const cards = buildExplainCards();
  if (args.includes("--json")) {
    const q = firstPositional(args);
    if (q) {
      const card = findExplainCard(cards, q);
      if (!card) { console.error(`未找到补丁：${q}`); return 1; }
      console.log(JSON.stringify(card, null, 2));
    } else console.log(JSON.stringify(cards, null, 2));
    return 0;
  }
  const q = firstPositional(args);
  if (!q || args.includes("--list")) { console.log(formatExplainList(cards)); return 0; }
  const card = findExplainCard(cards, q);
  if (!card) { console.error(`未找到补丁：${q}`); return 1; }
  console.log(formatExplainCard(card));
  return 0;
}

function overlayRoot(args, env) {
  const explicit = valueAfter(args, "--root");
  if (explicit) return explicit;
  return overlayRootFor(env.DSH_HOME || defaultDshHome(env));
}

function cmdOverlay(args, env) {
  const [sub = "status", ...rest] = args;
  const root = overlayRoot(rest, env);
  const json = rest.includes("--json");
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  if (sub === "list" || sub === "status") {
    if (sub === "list") {
      const overlays = listOverlays(root);
      console.log(json ? JSON.stringify(overlays, null, 2) : overlays.map((o) => `${o.id}  ${o.name}  (${o.entries.length} entries)  ${o.dshVersion || ""}`).join("\n"));
    } else {
      const st = statusOverlays(root);
      console.log(json ? JSON.stringify(st, null, 2) : formatOverlayStatus(st));
    }
    return 0;
  }
  if (sub === "add") {
    const record = addOverlay({
      root,
      id: valueAfter(rest, "--id"),
      name: valueAfter(rest, "--name"),
      target: valueAfter(rest, "--target"),
      sourceFile: valueAfter(rest, "--file") || undefined,
      content: rest.includes("--content") ? valueAfter(rest, "--content") : undefined,
      baseFile: valueAfter(rest, "--base-file") || undefined,
      baseContent: rest.includes("--base-content") ? valueAfter(rest, "--base-content") : undefined,
      reason: valueAfter(rest, "--reason"),
      author: valueAfter(rest, "--author"),
      dshVersion: valueAfter(rest, "--dsh-version"),
      description: valueAfter(rest, "--desc"),
    });
    console.log(json ? JSON.stringify(record, null, 2) : `已登记 overlay ${record.id}（${record.entries.length} 个条目）`);
    return 0;
  }
  if (sub === "apply") {
    const ids = rest.filter((a) => !a.startsWith("--"));
    const force = rest.includes("--force");
    const targets = ids.length ? ids : listOverlays(root).map((o) => o.id);
    const merge = !rest.includes("--no-merge");
    const results = targets.map((id) => applyOverlay(root, id, { force, merge }));
    console.log(json ? JSON.stringify(results, null, 2) : results.map((r) => `${r.overlay}: applied=${r.applied.length} merged=${r.merged.length} restored=${r.restored.length} skipped=${r.skipped.length} conflicts=${r.conflicts.length}${r.conflicts.length ? " -> " + r.conflicts.map((c) => c.target + " (" + (c.error || c.mergeError || "modified") + ")").join(", ") : ""}`).join("\n"));
    return results.every((r) => r.ok) ? 0 : 1;
  }
  if (sub === "remove") {
    const id = rest.find((a) => !a.startsWith("--"));
    if (!id) { console.error("需要 overlay id"); return 2; }
    const ok = removeOverlay(root, id);
    console.log(ok ? `已移除 overlay 记录：${id}（目标文件不变）` : `未找到 overlay：${id}`);
    return ok ? 0 : 1;
  }
  if (sub === "auto") {
    const action = rest.find((a) => !a.startsWith("--")) || "status";
    if (action === "on" || action === "off") {
      const prefs = setOverlayAutoReplay(dshHome, action === "on");
      console.log(json ? JSON.stringify(prefs, null, 2) : `自动重放已${prefs.autoReplay ? "开启" : "关闭"}（插件加载/安装完成时只重放 pending 条目；冲突与缺失目标仍需人工处理）`);
      return 0;
    }
    if (action === "status") {
      const prefs = readOverlayPrefs(dshHome);
      console.log(json ? JSON.stringify(prefs, null, 2) : `Overlay 自动重放：${prefs.autoReplay ? "已开启" : "关闭（默认）"}`);
      return 0;
    }
    console.error("用法：overlay auto [status|on|off]");
    return 2;
  }
  if (sub === "replay") {
    const force = rest.includes("--force");
    const merge = !rest.includes("--no-merge");
    const result = replayPendingOverlays(root, { force, merge });
    console.log(json ? JSON.stringify(result, null, 2) : formatOverlayReplay(result));
    return result.ok ? 0 : 1;
  }
  console.error("用法：overlay list|status|add --id ID --target FILE [--file FILE|--content TEXT] [--base-file FILE|--base-content TEXT] [--name NAME] [--reason TEXT]|apply [ID...] [--force] [--no-merge]|replay [--force] [--no-merge]|auto [status|on|off]|remove ID [--root DIR] [--json]");
  return 2;
}

function formatOverlayReplay(result) {
  const s = replayLogSummary(result);
  const lines = [
    `Overlay 批量重放：${s.ok ? "完成" : "存在需人工处理的条目"}`,
    `尝试 overlay：${s.attempted.length ? s.attempted.join(", ") : "（无）"} · 写入/合并条目：${s.appliedCount}`,
    `需人工处理：${s.needsReview.length ? s.needsReview.join(", ") : "（无）"}`,
  ];
  for (const r of result.results || []) {
    lines.push(`  - ${r.overlay}: applied=${r.applied.length} merged=${r.merged.length} restored=${r.restored.length} skipped=${r.skipped.length} conflicts=${r.conflicts.length}`);
  }
  return lines.join("\n");
}

function cmdPower(args, env) {
  const [sub = "status"] = args.filter((a) => !a.startsWith("--"));
  const json = args.includes("--json");
  const dshHome = env.DSH_HOME || defaultDshHome(env);
  if (sub === "status") {
    const state = readPowerState(dshHome);
    const audit = readPowerAudit(dshHome, 20);
    console.log(json ? JSON.stringify({ ...state, audit }, null, 2) : formatPowerState(state, audit));
    return 0;
  }
  if (sub === "off" || sub === "on") {
    const mode = sub === "off" ? "suspended" : "active";
    const state = setPowerState(dshHome, mode, { reason: valueAfter(args, "--reason"), by: valueAfter(args, "--by") || "cli", now: new Date().toISOString() });
    console.log(json ? JSON.stringify(state, null, 2) : formatPowerState(state, readPowerAudit(dshHome, 5)));
    return 0;
  }
  console.error("用法：purge-next power status | off [--reason TEXT] | on [--json]");
  return 2;
}

export async function runNextCli(argv = [], env = process.env) {
  const [cmd, ...args] = argv;
  try {
    if (cmd === "envdoctor") return cmdEnvDoctor(args, env);
    if (cmd === "sources") return cmdSources(args, env);
    if (cmd === "update") return await cmdUpdate(args, env);
    if (cmd === "promptpacks") return cmdPromptPacks(args, env);
    if (cmd === "explain") return await cmdExplain(args, env);
    if (cmd === "overlay") return cmdOverlay(args, env);
    if (cmd === "power") return cmdPower(args, env);
    if (cmd === "rollback") return await cmdRollback(args, env);
    console.error("用法：purge-next envdoctor [--json] [--dsh-version V] | sources [--dsh V] [--json] | update [--to source@version] [--download] [--install --yes] [--json] | rollback [ID --yes] [--json] | explain [ID|NAME|--list] [--json] | explain --dry-run <ID> [--ai-base PATH] [--json] | overlay ... | promptpacks ... | power status|on|off");
    return 2;
  } catch (error) {
    console.error(String(error?.message || error));
    return 1;
  }
}
