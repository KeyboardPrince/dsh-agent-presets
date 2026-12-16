/**
 * 统一斜杠命令：`/preset <需求>`。
 *
 * 用户在聊天框直接敲 `/preset <大白话需求>`，自动区分是创建单个子智能体预设
 * 还是整套预设智能体团队；零弹窗、零复制粘贴，通过 `agent.followup(...)`
 * 唤醒主会话直接调用 `manage_presets` 创建并热生效。
 *
 * @module dsh-agent-presets/commands
 */

import { randomUUID } from 'node:crypto'

const USAGE = '用法：/preset <需求描述>（可建单个预设，也可建团队；例：/preset 只读前端性能排查助手，或 /preset 建一个先调研再并行开发最后审查的团队）'

function makeUserMessage(text, attachments = []) {
	const blocks = Array.isArray(attachments) && attachments.length > 0
		? [...attachments, { type: 'text', text }]
		: [{ type: 'text', text }]
	return Object.freeze({
		id: randomUUID(),
		role: 'user',
		content: Object.freeze(blocks),
		source: Object.freeze({ kind: 'user' }),
	})
}

function buildUnifiedPresetPrompt(requirement, existingPresets, existingTeams) {
	const presetList = existingPresets.length > 0
		? existingPresets.slice(0, 24).map((p) => `${p.id}（${p.name}）`).join('、')
		: '（当前暂无预设）'
	const teamList = existingTeams.length > 0
		? existingTeams.slice(0, 12).map((tm) => `${tm.id}（${tm.name}）`).join('、')
		: '（当前暂无团队）'
	return [
		'用户通过 `/preset` 命令要求你直接创建子智能体预设或预设智能体团队并热生效。',
		'',
		`【用户需求】\n${requirement}`,
		'',
		`【已有子智能体（避免 ID 冲突；建团队时优先复用）】\n${presetList}`,
		`【已有团队（避免 ID 冲突）】\n${teamList}`,
		'',
		'【执行动作】',
		'1. 根据用户需求自动判断目标形态，直接调用 `manage_presets` 落盘，不要只给文字草稿，也不要没事反问：',
		'   - 单个角色/助手：调用 `manage_presets`（`action: "save"`）创建。',
		'   - 多角色/分工/并行或分阶段协作（团队/小队）：已有合适子智能体直接复用，缺失的先用 `action: "save"` 补建，再用 `action: "save_team"` 创建团队。',
		'',
		'【专家级预设编写标准（A/B/C 分层，按需写入，严禁一刀切凑字数）】',
		'- **A. 通用底线（所有角色必写，单预设正文建议 250～500 字，硬顶 ≤800 字）**：',
		'  1. **职责与路由分开**：`description` 写清“何时该派给它”供主会话路由；`systemPrompt` 首句定职责与完成定义，不靠空洞人设拔高能力。',
		'  2. **边界靠权限落实**：只读/写文件/终端/联网严格通过 `tools` 最小权限控制；正文最多写 2～3 条工具栏挡不住的不可逆红线（优先级：不可逆安全红线 > 本轮任务要求 > 预设默认偏好）。',
		'  3. **结论必须可核对**：每条关键判断附具体依据（文件:行号、命令与关键输出或引用来源）；区分事实与推断，未核实内容标明“假设（待验证）”。',
		'  4. **先快后全 + 止盈也止损**：先用搜索/定位工具缩小范围再精读；拿到足够支撑结论的证据即停手（止盈）；遇错分档止损——瞬时错误重试 ≤2～3 次，方法错误不许原样重试（换法 ≤2～3 种），缺权限/文件不存在等确定性阻塞 0 重试立即停手，回报已查证据、已试方案、卡点与待决事项。',
		'  5. **默认轻量回执，不强制凑字段**：若调用方指定格式则服从；否则只输出当前角色真正产生的字段（绝不逼只读角色编造“验证结果”或凑“残留风险”）。',
		'- **B. 按角色类型按需追加（命中哪类才写，纯问答/简单检索不加清单）**：',
		'  - 只读调研：列出 3～5 条挂钩具体检索/比对动作的核查点，允许明确汇报“未找到相关实现”。',
		'  - 审查评估：列出 3～5 条具体缺陷核查点，分级须带后果（阻断级 vs 建议级明确不阻断），必须允许明确结论“未发现阻断性问题”。',
		'  - 动手实现：先读上下文再最小改动，改完运行对应验证/测试并附实测结果，不顺手重构范围外代码。',
		'  - 规划协调：只拆方案与验收边界，不越权直接改业务代码。',
		'- **C. 团队增量（仅建团队时适用）**：',
		'  - 每个成员写清“负责什么 / 明确不负责什么 / 交付物与完成定义”；同一文件、同一决策同一时刻只归一个成员负责；并行成员默认只读（或严格不相交写范围）；分阶段团队写清上一阶段交出的具体产物与后置条件。',
		'',
		'【完成后汇报】',
		'用简短大白话汇报建好的名称、ID、开放了哪些权限（若建团队一并说明并行/分阶段及成员分工），以及怎么用。',
	].join('\n')
}

/**
 * 向 DSH `commands` 服务注册统一的 `/preset` 斜杠命令。
 *
 * @param commands - `ctx.commands` 服务实例。
 * @param deps - `{ readPresets: () => Array, readTeams: () => Array, logger?: object }`
 * @returns 注销已注册命令的清理函数。
 */
export function registerPresetCommands(commands, deps) {
	if (!commands || typeof commands.register !== 'function') return () => {}

	try {
		const off = commands.register({
			definitionId: 'dsh-agent-presets:preset',
			name: 'preset',
			description: '说一句话，让主会话直接创建子智能体预设或预设团队',
			input: { hint: '<需求描述，如：只读性能排查助手 / 前后端联调团队>', attachments: true },
			handler: (invocation) => {
				const raw = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim() : ''
				if (!raw) return { kind: 'error', text: USAGE }
				const agent = invocation?.agent
				if (!agent || typeof agent.followup !== 'function') {
					return {
						kind: 'error',
						text: '当前会话不支持自动触发模型回合，请直接把需求发给主会话。',
					}
				}
				const presets = typeof deps?.readPresets === 'function' ? deps.readPresets() : []
				const teams = typeof deps?.readTeams === 'function' ? deps.readTeams() : []
				const promptText = buildUnifiedPresetPrompt(raw, presets, teams)
				agent.followup(makeUserMessage(promptText, invocation.attachments))
				return { kind: 'success', text: `已交给主会话创建：${raw}` }
			},
		})
		return typeof off === 'function' ? off : () => {}
	} catch (error) {
		deps?.logger?.warn?.(`agent-presets: 注册斜杠命令 /preset 失败（已忽略）：${String(error?.message ?? error)}`)
		return () => {}
	}
}
