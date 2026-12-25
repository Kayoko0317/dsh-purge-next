# R3 外部特性评估结论（决定：采纳 / 观察 / 拒绝）

日期：2026-12-26；基于 `docs/FORK_LEARNING.md` 的调研与社区版 1.8.27 基线。
状态：**评估完成；已落地 zxeb-power-safety（安全版）与 Overlay 幂等重放测试；其余观察项仍未移植。**

## 决策表

| 来源 | 特性 | 决定 | 理由 / 落地方式 |
|---|---|---|---|
| ZXEB/dsh-purge | native-tool 实时流式透传（TTFT/TPS 更真实） | **观察，候选 opt-in** | 与社区版 tool 展示链路改动面大，需单独分支做回归；不直接改默认行为 |
| ZXEB | 破甲总开关（power.json / 面板 / CLI / HTTP，按 DSH_HOME 隔离） | **采纳方向** | 与 Doctor / 安全停用契合；后续做成 Next 的“只读/停用/恢复”安全开关，默认不改变现有配置 |
| ZXEB | 自定义插件市场 index / tgz Release / 离线安装脚本 / SHA256 | **参考** | 我们的 `sources` 已采纳“多源 + 校验 + 显示作者/日期”；离线脚本以后再补 |
| ZXEB | 0.3.0-alpha.1 宿主适配笔记（`SandboxEscalationError`、`environment→host`、app.asar 换包、hooks 转 optional） | **作为参考与回归用例** | 不照抄代码；写入 patch 意图与兼容测试 |
| DevinWu66/022 | 结构性推脱判定（不依赖措辞，解释/做不到不再当拒绝） | **观察，实验包** | 需要模型 probe 与误伤评估；只能作为 `prompt-packs` 的默认关闭候选或独立 opt-in 插件 |
| DevinWu66/022 | 重试前历史净化 + 采样回暖 | **观察** | 涉及请求重写，风险高；不在默认链路启用，先做独立实验与日志 |
| DevinWu66/022 | 回退真删除 / 清除幽灵消息 / 修剪预算调整 | **参考** | 与社区版 rewind/compaction 实现不同；需按社区版源码另评估，不直接移植 |
| DevinWu66/022 | UI 小修清单（挂件不压“…”、可关悬浮按钮、深色版本下拉、插话顺序） | **采纳为 UX checklist** | R2 面板优化时逐项核对 |
| mortyandtimo/JeffKeeping | TUN fake-ip 动态放行（#38） | **拒绝默认启用** | 涉及网络范围策略；只在用户显式配置的自定义规则里提供，不进入默认补丁集 |
| morty / JeffKeeping | persona prefix 变体补丁 | **观察** | DSH 0.3.0 已改用 config.text，旧变体易漂移；等稳定格式后再评估 |
| morty / JeffKeeping | Node 24 兼容 / 幂等锚点修复 | **采纳方向** | 幂等已是 Overlay/补丁验证不变量；Node 24 纳入测试矩阵 |
| morty / JeffKeeping | “更强提示词内核”与大改 UI | **不整体照搬** | 必须保持 Purge 简洁与证据优先；只择优吸收单个交互/文案 |
| Sealkeeper | Clean/Drill 双页、按模型规则集、Host policy layer、回环/RFC1918 限制 | **仅参考** | 仓库 GitHub 404、只到 0.2.1-rc.2；旧设计参考，不列为实现目标 |

## 后续 R3 落地顺序

1. **zxeb-power-safety — 已实现**：`src/lib/next/power.mjs` + `injectAllowedNow` 门控 + CLI `power status|on|off` + 面板「安全开关」子页 + `/dsh-purge-next/power` GET/POST。默认 active（无状态文件=行为不变）；suspended 只停用运行时提示词注入及受注入开关约束的 LLM 钩子，不改宿主补丁/不改 prompt-inject.md/不自动重启；切换写审计；损坏状态按 active 处理。单测 `tests/next/power.test.mjs`。
2. **idempotent-anchor tests — Overlay 部分已补**：`tests/next/overlay.test.mjs` 新增“第二次 replay 不写入、不产生新备份”的幂等测试；上游锚点幂等回归仍以既有测试为准，未改补丁算法。
3. **refusal-soft-pack — 以已有默认关闭软包覆盖**：`partial-help-soft-2026-12`（区分无法执行与不确定/格式不便、说明具体缺失条件）与 `clarity-soft` / `tool-use-soft` 均为默认关闭、可单独启用的软更新包；未实现 DevinWu66 式结构化拒绝判定/历史重写，保持观察。
4. **native-streaming — 仍观察**：未移植，不与默认 tool 渲染链路混改。
5. **UX checklist — 部分实现**：规则/技能模板新建、合法 SKILL.md 预校验、重名自动编号、规则预览、未保存修改确认已落地；拖放/撤销历史/批量导入等未全部实现。
6. **DevinWu66 历史净化/采样回暖/回退真删除 — 未移植**：涉及请求重写与数据删除语义，保持观察；未默认启用任何请求改写。
7. **TUN fake-ip / persona prefix 变体 — 未移植**：继续按上表拒绝/观察。

## 拒绝/不做的原因汇总

- 不整体照抄其他 fork 的 UI 与提示词内核：维护面与许可证/署名成本高，且会破坏 Purge 简洁性。
- 不默认启用 TUN fake-ip / 请求重写 / 推脱判定：安全边界与误伤风险，必须 opt-in 且有回退。
- 不采用 GitHub 已 404 或只支持 0.2.x 的旧分支代码：无法验证兼容与持续维护。
