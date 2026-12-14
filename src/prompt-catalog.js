/**
 * 注入主会话提示词的预设目录文案：精简清单、编排策略约束、团队与剧本目录。
 *
 * @module
 */

import { formatTeamCatalogLine } from './teams.js'
import { extractTemplateVars } from './template.js'
import { classifyToolCapabilities } from './tools-map.js'

/**
 * 安全读取当前会话是否开启了智能体团队（Agent Teams）。
 *
 * `agentTeams` 为可选服务（不写进顶层 inject），且独立恢复的子会话可能因无在线根
 * 抛出 UNAUTHORIZED，这里统一兜底为 false，避免影响提示词组装。
 *
 * @param ctx - Cordis 上下文。
 * @param agent - 当前组装提示词的 Agent。
 */
export function isTeamModeEnabled(ctx, agent) {
	if (!agent) return false
	const agentTeams = ctx.get?.('agentTeams')
	if (typeof agentTeams?.isEnabled !== 'function') return false
	try {
		return agentTeams.isEnabled(agent) === true
	} catch {
		return false
	}
}
/**
 * 精简清单与可选编排约束：完整 systemPrompt 仍只留在执行预设里。
 *
 * @param enabled - 已启用的预设。
 * @param orchestration - 是否让主会话按 Orchestrator 方式工作。
 * @param options - 可选项：`teamMode` 表示当前会话已开启智能体团队。
 */
/** 缓存单条预设清单行（预设对象在写盘时整对象替换，WeakMap 自动跟随 GC 回收）。 */
const presetCatalogLineCache = new WeakMap()

/** 格式化单条预设清单行。 */
export function formatPresetCatalogLine(preset) {
	if (preset && typeof preset === 'object') {
		const cached = presetCatalogLineCache.get(preset)
		if (cached !== undefined) return cached
	}
	const toolsText = Array.isArray(preset.tools) && preset.tools.length > 0
		? preset.tools.join(', ')
		: '无（纯推理）'
	const caps = classifyToolCapabilities(preset.tools, preset.mcp)
	const capsText = caps.length > 0 ? ` [${caps.join('+')}]` : ''
	const tagsText = Array.isArray(preset.tags) && preset.tags.length > 0
		? ` ${preset.tags.map((t) => `#${t}`).join(' ')}`
		: ''
	const vars = extractTemplateVars(preset.systemPrompt || '')
	const varsText = vars.length > 0
		? ` {vars: ${vars.map((v) => (v.required ? v.name : `${v.name}?`)).join(', ')}}`
		: ''
	const skillsText = Array.isArray(preset.skills) && preset.skills.length > 0
		? ` [Skills: ${preset.skills.join(', ')}]`
		: ''
	const pinMark = preset.pinned === true ? '★ ' : ''
	const line = `- ${pinMark}${preset.id}｜${preset.name}：${preset.description}${capsText}${skillsText}${tagsText}${varsText}（工具：${toolsText}）`
	if (preset && typeof preset === 'object') presetCatalogLineCache.set(preset, line)
	return line
}
/**
 * 精简清单与可选编排约束：完整 systemPrompt 仍只留在执行预设里。
 *
 * - 支持四种编排策略（balanced / strict-review / parallel-explore / custom）；
 * - 启用预设数超过 compactThreshold（默认 15）时自动切换两级渐进式发现：
 *   仅常驻置顶 + 高频核心预设（最多 10 个）与标签聚合索引，其余按需用 `list_preset_agents` 召回，省 60%+ Token。
 *
 * @param enabled - 已启用的预设。
 * @param orchestration - 是否让主会话按 Orchestrator 方式工作。
 * @param options - 可选项：`teamMode`, `storageMode`, `orchestrationPolicy`, `customOrchestrationPrompt`, `telemetryStats`, `workflows`, `compactThreshold`。
 */
export function presetListText(enabled, orchestration = false, options = {}) {
	const {
		teamMode = false,
		storageMode = 'config',
		orchestrationPolicy = 'balanced',
		customOrchestrationPrompt = '',
		telemetryStats = null,
		teams = [],
		workflows = [],
		compactThreshold = 15,
	} = options
	const writeNote = storageMode === 'files'
		? '当前已启用零重启热存储：新建、修改、批量更新与删除均即时热生效，不重启插件、不失效工具，可在同一步骤里保存后立即派发；覆盖前自动留存历史版本、删除移入回收站，可用 `preset_history` 查看、回滚或恢复。'
		: '要一次新建或整批重写多份预设时用 `save_preset_agents`（一次调用只写一次配置）。写配置会让插件重启，当前步骤手里的工具表随即失效，同一步骤里再调用保存、删除或派发都会报 unknown tool，下一个步骤才恢复；所以不要在同一步骤里连续调用写操作。'
	const lines = [
		'# 预定义子智能体（Agent Presets）',
		'查看全部预设（含已停用预设、模型与标签摘要）调用 `list_preset_agents`；要读取某份预设的完整系统提示词以便审阅或优化时，调用 `get_preset_agent`。',
		'当用户要求新建或修改可复用的预设子智能体时，调用 `save_preset_agent` 保存（保存后立即生效并在「智能体预设」面板可见）。',
		'要批量调整多份预设的个别字段（如统一换模型、改思考强度、批量启停或增减工具/标签）时，优先用 `patch_preset_agents`（无需重写系统提示词）。',
		'当用户明确要求删除某个预设时，调用 `delete_preset_agent`（只是暂时不用请改用 save_preset_agent 或 patch_preset_agents 把 enabled 设为 false）。',
		writeNote,
	]
	if (enabled.length === 0) return lines.join('\n')
	lines.push(
		'派发独立任务时优先调用 `dispatch_preset_agent`，`preset_id` 从下面清单选，任务范围写进 `task_scope`；并行派发多个同预设子任务时建议传 `task_label` 方便区分；这些预设已封装好系统提示词、模型和工具，不要临时重复编写。',
		'当用户明确点名下方某个预设的名称或 ID 时，必须直接调用 `dispatch_preset_agent` 派发给对应预设执行，不要自己代劳。',
	)
	if (orchestration) {
		const heading = teamMode ? '## 编排模式（已启用｜协同智能体团队）' : '## 编排模式（已启用）'
		if (orchestrationPolicy === 'custom' && typeof customOrchestrationPrompt === 'string' && customOrchestrationPrompt.trim() !== '') {
			lines.push('', heading, customOrchestrationPrompt.trim())
		} else if (orchestrationPolicy === 'strict-review') {
			lines.push(
				'',
				heading,
				'你是严格门控型 Orchestrator：任何代码或文档变更必须走「规划拆单 → 独立实现 → 独立审查/测试验收」三道门禁，禁止未经独立验收直接宣称完成；简单问答不必强行编排。',
				teamMode
					? '1. 用共享任务板（`team_task_*`）建立含依赖链的任务：实现任务完成后才解锁审查与测试任务，并标明文件修改边界。'
					: '1. 先拆出规划、实现与独立验证阶段，明确验收标准后再派发。',
				'2. 同一波次内无依赖的子任务并行调用 `dispatch_preset_agent`（带清晰 `task_label`）；优先给审查/验证任务选择只读或测试专用预设。',
				'3. 审查发现阻断项时，优先用 `send_message` 续派原实现者返工并再次验收；未通过不得宣称完成。',
			)
		} else if (orchestrationPolicy === 'parallel-explore') {
			lines.push(
				'',
				heading,
				'你是并行探索型 Orchestrator：面对开放性调研、架构选型或复杂排障，主动并行派发多视角专家（如调研 + 架构 + 挑刺审校），汇总对比权衡后再收敛结论。',
				teamMode
					? '1. 在共享任务板（`team_task_*`）创建并行探索子任务，明确各视角边界，避免重复劳动。'
					: '1. 拆出 2-4 个互补视角，同一批次并行调用 `dispatch_preset_agent`（附带明确 `task_label`）。',
				'2. 等全部视角返回后交叉比对分歧与盲区，必要时用 `send_message` 追问证据，最后综合输出带权衡矩阵的结论。',
				'3. 不得把未返回或失败的视角说成已完成，清晰标出缺口。',
			)
		} else {
			// 默认高信号 5 条编排短规则：清晰分流、优先整队拉起、并行与写边界隔离、原人返工、自动协同原生智能体团队
			const rules = [
				'',
				heading,
				'你是 Orchestrator（大管家）：专注拆单、派活与验收汇总，复杂任务派给预设子智能体或预设团队，绝不自己包揽重活。',
				'1. 分流：单步问答、读 1-2 个文件或改几行小事由主会话直接完成；跨模块调研/实现/独立审查，或用户明确点名预设/团队时立刻派发。',
				'2. 选队与并行：存在匹配的「预设团队」时优先调用 `dispatch_preset_team` 一键拉起全队（分阶段团队按波次传 `handoff_summary` 接力）；否则同一轮并行调用多次 `dispatch_preset_agent`（带清晰 `task_label`）。',
				'3. 防文件打架与自包含：多个带写入权限的子智能体并行时必须划清互不重叠的文件/目录边界，改同一批文件改为串行或分阶段；每个 `task_scope` 写全目标、边界与验收标准。',
				'4. 原人返工与验收：补充要求或返工优先用 `send_message` 找原执行子智能体继续，保持上下文连续性；绝不把未返回或失败的子任务说成已完成。',
			]
			if (teamMode) {
				rules.push('5. 协同原生智能体团队：同步用共享任务板（`team_task_*`）管理依赖与进度，拉起的预设子智能体原生接入团队协作。')
			}
			lines.push(...rules)
		}
	}

	if (enabled.length > compactThreshold) {
		// 两级渐进式发现：置顶优先 + 历史派发量高的优先，常驻最多 10 份核心预设，其余走标签目录按需召回。
		const maxCore = Math.min(10, compactThreshold)
		const getHits = typeof telemetryStats === 'function'
			? telemetryStats
			: (id) => telemetryStats?.[id]?.dispatches ?? 0
		const ranked = enabled
			.map((preset, index) => ({
				preset,
				index,
				pinned: preset.pinned === true ? 1 : 0,
				hits: getHits(preset.id),
			}))
			.sort((a, b) => (b.pinned - a.pinned) || (b.hits - a.hits) || (a.index - b.index))
		const core = ranked.slice(0, maxCore).map((x) => x.preset)
		const omittedCount = enabled.length - core.length
		const tagCounts = new Map()
		let untagged = 0
		for (const p of enabled) {
			if (!Array.isArray(p.tags) || p.tags.length === 0) {
				untagged++
			} else {
				for (const tag of p.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
			}
		}
		const indexParts = [...tagCounts.entries()]
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
			.map(([tag, count]) => `#${tag}(${count})`)
		if (untagged > 0) indexParts.push(`未分类(${untagged})`)

		lines.push('', `## 可用预设（共 ${enabled.length} 个｜渐进式发现：常驻核心 ${core.length} 个，其余 ${omittedCount} 个请用 list_preset_agents 按需检索）`)
		for (const preset of core) {
			lines.push(formatPresetCatalogLine(preset))
		}
		lines.push(`- 更多预设标签索引：${indexParts.join(' · ')}（调用 \`list_preset_agents({ tag / query })\` 即可秒查）`)
	} else {
		lines.push('', '## 可用预设')
		for (const preset of enabled) {
			lines.push(formatPresetCatalogLine(preset))
		}
	}

	if (Array.isArray(teams) && teams.length > 0) {
		lines.push('', '## 可用预设团队（调用 `dispatch_preset_team` 一键拉起全队，成员管理用 `manage_preset_teams`）')
		for (const team of teams) {
			lines.push(formatTeamCatalogLine(team, enabled))
		}
	} else if (Array.isArray(workflows) && workflows.length > 0) {
		lines.push('', '## 可用多智能体编排剧本（调用 `preset_workflow` 查看计划或一键启动首波）')
		for (const wf of workflows) {
			const stageText = (wf.stages || []).map((s) => `${s.id}[${(s.presets || []).join('+')}]`).join(' → ')
			lines.push(`- ${wf.id}｜${wf.name}：${wf.description}（流程：${stageText}）`)
		}
	}
	return lines.join('\n')
}
