/**
 * 收敛后的统一查询与管理工具（lookup_preset / manage_presets）。
 *
 * 将原本挂在主会话上的 9 个低频查询/管理/团队/历史工具收敛为 2 个统一入口，
 * 底层 100% 复用既有校验、热写盘、团队健康检查与回收站逻辑，功能零损失，
 * 同时每轮对话省掉 ~70% 工具 Schema 字符开销。
 *
 * @module dsh-agent-presets/tools/unified
 */

import {
	buildDeletePresetTool,
	buildGetPresetTool,
	buildListPresetsTool,
	buildPatchPresetsTool,
	buildSavePresetsTool,
	buildSavePresetTool,
} from './presets.js'
import { buildManageTeamsTool } from './teams.js'
import { buildPresetHistoryTool } from './history.js'

/**
 * 统一只读查询工具：查预设摘要/完整提示词，或查预设团队清单/详情与健康态。
 */
export function buildLookupPresetTool({ readPresets, readPresetMeta, readTeams, telemetry }) {
	const listTool = buildListPresetsTool(readPresets, readPresetMeta, telemetry)
	const getTool = buildGetPresetTool(readPresets, readPresetMeta, telemetry)
	const teamTool = buildManageTeamsTool(readTeams, async () => {}, readPresets)

	return {
		name: 'lookup_preset',
		description:
			'只读查询预设或团队：不传 id 列出摘要（支持 query/tag 过滤）；传 id 返回完整定义（含 system_prompt 或团队成员）。',
		parameters: {
			type: {
				type: 'string',
				enum: ['preset', 'team'],
				description: '查询对象：preset（默认）或 team。',
			},
			id: {
				type: 'string',
				description: '精确 ID；传入时返回完整详情（含完整提示词）。',
			},
			query: {
				type: 'string',
				description: '关键词过滤（匹配 ID/名称/说明/标签/工具）。',
			},
			tag: {
				type: 'string',
				description: '按标签精确过滤（仅 preset）。',
			},
			include_disabled: {
				type: 'boolean',
				description: '是否含停用项，默认 true。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		async execute(args) {
			const kind = args.type === 'team' ? 'team' : 'preset'
			const id = typeof args.id === 'string' ? args.id.trim() : ''
			if (kind === 'team') {
				if (id !== '') return teamTool.execute({ action: 'get', id })
				const res = await teamTool.execute({ action: 'list' })
				if (!res.ok) return res
				const includeDisabled = args.include_disabled !== false
				const kw = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
				const filtered = res.teams.filter((tm) => {
					if (!includeDisabled && tm.enabled === false) return false
					if (kw !== '') {
						const hay = [tm.id, tm.name, tm.description, tm.notes ?? '']
						if (!hay.some((s) => typeof s === 'string' && s.toLowerCase().includes(kw))) return false
					}
					return true
				})
				return { ok: true, total: res.teams.length, matched: filtered.length, teams: filtered }
			}
			if (id !== '') return getTool.execute({ id })
			return listTool.execute({
				query: args.query,
				tag: args.tag,
				include_disabled: args.include_disabled,
			})
		},
	}
}

/**
 * 统一低频管理工具：覆盖预设增删改/批量改、团队增删改/成员维护、历史回滚与回收站恢复。
 */
export function buildManagePresetsTool({ readPresets, writePresets, readTeams, writeTeams, store }) {
	const saveTool = buildSavePresetTool(writePresets)
	const saveBatchTool = buildSavePresetsTool(writePresets)
	const patchTool = buildPatchPresetsTool(writePresets)
	const deleteTool = buildDeletePresetTool(writePresets)
	const teamTool = buildManageTeamsTool(readTeams, writeTeams, readPresets)
	const historyTool = buildPresetHistoryTool(store)

	return {
		name: 'manage_presets',
		description:
			'管理预设、团队与历史（零重启热生效）：预设 save/save_batch/patch/delete；团队 save_team/delete_team/add_team_member/remove_team_member；历史 history/rollback/trash/restore。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: [
					'save', 'save_batch', 'patch', 'delete',
					'save_team', 'delete_team', 'add_team_member', 'remove_team_member',
					'history', 'rollback', 'trash', 'restore',
				],
				description: '操作类型。',
			},
			id: {
				type: 'string',
				description: '目标预设或团队 ID。',
			},
			data: {
				type: 'object',
				additionalProperties: true,
				description:
					'操作参数对象：save 传 {name,description,system_prompt,tools,model,reasoning_effort,tags,mcp,skills,enabled,pinned}；patch 传 {ids|match_tag|all,model,enabled,pinned,add_tools,remove_tools,...}；save_team 传 {name,description,mode,members:[{name,system_prompt,tools,model,reasoning_effort,enabled,extra_plugins,stage,alias,role_in_team}],notes,enabled}；add_team_member/remove_team_member 传 {preset_id,member_id,alias,role_in_team,stage} 或内嵌成员字段；rollback 传 {version_id}；restore 传 {trash_id}。',
			},
			items: {
				type: 'array',
				items: { type: 'object', additionalProperties: true },
				description: 'save_batch 专用：多份预设对象数组。',
			},
			overwrite: {
				type: 'boolean',
				description: '同 ID 已存在时是否覆盖（save/save_team/restore），默认 false。',
			},
			scope: {
				type: 'string',
				enum: ['user', 'workspace'],
				description: '存储作用域：user（全局）或 workspace（当前项目）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const data = args.data && typeof args.data === 'object' ? args.data : {}
			const id = typeof args.id === 'string' && args.id.trim() !== ''
				? args.id.trim()
				: (typeof data.id === 'string' ? data.id.trim() : '')
			const overwrite = args.overwrite !== undefined ? args.overwrite : data.overwrite
			const scope = args.scope !== undefined ? args.scope : data.scope

			switch (args.action) {
				case 'save':
					return saveTool.execute({
						...data,
						id,
						...(overwrite !== undefined ? { overwrite } : {}),
						...(scope !== undefined ? { scope } : {}),
					})
				case 'save_batch': {
					const list = Array.isArray(args.items) ? args.items : (Array.isArray(data.presets) ? data.presets : [])
					return saveBatchTool.execute({ presets: list })
				}
				case 'patch':
					return patchTool.execute({
						...data,
						...(id && !data.ids && !data.match_tag && data.all !== true ? { ids: [id] } : {}),
					})
				case 'delete':
					return deleteTool.execute({ id })
				case 'save_team':
					return teamTool.execute({
						action: 'save',
						...data,
						id,
						...(overwrite !== undefined ? { overwrite } : {}),
						...(scope !== undefined ? { scope } : {}),
					})
				case 'delete_team':
					return teamTool.execute({ action: 'delete', id })
				case 'add_team_member':
					return teamTool.execute({ action: 'add_member', ...data, id })
				case 'remove_team_member':
					return teamTool.execute({ action: 'remove_member', ...data, id })
				case 'history':
					return historyTool.execute({ action: 'list', id })
				case 'rollback':
					return historyTool.execute({ action: 'rollback', id, version_id: data.version_id })
				case 'trash':
					return historyTool.execute({ action: 'list_trash' })
				case 'restore':
					return historyTool.execute({
						action: 'restore',
						trash_id: data.trash_id ?? id,
						...(overwrite !== undefined ? { overwrite } : {}),
					})
				default:
					return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			}
		},
	}
}
