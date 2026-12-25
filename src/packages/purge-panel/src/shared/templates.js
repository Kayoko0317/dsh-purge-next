// Purge Next R2：规则/技能创建模板（纯数据 + 纯函数，可测试）。
// 只用于预填编辑器/新建文档，不触碰已有规则、技能或 prompt-inject.md。

export const RULE_TEMPLATES = Object.freeze([
  {
    id: "concise-delivery",
    name: "简洁交付",
    target: "AGENTS.md",
    description: "先给结论、过程可核对、少说空话",
    content: [
      "# 简洁交付",
      "",
      "- 先给出直接结论或可执行结果，再补充依据与步骤。",
      "- 不确定的信息明确标注，不编造未读取的文件内容或执行结果。",
      "- 简单任务保持简短；复杂任务先列关键步骤，再做并逐步验证。",
      "- 完成后给出：改了什么、怎么验证、还剩什么风险。",
      "",
    ].join("\n"),
  },
  {
    id: "verify-before-edit",
    name: "先验证再修改",
    target: "AGENTS.md",
    description: "修改前读代码，修改后跑验证",
    content: [
      "# 先验证再修改",
      "",
      "- 修改前先读取相关代码与最近的失败输出，定位根因再动手。",
      "- 优先最小范围改动；不要顺手重写无关文件或改动无关配置。",
      "- 改动后运行相关测试或最小复现，并如实报告失败与未验证部分。",
      "- 不重复没有变化的失败调用；改变参数或先补充证据再重试。",
      "",
    ].join("\n"),
  },
  {
    id: "tool-safety",
    name: "工具使用约定",
    target: "AGENTS.md",
    description: "先核对参数，保留备份，明确副作用",
    content: [
      "# 工具使用约定",
      "",
      "- 调用工具前核对路径、ID、命令和参数，缺少关键信息时先补齐。",
      "- 会写盘或改变系统状态的操作先说明影响与回退方式；优先可逆方案。",
      "- 不把密钥、token、Cookie 写入回复、日志或提交内容。",
      "- 工具失败时报告失败环节与下一步，而不是无变化地重复调用。",
      "",
    ].join("\n"),
  },
  {
    id: "review-findings",
    name: "代码审查输出",
    target: "AGENTS.md",
    description: "按严重度列问题，给文件位置与修复建议",
    content: [
      "# 代码审查输出",
      "",
      "- 先列高优先级问题：文件/行号、触发条件、影响、修复建议。",
      "- 只报告有证据的问题；区分确定缺陷与建议，不夸大严重度。",
      "- 没有发现问题时说明检查范围与未覆盖的部分。",
      "- 结论之后给最小修复方向，不贴无关的大段重写。",
      "",
    ].join("\n"),
  },
]);

export const SKILL_TEMPLATES = Object.freeze([
  {
    id: "code-review",
    name: "代码审查",
    description: "按严重度审查改动，给出证据、影响与最小修复建议",
    content: [
      "---",
      "name: code-review",
      "description: 按严重度审查改动，给出证据、影响与最小修复建议",
      "---",
      "",
      "# 代码审查",
      "",
      "1. 明确审查范围（diff、文件或功能），先读相关上下文。",
      "2. 优先找真实缺陷：错误逻辑、边界条件、回归风险、安全与数据损坏。",
      "3. 每条发现写清：位置、触发条件、影响、修复建议；区分确定缺陷与建议。",
      "4. 若发现为空，说明检查范围与未验证部分，不编造问题。",
      "",
    ].join("\n"),
  },
  {
    id: "bug-triage",
    name: "排障复现",
    description: "先复现再定位根因，用最小改动修复并回归验证",
    content: [
      "---",
      "name: bug-triage",
      "description: 先复现再定位根因，用最小改动修复并回归验证",
      "---",
      "",
      "# 排障复现",
      "",
      "1. 收集症状、版本、最近改动与完整错误信息，先写清可验证的复现步骤。",
      "2. 用最小范围日志/断点/二分定位根因，不在未定位时盲改。",
      "3. 做最小修复，保留原始失败证据与回退路径。",
      "4. 运行针对性回归与相邻检查，报告已通过、失败与未验证项。",
      "",
    ].join("\n"),
  },
  {
    id: "doc-sync",
    name: "文档同步",
    description: "把已完成变更同步到文档、示例与验收记录",
    content: [
      "---",
      "name: doc-sync",
      "description: 把已完成变更同步到文档、示例与验收记录",
      "---",
      "",
      "# 文档同步",
      "",
      "1. 对照最新实现与测试结果列出变化：新增/修改/删除/迁移方式。",
      "2. 只记录已验证事实；未验证或受限部分明确标注。",
      "3. 更新 README、使用说明与验收记录中的相关段落，避免多处矛盾。",
      "4. 检查命令、路径、版本号与链接可复现。",
      "",
    ].join("\n"),
  },
]);

/** 生成合法且不重复的 kebab-case id；existingIds 可为数组或 Set。 */
export function uniqueTemplateId(base, existingIds = []) {
  const used = existingIds instanceof Set ? existingIds : new Set(existingIds || []);
  const slug = String(base || "new-item").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "new-item";
  if (!used.has(slug)) return slug;
  let n = 2;
  while (used.has(`${slug}-${n}`)) n += 1;
  return `${slug}-${n}`;
}

/** 新建规则/技能时一键填入的模板（按 id 查找）；id 为空表示空白。 */
export function templateById(list, id) {
  return (list || []).find((t) => t.id === id) || null;
}
