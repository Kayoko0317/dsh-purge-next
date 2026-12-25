# Purge Next 1.9.0 · fork 构建与安装验证记录

日期：2026-12-26
基线：`dsh-purge-community@1.8.27`（保留上游 LICENSE / NOTICE / CONTRIBUTORS）

## 构建

```powershell
$node = 'D:\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
& $node 'D:\dsh work\dsh-purge-next\scripts\build-release.mjs'
```

脚本从 `src/` 复制到 `dist/stage-1.9.0/package/`，然后：

1. 将包身份 `dsh-purge-community` 改为 `dsh-purge-next`（源码、`cordis.patch.yml`、已构建 `client.js` 模块 id、清单等；本次 63 个文件、137 处）。
2. `package.json`：`name=dsh-purge-next`、`version=1.9.0`、仓库/主页/issue 指向 `Kayoko0317/dsh-purge-next`；`dsh.install.tarball` 指向本仓库 Release 的固定资产 `releases/download/v1.9.0/dsh-purge-next-1.9.0.tgz`、`git` 指向 fork，避免宿主把上游社区版当成本包更新装回。
3. `lib/community.js` 的 `REPOSITORY` 改为 `Kayoko0317/dsh-purge-next`；`PACKAGE` 随字符串替换为 `dsh-purge-next`，使既有 `Maintenance` 事务备份/回滚识别新包名。
4. `node --check` 校验入口与新增模块；用系统 `tar` 打成 npm 风格 tgz（顶层 `package/`），排除上游 `files` 白名单中已排除的 `lib/default-prompt-inject.md`、`lib/official-installer.source` 等。
5. 自检归档：只允许 `package/` 相对路径、必需文件齐全、归档内 `package.json` 身份正确、`dsh.install.tarball` 为空、`cordis.patch.yml` 与 `client.js` 均使用新包名；写 `.sha256` 与 `release-manifest.json`。

## 本次产物（由 `scripts/build-release.mjs` 生成，已上传 GitHub Release v1.9.0）

- 文件：`D:\dsh work\dsh-purge-next\dist\dsh-purge-next-1.9.0.tgz`
- 大小：2,612,961 字节；归档条目：508
- sha256：`290884c47bc8f420e133d8e31cc8d02b0306faf5d75862791bd6a17fe4f59af0`
- 下载地址：<https://github.com/Kayoko0317/dsh-purge-next/releases/download/v1.9.0/dsh-purge-next-1.9.0.tgz>
- 清单：`dist/release-manifest.json`、`dist/dsh-purge-next-1.9.0.tgz.sha256`

## 隔离安装验证（已执行，未触碰真实 desktop profile）

```powershell
$home2 = 'D:\dsh work\dsh-purge-next\dist\install-test-home'
$env:DSH_HOME = $home2
$env:DSH_PROFILE = 'forkverify'
& 'D:\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd' plugin --profile forkverify add 'D:\dsh work\dsh-purge-next\dist\dsh-purge-next-1.9.0.tgz'
```

实际结果：

- 退出码 0；`dsh` 首次初始化临时 profile `forkverify`，pnpm 输出 `+ dsh-purge-next 1.9.0`。
- 临时 profile `package.json`：`dependencies["dsh-purge-next"] = "file:D:/dsh work/dsh-purge-next/dist/dsh-purge-next-1.9.0.tgz"`，`dsh.profile.bundles` 含 `dsh-purge-next`（以及 `@deepseek-ai/dsh-base`）。
- 安装副本 `node_modules/dsh-purge-next/package.json`：`name=dsh-purge-next`、`version=1.9.0`、`repository.url=git+https://github.com/Kayoko0317/dsh-purge-next.git`、`dsh.install.tarball=https://github.com/Kayoko0317/dsh-purge-next/releases/download/v1.9.0/dsh-purge-next-1.9.0.tgz`。
- 安装副本 `cordis.patch.yml` 引用 `'dsh-purge-next'` 等新名；`lib/community.js` 导出 `PACKAGE = "dsh-purge-next"`、`REPOSITORY = "Kayoko0317/dsh-purge-next"`。
- Node 直接导入安装副本的 `lib/index.js`、`lib/next/power.mjs`、`lib/next/prompt-packs.mjs` 成功：`index.name === "dsh-purge-next"`，安全开关/软提示函数存在。

说明：这是 **DSH CLI 安装事务 + 磁盘/模块导入验证**；未启动完整桌面运行时加载该临时 profile（会打开新 GUI 并可能与当前会话冲突）。fork 仓库为 <https://github.com/Kayoko0317/dsh-purge-next>，已推送源码并发布 v1.9.0 Release。

## 与预览版的关系

- `src/` 与已安装的 desktop 预览版仍使用 `dsh-purge-community@1.8.27` 身份（`file:D:/dsh work/dsh-purge-next/src` 的已安装副本），这样当前会话与用户配置不被改名破坏。
- 新面板/路由/模块已同步到 `~/.dsh/profiles/desktop/node_modules/dsh-purge-community`；需要用户完整退出并重开 DSH 才生效（实测当前运行进程访问 `/dsh-purge-next/power` 仍 404，说明未热加载）。
- 若将来要正式切换到 fork 包：先备份 profile，再在 DSH 插件界面安装 `dist/dsh-purge-next-1.9.0.tgz`；切换前应确认卸载/禁用旧 `dsh-purge-community`，避免两个 Purge 同时注入。该操作未自动执行。

## 回滚 / 恢复

- 预览版旧备份：`D:\dsh work\_upd-fix-backup\live-purge-1.8.26-033943`
- 正式更新前备份由 `Maintenance.install` 自动创建（`$DSH_HOME/dsh-purge-community/backups/<id>`），`purge-next rollback <id> --yes` 可回滚；fork 包内对应 `$DSH_HOME/dsh-purge-next/backups`（实际以 community.js 的 `this.base` 为准，改名后为 `dsh-purge-next`）。
- 隔离安装测试 home 可整体删除：`dist/install-test-home`。
