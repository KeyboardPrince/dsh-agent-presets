/**
 * 单一原生 Skill 入口：`agent-presets`。
 *
 * 严格遵循 DSH `dsh-skill` provider 契约：
 * - `provider.name = 'dsh-agent-presets'`
 * - `list()` 返回单一固定候选（`description` 恒定不抖动，防重复追加 catalog 消息）
 * - `get()` 返回完整三态闭环工作流与专家级编写标准（省略 `resourceBase`）
 *
 * @module dsh-agent-presets/skill-entry
 */

import { PRESET_ACTION_CARD_ACTION } from './action-card.js'

export const AGENT_PRESETS_SKILL_NAME = 'agent-presets'
export const AGENT_PRESETS_PROVIDER_NAME = 'dsh-agent-presets'
export const AGENT_PRESETS_SKILL_DESCRIPTION =
	'查找、导入或新建子智能体预设与预设团队（支持行首或空白后的 /agent-presets 唤起）。'

const SKILL_INVOCATION = Object.freeze({
	modelInvocable: true,
	userInvocable: true,
})

export const EXPERT_WRITING_STANDARDS = [
	'【专家级预设编写标准（A/B/C 分层，按需写入，严禁一刀切凑字数）】',
	'- **A. 通用底线（所有角色必写；中文正文 120～1200 字，英文 200～2800 字符；严禁夹带大段教学代码示例）**：',
	'  1. **职责与路由分开**：`description` 写清“何时该派给它”供主会话路由（≤140 字）；`systemPrompt` 首句定职责与完成定义，不靠空洞人设拔高能力。',
	'  2. **边界靠权限落实**：只读/写文件/终端/联网严格通过 `tools` 最小权限控制，默认 `"mcpMode": "none"`；正文最多写 2～3 条工具栏挡不住的不可逆红线（优先级：不可逆安全红线 > 本轮任务要求 > 预设默认偏好）。',
	'  3. **结论必须可核对**：每条关键判断附具体依据（文件:行号、命令与关键输出或引用来源）；区分事实与推断，未核实内容标明“假设（待验证）”。',
	'  4. **先快后全 + 止盈也止损**：先用搜索/定位工具缩小范围再精读；拿到足够支撑结论的证据即停手（止盈）；遇错分档止损——瞬时错误重试 ≤2～3 次，方法错误不许原样重试（换法 ≤2～3 种），缺权限/文件不存在等确定性阻塞 0 重试立即停手，回报已查证据、已试方案、卡点与待决事项。',
	'  5. **默认轻量回执，不强制凑字段**：若调用方指定格式则服从；否则只输出当前角色真正产生的字段（绝不逼只读角色编造“验证结果”或凑“残留风险”）。',
	'- **B. 按角色类型按需追加（命中哪类才写，纯问答/简单检索不加清单）**：',
	'  - 只读调研：列出 3～5 条挂钩具体检索/比对动作的核查点，允许明确汇报“未找到相关实现”。',
	'  - 审查评估：列出 3～5 条具体缺陷核查点，分级须带后果（阻断级 vs 建议级明确不阻断），必须允许明确结论“未发现阻断性问题”。',
	'  - 动手实现：先读上下文再最小改动，改完运行对应验证/测试并附实测结果，不顺手重构范围外代码。',
	'  - 规划协调：只拆方案与验收边界，不越权直接改业务代码。',
	'- **C. 团队增量（仅建团队时适用）**：',
	'  - 每套团队 3～6 名内嵌成员，写清“负责什么 / 明确不负责什么 / 交付物与完成定义”；同一文件、同一决策同一时刻只归一个成员负责；并行成员默认只读（或严格不相交写范围）；分阶段团队写清上一阶段交出的具体产物与后置条件。',
].join('\n')

/**
 * 构造 `agent-presets` 统一工作流正文（同时供原生 Skill 与旧宿主 `/agent-presets` 降级命令复用）。
 */
export function buildAgentPresetsWorkflowText({ hasActionCards = false } = {}) {
	const header = [
		'# agent-presets · 预设与团队查找 / 导入 / 新建工作流',
		'',
		'用户可通过自然语言意图或**行首或空白后的 `/agent-presets`** 触发本工作流。先查再动，避免重复造轮子或跳过确认直接落盘。',
		'',
		'## 三态交互闭环（严格按顺序执行）',
		'',
		'1. **统一检索（最多 2 次 `lookup_preset` 检索）**：',
		'   - 第一步必须调用 `lookup_preset({ type: "all", query: "<精简关键词>" })`，同时核对已装预设、已装团队与内置模板库。',
		'   - 若首轮关键词过窄导致零命中，最多放宽关键词再检索 1 次。',
		'2. **分支 A · 已装命中**：',
		'   - 列出已装条目的 `id`、`name` 与匹配理由，询问用户是否直接派发（`dispatch_preset` / `dispatch_preset_team`）。',
		'   - **禁止**再次弹出导入卡片或新建卡片。',
		'3. **分支 B · 模板命中（已装未命中）**：',
		'   - 先调用 `lookup_preset({ type: "template", id, entryType, lang })` 获取完整模板内容（若返回 `ambiguous_template_id`，根据用户意图补齐 `entryType` 后重查）。',
		hasActionCards
			? '   - 拿到全文后，先输出简短 Markdown 摘要（名称、ID、权限工具与分工要点），再在回复末尾输出**唯一一个顶格** `action-card` 代码围栏供用户微调与一键导入；**严禁抢跑调用 `manage_presets`**，**方案确认阶段严禁调用 `ask_user_question`**。'
			: '   - 拿到全文后，输出清晰的结构化预览（名称、ID、权限工具与分工要点），询问用户是否确认导入；**严禁在用户明确确认前调用 `manage_presets`**。',
		hasActionCards
			? '   - 候选外层必须带 `sourceMeta`（`{ kind: "bundled", templateId }`），严禁把 `sourceMeta` 塞进 `preset`/`team` 内部字段。'
			: '   - 用户明确确认后，再调用 `manage_presets`（单预设用 `action: "save"`，团队用 `action: "save_team"` 并传完整内嵌 `members`）。',
		'4. **分支 C · 均未命中**：',
		'   - 明确告知当前已装列表与模板库均未找到匹配角色。',
		'   - 询问用户是否需要按需求新建自定义角色/团队；仅在用户确认新建后，再按下方 `EXPERT_WRITING_STANDARDS` 生成草案。',
		hasActionCards
			? '   - 新建方案同样通过**唯一顶格** `action-card` 输出（候选外层带 `sourceMeta: { kind: "custom" }`），禁止抢跑 `manage_presets` 与禁止 `ask_user_question`。'
			: '   - 新建方案同样先输出结构化预览，用户确认后再调用 `manage_presets` 落盘。',
	]

	if (hasActionCards) {
		header.push(
			'',
			'## action-card 输出格式纪律（严格遵守）',
			'',
			'- 整条回复**只允许一个**顶格（≤3 个前导空格）的 `action-card` 代码围栏，info string 严格只写 `action-card`，放在回复最末尾。',
			`- JSON 顶层必填：\`action\`（固定 \`"${PRESET_ACTION_CARD_ACTION}"\`）、\`title\`、\`brief\`、\`details\`（\`{ "candidates": [ ... ] }\`，1～3 个候选）。`,
			'- 单预设候选：`{ "kind": "preset", "sourceMeta": { "kind": "bundled"|"custom", "templateId"? }, "preset": { "id", "name", "description", "systemPrompt", "tools", "mcpMode": "none", ... } }`。',
			'- 团队候选：`{ "kind": "team", "sourceMeta": { "kind": "bundled"|"custom", "templateId"? }, "team": { "id", "name", "description", "mode": "parallel"|"staged", "notes", "members": [...] } }`。',
			'- `details` JSON 保持精简（≤24KB），**严禁包含 `extraPlugins` 字段**；无 MCP 需求时默认 `"mcpMode": "none"`；`tools` 仅填最小必要已知工具名。',
		)
	}

	header.push('', EXPERT_WRITING_STANDARDS)
	return header.join('\n')
}

/**
 * 向 DSH `skills` 服务注册 `dsh-agent-presets` provider。
 *
 * @param skillsApi - `scope.skills` 服务实例。
 * @param deps - `{ hasActionCards?: () => boolean, logger?: object }`
 * @returns 注销函数（失败时抛错，由调用方决定是否回退 fallback 命令）。
 */
export function registerAgentPresetsSkill(skillsApi, deps = {}) {
	if (!skillsApi || typeof skillsApi.registerProvider !== 'function') {
		throw new Error('skills.registerProvider unavailable')
	}

	const hasActionCards = () => (typeof deps.hasActionCards === 'function' && deps.hasActionCards() === true)

	const provider = {
		name: AGENT_PRESETS_PROVIDER_NAME,
		list() {
			return [
				{
					name: AGENT_PRESETS_SKILL_NAME,
					description: AGENT_PRESETS_SKILL_DESCRIPTION,
					invocation: SKILL_INVOCATION,
					provider: AGENT_PRESETS_PROVIDER_NAME,
					source: 'bundled',
					rank: 600,
					locator: AGENT_PRESETS_SKILL_NAME,
				},
			]
		},
		get(locatorOrName) {
			const target = typeof locatorOrName === 'string'
				? locatorOrName.trim()
				: (typeof locatorOrName?.locator === 'string' ? locatorOrName.locator.trim() : '')
			if (target !== AGENT_PRESETS_SKILL_NAME && target !== `${AGENT_PRESETS_PROVIDER_NAME}:${AGENT_PRESETS_SKILL_NAME}`) {
				return undefined
			}
			return {
				name: AGENT_PRESETS_SKILL_NAME,
				description: AGENT_PRESETS_SKILL_DESCRIPTION,
				invocation: SKILL_INVOCATION,
				provider: AGENT_PRESETS_PROVIDER_NAME,
				source: 'bundled',
				content: buildAgentPresetsWorkflowText({ hasActionCards: hasActionCards() }),
			}
		},
	}

	const dispose = skillsApi.registerProvider(provider)
	return typeof dispose === 'function' ? dispose : () => {}
}
