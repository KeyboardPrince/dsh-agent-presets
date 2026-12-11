/**
 * 预设智能体团队（Preset Teams）引擎。
 *
 * 把「已有的预设子智能体」按角色组队：
 * - 成员直接引用已有预设 ID（热联动：修改子智能体预设后所有团队自动生效）；
 * - 支持同一预设多次入队（通过 memberId + alias 区分，如 2 名并行调研员）；
 * - 支持「同时并行（parallel，最搭 DSH 原生智能体团队）」与「分阶段推进（staged，1/2/3 波次）」；
 * - 派发全队时自动注入极简队友边界上下文，防止多智能体重复劳动或互相覆盖文件；
 * - 提供删除前引用检查、改名自动级联、成员健康诊断与旧版 `_workflows.json` 无损迁移。
 *
 * @module dsh-agent-presets/teams
 */

import { renderTemplate } from './template.js'

const ID_PATTERN = /^[a-z][a-z0-9-]*$/
const SAFE_MEMBER_ID = /^[A-Za-z0-9._-]+$/

/** 允许的团队协作模式：parallel 同时并行，staged 分阶段推进。 */
export const TEAM_MODES = ['parallel', 'staged']
const TEAM_MODE_SET = new Set(TEAM_MODES)

/**
 * 校验并规范化单个预设团队对象。
 *
 * @param raw - 原始团队对象（来自面板、AI 工具或磁盘 `.md`）。
 * @param seen - 可选 ID 查重集合。
 * @returns `{ value }` 或 `{ issues }`。
 */
export function validateTeam(raw, seen) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { issues: [{ message: '预设团队必须是对象' }] }
	}
	const issues = []
	const id = typeof raw.id === 'string' ? raw.id.trim() : ''
	const name = typeof raw.name === 'string' ? raw.name.trim() : ''
	const description = typeof raw.description === 'string' ? raw.description.trim() : ''
	if (!ID_PATTERN.test(id)) {
		issues.push({ message: `团队 id ${JSON.stringify(raw.id)} 必须匹配 ${ID_PATTERN}` })
	} else if (seen instanceof Set) {
		if (seen.has(id)) issues.push({ message: `团队 id ${JSON.stringify(id)} 重复` })
		seen.add(id)
	}
	if (name === '') issues.push({ message: '团队 name 必须是非空字符串' })
	if (description === '') issues.push({ message: '团队 description 必须是非空字符串' })

	let mode = 'parallel'
	if (raw.mode !== undefined && raw.mode !== null && raw.mode !== '') {
		if (typeof raw.mode !== 'string' || !TEAM_MODE_SET.has(raw.mode)) {
			issues.push({ message: `团队 mode 必须是 ${TEAM_MODES.join(' / ')} 之一` })
		} else {
			mode = raw.mode
		}
	}

	let enabled = true
	if (raw.enabled !== undefined && raw.enabled !== null) {
		if (typeof raw.enabled !== 'boolean') issues.push({ message: '团队 enabled 必须是布尔值' })
		else enabled = raw.enabled
	}

	let notes
	if (raw.notes !== undefined && raw.notes !== null && raw.notes !== '') {
		if (typeof raw.notes !== 'string') issues.push({ message: '团队 notes 必须是字符串' })
		else if (raw.notes.trim() !== '') notes = raw.notes.trim()
	}

	if (!Array.isArray(raw.members) || raw.members.length === 0) {
		issues.push({ message: '团队至少需要包含 1 名预设子智能体成员（members）' })
		return { issues }
	}

	const members = []
	const usedMemberIds = new Set()
	for (let i = 0; i < raw.members.length; i++) {
		const m = raw.members[i]
		const at = `成员 ${i + 1}`
		if (!m || typeof m !== 'object' || Array.isArray(m)) {
			issues.push({ message: `${at}必须是对象` })
			continue
		}
		const rawPresetId = typeof m.presetId === 'string'
			? m.presetId
			: (typeof m.preset_id === 'string' ? m.preset_id : '')
		const presetId = rawPresetId.trim()
		if (!ID_PATTERN.test(presetId)) {
			issues.push({ message: `${at}的 presetId ${JSON.stringify(rawPresetId)} 格式非法` })
			continue
		}

		let memberId = typeof m.memberId === 'string'
			? m.memberId.trim()
			: (typeof m.member_id === 'string' ? m.member_id.trim() : '')
		if (memberId !== '' && !SAFE_MEMBER_ID.test(memberId)) {
			issues.push({ message: `${at}的 memberId ${JSON.stringify(memberId)} 格式非法` })
			continue
		}
		if (memberId === '' || usedMemberIds.has(memberId)) {
			let seq = i + 1
			memberId = `m${seq}`
			while (usedMemberIds.has(memberId)) {
				seq++
				memberId = `m${seq}`
			}
		}
		usedMemberIds.add(memberId)

		const rawAlias = typeof m.alias === 'string' ? m.alias.trim() : ''
		const rawRole = typeof m.roleInTeam === 'string'
			? m.roleInTeam.trim()
			: (typeof m.role_in_team === 'string' ? m.role_in_team.trim() : '')

		let stage = 1
		if (m.stage !== undefined && m.stage !== null && m.stage !== '') {
			const num = Number(m.stage)
			if (!Number.isInteger(num) || num < 1 || num > 20) {
				issues.push({ message: `${at}的 stage 必须是 1~20 的整数` })
				continue
			}
			stage = num
		}

		const cleanMember = { memberId, presetId, stage: mode === 'staged' ? stage : 1 }
		if (rawAlias !== '') cleanMember.alias = rawAlias
		if (rawRole !== '') cleanMember.roleInTeam = rawRole
		members.push(cleanMember)
	}

	if (issues.length > 0) return { issues }
	const value = { id, name, description, enabled, mode, members }
	if (notes !== undefined) value.notes = notes
	return { value }
}

/**
 * 诊断团队成员健康状态：核对每个成员引用的子智能体预设是否存在且启用。
 *
 * @param team - 团队对象。
 * @param allPresets - 当前全部子智能体预设数组。
 */
export function diagnoseTeamHealth(team, allPresets = []) {
	const presetMap = new Map((allPresets || []).map((p) => [p.id, p]))
	const missingSet = new Set()
	const disabledSet = new Set()
	const stageSet = new Set()
	const enriched = []

	for (const m of team?.members || []) {
		const preset = presetMap.get(m.presetId)
		const stage = team.mode === 'staged' ? (m.stage || 1) : 1
		stageSet.add(stage)
		let state = 'ok'
		if (!preset) {
			state = 'missing'
			missingSet.add(m.presetId)
		} else if (preset.enabled === false) {
			state = 'disabled'
			disabledSet.add(m.presetId)
		}
		enriched.push({
			...m,
			stage,
			state,
			displayName: m.alias || preset?.name || m.presetId,
			presetName: preset?.name || null,
			presetModel: preset?.model || null,
			presetTools: Array.isArray(preset?.tools) ? preset.tools : [],
			presetSkills: Array.isArray(preset?.skills) ? preset.skills : [],
		})
	}

	const missingPresets = [...missingSet]
	const disabledPresets = [...disabledSet]
	const healthy = missingPresets.length === 0 && disabledPresets.length === 0
	return {
		healthy,
		status: healthy ? 'healthy' : 'degraded',
		missingPresets,
		disabledPresets,
		memberCount: enriched.length,
		stageCount: team?.mode === 'staged' ? stageSet.size : 1,
		members: enriched,
	}
}

/** 找出引用了指定预设 ID 的全部团队（用于删除前影响提醒）。 */
export function findTeamsReferencingPreset(teams, presetId) {
	if (!Array.isArray(teams) || typeof presetId !== 'string' || presetId === '') return []
	const refs = []
	for (const team of teams) {
		const count = (team?.members || []).filter((m) => m.presetId === presetId).length
		if (count > 0) refs.push({ id: team.id, name: team.name, count })
	}
	return refs
}

/** 构造 `presetId -> [{ id, name, count }]` 的全量引用映射（供面板零延迟弹窗提示）。 */
export function buildPresetTeamRefsMap(teams) {
	const map = {}
	for (const team of teams || []) {
		const counts = new Map()
		for (const m of team?.members || []) {
			counts.set(m.presetId, (counts.get(m.presetId) ?? 0) + 1)
		}
		for (const [presetId, count] of counts.entries()) {
			if (!map[presetId]) map[presetId] = []
			map[presetId].push({ id: team.id, name: team.name, count })
		}
	}
	return map
}

/** 当子智能体预设重命名（oldId -> newId）时，自动级联更新所有团队的成员引用。 */
export function cascadePresetRenameInTeams(teams, oldId, newId) {
	if (!Array.isArray(teams) || !oldId || !newId || oldId === newId) {
		return { teams: Array.isArray(teams) ? teams : [], updatedTeamIds: [] }
	}
	const updatedTeamIds = []
	const nextTeams = teams.map((team) => {
		let touched = false
		const nextMembers = (team.members || []).map((m) => {
			if (m.presetId !== oldId) return m
			touched = true
			return { ...m, presetId: newId }
		})
		if (!touched) return team
		updatedTeamIds.push(team.id)
		return { ...team, members: nextMembers }
	})
	return { teams: nextTeams, updatedTeamIds }
}

/**
 * 将团队编译为按波次（阶段）分组的派发计划，并为每位成员注入队友边界感知上下文。
 *
 * @param team - 校验过的团队对象。
 * @param allPresets - 当前全部子智能体预设。
 * @param options - `{ goal, stage?, handoffSummary?, memberTasks?, files?, acceptanceCriteria?, vars? }`
 */
export function compileTeamDispatchPlan(team, allPresets, options = {}) {
	const goal = typeof options.goal === 'string' ? options.goal.trim() : ''
	const vars = options.vars && typeof options.vars === 'object' ? options.vars : {}
	const handoffSummary = typeof options.handoffSummary === 'string' ? options.handoffSummary.trim() : ''
	const memberTasks = options.memberTasks && typeof options.memberTasks === 'object' ? options.memberTasks : {}
	const files = Array.isArray(options.files) ? options.files : undefined
	const acceptanceCriteria = Array.isArray(options.acceptanceCriteria) ? options.acceptanceCriteria : undefined

	const health = diagnoseTeamHealth(team, allPresets)
	const presetMap = new Map((allPresets || []).map((p) => [p.id, p]))

	// 按阶段归组波次
	const stageNumbers = team.mode === 'staged'
		? [...new Set(health.members.map((m) => m.stage))].sort((a, b) => a - b)
		: [1]

	const requestedStage = options.stage !== undefined && options.stage !== null
		? Number(options.stage)
		: stageNumbers[0]

	if (team.mode === 'staged' && !stageNumbers.includes(requestedStage)) {
		return {
			ok: false,
			code: 'invalid_stage',
			message: `团队「${team.name}」不包含第 ${requestedStage} 阶段；可用阶段：${stageNumbers.join(', ')}。`,
		}
	}

	// 检查本波次（或全队）成员是否都存在且启用
	const targetMembers = team.mode === 'staged'
		? health.members.filter((m) => m.stage === requestedStage)
		: health.members

	const missing = [...new Set(targetMembers.filter((m) => m.state === 'missing').map((m) => m.presetId))]
	const disabled = [...new Set(targetMembers.filter((m) => m.state === 'disabled').map((m) => m.presetId))]
	if (missing.length > 0 || disabled.length > 0) {
		const parts = []
		if (missing.length > 0) parts.push(`找不到预设：${missing.join(', ')}`)
		if (disabled.length > 0) parts.push(`预设已停用：${disabled.join(', ')}`)
		return {
			ok: false,
			code: 'team_members_unavailable',
			message: `团队「${team.name}」当前无法派发：${parts.join('；')}。请先在「智能体预设」中启用或替换缺失成员。`,
		}
	}

	// 只渲染团队自身的静态字段（notes / 成员分工）；调用方当次传入的 goal / customTask 原样透传，
	// 避免二次渲染与误伤用户文本里的同名占位符。vars 仅用于成员预设自身的 systemPrompt / outputContract。
	const renderedNotes = team.notes ? renderTemplate(team.notes, vars).text : ''
	const totalWaves = stageNumbers.length

	// 为同一团队里重名角色补充后缀计数，防止 label 冲突
	const nameCounts = new Map()
	for (const m of health.members) {
		nameCounts.set(m.displayName, (nameCounts.get(m.displayName) ?? 0) + 1)
	}
	const nameSeen = new Map()
	const labelByMemberId = new Map()
	for (const m of health.members) {
		const count = nameCounts.get(m.displayName) || 1
		if (count > 1) {
			const idx = (nameSeen.get(m.displayName) ?? 0) + 1
			nameSeen.set(m.displayName, idx)
			labelByMemberId.set(m.memberId, `${m.displayName} #${idx}`)
		} else {
			labelByMemberId.set(m.memberId, m.displayName)
		}
	}

	const buildMemberDispatch = (m, waveIndex) => {
		const preset = presetMap.get(m.presetId)
		const myLabel = labelByMemberId.get(m.memberId) || m.displayName
		const teammates = health.members
			.filter((other) => other.memberId !== m.memberId)
			.map((other) => {
				const otherLabel = labelByMemberId.get(other.memberId) || other.displayName
				const stageHint = team.mode === 'staged' ? `，阶段 ${other.stage}` : ''
				const roleHint = other.roleInTeam ? `：${other.roleInTeam}` : ''
				return `[${otherLabel}${stageHint}]${roleHint}`
			})

		const modeDesc = team.mode === 'staged'
			? `分阶段推进 · 第 ${waveIndex + 1}/${totalWaves} 波（阶段 ${m.stage}）`
			: '同时并行协作'

		const rosterLines = [
			'【团队协作上下文】',
			`你是预设团队「${team.name}」的成员 [${myLabel}]（${modeDesc}）。`,
		]
		if (m.roleInTeam) {
			rosterLines.push(`- 你的队内分工：${renderTemplate(m.roleInTeam, vars).text}`)
		}
		if (teammates.length > 0) {
			rosterLines.push(`- 同队其他成员：${teammates.join('；')}`)
		}
		rosterLines.push('请严守自身分工边界，避免与队友重复劳动或越界覆盖他人负责的文件。')
		if (renderedNotes) {
			rosterLines.push(`- 团队协作说明：${renderedNotes}`)
		}
		if (handoffSummary) {
			rosterLines.push('', '# 前序阶段交付摘要', handoffSummary)
		}

		const customTask = typeof memberTasks[m.memberId] === 'string' && memberTasks[m.memberId].trim() !== ''
			? memberTasks[m.memberId].trim()
			: (typeof memberTasks[m.presetId] === 'string' && memberTasks[m.presetId].trim() !== ''
				? memberTasks[m.presetId].trim()
				: '')

		const scopeParts = []
		if (goal) scopeParts.push(`团队总目标：${goal}`)
		if (customTask) scopeParts.push(`本成员具体任务：${customTask}`)
		else if (m.roleInTeam) scopeParts.push(`本成员聚焦职责：${renderTemplate(m.roleInTeam, vars).text}`)
		if (scopeParts.length === 0) {
			scopeParts.push(`按照团队「${team.name}」分工完成你的职责。`)
		}

		return {
			memberId: m.memberId,
			preset_id: m.presetId,
			presetName: preset?.name || m.presetId,
			stage: m.stage,
			task_label: `${myLabel} · ${team.name}`,
			task_scope: scopeParts.join('\n'),
			context: rosterLines.join('\n'),
			...(files ? { files } : {}),
			...(acceptanceCriteria ? { acceptance_criteria: acceptanceCriteria } : {}),
			...(Object.keys(vars).length > 0 ? { vars } : {}),
		}
	}

	const waves = stageNumbers.map((stageNum, waveIndex) => {
		const waveMembers = team.mode === 'staged'
			? health.members.filter((m) => m.stage === stageNum)
			: health.members
		return {
			wave: waveIndex + 1,
			stage: stageNum,
			dispatches: waveMembers.map((m) => buildMemberDispatch(m, waveIndex)),
		}
	})

	const activeWaveIndex = stageNumbers.indexOf(requestedStage)
	const activeWave = waves[activeWaveIndex >= 0 ? activeWaveIndex : 0]
	const nextStages = stageNumbers.slice((activeWaveIndex >= 0 ? activeWaveIndex : 0) + 1)

	return {
		ok: true,
		team: { id: team.id, name: team.name, description: team.description, mode: team.mode },
		totalWaves,
		currentStage: activeWave.stage,
		nextStages,
		waves,
		targetDispatches: activeWave.dispatches,
	}
}

/**
 * 将旧版 `_workflows.json` 的 DAG 编排剧本无损转换为新版 `PresetTeam`（分阶段模式）。
 *
 * @param workflow - 旧版工作流对象 `{ id, name, description, enabled, stages }`。
 */
export function convertWorkflowToTeam(workflow) {
	if (!workflow || typeof workflow !== 'object' || !Array.isArray(workflow.stages) || workflow.stages.length === 0) {
		return null
	}
	const remaining = new Map(workflow.stages.map((s) => [s.id, s]))
	const completed = new Set()
	const stageDepth = new Map()
	let waveNum = 1
	while (remaining.size > 0) {
		const ready = []
		for (const s of remaining.values()) {
			const deps = Array.isArray(s.dependsOn) ? s.dependsOn : []
			if (deps.every((d) => completed.has(d))) ready.push(s)
		}
		if (ready.length === 0) break
		for (const s of ready) {
			stageDepth.set(s.id, waveNum)
			remaining.delete(s.id)
			completed.add(s.id)
		}
		waveNum++
	}
	// 兜底任何未排入波次的阶段
	for (const s of remaining.values()) stageDepth.set(s.id, waveNum)

	const members = []
	let seq = 1
	for (const stage of workflow.stages) {
		const depth = stageDepth.get(stage.id) || 1
		const presets = Array.isArray(stage.presets) ? stage.presets : []
		for (const presetId of presets) {
			members.push({
				memberId: `m${seq++}`,
				presetId,
				roleInTeam: typeof stage.goal === 'string' ? stage.goal : '',
				stage: depth,
			})
		}
	}
	const distinctStages = new Set(members.map((m) => m.stage))
	const validated = validateTeam({
		id: workflow.id,
		name: workflow.name,
		description: workflow.description,
		enabled: workflow.enabled !== false,
		mode: distinctStages.size > 1 ? 'staged' : 'parallel',
		members,
	})
	return validated.issues ? null : validated.value
}

/** 格式化主会话提示词中的单行预设团队摘要（极省 Token）。 */
export function formatTeamCatalogLine(team, allPresets = []) {
	const health = diagnoseTeamHealth(team, allPresets)
	if (team.mode === 'staged') {
		const byStage = new Map()
		for (const m of health.members) {
			if (!byStage.has(m.stage)) byStage.set(m.stage, [])
			byStage.get(m.stage).push(m.alias ? `${m.alias}(${m.presetId})` : m.presetId)
		}
		const flow = [...byStage.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([stage, names]) => `阶段${stage}: ${names.join('+')}`)
			.join(' → ')
		return `- ${team.id}｜${team.name}（${health.memberCount}人·${health.stageCount}阶段）：${team.description} [${flow}]`
	}
	const names = health.members.map((m) => (m.alias ? `${m.alias}(${m.presetId})` : m.presetId)).join(', ')
	return `- ${team.id}｜${team.name}（${health.memberCount}人·并行）：${team.description} [成员: ${names}]`
}
