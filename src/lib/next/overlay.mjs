// Overlay：本地修补账本 + 安全重放 + 可选三方合并。
// 记录“本地改了什么（desired）”以及可选的“改前基线（base）”。
// 升级/重装后：目标=desired → 已应用；目标=base → 可直接重放；目标被上游改过 → 尝试三方合并，冲突只报告不覆盖；--force 先备份再覆盖。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

const INDEX_VERSION = 1;
const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

export function overlayRootFor(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "overlays");
}

export function sha256Buffer(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
export function sha256File(file) {
  try { return sha256Buffer(fs.readFileSync(file)); } catch { return null; }
}

function indexFile(root) { return path.join(root, "index.json"); }
function blobFile(root, sha) { return path.join(root, "blobs", sha); }

export function readIndex(root) {
  try {
    const raw = JSON.parse(fs.readFileSync(indexFile(root), "utf8"));
    if (!raw || typeof raw !== "object" || !raw.overlays || typeof raw.overlays !== "object") return { version: INDEX_VERSION, overlays: {} };
    return { version: INDEX_VERSION, overlays: raw.overlays };
  } catch {
    return { version: INDEX_VERSION, overlays: {} };
  }
}

function writeIndex(root, index) {
  fs.mkdirSync(root, { recursive: true });
  const tmp = `${indexFile(root)}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(index, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, indexFile(root));
}

function atomicWrite(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.purge-next.tmp-${process.pid}`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
}

function validateId(id) {
  if (!ID_RE.test(String(id || ""))) throw new Error("overlay id 只能包含小写字母、数字、点、下划线、连字符（2–64 字符）");
}

function toBuffer(value) {
  if (value === undefined || value === null) return null;
  return Buffer.isBuffer(value) ? value : Buffer.from(String(value), "utf8");
}

/**
 * 登记一个本地文件作为 overlay。desired 内容取自 content 或 sourceFile。
 * base（可选）是本地修改前的上游原文（baseContent/baseFile）；有 base 才能安全自动重放/三方合并。
 */
export function addOverlay({ root, id, name, target, sourceFile, content, baseFile, baseContent, reason = "", author = "", dshVersion = "", description = "", now = new Date().toISOString() }) {
  validateId(id);
  if (!target) throw new Error("缺少 target（被修补的目标文件绝对路径）");
  const absTarget = path.resolve(target);
  let buf;
  if (content !== undefined) buf = toBuffer(content);
  else if (sourceFile) buf = fs.readFileSync(sourceFile);
  else throw new Error("缺少 sourceFile 或 content");
  let baseBuf = toBuffer(baseContent);
  if (!baseBuf && baseFile) baseBuf = fs.readFileSync(baseFile);
  const sha = sha256Buffer(buf);
  const index = readIndex(root);
  const previous = index.overlays[id];
  const targetCurrent = sha256File(absTarget);
  fs.mkdirSync(path.join(root, "blobs"), { recursive: true });
  if (!fs.existsSync(blobFile(root, sha))) fs.writeFileSync(blobFile(root, sha), buf);
  const entry = {
    target: absTarget, sha256: sha, size: buf.length,
    ...(targetCurrent ? { targetHashAtRegister: targetCurrent } : {}),
  };
  if (baseBuf) {
    const baseSha = sha256Buffer(baseBuf);
    if (!fs.existsSync(blobFile(root, baseSha))) fs.writeFileSync(blobFile(root, baseSha), baseBuf);
    entry.baseSha256 = baseSha;
    entry.baseSize = baseBuf.length;
  }
  const entryMap = new Map((previous?.entries || []).map((e) => [e.target, e]));
  entryMap.set(absTarget, entry);
  const record = {
    id, name: name || id, description, reason, author, dshVersion,
    createdAt: previous?.createdAt || now, updatedAt: now,
    entries: [...entryMap.values()],
  };
  index.overlays[id] = record;
  writeIndex(root, index);
  return record;
}

export function listOverlays(root) {
  const index = readIndex(root);
  return Object.values(index.overlays).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function getOverlay(root, id) { return readIndex(root).overlays[id] || null; }

function entryStatus(root, entry) {
  const current = sha256File(entry.target);
  if (current === null) return { target: entry.target, status: "missing-target", expectedSha256: entry.sha256, currentSha256: null };
  if (current === entry.sha256) return { target: entry.target, status: "applied", expectedSha256: entry.sha256, currentSha256: current };
  if (entry.baseSha256 && current === entry.baseSha256) return { target: entry.target, status: "pending", expectedSha256: entry.sha256, currentSha256: current };
  return { target: entry.target, status: "conflict", expectedSha256: entry.sha256, currentSha256: current };
}

export function statusOverlays(root) {
  const overlays = listOverlays(root).map((o) => {
    const entries = o.entries.map((e) => entryStatus(root, e));
    return { id: o.id, name: o.name, dshVersion: o.dshVersion || "", entries };
  });
  const flat = overlays.flatMap((o) => o.entries);
  const summary = { overlays: overlays.length, entries: flat.length, applied: flat.filter((e) => e.status === "applied").length, pending: flat.filter((e) => e.status === "pending").length, conflict: flat.filter((e) => e.status === "conflict").length, missingTarget: flat.filter((e) => e.status === "missing-target").length };
  return { root, summary, overlays };
}

/** 自动重放开关（默认关，用户显式开启后才在插件加载/安装完成时重放 pending 条目）。 */
export function overlayPrefsPath(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "overlay-prefs.json");
}

export function readOverlayPrefs(dshHome) {
  try {
    const raw = JSON.parse(fs.readFileSync(overlayPrefsPath(dshHome), "utf8"));
    return { autoReplay: raw?.autoReplay === true };
  } catch {
    return { autoReplay: false };
  }
}

export function writeOverlayPrefs(dshHome, prefs) {
  const file = overlayPrefsPath(dshHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ autoReplay: prefs?.autoReplay === true }, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
  return readOverlayPrefs(dshHome);
}

export function setOverlayAutoReplay(dshHome, enabled) {
  return writeOverlayPrefs(dshHome, { autoReplay: enabled === true });
}

export function replayLogPath(dshHome) {
  return path.join(dshHome, "dsh-purge-next", "overlay-replay.jsonl");
}

function appendReplayLog(dshHome, entry) {
  try {
    fs.mkdirSync(path.dirname(replayLogPath(dshHome)), { recursive: true });
    const line = JSON.stringify(entry) + "\n";
    fs.appendFileSync(replayLogPath(dshHome), line, "utf8");
    // 简单封顶：超过 512KB 时轮转为 .1，避免长期自动重放日志无限增长。
    const st = fs.statSync(replayLogPath(dshHome));
    if (st.size > 512 * 1024) fs.renameSync(replayLogPath(dshHome), replayLogPath(dshHome) + ".1");
  } catch { /* 日志失败不影响重放结果 */ }
}

/**
 * 批量重放 overlay（自动重放与 `overlay replay` 共用）。
 * 只处理“所有未应用条目都是 pending（目标仍等于登记时基线）”的 overlay：
 *   - 已应用条目跳过；
 *   - 有任何 conflict / missing-target 的 overlay 整体不写，交给人工处理；
 *   - force 仅用于显式 CLI `overlay replay --force`，自动重放永远不 force。
 */
export function replayPendingOverlays(root, { force = false, merge = true } = {}) {
  const st = statusOverlays(root);
  const result = { ok: true, root, attempted: [], applied: [], needsReview: [], results: [], skipped: [], summary: st.summary };
  for (const o of st.overlays) {
    const pending = o.entries.filter((e) => e.status === "pending");
    const blocked = o.entries.filter((e) => e.status === "conflict" || e.status === "missing-target");
    if (!pending.length) {
      result.skipped.push({ id: o.id, reason: blocked.length ? "needs-review" : "nothing-to-replay" });
      if (blocked.length) { result.ok = false; result.needsReview.push({ id: o.id, entries: blocked }); }
      continue;
    }
    if (blocked.length && !force) {
      result.ok = false;
      result.needsReview.push({ id: o.id, entries: blocked });
      result.skipped.push({ id: o.id, reason: "overlay-has-unapplied-conflicts-or-missing-target" });
      continue;
    }
    // 同一 overlay 里既有已应用又有 pending 条目是正常情况：applyOverlay 会跳过已应用条目。
    try {
      const r = applyOverlay(root, o.id, { force, merge });
      result.attempted.push(o.id);
      result.applied.push(...r.applied, ...r.restored, ...r.merged);
      result.results.push(r);
      if (!r.ok) result.ok = false;
    } catch (e) {
      result.ok = false;
      result.needsReview.push({ id: o.id, error: String(e?.message || e) });
    }
  }
  return result;
}

export function replayLogSummary(result) {
  return {
    ok: result.ok,
    attempted: result.attempted,
    appliedCount: result.applied.length,
    needsReview: (result.needsReview || []).map((x) => x.id || x.error || "?"),
    summary: result.summary,
  };
}

/** 插件加载 / 安装完成后的自动重放入口：尊重用户开关，默认关闭；结果写入 replay 日志。 */
export function maybeAutoReplayOverlays(dshHome, { trigger = "plugin-load" } = {}) {
  const prefs = readOverlayPrefs(dshHome);
  if (!prefs.autoReplay) return { enabled: false, skipped: true, trigger };
  const root = overlayRootFor(dshHome);
  let result;
  try { result = replayPendingOverlays(root, { force: false, merge: true }); }
  catch (e) { result = { ok: false, root, attempted: [], applied: [], needsReview: [{ error: String(e?.message || e) }], results: [], skipped: [] }; }
  appendReplayLog(dshHome, { at: new Date().toISOString(), trigger, ...replayLogSummary(result) });
  return { enabled: true, trigger, ...result };
}

/** 用 git merge-file 对「当前目标（上游）」「基线」「本地 desired」做三方合并；返回 { clean, text }。 */
export function threeWayMerge({ currentText, baseText, desiredText }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "purge-next-merge-"));
  try {
    const cur = path.join(dir, "current.txt");
    const base = path.join(dir, "base.txt");
    const ours = path.join(dir, "desired.txt");
    fs.writeFileSync(cur, currentText, "utf8");
    fs.writeFileSync(base, baseText, "utf8");
    fs.writeFileSync(ours, desiredText, "utf8");
    const r = spawnSync("git", ["merge-file", "-p", cur, base, ours], { encoding: "utf8", timeout: 15000, maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status === null || r.status > 1) return { clean: false, text: null, error: String(r.error?.message || r.stderr || `git exit ${r.status}`) };
    return { clean: r.status === 0, text: r.stdout, error: r.status === 1 ? "three-way merge conflict" : "" };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * 重放 overlay。
 * - 缺失目标：从 desired 恢复
 * - 目标 == desired：跳过
 * - 目标 == base（或等于登记时目标且无 base）：安全写入 desired（先备份）
 * - 目标与 desired、base 都不同：merge=true 时尝试三方合并；冲突只报告不写；force=true 时先备份再用 desired 覆盖。
 */
export function applyOverlay(root, id, { force = false, merge = true, now = Date.now() } = {}) {
  const index = readIndex(root);
  const record = index.overlays[id];
  if (!record) throw new Error(`overlay 不存在：${id}`);
  const result = { ok: true, overlay: id, applied: [], restored: [], skipped: [], merged: [], conflicts: [], backups: [] };
  let indexDirty = false;
  for (const entry of record.entries) {
    const st = entryStatus(root, entry);
    if (st.status === "applied") { result.skipped.push(entry.target); continue; }
    const desiredBuf = fs.readFileSync(blobFile(root, entry.sha256));
    const backupCurrent = () => {
      if (!fs.existsSync(entry.target)) return;
      const bakDir = path.join(root, "backups", id);
      fs.mkdirSync(bakDir, { recursive: true });
      const bak = path.join(bakDir, `${now}-${path.basename(entry.target)}`);
      fs.copyFileSync(entry.target, bak);
      result.backups.push(bak);
    };
    if (st.status === "missing-target") {
      atomicWrite(entry.target, desiredBuf);
      if (sha256File(entry.target) === entry.sha256) result.restored.push(entry.target);
      else { result.ok = false; result.conflicts.push({ target: entry.target, error: "写入后校验失败" }); }
      continue;
    }
    if (st.status === "pending" || (entry.targetHashAtRegister && st.currentSha256 === entry.targetHashAtRegister && !entry.baseSha256 && st.currentSha256 === entry.sha256)) {
      backupCurrent();
      atomicWrite(entry.target, desiredBuf);
      if (sha256File(entry.target) === entry.sha256) result.applied.push(entry.target);
      else { result.ok = false; result.conflicts.push({ target: entry.target, error: "写入后校验失败" }); }
      continue;
    }
    if (!force && merge && entry.baseSha256) {
      const baseBuf = fs.readFileSync(blobFile(root, entry.baseSha256));
      const currentBuf = fs.readFileSync(entry.target);
      const m = threeWayMerge({ currentText: currentBuf.toString("utf8"), baseText: baseBuf.toString("utf8"), desiredText: desiredBuf.toString("utf8") });
      if (m.clean && m.text !== null) {
        const mergedBuf = Buffer.from(m.text, "utf8");
        const mergedSha = sha256Buffer(mergedBuf);
        if (!fs.existsSync(blobFile(root, mergedSha))) fs.writeFileSync(blobFile(root, mergedSha), mergedBuf);
        backupCurrent();
        atomicWrite(entry.target, mergedBuf);
        // 合并结果成为新的 desired；上游当前内容成为新的 base，后续重放不再冲突。
        entry.baseSha256 = st.currentSha256;
        entry.baseSize = currentBuf.length;
        entry.sha256 = mergedSha;
        entry.size = mergedBuf.length;
        indexDirty = true;
        result.merged.push(entry.target);
        continue;
      }
      if (m.error && m.error !== "three-way merge conflict") result.conflicts.push({ target: entry.target, currentSha256: st.currentSha256, expectedSha256: entry.sha256, mergeError: m.error });
      else result.conflicts.push({ target: entry.target, currentSha256: st.currentSha256, expectedSha256: entry.sha256, hint: "三方合并冲突；请人工处理或加 --force（会先备份）" });
      result.ok = false;
      continue;
    }
    if (!force) {
      result.ok = false;
      result.conflicts.push({ target: entry.target, currentSha256: st.currentSha256, expectedSha256: entry.sha256, hint: "目标内容与 overlay 记录不一致；确认后加 --force（会先备份）" });
      continue;
    }
    backupCurrent();
    atomicWrite(entry.target, desiredBuf);
    if (sha256File(entry.target) === entry.sha256) result.applied.push(entry.target);
    else { result.ok = false; result.conflicts.push({ target: entry.target, error: "写入后校验失败" }); }
  }
  if (indexDirty) writeIndex(root, index);
  return result;
}

/** 只删除账本记录（不改目标文件）；无引用的内容块会顺手清理。 */
export function removeOverlay(root, id) {
  const index = readIndex(root);
  if (!index.overlays[id]) return false;
  delete index.overlays[id];
  writeIndex(root, index);
  const used = new Set(Object.values(index.overlays).flatMap((o) => o.entries.flatMap((e) => [e.sha256, e.baseSha256].filter(Boolean))));
  try {
    for (const f of fs.readdirSync(path.join(root, "blobs"))) if (!used.has(f)) fs.rmSync(path.join(root, "blobs", f), { force: true });
  } catch {}
  return true;
}

export function formatOverlayStatus(st) {
  const lines = [`Overlay 根目录：${st.root}`, `总计：${st.summary.overlays} 个 overlay / ${st.summary.entries} 个条目，已应用 ${st.summary.applied}，待重放 ${st.summary.pending || 0}，冲突 ${st.summary.conflict}，缺失目标 ${st.summary.missingTarget}`, ""];
  for (const o of st.overlays) {
    lines.push(`● ${o.id}（${o.name}）${o.dshVersion ? " · DSH " + o.dshVersion : ""}`);
    for (const e of o.entries) lines.push(`  - [${e.status}] ${e.target}`);
  }
  return lines.join("\n");
}
