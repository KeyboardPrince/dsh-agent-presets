/**
 * 预设团队相关工具定义：一键派发团队、管理团队。
 *
 * @module
 */

import { compileTeamDispatchPlan, computePresetSourceHash, diagnoseTeamHealth, TEAM_MODES, validateHandoffFiles, validateTeam } from '../teams.js'
import { dispatchSingleActivation } from '../utils.js'
import { asPresetReader } from './presets.js'
import { compileDispatchTask } from './dispatch.js'

const MEMBER_FIELD_ALIASES = {
	member_id: 'memberId',
	preset_id: 'presetId',
	system_prompt: 'systemPrompt',
	reasoning_effort: 'reasoningEffort',
	runtime_context: 'runtimeContext',
	persona_mode: 'personaMode',
	skills_mode: 'skillsMode',
	mcp_mode: 'mcpMode',
	time_context: 'timeContext',
	subagent_control: 'subagentControl',
	load_project_instructions: 'loadProjectInstructions',
	timeout_ms: 'timeoutMs',
	extra_plugins: 'extraPlugins',
	role_in_team: 'roleInTeam',
	write_scopes: 'writeScopes',
	source_preset_id: 'sourcePresetId',
	source_preset_hash: 'sourcePresetHash',
}

function snapshotPresetToMember(preset) {
	const out = {}
	if (typeof preset.name === 'string') out.name = preset.name
	if (typeof preset.description === 'string') out.description = preset.description
	if (typeof preset.systemPrompt === 'string') out.systemPrompt = preset.systemPrompt
	if (Array.isArray(preset.tools)) out.tools = preset.tools.slice()
	if (preset.model !== undefined) out.model = preset.model
	if (preset.reasoningEffort !== undefined) out.reasoningEffort = preset.reasoningEffort
	if (Array.isArray(preset.skills)) out.skills = preset.skills.slice()
	if (preset.skillsMode !== undefined) out.skillsMode = preset.skillsMode
	if (Array.isArray(preset.mcp)) out.mcp = preset.mcp.slice()
	if (preset.mcpMode !== undefined) out.mcpMode = preset.mcpMode
	if (preset.runtimeContext !== undefined) out.runtimeContext = preset.runtimeContext
	if (preset.personaMode !== undefined) out.personaMode = preset.personaMode
	if (preset.compaction !== undefined) out.compaction = preset.compaction
	if (preset.timeContext !== undefined) out.timeContext = preset.timeContext
	if (preset.subagentControl !== undefined) out.subagentControl = preset.subagentControl
	if (preset.loadProjectInstructions !== undefined) out.loadProjectInstructions = preset.loadProjectInstructions
	if (preset.timeoutMs !== undefined) out.timeoutMs = preset.timeoutMs
	if (preset.enabled !== undefined) out.enabled = preset.enabled
	if (Array.isArray(preset.extraPlugins)) out.extraPlugins = structuredClone(preset.extraPlugins)
	out.sourcePresetHash = computePresetSourceHash(preset)
	return out
}

/** 把 manage_preset_teams 的 snake_case / 简写入参归一化为内嵌 TeamMember 输入。 */
function normalizeTeamMemberInput(raw, presetById) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
	const out = { ...raw }
	for (const [snake, camel] of Object.entries(MEMBER_FIELD_ALIASES)) {
		if (out[camel] === undefined && out[snake] !== undefined) out[camel] = out[snake]
		delete out[snake]
	}
	const fromId = typeof out.from_preset_id === 'string'
		? out.from_preset_id.trim()
		: (typeof out.fromPresetId === 'string' ? out.fromPresetId.trim() : '')
	delete out.from_preset_id
	delete out.fromPresetId
	if (fromId !== '') {
		const preset = presetById.get(fromId)
		if (preset) {
			const snap = snapshotPresetToMember(preset)
			for (const [k, v] of Object.entries(snap)) if (out[k] === undefined) out[k] = v
			out.sourcePresetId = fromId
		}
		return out
	}
	const legacyId = typeof out.presetId === 'string' ? out.presetId.trim() : ''
	if (legacyId !== '' && (out.systemPrompt === undefined || out.systemPrompt === '')) {
		const preset = presetById.get(legacyId)
		if (preset) {
			const snap = snapshotPresetToMember(preset)
			for (const [k, v] of Object.entries(snap)) if (out[k] === undefined) out[k] = v
			out.sourcePresetId = legacyId
		}
		delete out.presetId
	}
	return out
}

/**
 * 构造 dispatch_preset_team 工具定义：一键拉起整个预设团队（并行全拉或按分阶段波次推进）。
 *
 * 自动为每位成员注入队内角色与队友名单边界，复用原生 `subagents.startActivation`，
 * 直接融入 DSH 原生子智能体树与「智能体团队（Agent Teams）」。
 */
export function buildDispatchTeamTool(ctx, teamsOrGetter, presetsOrGetter, telemetry, registrar, extraOptions = {}) {
	const readTeams = asPresetReader(teamsOrGetter)
	const readPresets = asPresetReader(presetsOrGetter)
	const sessionBindings = extraOptions?.sessionBindings ?? null
	const onChildLaunched = typeof extraOptions?.onChildLaunched === 'function' ? extraOptions.onChildLaunched : null
	return {
		name: 'dispatch_preset_team',
		description:
			'一键派发预设团队：parallel 同时拉起全队，staged 默认拉第 1 阶段（后续传 stage 与 handoff_summary 推进）。自动注入队友分工防冲突；dry_run: true 仅预览。',
		parameters: {
			team_id: {
				type: 'string',
				required: true,
				description: '团队 ID（见清单或 manage_preset_teams）。',
			},
			goal: {
				type: 'string',
				required: true,
				description: '团队总目标与背景（须自包含）。',
			},
			stage: {
				type: 'number',
				description: '分阶段派发的阶段号（默认首阶段）。',
			},
			handoff_summary: {
				type: 'string',
				description: '上一阶段汇总结论或改动清单。',
			},
			handoff_files: {
				type: 'array',
				items: { type: 'string' },
				description: '上游交接参考文件清单（引导成员直接读取文件，避免依赖长文本传话）。',
			},
			member_tasks: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '按 memberId/presetId 补充的专属子任务。',
			},
			files: {
				type: 'array',
				items: { type: 'string' },
				description: '重点文件/目录清单。',
			},
			acceptance_criteria: {
				type: 'array',
				items: { type: 'string' },
				description: '最终验收标准。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '模板变量表（替换 {{var}}）。',
			},
			dry_run: {
				type: 'boolean',
				description: 'true 仅返回编译计划不启动。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		presentCall(args) {
			if (!args || typeof args !== 'object') return undefined
			const teamId = typeof args.team_id === 'string' ? args.team_id.trim() : ''
			const tags = []
			if (Number.isInteger(args.stage) && args.stage >= 1) tags.push(`阶段 ${args.stage}`)
			if (args.dry_run === true) tags.push('预览')
			const firstLine = typeof args.goal === 'string'
				? args.goal.replace(/\r/g, '').split('\n').map((s) => s.trim()).find(Boolean) || ''
				: ''
			const snippet = firstLine.length > 52 ? `${firstLine.slice(0, 49)}...` : firstLine
			const tagStr = tags.length > 0 ? `（${tags.join(' · ')}）` : ''
			const title = teamId
				? `派发团队 ${teamId}${tagStr}${snippet ? '：' + snippet : ''}`
				: `派发团队${tagStr}${snippet ? '：' + snippet : ''}`
			const rawInput = {}
			if (teamId) rawInput.team_id = teamId
			if (args.stage !== undefined) rawInput.stage = args.stage
			if (args.dry_run === true) rawInput.dry_run = true
			if (Array.isArray(args.handoff_files) && args.handoff_files.length > 0) rawInput.handoff_files = args.handoff_files
			return {
				card: 'generic',
				kind: 'execute',
				title,
				...(Object.keys(rawInput).length > 0 ? { rawInput } : {}),
			}
		},
		async execute(args, exec) {
			const teamId = typeof args.team_id === 'string' ? args.team_id.trim() : ''
			const goal = typeof args.goal === 'string' ? args.goal.trim() : ''
			if (teamId === '') return { ok: false, code: 'invalid_team_id', message: 'team_id 不能为空。' }
			if (goal === '') return { ok: false, code: 'invalid_goal', message: 'goal 不能只包含空白，请写清团队总目标。' }
			let handoffFiles
			if (args.handoff_files !== undefined) {
				const checkedFiles = validateHandoffFiles(args.handoff_files)
				if (!checkedFiles.ok) {
					return { ok: false, code: 'invalid_handoff_files', message: checkedFiles.message }
				}
				handoffFiles = checkedFiles.value
			}
			const team = readTeams().find((t) => t.id === teamId)
			if (!team) {
				return { ok: false, code: 'team_not_found', message: `没有找到预设团队 ${JSON.stringify(teamId)}，可调用 manage_preset_teams(action="list") 查看全部团队。` }
			}
			if (team.enabled === false) {
				return { ok: false, code: 'team_disabled', message: `预设团队 ${JSON.stringify(teamId)} 已停用，请先启用后再派发。` }
			}
			const hasLegacyRef = (team.members || []).some((m) => typeof m.systemPrompt !== 'string' || m.systemPrompt.trim() === '')
			const planOptions = {
				goal,
				stage: args.stage,
				handoffSummary: args.handoff_summary,
				...(handoffFiles ? { handoffFiles } : {}),
				memberTasks: args.member_tasks,
				files: args.files,
				acceptanceCriteria: args.acceptance_criteria,
				vars: args.vars,
			}
			const plan = hasLegacyRef
				? compileTeamDispatchPlan(team, readPresets(), planOptions)
				: compileTeamDispatchPlan(team, planOptions)
			if (!plan.ok) return plan
			if (args.dry_run === true) {
				const warnings = Array.isArray(plan.warnings) ? plan.warnings : []
				return {
					...plan,
					warnings,
					dry_run: true,
					message: `预览完成：团队「${team.name}」本波次将并行派发 ${plan.targetDispatches.length} 名成员（共 ${plan.totalWaves} 波）${warnings.length > 0 ? `；检测到 ${warnings.length} 条并行写冲突告警` : ''}。`,
				}
			}

			const startedAt = Date.now()
			const launched = await Promise.all(plan.targetDispatches.map(async (item) => {
				const preset = item.inlinePreset
				const compiled = compileDispatchTask(preset, {
					task_scope: item.task_scope,
					context: item.context,
					task_label: item.task_label,
					files: item.files,
					acceptance_criteria: item.acceptance_criteria,
					vars: item.vars,
				}, { parentAgent: exec?.agent })
				if (!compiled.ok) {
					return {
						memberId: item.memberId,
						preset_id: item.preset_id,
						ok: false,
						code: compiled.code,
						message: compiled.message,
					}
				}
				const result = await dispatchSingleActivation(ctx, telemetry, preset, compiled, {
					exec,
					taskPreview: item.task_scope,
					registrar,
					sessionBindings,
					onChildLaunched,
					isTeamMember: true,
				})
				return {
					memberId: item.memberId,
					preset_id: item.preset_id,
					label: compiled.label,
					...result,
				}
			}))

			const okCount = launched.filter((x) => x.ok).length
			telemetry?.recordTeamDispatch?.({ teamId: team.id, status: okCount > 0 ? 'ok' : 'failed', durationMs: Date.now() - startedAt, memberCount: launched.length })
			const nextHint = plan.nextStages.length > 0
				? `；待本阶段完成后可继续传 stage=${plan.nextStages[0]} 与 handoff_summary 推进下一阶段。`
				: '；完成后会自动收到通知，可用 send_message 继续沟通。'
			return {
				ok: okCount > 0,
				team: plan.team,
				current_stage: plan.currentStage,
				total_waves: plan.totalWaves,
				next_stages: plan.nextStages,
				launched,
				message: `已并行启动团队「${team.name}」第 ${plan.currentStage} 阶段 ${okCount}/${launched.length} 名成员${nextHint}`,
			}
		},
	}
}
/**
 * 构造 manage_preset_teams 工具定义：管理「预设团队」（列、查、保存、删、拉人入队、移除成员）。
 */
export function buildManageTeamsTool(teamsOrGetter, writeTeams, presetsOrGetter) {
	const readTeams = asPresetReader(teamsOrGetter)
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'manage_preset_teams',
		description: '管理预设团队：list（列团队与健康态）/ get / save / delete / add_member / remove_member；团队成员为自包含内嵌成员。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'get', 'save', 'delete', 'add_member', 'remove_member'],
				description: '操作类型。',
			},
			id: {
				type: 'string',
				description: '团队 ID（list 外必填）。',
			},
			name: { type: 'string', description: '团队名称（save 必填）。' },
			description: { type: 'string', description: '适用场景（save 必填）。' },
			mode: {
				type: 'string',
				enum: TEAM_MODES,
				description: 'parallel（默认并行）或 staged（分阶段）。',
			},
			notes: { type: 'string', description: '团队协作说明。' },
			enabled: { type: 'boolean', description: '默认 true。' },
			members: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						member_id: { type: 'string' },
						memberId: { type: 'string' },
						preset_id: { type: 'string' },
						presetId: { type: 'string' },
						name: { type: 'string' },
						system_prompt: { type: 'string' },
						systemPrompt: { type: 'string' },
						description: { type: 'string' },
						tools: { type: 'array', items: { type: 'string' } },
						model: { type: 'string' },
						reasoning_effort: { type: 'string' },
						reasoningEffort: { type: 'string' },
						skills: { type: 'array', items: { type: 'string' } },
						skills_mode: { type: 'string' },
						skillsMode: { type: 'string' },
						mcp: { type: 'array', items: { type: 'string' } },
						runtime_context: { type: 'string' },
						runtimeContext: { type: 'string' },
						persona_mode: { type: 'string' },
						personaMode: { type: 'string' },
						enabled: { type: 'boolean' },
						extra_plugins: { type: 'array', items: { type: 'object' } },
						extraPlugins: { type: 'array', items: { type: 'object' } },
						source_preset_id: { type: 'string' },
						sourcePresetId: { type: 'string' },
						source_preset_hash: { type: 'string' },
						sourcePresetHash: { type: 'string' },
						write_scopes: { type: 'array', items: { type: 'string' } },
						writeScopes: { type: 'array', items: { type: 'string' } },
						from_preset_id: { type: 'string' },
						stage: { type: 'number' },
						alias: { type: 'string' },
						role_in_team: { type: 'string' },
						roleInTeam: { type: 'string' },
						degraded: { type: 'boolean' },
					},
					additionalProperties: true,
				},
				description: '成员列表（save 必填，支持内嵌成员字段；也可用 preset_id/from_preset_id 从已有预设快照复制）。',
			},
			preset_id: { type: 'string', description: 'add_member/remove_member 目标预设 ID。' },
			alias: { type: 'string', description: 'add_member 队内称呼。' },
			role_in_team: { type: 'string', description: 'add_member 队内分工。' },
			stage: { type: 'number', description: 'add_member 阶段号（默认 1）。' },
			member_id: { type: 'string', description: 'remove_member 槽位 ID（或传 preset_id）。' },
			name: { type: 'string', description: 'add_member 内嵌成员名称。' },
			system_prompt: { type: 'string', description: 'add_member 内嵌成员系统提示词。' },
			systemPrompt: { type: 'string', description: 'add_member 内嵌成员系统提示词。' },
			tools: { type: 'array', items: { type: 'string' }, description: 'add_member 内嵌成员工具白名单。' },
			model: { type: 'string', description: 'add_member 内嵌成员模型。' },
			reasoning_effort: { type: 'string', description: 'add_member 内嵌成员思考强度。' },
			enabled: { type: 'boolean', description: 'add_member 内嵌成员启停。' },
			extra_plugins: { type: 'array', items: { type: 'object' }, description: 'add_member 内嵌成员额外插件行。' },
			from_preset_id: { type: 'string', description: 'add_member 从已有预设快照复制为内嵌成员。' },
			overwrite: { type: 'boolean', description: 'save 同 ID 覆盖，默认 false。' },
			scope: { type: 'string', enum: ['user', 'workspace'], description: '存储作用域。' },
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			try {
				const allPresets = readPresets()
				const presetMap = new Map(allPresets.map((p) => [p.id, p]))
				if (args.action === 'list') {
					const list = readTeams().map((team) => ({
						...team,
						health: diagnoseTeamHealth(team, presetMap),
					}))
					return { ok: true, count: list.length, teams: list }
				}
				const id = typeof args.id === 'string' ? args.id.trim() : ''
				if (id === '') return { ok: false, code: 'invalid_id', message: `${args.action} 需要非空团队 id。` }

				if (args.action === 'get') {
					const team = readTeams().find((t) => t.id === id)
					if (!team) return { ok: false, code: 'team_not_found', message: `找不到预设团队：${id}` }
					return { ok: true, team, health: diagnoseTeamHealth(team, allPresets) }
				}
				if (args.action === 'delete') {
					let removed
					await writeTeams((current) => {
						removed = current.find((t) => t.id === id)
						if (!removed) throw new Error(`找不到预设团队：${id}`)
						return current.filter((t) => t.id !== id)
					})
					return { ok: true, action: 'deleted', id, message: `已删除预设团队「${removed.name}」（${id}）。` }
				}
				if (args.action === 'save') {
					let existed = false
					let savedTeam
					const writeOptions = args.scope ? { scopeOverrides: { [id]: args.scope } } : undefined
					await writeTeams((current) => {
						const idx = current.findIndex((t) => t.id === id)
						if (idx >= 0 && args.overwrite !== true) {
							throw new Error(`预设团队 ${id} 已存在；如需修改请传 overwrite: true。`)
						}
						existed = idx >= 0
						const base = existed ? current[idx] : {}
						const candidate = {
							id,
							name: args.name !== undefined ? args.name : base.name,
							description: args.description !== undefined ? args.description : base.description,
							enabled: args.enabled !== undefined ? args.enabled : (base.enabled !== false),
							mode: args.mode !== undefined ? args.mode : (base.mode || 'parallel'),
							members: args.members !== undefined ? args.members.map((mm) => normalizeTeamMemberInput(mm, presetMap)) : base.members,
						}
						const nextNotes = args.notes !== undefined ? args.notes : base.notes
						if (typeof nextNotes === 'string' && nextNotes.trim() !== '') candidate.notes = nextNotes.trim()
						const checked = validateTeam(candidate)
						if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
						savedTeam = checked.value
						const next = existed ? current.slice() : [...current, savedTeam]
						if (existed) next[idx] = savedTeam
						return next
					}, writeOptions)
					const health = diagnoseTeamHealth(savedTeam, allPresets)
					return {
						ok: true,
						action: existed ? 'updated' : 'created',
						team: savedTeam,
						health,
						message: `已${existed ? '更新' : '创建'}预设团队「${savedTeam.name}」（${savedTeam.id}，${savedTeam.members.length} 名成员）。`,
					}
				}
				if (args.action === 'add_member') {
					const presetId = typeof args.preset_id === 'string' ? args.preset_id.trim() : ''
					const hasInlineInput = typeof args.name === 'string' || typeof args.system_prompt === 'string' || typeof args.systemPrompt === 'string' || typeof args.from_preset_id === 'string'
					if (!presetId && !hasInlineInput) return { ok: false, code: 'invalid_preset_id', message: 'add_member 需要提供 preset_id 或完整内嵌成员字段。' }
					let savedTeam
					await writeTeams((current) => {
						const idx = current.findIndex((t) => t.id === id)
						if (idx < 0) throw new Error(`找不到预设团队：${id}`)
						const team = current[idx]
						const member = normalizeTeamMemberInput(args, presetMap)
						const checked = validateTeam({ ...team, members: [...team.members, member] })
						if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
						savedTeam = checked.value
						const next = current.slice()
						next[idx] = savedTeam
						return next
					})
					const added = savedTeam.members[savedTeam.members.length - 1]
					return {
						ok: true,
						action: 'member_added',
						team: savedTeam,
						health: diagnoseTeamHealth(savedTeam, allPresets),
						message: `已将成员「${added?.name || added?.alias || presetId}」加入团队「${savedTeam.name}」。`,
					}
				}
				if (args.action === 'remove_member') {
					const targetMemberId = typeof args.member_id === 'string' ? args.member_id.trim() : ''
					const targetPresetId = typeof args.preset_id === 'string' ? args.preset_id.trim() : ''
					if (!targetMemberId && !targetPresetId) {
						return { ok: false, code: 'invalid_args', message: 'remove_member 需要提供 member_id 或 preset_id。' }
					}
					let savedTeam
					await writeTeams((current) => {
						const idx = current.findIndex((t) => t.id === id)
						if (idx < 0) throw new Error(`找不到预设团队：${id}`)
						const team = current[idx]
						const filtered = targetMemberId
							? team.members.filter((m) => m.memberId !== targetMemberId)
							: team.members.filter((m) => m.presetId !== targetPresetId && m.sourcePresetId !== targetPresetId)
						if (filtered.length === team.members.length) {
							throw new Error(`团队 ${id} 中未找到匹配成员。`)
						}
						const checked = validateTeam({ ...team, members: filtered })
						if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
						savedTeam = checked.value
						const next = current.slice()
						next[idx] = savedTeam
						return next
					})
					return {
						ok: true,
						action: 'member_removed',
						team: savedTeam,
						message: `已从团队「${savedTeam.name}」移除成员。`,
					}
				}
				return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			} catch (error) {
				return { ok: false, code: 'team_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
