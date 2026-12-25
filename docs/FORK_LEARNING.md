# 外部 dsh-purge 分支调研与借鉴清单

- 日期：2026-12-26
- 用途：Purge Next 的候选特性来源与排除名单；**不是安装推荐列表**。
- 方法：读取各仓库 raw `package.json` / README / dshfind / dsh-plugin.org 索引；GitHub API 在本机网络下超时，部分仓库页面已 404，已在每项标注。

## 结论速览

- **主基线**：`kingcharleslzy-ai/dsh-purge` 社区版（1.8.27，适配 `0.3.0-rc.5`，声明 `0.4.0-alpha.1`）。本机在用，持续跟进它。
- **最值得研究**：`ZXEB/dsh-purge`（原版线，适配到 `0.3.0-rc.4`）、`DevinWu66/dsh-purge-022`（行为增强线，1.3.0 适配 `0.3.0-rc.2`）、`mortyandtimo/dsh-purge-plus` / `JeffKeeping/dsh-purge-plus`（旧线增强与 UI 内核）。
- **纯镜像/快照（排除）**：`Kayoko0317/dsh-purge-030rc4`(1.8.23)、`mikamikasuki/dsh-purge`(1.6.33)、`RD2100/dsh-purge-plus`(mortyandtimo 1.3.6)、`Yove256/dsh-purge-safety`(AspenYoYo 1.1.71)、`theWeatherMan21/dsh-purge`(HunYiSage 1.1.90)、“程序原/dsh-purge2”(原版全量镜像)。
- **已消失/仅索引可见**：`DanLanEX/dsh-purge2`（0.3 兼容 fork，404）、`Sealkeeper/dsh-purge`（1.1.85，404）、`JeffKeeping/dsh-purge-plus`（GitHub 404，镜像站仍有 1.4.4）。

---

## 1. kingcharleslzy-ai/dsh-purge（社区版，主线）

- 最新：`1.8.27`（本机基线）。
- 主要工作：73 条宿主补丁、分层 selfcheck、左侧栏整页面板、本机备份与回滚、独立更新通道、原生设置/诊断、预设兼容、可选梁神模式实验集成（1.8.27，`@linxin666/dsh-liangshen@0.4.35`，默认关闭、离线包校验）。
- 版本节奏：1.8.23 适配 `0.3.0-rc.5`；1.8.24 适配 `0.4.0-alpha.1` 并保留 0.2/0.3；1.8.25 修 #71 对更新后梁神预设的识别；1.8.26 减少空闲检查、模型白名单；1.8.27 可选梁神集成。
- **学习点**：保留简洁状态页与证据化自检；每个版本写清适用版本与回退路径；不自动重启。
- **注意**：我们的本地 #71（`config.text`）与 #57 标记修补要在 1.8.27 上验证是否已被上游覆盖；被覆盖则丢弃本地补丁。

## 2. ZXEB/dsh-purge（原版 1.1.x 线的活跃延续）

- 版本/目标：`1.1.85`，`dshTarget=0.3.0-rc.4`，`engines.dsh >=0.2.0-rc.1 <0.4.0`；索引显示约 1.1k stars，最后更新 2026-12-19。
- 已有工作：
  - 逐版重校锚点：`1.1.76` 对齐 0.2.2-rc.5/pi-ai 1.6；`1.1.80` 0.2.3-alpha.4 重校 9 条；`1.1.82` 适配 `0.3.0-alpha.1`（`SandboxEscalationError`、`environment→host`、全量打进 `app.asar` 的解包→打补丁→换包链路、hooks 包移除后 #30/#31/#64/#65 转 optional）。
  - 工具兼容：`native-tool-compat` 改实时流式透传（降低首字延迟、TTFT/TPS 更真实）。
  - 运维：破甲总开关（面板 / `purge_power` / CLI / HTTP，状态 `$DSH_HOME/dsh-purge/power.json`，默认开，按 DSH_HOME 隔离）；自定义插件市场 index、标准 `.tgz` Release、跨平台安装/离线脚本、SHA256 校验。
  - 交互：侧栏「清洗 / 演练台」两页，提示词/规则集/Skills `/rewind`；ADR/适配记录 (`ADAPTATION-NOTES.md`)。
- **借鉴到 Next**：① 0.3.0 宿主改动的锚点适配记录写法；② 流式工具兼容与指标正确性；③ 总开关模型（可作为 Overlay/Doctor 的“安全停用”入口）；④ 版本表/安装脚本/校验；⑤ “已移除组件→optional na”的处理原则。
- **不要照抄**：原版线 UI/状态模型与社区版不同；只移植经过适配与测试的模块。

## 3. DevinWu66/dsh-purge-022（含 Luckinchan7 / jmwangde3 022 线）

- 版本：`1.3.0` 适配 `0.3.0-rc.2`（engines `>=0.3.0-rc.2 <0.3.1-0`）；`1.2.23` 仍为 0.2.2-rc.5。迁移链：Luckinchan7 → jmwangde3 → DevinWu66，包名 `dsh-purge-022`（避开 npm 占位包）。
- 已有工作（README 版本记录）：
  - 行为向：结构性推脱判定（不依赖措辞；“解释自己”/“我做不到”不再当拒绝）、重试前历史净化与采样回暖、修剪预算调整；
  - 回退：`1.2.14` 回退可用、`1.2.22` 回退成为真删除、`1.3.0` 根除幽灵消息、`1.2.18` 回退不新建会话；
  - 预设与模型：rc2.12 起无限制模式/无限制模式·子任务等；`1.3.0` 恢复无限制模式；
  - UI/交互：插件挂件不压“…”、可关悬浮按钮保留设置页、设置页版本下拉深色可见、插话顺序等。
- **借鉴到 Next**：推脱判定与重试前历史净化作为**默认关闭的实验特性**（需模型侧 probe 证明收益与副作用）；回退清理策略作为 #回退相关补丁的增强；UI 小修清单。
- **不要照抄**：0.2.2 的宿主锚点；实验性提示词逻辑需先脱敏评估，避免误伤正常回答。

## 4. mortyandtimo/dsh-purge-plus 与 JeffKeeping/dsh-purge-plus

- mortyandtimo：`1.3.6`，`dshTarget=0.1.2-rc.1`；RD2100 是其拷贝。
- 增强点：TUN fake-ip 动态放行（patch #38）、persona prefix 变体补丁、Node 24 兼容修复、幂等锚点修复。
- JeffKeeping `1.4.4`：GitHub 现 404（镜像可见），在 plus 基础上加 `0.2.1-rc.2` 兼容、更强提示词内核、重建 UI、一个锚点修复。
- **借鉴到 Next**：TUN/fake-ip 的放行规则作为网络范围策略的候选（默认关闭并清楚说明）；“幂等锚点”作为 patch 引擎不变量；UI 重建的交互取舍只做参考；Node 24 兼容验证纳入测试矩阵。旧版本目标不适合直接安装。

## 5. 其他有实际改动或衍生价值的仓库

| 仓库 | 版本/目标 | 工作 | 如何处理 |
|---|---|---|---|
| Thekshy/dsh-purge | 1.2.1 / 0.3.0-rc.2 | 原版 1.1.x 的 0.3.0-rc.2 锚点移植 | 只作历史参照（被 ZXEB/社区超过） |
| hkxiaoyao/dsh-purge2 | 1.1.73 / 0.2.1-rc.2 | skills zip/文件夹导入、`/rules` 多规则集、`/skills` 命令、桌面端不重复加 `dsh-web-app` 行 | 规则/技能导入 UX 的实现思路来源 |
| luowang-ui/dsh-purge-plus | 1.6.1 / 0.2.1-rc.x | 社区 1.6.0 基础上修 #119 宿主加载期 fatal failure、presets 残留 `toolFilter` 注册失败 | 查社区 1.8.x 是否已包含；作为回归用例 |
| cute-gugu/dsh-purge | 2.0.0 / 0.2.1-rc.1 | 合并社区 1.6.55 + dsh-unrestricted 0.2.4 | 观察“合并预设包”的集成方式 |
| HRuiCcc/RuiC-dsh-purge | 1.0.2 / 未声明 | 事务式维护：preflight、快照、原子写、冲突感知回滚 | 借鉴事务模型（与 Overlay 设计对照） |
| Nero0427/dsh-purge-lite | 1.6.0-lite / 0.2.1-rc.2 | 去演练台/资产库/技能库/在线更新，仅保留注入+补丁+只读状态 | 作为“极简模式”的产品参照，不直接兼容 0.3.0 |
| AspenYoYo/dsh-purge-safety | 1.1.71 / 0.2.0-rc.2 | 网络范围边界/登记主机等“安全变体” | 边界策略参考；Yove256 是拷贝 |
| Sealkeeper/dsh-purge | 1.1.85 / 0.2.1-rc.2 | Clean/Drill 双页、按模型规则集、Host policy layer、回环/RFC1918 限制；无技能库 | GitHub 404，仅作旧设计参考 |
| DanLanEX/dsh-purge2 | 搜索快照：0.3 兼容 fork | 定位 `@deepseek-ai/*` 并套 0.3 patch set | 仓库 404，无法核验；不采用 |
| DanLanEX 之外：程序原/dsh-purge2 | 原版全量镜像 | 全部分支/73 tags/完整历史 | **纯镜像，排除** |

相关但非 fork：`dsh-go-purge`（移植到 dsh-go/Android proot：提示词注入 + 87 条引擎补丁 + 5 个工具）、`ByATore/dsh-inject`（改造 DSH 下游并借用 purge 的 66 条补丁思路）。

---

## 6. 借鉴纪律

1. 每条外部特性记录：来源仓库、版本、commit/日期、许可证、原作者、适配点、测试证据、开关名。
2. 不复制与本项目许可证不兼容的代码；保留 MIT/NOTICE 与原作者署名。
3. 任何“行为想定/提示词增强”默认关闭、按模型/预设可配、有探针与回退。
4. 先做**读取与诊断**（只读），再做**自动修复**（写盘需确认+备份）。
5. 不把外部 fork 的旧版本声明直接写成兼容——必须以当前 DSH 版本（如 0.3.0-rc.5）逐项回归。
