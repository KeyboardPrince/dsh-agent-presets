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

/** 格式化单条预设极简清单行（去冗余工具名与标签，压到 ~35-65 字）。 */
export function formatPresetCatalogLine(preset) {
	if (preset && typeof preset === 'object') {
		const cached = presetCatalogLineCache.get(preset)
		if (cached !== undefined) return cached
	}
	const caps = classifyToolCapabilities(preset.tools, preset.mcp)
	const capsText = caps.length > 0 ? ` [${caps.join('+')}]` : ''
	const requiredVars = extractTemplateVars(preset.systemPrompt || '').filter((v) => v.required)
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
 * 极简预设与团队目录 + 可选编排约束（完整 systemPrompt 绝不注入主会话）。
 *
 * - 启用预设超过 compactThreshold（默认 8）时自动两级折叠：仅常驻置顶 + 高频核心预设与标签索引；
 * - 启用团队超过 teamCompactThreshold（默认 3）时自动折叠：仅常驻核心团队，其余走 `lookup_preset` 按需检索；
 * - 100 个预设 + 30 个团队时，系统提示词字数依然永久封顶在 ~550 字以内。
 *
 * @param enabled - 已启用的预设。
 * @param orchestration - 是否让主会话按 Orchestrator 方式工作。
 * @param options - 可选项：`teamMode`, `telemetryStats`, `teams`, `workflows`, `compactThreshold`, `teamCompactThreshold`。
 */
export function presetListText(enabled, orchestration = false, options = {}) {
	const {
		teamMode = false,
		telemetryStats = null,
		teams = [],
		workflows = [],
		compactThreshold = 8,
		teamCompactThreshold = 3,
	} = options
	const hasPresets = Array.isArray(enabled) && enabled.length > 0
	const hasTeams = Array.isArray(teams) && teams.length > 0
	if (!hasPresets && !hasTeams) {
		return [
			'# 预定义子智能体（Agent Presets）',
			'暂无启用预设。需要新建或管理预设/团队时调用 `manage_presets`，查询用 `lookup_preset`。',
		].join('\n')
	}
	const lines = [
		'# 预定义子智能体（Agent Presets）',
		'独立专项任务优先用 `dispatch_preset_agent(preset_id, task_scope)` / `dispatch_preset_team(team_id, goal)` 派发（用户明确点名下方预设或团队时必须直接派发，勿代劳）。',
		'查完整提示词或更多预设/团队用 `lookup_preset`；新建、修改、批量调整、删除、管团队或回滚用 `manage_presets`（即时热生效）。',
	]
	if (orchestration) {
		const heading = teamMode ? '## 编排模式（已启用｜协同智能体团队）' : '## 编排模式（已启用）'
		// 高信号 5 条编排短规则：清晰分流、优先整队拉起、并行与写边界隔离、原人返工、自动协同原生智能体团队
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

	if (hasPresets) {
		if (enabled.length > compactThreshold) {
			// 两级渐进式发现：置顶优先 + 历史派发量高的优先，常驻核心预设，其余走标签目录按需召回。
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

			lines.push('', `## 可用预设（共 ${enabled.length} 个｜常驻核心 ${core.length} 个，其余 ${omittedCount} 个用 lookup_preset 检索）`)
			for (const preset of core) {
				lines.push(formatPresetCatalogLine(preset))
			}
			lines.push(`- 分类索引：${indexParts.join(' · ')}`)
		} else {
			lines.push('', '## 可用预设')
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
		lines.push('', teamTitle)
		for (const team of visibleTeams) {
			lines.push(formatTeamCatalogLine(team, enabled))
		}
	} else if (Array.isArray(workflows) && workflows.length > 0) {
		lines.push('', '## 可用多智能体编排剧本')
		for (const wf of workflows.slice(0, teamCompactThreshold)) {
			const stageText = (wf.stages || []).map((s) => `${s.id}[${(s.presets || []).join('+')}]`).join(' → ')
			lines.push(`- ${wf.id}｜${wf.name}：${wf.description}（流程：${stageText}）`)
		}
	}
	return lines.join('\n')
}
