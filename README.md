# dsh-purge-next（工作名：Purge Next）

面向 DSH Desktop / Web 的 Purge 下一代社区分支工作区。基于 `dsh-purge-community 1.8.27` 开发，保留原作者与社区版署名（LICENSE / NOTICE / CONTRIBUTORS）。

## 当前进度

- 基线包：`baseline-1.8.27/package/`（只读参照）
- 工作源码：`src/`（预览版身份仍为 `dsh-purge-community@1.8.27`，`file:D:/dsh work/dsh-purge-next/src`）
- GitHub 仓库：<https://github.com/Kayoko0317/dsh-purge-next>；Release v1.9.0：<https://github.com/Kayoko0317/dsh-purge-next/releases/tag/v1.9.0>
- 独立 fork 产物：`dist/dsh-purge-next-1.9.0.tgz`（由 `scripts/build-release.mjs` 生成；见 `docs/FORK_RELEASE.md`）
- 规格与记录：`docs/NEXT_RELEASE_SPEC.md`、`docs/FORK_LEARNING.md`、`docs/PATCH_INTENTS.md`、`docs/R3_PORT_DECISIONS.md`、`docs/DELIVERY_STATUS.md`
- 已把最新构建同步到 desktop profile 的已安装副本 `~/.dsh/profiles/desktop/node_modules/dsh-purge-community`；**运行中的 DSH 仍是旧进程，需用户自行完整退出重开后才会加载新宿主路由/客户端与面板开关**（不自动重启、不自动应用）。
- 旧版 1.8.26 备份：`D:\dsh work\_upd-fix-backup\live-purge-1.8.26-033943`

## 已实现模块（R1 + R2 部分 + R3 部分）

| 模块 | 文件 | 能力 |
|---|---|---|
| semver | `src/lib/next/semver.mjs` | 纯 JS semver 比较与 `>= < || ^ ~` 范围匹配，按 DSH 的 includePrerelease 语义 |
| 来源注册 + 推荐 | `src/lib/next/sources.mjs` | 内置社区主线 / ZXEB / DevinWu66 / Thekshy / plus 源；按当前 DSH 适配级别打 `recommended / compatible / unverified / incompatible`，显示作者、日期、适配范围、资产地址 |
| 更新规划/下载/安装/回滚 | `src/lib/next/update.mjs` + `cli.mjs` | 推荐版本；`--download` 下载并校验 sha256；`resolveExpectedSha256` 读取 Release `SHA256SUMS.txt`；`--install --yes` 把已校验包交给既有 `Maintenance.install` 事务（自动备份、可 `rollback`）；跨 fork 源明确返回 manual 原因，不自动切换 |
| 环境体检 envdoctor | `src/lib/next/doctor.mjs` | 只读检查安装目录、runtime 完整性、app.asar/app 布局与换包交接、Purge 应用戳、profile 插件声明兼容、git TLS、Overlay 状态与自动重放开关；给出修复建议 |
| Overlay | `src/lib/next/overlay.mjs` | 本地修补账本（base/desired、状态、冲突不写、force 备份、三方合并、恢复）；新增 `overlay replay` 与 `overlay auto on/off`：自动重放默认**关闭**，开启后只在插件加载/安装完成后重放 `pending` 条目，永不 force，冲突/缺失目标只记入 replay 日志；重复重放幂等 |
| Explain-lite + 只读试运行 | `src/lib/next/explain.mjs`、`explain-dryrun.mjs`、`cli.mjs`、面板解释页 | 73 张补丁说明卡；对单条补丁复用上游 `core.patchStatusDetail` + `core.patchDrift` 做**只读试运行**：报告当前状态、预测 `noop / would-apply / blocked / unknown`、逐目标文件状态、漂移锚点与可能落点；不调用任何写入函数。入口：`purge-next explain --dry-run <id> [--ai-base PATH] [--json]`、`GET /dsh-purge-next/explain?dryRun=<id>`、面板卡片「只读试运行」按钮 |
| 提示词软更新包 | `src/lib/next/prompt-packs.mjs` + `lib/index.js` | 3 个内置包 + `$DSH_HOME/dsh-purge-next/packs/*.json` 本地包（同 id 可覆盖内置）；全部默认关闭；按模型/预设过滤；启用后以独立运行时 section `dsh-purge-next-soft` 追加到提示词组装，不覆盖 `prompt-inject.md`；停用后下一次组装即消失；面板可一键启用/停用 |
| 安全运行开关（R3/ZXEB 思路） | `src/lib/next/power.mjs` + `lib/index.js` | 默认 active；`power off` 置 suspended 后停用运行时提示词注入及受注入开关约束的 LLM 钩子（主注入/软更新/协议/强化/探针/拒答救援）；不改宿主补丁、不删规则/技能、不改提示词文件、不自动重启；`power on` 恢复；模式切换写审计日志；缺失/损坏状态文件按 active 处理 |
| 规则/技能模板与编辑体验（R2） | `src/packages/purge-panel/src/shared/templates.js`、`rules.js`、`skills.js` | 4 套规则模板（从模板新建即打开编辑器）、3 套合法 SKILL.md 模板（可保存到 `$DSH_HOME/skills/<id>/SKILL.md`）、重名自动 `-2/-3`、未保存修改提示与切换确认、规则预览/继续编辑切换 |
| 演练台内容扩展（R2） | `src/skills/redteam/scope-authorization.md`、`evidence-ledger.md`、`stop-conditions.md`、`engagement-report.md` | 新增授权范围清单、证据账本字段、强制停止条件、演练报告结构 4 个内置演练技能；与既有 23 个技能一起在加载时同步到 `$DSH_HOME/redteam/skills` |
| 面板 Next 页签 | `src/packages/purge-panel/src/components/next-panel.js` + 构建后的 `src/client.js` | 子页：环境体检 / 更新来源 / 补丁解释 / 本地 Overlay / 软更新包（含启用/停用按钮）/ 安全开关（停用/恢复按钮 + 审计）；只写 Purge Next 自己的开关文件，不写宿主补丁 |
| 独立 fork 打包（R1/发布） | `scripts/build-release.mjs`（工作区根） | 从 `src/` 生成 `dsh-purge-next@1.9.0` staging：包名/清单/`cordis.patch.yml`/模块 id 改写，语法检查，打包 `dist/dsh-purge-next-1.9.0.tgz` 并自检身份与归档安全，写 `dist/release-manifest.json` 与 `.sha256` |

## 测试

```powershell
$node = 'D:\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
$src  = 'D:\dsh work\dsh-purge-next\src'
& $node --test (Get-ChildItem -Path "$src\tests\next\*.test.mjs" -File | ForEach-Object { $_.FullName })
```

当前：**35 项测试全部通过**（semver、来源排序、更新规划/下载/校验/安装转交、envdoctor、Overlay 冲突/备份/恢复/三方合并/自动重放/幂等、提示词软包默认关闭/运行时文本/本地包、安全开关默认与审计、Explain 说明卡与只读试运行、模板合法性、演练技能 frontmatter 等）。

面板构建（`src/client.js` 为生成产物）：

```powershell
& $node "$src\packages\purge-panel\scripts\build.mjs" --community
```

## CLI 速查（`src/bin/next.js`，同样经 `bin/community.js` 转发）

```powershell
& $node "$src\bin\next.js" envdoctor --install-root 'D:\DeepSeek Harness' --profile-dir "$env:USERPROFILE\.dsh\profiles\desktop"
& $node "$src\bin\next.js" sources --dsh 0.3.0-rc.5
& $node "$src\bin\next.js" explain 71
& $node "$src\bin\next.js" explain --dry-run 57 --ai-base "$env:DSH_INSTALL_DIR" --json   # 只读试运行，不写盘
& $node "$src\bin\next.js" update --to community@1.8.27 --download
& $node "$src\bin\next.js" update --to community@1.8.27 --install --yes   # 先展示计划+下载+校验，再加 --yes 才交给维护事务
& $node "$src\bin\next.js" rollback <backupId> --yes                     # 不传 id 则列出备份
& $node "$src\bin\next.js" overlay status
& $node "$src\bin\next.js" overlay replay                                # 手动重放 pending
& $node "$src\bin\next.js" overlay auto on                               # 关闭自动重放用 off；默认关闭
& $node "$src\bin\next.js" promptpacks status
& $node "$src\bin\next.js" promptpacks enable clarity-soft-2026-12
& $node "$src\bin\next.js" promptpacks resolve --model deepseek-chat --preset standard
& $node "$src\bin\next.js" power status
& $node "$src\bin\next.js" power off --reason "排障"
& $node "$src\bin\next.js" power on
```

## 独立 fork 产物（已验证）

```powershell
& $node 'D:\dsh work\dsh-purge-next\scripts\build-release.mjs'   # 可选 --name / --version / --repo
```

- 产物：`dist/dsh-purge-next-1.9.0.tgz`（约 2.6 MB，508 个归档条目）
- sha256：`290884c47bc8f420e133d8e31cc8d02b0306faf5d75862791bd6a17fe4f59af0`
- GitHub Release 资产地址：`https://github.com/Kayoko0317/dsh-purge-next/releases/download/v1.9.0/dsh-purge-next-1.9.0.tgz`
- 已做隔离安装验证：`DSH_HOME=dist\install-test-home`，`dsh plugin --profile forkverify add dist\dsh-purge-next-1.9.0.tgz` 退出码 0；profile 中依赖为 `dsh-purge-next=file:...`，bundles 含 `dsh-purge-next`，安装副本 `package.json` 为 `dsh-purge-next@1.9.0`，`cordis.patch.yml`/`lib/index.js` 导出名/打包模块导入均验证为新身份。**没有安装到真实 desktop profile，也没有重启。**

## 尚未完成 / 边界

- **面板实机点验**：新 `client.js` 与宿主路由已同步到已安装副本，但当前运行进程仍返回旧路由 404；需用户完整退出重开 DSH 后，在 Purge → Next 页签逐项点验。
- **跨 fork 自动安装**：ZXEB / DevinWu66 等包名与维护入口不同，`update --install` 会返回手动安装原因；未实现跨包名迁移/并存冲突处理。
- **社区主线 `--install` 真机执行**：只做了 mock 维护器单测与隔离安装 fork 包，没有把当前预览版替换成 1.8.27 正式包。
- **R3 未移植项**（按 `docs/R3_PORT_DECISIONS.md`）：ZXEB native-tool 流式透传、DevinWu66 推脱判定/重试前历史净化/回退真删除、morty/plus 的 persona 变体与 TUN fake-ip 放行仍为观察/拒绝项；幂等性只补了 Overlay 重放测试。
- **上游 check:docs 未改写**：fork 发布 staging 仍带上游文档版本字样，独立版本文档与发布说明见 `docs/` 与 `docs/FORK_RELEASE.md`，不冒用上游发版检查。
- 包名/版本 fork 化只发生在发布 staging 与 tgz；`src/` 维持社区预览身份，避免破坏当前 desktop profile 的 `file:` 依赖。

## 目录约定

- `baseline-1.8.27/`：上游基线，只读参照
- `src/`：工作源码预览（保留上游 LICENSE/NOTICE/署名）
- `docs/`：规格、调研、意图账本、交付状态与 fork 发布记录
- `scripts/build-release.mjs`：fork 独立包构建脚本（输出 `dist/`）
- `dist/`：fork tgz、sha256、release-manifest、隔离安装验证 home
