# Purge Next 交付状态

日期：2026-12-26（新会话续做后更新）
基线：dsh-purge-community 1.8.27（保留上游 LICENSE / NOTICE / CONTRIBUTORS 与署名）

## 本轮新增并验证

| 能力 | 位置 | 证据 |
|---|---|---|
| 提示词软更新包接入运行时 | `src/lib/next/prompt-packs.mjs`、`src/lib/index.js`（新 section `dsh-purge-next-soft`） | 默认无输出；启用后生成带包 id/版本的运行时文本；停用后立即消失；不改 prompt-inject.md。单测通过 |
| 本地软更新包 | `$DSH_HOME/dsh-purge-next/packs/*.json` | `allPacksFor` 合并内置+本地（同 id 覆盖），坏文件只报告不崩溃；单测覆盖 |
| 面板软更新开关 | `next-panel.js` + `/dsh-purge-next/promptpacks` GET/POST | 已重建 `client.js`（863,651 字节）；POST 仅写 `$DSH_HOME/dsh-purge-next/prompt-packs.json` |
| Overlay 自动重放 | `overlay.mjs` `maybeAutoReplayOverlays` / `replayPendingOverlays`；`lib/index.js` 加载钩子；`community.js` 安装成功后的钩子 | 默认关闭；开启后只重放 pending；冲突/缺失目标不写并记 needsReview；replay 幂等不产生新备份；写 `overlay-replay.jsonl`。单测通过 |
| Overlay CLI | `overlay auto [status|on|off]`、`overlay replay [--force]` | CLI 临时 home 实跑；`overlay auto` 默认关 |
| ZXEB 思路安全运行开关 | `src/lib/next/power.mjs`、`index.js` `injectAllowedNow` 门控、`/dsh-purge-next/power`、面板安全开关子页 | 默认 active；缺失/损坏按 active；off/on 持久化、幂等、仅切换写审计；suspended 时运行时注入与受注入约束的钩子停用。单测通过 |
| 更新来源 → 实际下载/校验/安装/回滚 | `update.mjs` `resolveExpectedSha256` / `installPlannedUpdate`；`cli.mjs` `update --install --yes`、`rollback [id] --yes` | 社区主线：SHA256SUMS 校验后交 `Maintenance.install` 事务（备份/可回滚）；跨 fork 源返回 manual 原因不自动切换；mock 维护器单测通过；未对真实 profile 执行安装 |
| 规则创建体验（R2） | `shared/templates.js`、`components/rules.js` | 4 个规则模板一键新建并打开编辑器；未保存修改切换确认；预览/继续编辑切换 |
| 技能创建体验（R2） | `shared/templates.js`、`components/skills.js` | 3 个 SKILL.md 模板可新建并保存为合法技能（重名自动 `-2/-3`），保留既有 zip/文件夹导入 |
| 演练台内容扩展（R2） | `src/skills/redteam/scope-authorization.md`、`evidence-ledger.md`、`stop-conditions.md`、`engagement-report.md` | 4 个新内置演练技能；frontmatter 合法性与正文覆盖测试通过；共 27 个 redteam 技能 |
| fork 独立包名/版本构建 | `scripts/build-release.mjs` | 生成 `dist/dsh-purge-next-1.9.0.tgz`（2,612,961 字节/508 条目，sha256 `290884c47bc8f420e133d8e31cc8d02b0306faf5d75862791bd6a17fe4f59af0`）与 sha256/manifest；包名/清单/cordis/模块 id 自检通过；已发布到 <https://github.com/Kayoko0317/dsh-purge-next/releases/tag/v1.9.0> |
| Explain 只读试运行（R1） | `src/lib/next/explain-dryrun.mjs`、`cli.mjs` `explain --dry-run`、`/dsh-purge-next/explain?dryRun=<id>`、面板解释页「只读试运行」 | 复用 `core.patchStatusDetail` + `core.patchDrift`；预测 noop/would-apply/blocked/unknown、目标文件状态、漂移锚点与可能落点，不调用写函数。单测覆盖 applied/pending/drifted/missing/partial/na/未知 id；在当前真实宿主只读实跑 #57=`pending/would-apply`、#71=`unknown`（2 目标）、#1/#5/#17=`missing_file`（未写盘） |
| 隔离安装验证 | `dist/install-test-home` | `dsh plugin --profile forkverify add <tgz>` 退出码 0；依赖/bundles/安装副本身份为 `dsh-purge-next@1.9.0`；安装副本 `lib/index.js`、`next/power.mjs`、`next/prompt-packs.mjs` 导入成功 |
| 预览版同步 | `~/.dsh/profiles/desktop/node_modules/dsh-purge-community` | 最新 `client.js`（866,235 字节）、`lib/index.js`、`lib/community.js`、`lib/next/*.mjs`（含 `explain-dryrun.mjs`）、4 个新技能已复制；运行中进程仍返回旧路由 404，待用户完整重开 |

测试：`node --test tests/next/*.test.mjs` → **35 pass / 0 fail**。

## 上轮已完成（仍有效）

- semver、来源注册与兼容性推荐、更新规划、下载与 sha256 校验、envdoctor（含 Overlay 状态/自动重放开关）、Overlay 账本/冲突不写/force 备份/真实 git 三方合并、Explain 73 卡片、提示词软包库与开关持久化、Next 只读页签、CLI 转发、补丁意图账本、R3 评估决策文档。

## 尚未完成 / 边界

1. **实机面板点验**：需要用户完整退出重开 DSH；`/dsh-purge-next/power` 当前 404 证明运行进程尚未加载新路由。重开后重点点验：环境体检、软更新包启用/停用、安全开关停用/恢复、规则/技能模板新建、未保存提示、Overlay/自动重放状态。
2. **跨 fork 自动安装/切换**：包名不同（`dsh-purge-022`/`dsh-purge` 等），未实现自动迁移；`--install` 对非 community 源只返回手动原因。
3. **社区主线真机 `--install`**：只做了 mock 单测；未将当前预览版替换为 1.8.27 正式 tgz（避免破坏预览版 file: 依赖）。真实在线 `resolveExpectedSha256` 未实网执行（仅 mock fetch 测试）。
4. **R3 观察项未移植**：ZXEB native-tool 流式透传；DevinWu66 结构性推脱判定、重试前历史净化与采样回暖、回退真删除/幽灵消息清理；morty/plus persona prefix 变体。按 `R3_PORT_DECISIONS.md` 保持观察/拒绝，不默认启用。
5. **R2 未穷尽上游所有 UX 诉求**：已做模板新建、预览、未保存确认、软更新面板开关；更复杂的拖放/批量导入/撤销历史/规则库内容扩充未全部实现。
6. **fork 发布**：源码与 v1.9.0 Release 已发布到 <https://github.com/Kayoko0317/dsh-purge-next>；`src` 不改名；包内上游 docs/release 文案未重写；DSH Store/市场收录尚未提交。
7. **上游 check:docs 与包内版本校验**未适配 fork 版本 1.9.0（上游文档/安装说明针对 community 1.8.27）。

## 回滚

- 旧插件目录：`D:\dsh work\_upd-fix-backup\live-purge-1.8.26-033943`
- 旧 profile package.json：同目录旁 `.package.json`
- 工作区基线：`baseline-1.8.27/package/`（只读）
- fork 隔离测试 home：`dist/install-test-home`（可整体删除，不影响 desktop profile）
