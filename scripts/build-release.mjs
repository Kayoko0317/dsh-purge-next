#!/usr/bin/env node
// Purge Next fork 发布打包：从 src/ 生成独立包名/版本的 staging，npm pack 成 tgz 并自检。
// 不修改 src/、不安装到真实 profile、不重启/不提交。输出在 dist/。
// 用法：node scripts/build-release.mjs [--name dsh-purge-next] [--version 1.9.0] [--repo owner/repo]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function val(flag, fallback) { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; }
const OLD_NAME = "dsh-purge-community";
const NEW_NAME = val("--name", "dsh-purge-next");
const VERSION = val("--version", "1.9.0");
const REPO = val("--repo", "Kayoko0317/dsh-purge-next");
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");
const stageRoot = path.join(distDir, "stage-" + VERSION);
const pkgDir = path.join(stageRoot, "package");
const tgzName = `${NEW_NAME}-${VERSION}.tgz`;
const tgzPath = path.join(distDir, tgzName);

if (!/^[a-z0-9][a-z0-9._-]*$/.test(NEW_NAME)) throw new Error("包名不合法：" + NEW_NAME);
if (!/^\d+\.\d+\.\d+$/.test(VERSION)) throw new Error("版本号必须为 X.Y.Z：" + VERSION);
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(REPO)) throw new Error("repo 必须为 owner/repo");

const SKIP_DIRS = new Set(["node_modules", "tests", "test", "packages", ".git", "dist", ".github"]);
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
    if (ent.isDirectory()) { if (SKIP_DIRS.has(ent.name)) continue; copyTree(path.join(from, ent.name), path.join(to, ent.name)); }
    else if (ent.isFile()) fs.copyFileSync(path.join(from, ent.name), path.join(to, ent.name));
  }
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });
copyTree(srcDir, pkgDir);

// 1) 身份改写：包名、清单、所有源码中的包名引用（含已构建 client.js 的模块 id）。
const TEXT_EXT = new Set([".js", ".mjs", ".cjs", ".json", ".yml", ".yaml", ".md", ".ps1", ".cmd", ".sh", ".wsh", ".jsw", ".html", ".svg", ".txt"]);
let replacedFiles = 0, replacedHits = 0;
for (const file of walk(pkgDir)) {
  if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;
  const before = fs.readFileSync(file, "utf8");
  if (!before.includes(OLD_NAME)) continue;
  const after = before.split(OLD_NAME).join(NEW_NAME);
  fs.writeFileSync(file, after, "utf8");
  replacedFiles++;
  replacedHits += before.split(OLD_NAME).length - 1;
}

const pkgFile = path.join(pkgDir, "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
pkg.name = NEW_NAME;
pkg.version = VERSION;
pkg.description = "Purge Next：基于 dsh-purge-community 1.8.27 的社区分支，新增环境体检、多源更新推荐/校验/事务安装、Overlay 自动重放、软更新提示层与运行安全开关。";
pkg.repository = { type: "git", url: `git+https://github.com/${REPO}.git` };
pkg.homepage = `https://github.com/${REPO}#readme`;
pkg.bugs = { url: `https://github.com/${REPO}/issues` };
pkg.dsh = pkg.dsh || {};
// fork 的固定版本 TGZ 地址：宿主更新时从本仓库 Release 获取，而不是把社区版 1.8.27 装回来。
const expectedTarball = `https://github.com/${REPO}/releases/download/v${VERSION}/${NEW_NAME}-${VERSION}.tgz`;
pkg.dsh.install = { ...(pkg.dsh.install || {}), tarball: expectedTarball, git: `https://github.com/${REPO}.git` };
fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n", "utf8");

// 2) 维护/更新模块中的上游仓库常量改为 fork 占位仓库（尚无远端时在线更新会明确失败而不是装回旧包）。
const communityFile = path.join(pkgDir, "lib", "community.js");
let community = fs.readFileSync(communityFile, "utf8");
community = community.replace(/export const REPOSITORY = "[^"]+";/, `export const REPOSITORY = "${REPO}";`);
fs.writeFileSync(communityFile, community, "utf8");

// 3) 语法自检。
for (const rel of ["lib/index.js", "lib/community.js", "lib/update.js", "lib/next/cli.mjs", "lib/next/overlay.mjs", "lib/next/power.mjs", "lib/next/prompt-packs.mjs", "bin/community.js", "bin/next.js"]) {
  const r = spawnSync(process.execPath, ["--check", path.join(pkgDir, rel)], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`语法检查失败 ${rel}: ${r.stderr || r.stdout}`);
}

// 4) 打包为 npm 风格的 tgz（顶层 package/ 目录，gzip tar）。按上游 files 白名单排除不应分发的内容。
if (fs.existsSync(tgzPath)) fs.rmSync(tgzPath, { force: true });
for (const rel of ["lib/default-prompt-inject.md", "lib/official-installer.source", "docs/preview/next-host", "scripts/redteam-setup.sh"]) {
  fs.rmSync(path.join(pkgDir, rel), { recursive: true, force: true });
}
const tar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
const pack = spawnSync(tar, ["-czf", tgzPath, "-C", stageRoot, "package"], { encoding: "utf8", timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
if (pack.status !== 0) throw new Error(`tar 打包失败：${pack.stderr || pack.stdout}`);
if (!fs.existsSync(tgzPath)) throw new Error(`打包未生成预期文件 ${tgzPath}`);

// 5) 产物自检：包身份、归档路径、新模块存在、清单不再指向上游 tgz。
const list = spawnSync(tar, ["-tzf", tgzName], { cwd: distDir, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
if (list.status !== 0) throw new Error("tar 列表失败：" + list.stderr);
const entries = list.stdout.split(/\r?\n/).filter(Boolean).map((x) => x.replace(/\\/g, "/"));
if (entries.some((e) => !e.startsWith("package/") || e.includes(".."))) throw new Error("归档路径不安全");
for (const need of ["package/package.json", "package/lib/index.js", "package/lib/next/power.mjs", "package/lib/next/overlay.mjs", "package/lib/next/prompt-packs.mjs", "package/lib/next/update.mjs", "package/client.js", "package/cordis.patch.yml"]) {
  if (!entries.includes(need)) throw new Error("归档缺少 " + need);
}
const metaOut = spawnSync(tar, ["-xOzf", tgzName, "package/package.json"], { cwd: distDir, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
const meta = JSON.parse(metaOut.stdout);
if (meta.name !== NEW_NAME || meta.version !== VERSION) throw new Error("归档 package.json 身份不符");
if (meta.dsh?.install?.tarball !== expectedTarball) throw new Error("归档 dsh.install.tarball 未指向 fork Release 资产");
const yml = spawnSync(tar, ["-xOzf", tgzName, "package/cordis.patch.yml"], { cwd: distDir, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 }).stdout;
if (yml.includes(OLD_NAME) || !yml.includes(`'${NEW_NAME}'`)) throw new Error("cordis.patch.yml 包名未改写");
const clientJs = spawnSync(tar, ["-xOzf", tgzName, "package/client.js"], { cwd: distDir, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).stdout;
if (!clientJs.includes(`id:"${NEW_NAME}"`)) throw new Error("client.js 模块 id 未改为新包名");
const bytes = fs.readFileSync(tgzPath);
const sha = crypto.createHash("sha256").update(bytes).digest("hex");
fs.writeFileSync(`${tgzPath}.sha256`, `${sha}  ${tgzName}\n`, "utf8");
const manifest = {
  name: NEW_NAME, version: VERSION, repo: REPO, builtAt: new Date().toISOString(),
  tarballUrl: expectedTarball,
  artifact: tgzName, bytes: bytes.length, sha256: sha, replacedFiles, replacedHits,
  upstream: { package: OLD_NAME, version: "1.8.27" },
  entries: entries.length,
  note: "独立包名/版本产物；src 仍保持 dsh-purge-community@1.8.27 预览版身份。",
};
fs.writeFileSync(path.join(distDir, "release-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify(manifest, null, 2));
