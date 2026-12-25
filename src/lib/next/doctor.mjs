// 环境体检（只读）：安装完整性、runtime、asar/app 布局、换包交接、Purge 状态、插件兼容、git/pnpm 风险。
// 命名注意：1.8.27 已有 doctor 命令（自检/重试/思考档位结论），本模块对外命令为 envdoctor。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { satisfies, parseSemver } from "./semver.mjs";
import { statusOverlays, overlayRootFor, readOverlayPrefs } from "./overlay.mjs";

function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
function readText(p) { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } }
function readJson(p) { try { return JSON.parse(readText(p)); } catch { return null; } }

export function defaultDshHome(env = process.env) {
  return env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

export function defaultInstallRoot(env = process.env) {
  if (env.DSH_NODE_EXECUTABLE && /\.exe$/i.test(env.DSH_NODE_EXECUTABLE)) return path.dirname(env.DSH_NODE_EXECUTABLE);
  if (/DeepSeek Harness\.exe$/i.test(process.execPath || "")) return path.dirname(process.execPath);
  return "";
}

export function defaultProfileDir(dshHome, env = process.env) {
  if (env.DSH_PROFILE_DIR) return env.DSH_PROFILE_DIR;
  return path.join(dshHome, "profiles", env.DSH_PROFILE || "desktop");
}

function readHostVersion(installRoot, explicit) {
  if (explicit) return explicit;
  for (const rel of ["resources/app/package.json", "resources/app.asar/package.json"]) {
    const pkg = readJson(path.join(installRoot, rel));
    if (pkg && pkg.version) return pkg.version;
  }
  return "unknown";
}

function runtimeCheck(installRoot, platform) {
  const runtime = path.join(installRoot, "resources", "runtime");
  const nodeRel = platform === "win32" ? "primary-runtime/dependencies/node/bin/node.exe" : "primary-runtime/dependencies/node/bin/node";
  const required = [
    nodeRel,
    "primary-runtime/dependencies/pnpm/bin/pnpm.mjs",
    "cli/command-manager.js",
    "versions.json",
  ];
  const missing = required.filter((rel) => !isFile(path.join(runtime, rel)));
  const binDir = path.join(runtime, "bin");
  let binEntries = [];
  try { binEntries = fs.readdirSync(binDir); } catch {}
  if (binEntries.length === 0) missing.push("bin/ (目录为空或不存在)");
  const status = missing.length ? "fail" : "ok";
  return {
    id: "runtime",
    title: "runtime 完整性（node / pnpm / cli）",
    status,
    summary: missing.length ? `缺少 ${missing.length} 项关键 runtime 文件` : "关键 runtime 文件齐全",
    detail: { runtime, missing },
    fixes: missing.length
      ? ["从当前 DSH 版本对应的官方安装包内层归档 app-64.7z 提取 resources\\runtime\\* 到安装目录，再重新运行本检查。"]
      : [],
  };
}

function layoutCheck(installRoot, env = process.env) {
  const resources = path.join(installRoot, "resources");
  const asar = path.join(resources, "app.asar");
  const appDir = path.join(resources, "app");
  const hasAsar = exists(asar);
  const hasApp = exists(appDir) && isFile(path.join(appDir, "package.json"));
  const handoffPath = path.join(resources, "app.asar.purge-handoff.json");
  const pendingPath = path.join(resources, "app.asar.rename-pending");
  const handoff = readJson(handoffPath);
  const pending = readText(pendingPath).trim();
  const installDir = String(env.DSH_INSTALL_DIR || "").replace(/\\/g, "/").toLowerCase();
  const loadedFrom = installDir.includes("app.asar") ? "asar" : /\/resources\/app\//.test(installDir) ? "app-dir" : "unknown";

  let status = "ok";
  let summary = "";
  const fixes = [];
  if (hasAsar && hasApp) {
    status = "warn";
    summary = "磁盘上同时存在 app.asar 与 app/：可能刚解包、等待换包，或 asar 未被移走";
    fixes.push("若面板提示待重启：从系统托盘完全退出 DSH，等待换包完成（不要在退出后立刻重开），再启动。");
  } else if (hasApp && !hasAsar) {
    summary = "已解包运行（app.asar 已移走/改名）";
  } else if (hasAsar && !hasApp) {
    status = "info";
    summary = "官方密封包布局（尚未解包）";
    fixes.push("在 Purge 状态页点「应用」解包并写补丁；随后按提示完整退出重开。");
  } else {
    status = "fail";
    summary = "app.asar 与 app/ 都不存在：安装目录异常";
    fixes.push("不要手工删文件；用官方安装器修复安装，或从可信备份恢复 resources/app 或 resources/app.asar。");
  }
  if (loadedFrom === "asar" && hasApp) {
    status = status === "fail" ? status : "warn";
    summary += "；当前进程仍从 app.asar 加载（重启后才会加载已解包的 app/）";
    fixes.push("完全退出 DSH 再重开；不要只刷新页面。");
  }
  if (handoff && handoff.phase && !["done", "complete", "completed"].includes(String(handoff.phase))) {
    if (status === "ok") status = "warn";
    summary += `；换包交接 phase=${handoff.phase}`;
    if (handoff.error) { status = "fail"; summary += `，error=${handoff.error}`; }
  }
  if (pending && !hasAsar) {
    summary += "（旧 rename-pending 残留；不是阻塞）";
  }
  return {
    id: "layout",
    title: "app.asar / app 布局与换包交接",
    status,
    summary,
    detail: {
      resources, appAsar: hasAsar, appDir: hasApp, loadedFrom,
      handoff: handoff ? { phase: handoff.phase, pid: handoff.pid, updatedAt: handoff.updated_at, error: handoff.error } : null,
      renamePendingToken: pending || null,
    },
    fixes,
  };
}

function purgeStateCheck(dshHome, profileDir) {
  const stateDir = path.join(dshHome, "dsh-purge");
  const applied = readJson(path.join(stateDir, "applied.json"));
  const installedRev = readText(path.join(stateDir, "installed-rev")).trim();
  const pluginPkg = readJson(path.join(profileDir, "node_modules", "dsh-purge-community", "package.json"))
    || readJson(path.join(profileDir, "node_modules", "dsh-purge-next", "package.json"));
  let status = "info";
  let summary = "未找到 applied.json（可能从未在桌面端应用过）";
  const fixes = [];
  if (applied) {
    summary = `applied version=${applied.version || "?"}, sha=${applied.sha || "?"}, phase=${applied.phase || "?"}`;
    if (pluginPkg && applied.version && applied.version !== pluginPkg.version) {
      status = "warn";
      summary += `；已安装插件 ${pluginPkg.version} 与 applied 版本不一致`;
      fixes.push("在 Purge 状态页重新「应用」一次，然后完整退出重开；先确认面板可加载 1.8.27 的兼容层。");
    } else if (applied.phase === "pending-reload") {
      status = "warn";
      summary += "；补丁已写盘但仍在等待重启";
      fixes.push("正常退出 DSH（托盘右键退出）再重开。");
    } else {
      status = "ok";
    }
  }
  return {
    id: "purge-state",
    title: "Purge 应用状态戳",
    status,
    summary,
    detail: {
      appliedAt: applied?.at || null,
      appliedVersion: applied?.version || null,
      appliedPhase: applied?.phase || null,
      installedRev: installedRev || null,
      pluginVersion: pluginPkg?.version || null,
    },
    fixes,
  };
}

function pluginCompatibility(profileDir, installRoot, hostVersion) {
  const pkg = readJson(path.join(profileDir, "package.json"));
  const bundles = Array.isArray(pkg?.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : [];
  const deps = pkg?.dependencies || {};
  const problems = [];
  const skipped = [];
  const versionOk = Boolean(parseSemver(hostVersion));
  for (const name of bundles) {
    if (typeof name !== "string") continue;
    if (name.startsWith("@deepseek-ai/")) continue; // 安装包内置核心 bundle
    const candidates = [
      path.join(profileDir, "node_modules", name, "package.json"),
      path.join(installRoot, "resources", "app", "dsh", "node_modules", name, "package.json"),
    ];
    const mod = candidates.map(readJson).find(Boolean);
    if (!mod) {
      if (Object.hasOwn(deps, name)) skipped.push(name);
      continue;
    }
    if (!versionOk) continue;
    const reqs = [];
    if (mod.engines && mod.engines.dsh !== undefined) reqs.push(["engines.dsh", String(mod.engines.dsh)]);
    else if (mod.peerDependencies) {
      for (const [k, v] of Object.entries(mod.peerDependencies)) {
        if (k === "@deepseek-ai/dsh" || k.startsWith("@deepseek-ai/dsh-")) reqs.push([k, String(v)]);
      }
    }
    if (!reqs.length) continue;
    const failed = reqs.filter(([, range]) => !satisfies(hostVersion, range));
    if (failed.length) problems.push({ name, version: mod.version || "?", requirements: failed.map(([k, v]) => `${k}=${v}`) });
  }
  const gitDeps = Object.entries(deps).filter(([, v]) => typeof v === "string" && /^(git\+|github:|https?:.*\.git)/i.test(v)).map(([k]) => k);
  let status = problems.length ? "warn" : "ok";
  let summary = problems.length ? `${problems.length} 个 profile 插件声明不兼容当前 DSH ${hostVersion}` : `profile 插件声明均接受当前 DSH（${bundles.length} bundles）`;
  const fixes = [];
  if (problems.length) fixes.push("升级到支持当前 DSH 的插件版本，或使用带测试的本地 vendor fork；不要盲目放宽声明。");
  if (gitDeps.length) {
    if (status === "ok") status = "warn";
    summary += `；含 git 直接依赖 ${gitDeps.join(", ")}（pnpm 操作时会重新拉取）`;
    fixes.push("把易失败的 git 依赖复制为本地 vendor 并通过 file: 引用，或确认 git TLS 可用后重试。");
  }
  return {
    id: "plugins",
    title: "profile 插件兼容与依赖来源",
    status,
    summary,
    detail: { hostVersion, checkedBundles: bundles.length, incompatible: problems, unresolved: skipped, gitDependencies: gitDeps },
    fixes,
  };
}

function gitCheck() {
  let backend = "";
  let err = "";
  try {
    backend = execFileSync("git", ["config", "--global", "--get", "http.sslBackend"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch (e) { err = String(e.message || e); }
  let status = "info";
  let summary = backend ? `git 全局 http.sslBackend=${backend}` : "未读取到 git http.sslBackend（默认 schannel）";
  const fixes = [];
  if (backend === "schannel") {
    status = "warn";
    summary += "；本机曾出现 schannel 握手失败，可考虑 openssl 或代理";
    fixes.push("若 pnpm 拉取 git 依赖报 schannel 握手失败：git config --global http.sslBackend openssl（仅影响本机 git）。");
  }
  return { id: "git", title: "git TLS 后端（拉取 git 依赖用）", status, summary, detail: { sslBackend: backend || null, error: err || null }, fixes };
}

function hostVersionCheck(installRoot, hostVersion) {
  const ok = Boolean(parseSemver(hostVersion));
  return {
    id: "host-version",
    title: "宿主版本识别",
    status: ok ? "ok" : "warn",
    summary: ok ? `DSH ${hostVersion}` : "未能识别宿主版本（可传 --dsh-version 显式指定）",
    detail: { installRoot, hostVersion },
    fixes: ok ? [] : ["在运行中的 Purge 面板内查看，或给 envdoctor 传 --dsh-version <版本>。"],
  };
}

export function runEnvDoctor(options = {}) {
  const env = options.env || process.env;
  const dshHome = options.dshHome || defaultDshHome(env);
  const installRoot = options.installRoot || defaultInstallRoot(env);
  const profileDir = options.profileDir || defaultProfileDir(dshHome, env);
  const platform = options.platform || process.platform;
  const checks = [];
  if (!installRoot || !exists(installRoot)) {
    checks.push({ id: "install-root", title: "DSH 安装目录", status: "fail", summary: "未定位到安装目录（设置 --install-root 或 DSH_NODE_EXECUTABLE）", detail: { installRoot }, fixes: ["确认 DSH 安装位置；本检查不扫描整块磁盘。"] });
    const report = { generatedAt: new Date().toISOString(), hostVersion: options.hostVersion || "unknown", installRoot, dshHome, profileDir, checks, ok: false, status: "fail", summary: summarize(checks), next: unique(checks.flatMap((c) => c.fixes || [])) };
    return report;
  }
  const hostVersion = readHostVersion(installRoot, options.hostVersion || env.DSH_HOST_VERSION || env.DSH_VERSION);
  checks.push({ id: "install-root", title: "DSH 安装目录", status: "ok", summary: installRoot, detail: { exe: exists(path.join(installRoot, "DeepSeek Harness.exe")) }, fixes: [] });
  checks.push(hostVersionCheck(installRoot, hostVersion));
  checks.push(runtimeCheck(installRoot, platform));
  checks.push(layoutCheck(installRoot, env));
  checks.push(purgeStateCheck(dshHome, profileDir));
  try {
    const st = statusOverlays(overlayRootFor(dshHome));
    const prefs = readOverlayPrefs(dshHome);
    const conflict = st.summary.conflict || 0;
    const pending = st.summary.pending || 0;
    checks.push({
      id: "overlay", title: "本地 Overlay 账本",
      status: conflict ? "warn" : "ok",
      summary: `${st.summary.overlays} 个 overlay / ${st.summary.entries} 条目，applied ${st.summary.applied}，pending ${pending}，conflict ${conflict}，missing ${st.summary.missingTarget}；自动重放：${prefs.autoReplay ? "开" : "关（默认）"}`,
      detail: { root: st.root, summary: st.summary, autoReplay: prefs.autoReplay },
      fixes: conflict
        ? ["运行 purge-next overlay status 查看冲突；确认后用 overlay apply <id> 或 --force（先备份）。"]
        : pending && !prefs.autoReplay
          ? ["存在待重放条目：运行 purge-next overlay replay 手动重放，或 purge-next overlay auto on 开启加载/安装后自动重放（只处理 pending，冲突仍需人工）。"]
          : [],
    });
  } catch (e) {
    checks.push({ id: "overlay", title: "本地 Overlay 账本", status: "info", summary: `未读取：${e.message}`, detail: {}, fixes: [] });
  }
  checks.push(pluginCompatibility(profileDir, installRoot, hostVersion));
  checks.push(gitCheck());
  const report = {
    generatedAt: new Date().toISOString(),
    hostVersion, installRoot, dshHome, profileDir, checks,
    ok: !checks.some((c) => c.status === "fail"),
    status: checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "ok",
    summary: summarize(checks),
    next: unique(checks.flatMap((c) => c.fixes || [])),
  };
  return report;
}

function summarize(checks) {
  const out = { ok: 0, info: 0, warn: 0, fail: 0 };
  for (const c of checks) out[c.status] = (out[c.status] || 0) + 1;
  return out;
}
function unique(list) { return [...new Set(list)]; }

export function formatEnvDoctor(report) {
  const lines = [];
  lines.push(`Purge Next 环境体检 · DSH ${report.hostVersion} · ${report.generatedAt}`);
  lines.push(`安装目录：${report.installRoot}`);
  lines.push(`profile：${report.profileDir}`);
  lines.push("");
  const mark = { ok: "✓", info: "ℹ", warn: "⚠", fail: "✗" };
  for (const c of report.checks) {
    lines.push(`${mark[c.status] || "?"} [${c.id}] ${c.title}：${c.summary}`);
    if (c.id === "runtime" && c.detail?.missing?.length) lines.push(`    - 缺失：${c.detail.missing.join(", ")}`);
    if (c.id === "plugins" && c.detail?.incompatible?.length) {
      for (const p of c.detail.incompatible) lines.push(`    - ${p.name}@${p.version}: 不满足 ${p.requirements.join("; ")}`);
    }
    if (c.id === "plugins" && c.detail?.gitDependencies?.length) lines.push(`    - git 依赖：${c.detail.gitDependencies.join(", ")}`);
  }
  if (report.next && report.next.length) {
    lines.push("", "建议的下一步：");
    report.next.forEach((s, i) => lines.push(`  ${i + 1}. ${s}`));
  }
  lines.push("", `汇总：ok=${report.summary.ok} info=${report.summary.info} warn=${report.summary.warn} fail=${report.summary.fail}`);
  return lines.join("\n");
}
