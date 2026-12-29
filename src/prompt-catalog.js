/**
 * 注入主会话提示词的预设目录文案：拆分静态规则段（rules）与目录段（catalog），
 * 支撑 DSH 0.4.0 会话级冻结，消除非 complete section 变动触发 `surfaceOp: 'append'` 重复追加。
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

/** 缓存单条预设清单行（预设对象在写盘时整对象替换，WeakMap 自动跟随 GC 回收）。 */
const presetCatalogLineCache = new WeakMap()

/** 格式化单条预设极简清单行（去冗余工具名与标签，压到 ~35-65 字）。 */
export function formatPresetCatalogLine(preset) {
	if (preset && typeof preset === 'object') {
		const cached = presetCatalogLineCache.get(preset)
		if (cached !== undefined) return cached
	}
	const caps = classifyToolCapabilities(preset.tools, preset.mcp)
	const capsText = caps.length > 0 ? ` [${caps.join('+')}]` : ''
	const requiredVars = extractTemplateVars(preset.systemPrompt || '').filter((v) => v.required && v.name !== 'model')
	const varsText = requiredVars.length > 0
		? ` {需传: ${requiredVars.map((v) => v.name).join(', ')}}`
		: ''
	const pinMark = preset.pinned === true ? '★ ' : ''
	const rawDesc = typeof preset.description === 'string' ? preset.description.trim() : ''
	const desc = rawDesc.length > 64 ? `${rawDesc.slice(0, 63)}…` : rawDesc
	const line = `- ${pinMark}${preset.id}｜${preset.name}：${desc}${capsText}${varsText}`
	if (preset && typeof preset === 'object') presetCatalogLineCache.set(preset, line)
	return line
}

/**
 * 静态规则段 `agent-presets:rules`：通用派发规则 + 可选主动派单规则。
 *
 * 明确告知模型会话内新增/修改的预设或团队可用 `lookup_preset` 实时查询，
 * 以便目录段在单会话生命周期内安全冻结而不失实时发现能力。
 *
 * @param orchestration - 是否启用主动派单。
 */
export function presetRulesText(orchestration = false) {
	const lines = [
		'# 预定义子智能体（Agent Presets）',
		'独立专项任务优先用 `dispatch_preset_agent(preset_id, task_scope)` / `dispatch_preset_team(team_id, goal)` 派发（用户明确点名下方预设或团队时必须直接派发，勿代劳）。',
		'查完整提示词或更多预设/团队用 `lookup_preset`（会话中新增/修改的预设也可用 `lookup_preset` 实时查询）；新建、修改、批量调整、删除、管团队或回滚用 `manage_presets`（即时热生效）。',
	]
	if (orchestration) {
		lines.push(
			'',
			'## 主动派单',
			'1. 分流：单步问答、读 1-2 个文件或几行小改动由主会话直接完成；跨模块调研、实现或独立审查主动派给下方预设或团队，不自己硬扛。',
			'2. 优先整队：有匹配的「预设团队」优先调用 `dispatch_preset_team` 一键拉起（分阶段团队按波次传 `handoff_summary` 接力）；否则按需派发对应预设。',
			'3. 原人返工：补充要求或返工优先用 `send_message` 找原执行子智能体继续，保持上下文连续。',
		)
	}
	return lines.join('\n')
}

/**
 * 精简目录段 `agent-presets:catalog`：仅含预设/团队/编排剧本摘要（完整 systemPrompt 绝不注入主会话）。
 *
 * @param enabled - 已启用的预设。
 * @param options - 可选项：`telemetryStats`, `teams`, `workflows`, `compactThreshold`, `teamCompactThreshold`。
 */
export function presetCatalogText(enabled, options = {}) {
	const {
		telemetryStats = null,
		teams = [],
		workflows = [],
		compactThreshold = 8,
		teamCompactThreshold = 3,
	} = options
	const hasPresets = Array.isArray(enabled) && enabled.length > 0
	const hasTeams = Array.isArray(teams) && teams.length > 0
	if (!hasPresets && !hasTeams) {
		return '当前会话启动时暂无启用预设。需要新建或管理预设/团队时调用 `manage_presets`，实时查询用 `lookup_preset`。'
	}

	const lines = []
	if (hasPresets) {
		if (enabled.length > compactThreshold) {
			const maxCore = Math.min(8, compactThreshold)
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
				.slice(0, 10)
				.map(([tag, count]) => `#${tag}(${count})`)
			if (untagged > 0 && indexParts.length < 10) indexParts.push(`未分类(${untagged})`)

			lines.push(`## 可用预设（共 ${enabled.length} 个｜常驻核心 ${core.length} 个，其余 ${omittedCount} 个用 lookup_preset 检索）`)
			for (const preset of core) {
				lines.push(formatPresetCatalogLine(preset))
			}
			lines.push(`- 分类索引：${indexParts.join(' · ')}`)
		} else {
			lines.push('## 可用预设')
			for (const preset of enabled) {
				lines.push(formatPresetCatalogLine(preset))
			}
		}
	}

	if (hasTeams) {
		const visibleTeams = teams.length > teamCompactThreshold ? teams.slice(0, teamCompactThreshold) : teams
		const omittedTeams = teams.length - visibleTeams.length
		const teamTitle = omittedTeams > 0
			? `## 可用预设团队（共 ${teams.length} 个｜常驻 ${visibleTeams.length} 个，其余 ${omittedTeams} 个用 lookup_preset({ type: "team" }) 查看）`
			: '## 可用预设团队'
		if (lines.length > 0) lines.push('')
		lines.push(teamTitle)
		for (const team of visibleTeams) {
			lines.push(formatTeamCatalogLine(team, enabled))
		}
	} else if (Array.isArray(workflows) && workflows.length > 0) {
		if (lines.length > 0) lines.push('')
		lines.push('## 可用多智能体编排剧本')
		for (const wf of workflows.slice(0, teamCompactThreshold)) {
			const stageText = (wf.stages || []).map((s) => `${s.id}[${(s.presets || []).join('+')}]`).join(' → ')
			lines.push(`- ${wf.id}｜${wf.name}：${wf.description}（流程：${stageText}）`)
		}
	}
	return lines.join('\n')
}

/**
 * 组合规则段与目录段（保持向后兼容的单一字符串输出）。
 *
 * @param enabled - 已启用的预设。
 * @param orchestration - 是否让主会话按 Orchestrator 方式工作。
 * @param options - 可选项：`teamMode`, `telemetryStats`, `teams`, `workflows`, `compactThreshold`, `teamCompactThreshold`。
 */
export function presetListText(enabled, orchestration = false, options = {}) {
	const hasPresets = Array.isArray(enabled) && enabled.length > 0
	const hasTeams = Array.isArray(options.teams) && options.teams.length > 0
	if (!hasPresets && !hasTeams) {
		return [
			'# 预定义子智能体（Agent Presets）',
			'暂无启用预设。需要新建或管理预设/团队时调用 `manage_presets`，查询用 `lookup_preset`。',
		].join('\n')
	}
	const rules = presetRulesText(orchestration)
	const catalog = presetCatalogText(enabled, options)
	return `${rules}\n\n${catalog}`
}
