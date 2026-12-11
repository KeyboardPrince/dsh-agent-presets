/**
 * 预设团队相关工具定义：一键派发团队、管理团队。
 *
 * @module
 */

import { compileTeamDispatchPlan, diagnoseTeamHealth, TEAM_MODES, validateTeam } from '../teams.js'
import { dispatchSingleActivation } from '../utils.js'
import { asPresetReader } from './presets.js'
import { compileDispatchTask } from './dispatch.js'

/**
 * 构造 dispatch_preset_team 工具定义：一键拉起整个预设团队（并行全拉或按分阶段波次推进）。
 *
 * 自动为每位成员注入队内角色与队友名单边界，复用原生 `subagents.startActivation`，
 * 直接融入 DSH 原生子智能体树与「智能体团队（Agent Teams）」。
 */
export function buildDispatchTeamTool(ctx, teamsOrGetter, presetsOrGetter, telemetry) {
	const readTeams = asPresetReader(teamsOrGetter)
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'dispatch_preset_team',
		description:
			'一键派发一个「预设团队」中的子智能体成员。并行模式一次拉起全队；分阶段模式默认拉起第 1 阶段，后续可传 stage 与 handoff_summary 推进下一波。' +
			'每位成员自动获得队友分工上下文以防重复劳动或互相改文件；支持 dry_run: true 预览计划不启动。',
		parameters: {
			team_id: {
				type: 'string',
				required: true,
				description: '预设团队 ID（见系统提示词「可用预设团队」清单或用 manage_preset_teams 查询）。',
			},
			goal: {
				type: 'string',
				required: true,
				description: '本次交给团队的总目标与背景范围（子智能体看不到主会话历史，请写自包含）。',
			},
			stage: {
				type: 'number',
				description: '可选：分阶段团队要派发的阶段号（如 1 / 2 / 3）；省略默认启动首个阶段。',
			},
			handoff_summary: {
				type: 'string',
				description: '可选：分阶段团队推进到下一阶段时，传入上一阶段的汇总结论或改动文件清单。',
			},
			member_tasks: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '可选：按 memberId 或 presetId 为个别成员补充专属子任务。',
			},
			files: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：团队重点关注的文件或目录清单。',
			},
			acceptance_criteria: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：团队最终验收标准清单。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '可选：模板变量表（替换提示词或分工里的 {{var}} 占位符）。',
			},
			dry_run: {
				type: 'boolean',
				description: '传 true 仅返回编译好的波次与成员任务计划，不实际启动子智能体。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		async execute(args, exec) {
			const teamId = typeof args.team_id === 'string' ? args.team_id.trim() : ''
			const goal = typeof args.goal === 'string' ? args.goal.trim() : ''
			if (teamId === '') return { ok: false, code: 'invalid_team_id', message: 'team_id 不能为空。' }
			if (goal === '') return { ok: false, code: 'invalid_goal', message: 'goal 不能只包含空白，请写清团队总目标。' }
			const team = readTeams().find((t) => t.id === teamId)
			if (!team) {
				return { ok: false, code: 'team_not_found', message: `没有找到预设团队 ${JSON.stringify(teamId)}，可调用 manage_preset_teams(action="list") 查看全部团队。` }
			}
			if (team.enabled === false) {
				return { ok: false, code: 'team_disabled', message: `预设团队 ${JSON.stringify(teamId)} 已停用，请先启用后再派发。` }
			}
			const allPresets = readPresets()
			const plan = compileTeamDispatchPlan(team, allPresets, {
				goal,
				stage: args.stage,
				handoffSummary: args.handoff_summary,
				memberTasks: args.member_tasks,
				files: args.files,
				acceptanceCriteria: args.acceptance_criteria,
				vars: args.vars,
			})
			if (!plan.ok) return plan
			if (args.dry_run === true) {
				return {
					...plan,
					dry_run: true,
					message: `预览完成：团队「${team.name}」本波次将并行派发 ${plan.targetDispatches.length} 名成员（共 ${plan.totalWaves} 波）。`,
				}
			}

			const presetMap = new Map(allPresets.map((p) => [p.id, p]))
			const launched = await Promise.all(plan.targetDispatches.map(async (item) => {
				const preset = presetMap.get(item.preset_id)
				const compiled = compileDispatchTask(preset, {
					task_scope: item.task_scope,
					context: item.context,
					task_label: item.task_label,
					files: item.files,
					acceptance_criteria: item.acceptance_criteria,
					vars: item.vars,
				})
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
				})
				return {
					memberId: item.memberId,
					preset_id: item.preset_id,
					label: compiled.label,
					...result,
				}
			}))

			const okCount = launched.filter((x) => x.ok).length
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
		description:
			'管理「预设团队」：列出全部团队与健康状态（list）、查看详情（get）、新建或更新团队（save）、删除团队（delete）、' +
			'以及向团队快速添加（add_member）或移除（remove_member）已有子智能体预设成员。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'get', 'save', 'delete', 'add_member', 'remove_member'],
				description: '操作类型。',
			},
			id: {
				type: 'string',
				description: '团队 ID（get / save / delete / add_member / remove_member 时必填）。',
			},
			name: { type: 'string', description: '团队显示名称（save 时必填）。' },
			description: { type: 'string', description: '适用场景说明（save 时必填）。' },
			mode: {
				type: 'string',
				enum: TEAM_MODES,
				description: '协作模式：parallel（默认，同时并行）或 staged（分阶段 1/2/3）。',
			},
			notes: { type: 'string', description: '可选团队协作说明。' },
			enabled: { type: 'boolean', description: '是否启用，默认 true。' },
			members: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						member_id: { type: 'string' },
						preset_id: { type: 'string' },
						alias: { type: 'string' },
						role_in_team: { type: 'string' },
						stage: { type: 'number' },
					},
					required: ['preset_id'],
				},
				description: '团队成员列表（save 时必填，每项引用已有子智能体 preset_id）。',
			},
			preset_id: { type: 'string', description: 'add_member 时要拉入团队的已有预设 ID。' },
			alias: { type: 'string', description: 'add_member 时的可选队内称呼。' },
			role_in_team: { type: 'string', description: 'add_member 时的可选队内分工。' },
			stage: { type: 'number', description: 'add_member 时在分阶段团队里的阶段号（默认 1）。' },
			member_id: { type: 'string', description: 'remove_member 时要移除的成员槽位 ID（或传 preset_id 移除对应成员）。' },
			overwrite: { type: 'boolean', description: 'save 时若同 ID 团队已存在是否覆盖，默认 false。' },
			scope: { type: 'string', enum: ['user', 'workspace'], description: '可选存储作用域。' },
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			try {
				const allPresets = readPresets()
				if (args.action === 'list') {
					const list = readTeams().map((team) => ({
						...team,
						health: diagnoseTeamHealth(team, allPresets),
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
							members: args.members !== undefined ? args.members : base.members,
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
					if (!presetId) return { ok: false, code: 'invalid_preset_id', message: 'add_member 需要提供 preset_id。' }
					let savedTeam
					await writeTeams((current) => {
						const idx = current.findIndex((t) => t.id === id)
						if (idx < 0) throw new Error(`找不到预设团队：${id}`)
						const team = current[idx]
						const member = {
							presetId,
							stage: args.stage ?? 1,
							...(args.alias ? { alias: args.alias } : {}),
							...(args.role_in_team ? { roleInTeam: args.role_in_team } : {}),
						}
						const checked = validateTeam({ ...team, members: [...team.members, member] })
						if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
						savedTeam = checked.value
						const next = current.slice()
						next[idx] = savedTeam
						return next
					})
					return {
						ok: true,
						action: 'member_added',
						team: savedTeam,
						health: diagnoseTeamHealth(savedTeam, allPresets),
						message: `已将预设 ${presetId} 加入团队「${savedTeam.name}」。`,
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
							: team.members.filter((m) => m.presetId !== targetPresetId)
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
