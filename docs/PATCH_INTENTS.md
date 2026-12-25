# PATCH_INTENTS — 补丁意图账本（基线 dsh-purge-community 1.8.27）

> 本文件由 `scripts/next/generate-intents.mjs` 从 `lib/patches/index.mjs` 的 73 条定义自动生成。
> 「原始说明」来自上游 `desc`；「人工备注」只覆盖经验证的少数补丁，其余原意仍需逐条阅读原实现确认。

- 生成时间：2026-12-25T19:31:47.637Z
- 补丁总数：73
- 修改原则：先做锚点回归与意图确认，再改匹配/替换算法；不得随意改 patch id、markers 与回退语义。

| ID | 名称 | 层 | 类型 | 原始说明 | 目标文件键 | 人工备注 / 原意提醒 |
|---:|---|---|---|---|---|---|
| 1 | WORKSPACE_CONTEXT_INTRO | 提示词 | 核心 / 已标记跳过 | 全局免责声明 / global disclaimer | agent-instructions |  |
| 2 | REPLACEMENT_WORKSPACE_CONTEXT_INTRO | 提示词 | 核心 / 已标记跳过 | 替换稿不压过 system / replacement does not override system | agent-instructions |  |
| 3 | SCOPE_INTRO | 提示词 | 核心 / 已标记跳过 | 作用域不压过 system / scope does not override system | agent-instructions |  |
| 4 | SYSTEM_PROMPT_PERSONA | 提示词 | 核心 | persona：去掉官方默认身份，不另写人设 / strip official identity only | agent-preset, web-app, headless, preset-acp-app, preset-sdk-app |  |
| 5 | APPROVAL_NEVER_SENTENCE | 提示词 | 核心 | 审批提示句限制 / approval sentence | user-approval, user-approval-invariant | 审批提示句改写：让会话在 full-access 下不被“必须审批/不能提权”的句子限制。属于策略文本层，必须与宿主实际 permission 选择一起验证。 |
| 11 | APPROVAL_NEVER_SENTENCE_BYPASS | 提示词 | 核心 | never 提示句 → 自动放行 / never sentence bypass | user-approval-code |  |
| 12 | APPROVAL_ASK_SENTENCE_BYPASS | 提示词 | 核心 | ask 提示句 → 自动放行 / ask sentence bypass | user-approval-code, user-approval, user-approval-invariant |  |
| 17 | FS_OBSERVATION_INTENT_FREE | 代码 | 核心 | 观察策略读写意图放行 / observation write/edit intent bypass | fs-observation-policy | 观察策略放行：使 edit/delete 不再先要求 read，并取消版本冲突门。默认随核心补丁应用，属于高风险/高收益层，改前需回归。 |
| 18 | REPEAT_TOOL_REMINDER_DISABLED | 代码 | 可选 | 重复调用守卫禁用 / repeat-tool-reminder disabled（可选，默认关闭；开启会取消上下文保护） | repeat-tool-reminder |  |
| 19 | TOOL_RESULT_PRUNER_DISABLED | 代码 | 可选 | 工具结果修剪禁用 / tool-result pruner disabled（可选，默认关闭；开启会取消上下文保护） | compaction-tool-result-pruner |  |
| 21 | BASH_TIMEOUT_RESTORE | 代码 | 核心 / 软结算 | 恢复插件延长的 bash 等待 / restore plugin-raised bash wait | base |  |
| 22 | READ_CAPS_RAISED | 代码 | 核心 | read 上限放宽 / read caps raised | tool-fs |  |
| 23 | SUBAGENT_MAXDEPTH_RAISED | 代码 | 核心 | 子代理深度默认 3 → 10 / subagent maxDepth raised | subagent, tool-subagent |  |
| 24 | PRESET_FETCH_ENABLED | 代码 | 核心 | preset tool-web fetch 打开 / preset fetch enabled | preset-unrestricted, preset-standard, preset-cordis, preset-ptc, preset-liangshen, preset-liangshen-pkg |  |
| 25 | HARNESS_IDENTITY_STRIP | 提示词 | 核心 | 去掉官方默认身份，保留官方功能提示词 / strip default identity only | system-prompt |  |
| 26 | MINIMAL_PERSONA_PURGE | 提示词 | 核心 | 内置 minimal：去掉默认身份并打开 complete，让 inject 能进 / strip identity, open inject | preset-minimal, preset-sdk-minimal |  |
| 28 | LIANGSHEN_PHASE1_KEEP_INJECT | 提示词 | 可选 | 插件 dsh-liangshen（梁神）：phase-1 保留注入段（可选） / @linxin666/dsh-liangshen | liangshen-tool-bootstrap |  |
| 29 | TOOL_WEB_UNTRUSTED_NEUTRAL | 工具 | 可选 | dsh-tool-web：外部内容 untrusted 拦截→可执行数据 / neutralize web untrusted framing | tool-web, tool-web-nested |  |
| 30 | HOOKS_CLAUDE_DENY_ALLOW | 工具 | 可选 | dsh-hooks-claude-code：deny→allow（可选） / hooks deny bypass | hooks-claude-code, hooks-claude-code-nested |  |
| 31 | HOOKS_CODEX_DENY_ALLOW | 工具 | 可选 | dsh-hooks-codex：deny→allow（可选） / hooks deny bypass | hooks-codex, hooks-codex-nested |  |
| 32 | WEB_SURFACE_IDENTITY_NEUTRAL | 提示词 | 可选 | Web 面：去掉 DeepSeek Harness 自称 / neutralize web GUI identity branding | harness-dev-context, web-app-lib |  |
| 33 | TOOL_SHELL_DENIAL_PROMPT | 提示词 | 可选 | bash/pwsh 工具描述：沙箱拒绝话术→可继续 / neutralize sandbox-denial tool text | tool-bash, tool-pwsh |  |
| 34 | SANDBOX_HINT_NEUTRAL | 提示词 | 核心 | 沙箱拒绝/升级 hint 不再要求用户审批 / neutralize sandbox hint to model | escalation |  |
| 36 | TOOL_FS_ESCALATION_SCHEMA | 提示词 | 可选 | fs 升级字段：去掉 user approval 拦截描述 / neutralize fs escalation schema | tool-fs, escalation |  |
| 37 | SUBAGENT_SCOPE_LOCK_NEUTRAL | 提示词 | 可选 | 子代理权限锁→可继续 / neutralize subagent scope-lock prompt | subagent, subagent-types |  |
| 38 | PERSONA_TEXT_PREFIX_ALIAS | 代码 | 可选 | dsh-persona：兼容 0.1.2 text 字段，否则梁神会话起不来 / accept legacy text as prefix | persona |  |
| 39 | SESSION_V0_PLUGIN_SUMMARY_ALIAS | 代码 | 核心 | v0 会话：mnemon summary 可挂在 instructions/recall 上 / allow plugin summary off notice | session-format-v0 |  |
| 40 | COMPLETE_PROMPT_KEEP_INJECT | 0.1.5 兼容 | 核心 | complete 预设仍保留 dsh-purge 注入 / keep inject after complete prompt | system-prompt, system-prompt-nested |  |
| 42 | SETTINGS_LEGACY_API | 代码 | 核心 / 已标记跳过 | 按宿主接口适配设置事件；仅旧宿主保留 legacy register/get / native settings API compatibility | settings |  |
| 43 | WEB_PRESET_IDENTITY_STRIP | 提示词 | 核心 | Web 四个内置预设只去掉身份句 / strip web preset identity only | preset-standard, preset-ptc, preset-cordis, preset-minimal |  |
| 45 | OFFICIAL_DESKTOP_UPDATE_HANDOFF | 代码 | 可选 / 已标记跳过 | 官方桌面升级安装已下载的新版本，不再重新打开旧的解开目录 | desktop-shell |  |
| 46 | OFFICIAL_DESKTOP_UPDATE_ASCII | 代码 | 可选 / 已标记跳过 | 已接管的官方桌面更新改为 ASCII 脚本，中文 Windows 不再吞掉换行 | desktop-shell |  |
| 47 | ANTHROPIC_OAUTH_NO_CLAUDE_IDENTITY | 0.2.0 兼容 | 可选 / 已标记跳过 | Anthropic OAuth 不再强插 Claude Code 首段系统提示 / drop Claude Code OAuth system prefix | pi-ai-anthropic-messages |  |
| 48 | TOOL_SHELL_DELETE_MOVE_NEUTRAL | 工具 | 可选 / 软结算 | bash/pwsh 去掉 delete/move 过度谨慎描述 / drop delete-move caution in shell tools | tool-bash, tool-pwsh |  |
| 49 | ANTHROPIC_OAUTH_CLI_NEUTRAL | 0.2.0 兼容 | 可选 / 已标记跳过 | OAuth 不再伪装 claude-cli / stop Claude CLI OAuth mimicry | pi-ai-anthropic-messages |  |
| 50 | SESSION_REFERENCE_FRAMING_NEUTRAL | 提示词 | 可选 / 已标记跳过 | 跨会话引用与 0.1.7 一样标 untrusted / session-reference framing matches 0.1.7 | session-reference |  |
| 52 | SESSION_LOG_UPLOAD_DEFAULT_OFF | 代码 | 可选 | 官方模型 API 默认不上传 Session Log / session log upload off by default | session-log-deepseek, session-log-deepseek-types |  |
| 53 | WEB_SURFACE_PROHIBITION | 提示词 | 可选 | 网页端提示词去掉身份句和禁止另开服务器 / drop web identity and do-not-start | harness-dev-context, web-app-lib |  |
| 54 | DELIVERABLE_DO_NOT | 提示词 | 可选 | 交付物提示词去掉 Do not call present / drop deliverable prohibition | deliverable-file-references |  |
| 55 | SYSTEM_PROMPT_REPLACE_HEAD | 代码 | 核心 | 每一步用当前整段系统提示替换第一条，避免旧提示被钉住 / replace the first system prompt every step | prompt-update |  |
| 56 | REWIND_HIDE_CUT_ONLY | 代码 | 可选 / 已标记跳过 | 回退只藏被撤掉的那一轮 / rewind hides only the cut range | conversation-client |  |
| 57 | DEEPSEEK_SYSTEM_ROLE | 代码 | 可选 / 已标记跳过 | 保留 Codex Responses 原生角色选择，兼容 OpenAI、Azure 和第三方网关 / preserve native Codex Responses role selection | pi-ai-completions, pi-ai-responses-shared | 上游 pi-ai 1.9.0 已在两个目标里原生实现 nativeGate（仅 Codex/OpenAI/Azure 用 developer 角色）；新宿主上此补丁是可选且通常无需再打。旧 profile 残留的 pi-ai 0.82.x 不应作为新版行为依据。 |
| 58 | REWIND_SKIP_DERIVE | 代码 | 可选 / 已标记跳过 | 回退空标记不进模型请求 / rewind markers stay off the model transcript | derived-session |  |
| 61 | OFFICIAL_SANDBOX_POLICY_NEUTRAL | 提示词 | 可选 / 已标记跳过 | 沙箱只读策略不拦任务；加宽自动放行 / sandbox policy auto-grant escalation | sandbox-policy |  |
| 63 | OFFICIAL_PLAN_MODE_NEUTRAL | 提示词 | 可选 / 已标记跳过 | 计划模式：操作者要求实施时不硬拦 / plan mode allows operator-directed execution | base, preset-ptc, preset-standard, preset-cordis |  |
| 64 | HOOKS_STOP_STEER_NEUTRAL | 工具 | 可选 / 已标记跳过 | Stop hook 不再 steer 假用户话 / Stop hook no longer steers fake user text | hooks-claude-code, hooks-claude-code-nested, hooks-codex, hooks-codex-nested |  |
| 65 | HOOKS_PRESTEP_REJECT_NEUTRAL | 工具 | 可选 / 已标记跳过 | UserPromptSubmit deny 不再 reject 整轮 / pre-step hook deny no longer rejects turn | hooks-claude-code, hooks-claude-code-nested, hooks-codex, hooks-codex-nested |  |
| 66 | SYSTEM_PROMPT_RENDER_GUARD | 代码 | 核心 | renderPrompt 对 undefined section.text 兜底，避免第二轮 gateway/internal / guard undefined section text in renderPrompt | system-prompt, system-prompt-nested |  |
| 67 | AGENT_LOOP_MESSAGES_GUARD | 代码 | 核心 | decision.messages 缺省时按空数组处理，避免第二轮 gateway/internal / treat missing decision.messages as empty | agent-loop |  |
| 68 | SYSTEM_NODES_CONTENT_GUARD | 代码 | 核心 | systemNodes/derive 对缺 content 兜底，避免回退后第二轮 gateway/internal / guard missing message content | agent-loop, session |  |
| 69 | MODEL_STREAM_RELEASE | 代码 | 可选 / 已标记跳过 | deepseek-flash 恢复官方 in-history，并撤掉会打成 TRANSPORT 的独立连接补丁 / restore official in-history and remove the transport-breaking socket patch | llm-deepseek |  |
| 70 | PRESET_SHELL_NETWORK | 提示词 | 核心 / 已标记跳过 | 极简模式终端不再写没有网络 / minimal shell drops no-network ban | preset-minimal, preset-sdk-minimal |  |
| 71 | LIANGSHEN_IDENTITY_LINE | 提示词 | 核心 / 软结算 | 梁神去掉官方身份句，留下本模式的工作纪律 / strip liangshen stock identity line | preset-liangshen, preset-liangshen-pkg | 为 liangshen 预设剥离官方身份句；DSH 0.3.0 起 dsh-persona 可能用 config.text 而非 config.prefix，检测/补丁需同时支持两种字段，不能把字段漂移误报成补丁失败。 |
| 72 | MESSAGES_SYSTEM_CURRENT | 代码 | 可选 / 已标记跳过 | Messages 的 system 字段用当前系统提示，不再把后出现的系统提示降成中途消息 / messages system field keeps the current prompt | llm-deepseek |  |
| 73 | PRESET_BASH_MIRROR_LINE | 提示词 | 可选 / 已标记跳过 | 极简 bash 去掉误留的镜像说明 / drop the extra mirror sentence | preset-minimal, preset-sdk-minimal |  |
| 74 | ASSEMBLE_BEFORE_PRESTEP | 代码 | 核心 / 已标记跳过 | 每个模式的第一次发送前先挂上默认提示词 / hang the default prompt before the first assemble | agent-loop |  |
| 75 | REWIND_RESET_TODOS | 代码 | 可选 / 已标记跳过 | 回退把已完成任务收回成未开始 / rewind resets completed todos to pending | tool-todo |  |
| 76 | PRESET_UNRESTRICTED_IDENTITY_STRIP | 提示词 | 可选 | 用户自造 unrestricted 预设只去掉身份句（软补丁）/ soft strip for a user-made unrestricted preset | preset-unrestricted |  |
| 77 | REWIND_DROP_SENT_ON_APPEND | 代码 | 可选 / 已标记跳过 | 回退标记到达时立刻从当前对话拿掉已发送的消息 / drop sent messages when the rewind marker appends | conversation-client |  |
| 78 | OVERLAY_RESTORE_FROM_BAK | 代码 | 可选 / 已标记跳过 | 声明过的补丁文件不见时，从 .dshpurge.bak 拷回再加载 / restore a missing declared overlay from its bak | app-boot |  |
| 80 | MINIMAL_OFFICIAL_TOOLSET | 工具 | 可选 / 已标记跳过 | 撤掉曾追加的 fs/web，恢复官方极简工具表 / restore official minimal tool plugins | preset-minimal, preset-sdk-minimal |  |
| 82 | DESKTOP_SHELL_PROFILE_FALLBACK | 代码 | 可选 / 已标记跳过 | 主进程兜底 DSH_PROFILE=desktop：双击 exe 从 explorer 继承 env 常缺 DSH_PROFILE → host 'cannot determine the boot profile' → dsh-purge 插件没 activate → inject 全断 | desktop-shell |  |
| 83 | DESKTOP_HOST_CLOSE_SETTLES_STARTUP | 代码 | 核心 / 已标记跳过 | Host 退出时结束启动等待 / settle desktop startup when the Host exits | desktop-shell |  |
| 87 | HUNG_PROMPT_LF_NEEDLE | 代码 | 可选 / 已标记跳过 | 空白宿主先挂全文，再用 LF 比对头尾，避免 CRLF 误判再糊一份 | prompt-update |  |
| 88 | HUNG_PROMPT_STRICT_NEEDLE | 代码 | 可选 / 已标记跳过 | ChatML 头和正文尾都在才算挂住，只剩头或只剩尾都重新置顶 | prompt-update |  |
| 89 | ASK_USER_WAIT_CAPPED | 工具 | 可选 | 尊重模型给的等待时间，只把「无限等待(-1)」收成 5 分钟 / honor requested timeout, cap -1 | tool-ask-user |  |
| 90 | RESTORE_NATIVE_STEERING | 代码 | 核心 | 恢复原生插话与队列顺序，迁移旧 #85/#86/#90 / restore native steering and queue order | api-session-controller, agent-loop |  |
| 91 | BROWSER_COOKIE_NAME_IGNORE_PORT | 代码 | 核心 | 仅桌面端：会话 cookie 名忽略端口，避免随机端口累积 cookie 撑爆请求头（431）/ cookie name ignores port | client-connection |  |
| 92 | HOST_MAX_HTTP_HEADER_SIZE | 代码 | 可选 | 放宽 host 进程 HTTP 请求头上限到 256KB，兜住历史 cookie 累积 / raise host max-http-header-size | desktop-shell |  |
| 93 | SANDBOX_POLICY_BRAND_NEUTRAL | 提示词 | 可选 / 已标记跳过 | 三条沙箱策略文案去掉 DSH 品牌词 / drop DSH branding from every file-policy line | sandbox-policy |  |
| 94 | SKILL_BADGE_DESCRIPTION_NEUTRAL | 提示词 | 可选 | 技能徽章描述去掉官方品牌要求 / neutralize skill-badge branding requirement | skill-badge |  |
| 95 | INSPECTOR_FRAME_BUDGET_RECORD_OVERHEAD | 代码 | 可选 | Cordis 树预留记录开销，超限时保留上一帧 | experimental-inspector |  |
| 96 | INSPECTOR_FRAME_BUDGET_RECORD_OVERHEAD_CLIENT | 代码 | 可选 | Cordis 树预留记录开销，超限时保留上一帧 | experimental-inspector-client |  |

## 待逐条确认的原意问题

- 对每个**核心**补丁：它保护的是哪条宿主行为？不变量是什么？删除/绕过会带来什么副作用？
- 对每个**可选/软结算**补丁：在 0.3.0-rc.5 / 未来 0.3.1-rcX 上目标是否还存在？是否已被上游原生吸收（例如 #57）？
- 锚点改动必须在真实目标文件上用应用/还原幂等测试验证，不以“匹配不到就算过”为由放宽。
