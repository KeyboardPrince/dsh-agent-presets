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
 * 统一只读查询工具：查已装预设/团队、检索内置模板库或一次性全库检索。
 */
export function buildLookupPresetTool({ readPresets, readPresetMeta, readTeams, telemetry, cloudStarters }) {
	const listTool = buildListPresetsTool(readPresets, readPresetMeta, telemetry)
	const getTool = buildGetPresetTool(readPresets, readPresetMeta, telemetry)
	const teamTool = buildManageTeamsTool(readTeams, async () => {}, readPresets)

	function searchTemplatesSafe(args, defaultLimit) {
		const rawLimit = Number.isFinite(Number(args.limit)) ? Math.floor(Number(args.limit)) : defaultLimit
		const maxCap = defaultLimit === 8 ? 12 : 30
		const limit = Math.max(1, Math.min(maxCap, rawLimit))
		if (!cloudStarters || typeof cloudStarters.searchTemplates !== 'function') {
			return {
				ok: true,
				templates: [],
				total: 0,
				truncated: false,
			}
		}
		return cloudStarters.searchTemplates({
			query: typeof args.query === 'string' ? args.query : '',
			lang: args.lang === 'en' ? 'en' : 'zh',
			entryType: args.entryType === 'preset' || args.entryType === 'team' ? args.entryType : 'all',
			tag: typeof args.tag === 'string' ? args.tag.trim() : '',
			limit,
		})
	}

	function summarizeInstalledTeam(tm) {
		return {
			id: tm.id,
			name: tm.name,
			description: tm.description,
			mode: tm.mode,
			memberCount: Array.isArray(tm.members) ? tm.members.length : (typeof tm.memberCount === 'number' ? tm.memberCount : 0),
		}
	}

	return {
		name: 'lookup_preset',
		description:
			'只读查询预设、团队或内置模板库：type="all" 一次查齐已装与模板；type="template" 查内置模板（传 id 取全文，支持 entryType 消歧）；type="preset"/"team" 查已装定义。',
		parameters: {
			type: {
				type: 'string',
				enum: ['preset', 'team', 'template', 'all'],
				description: '查询对象：preset（默认）、team、template 或 all。',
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
				description: '按标签精确过滤（preset / template）。',
			},
			include_disabled: {
				type: 'boolean',
				description: '是否含停用项，默认 true。',
			},
			lang: {
				type: 'string',
				enum: ['zh', 'en'],
				description: '模板语言：zh（默认）或 en。',
			},
			limit: {
				type: 'number',
				description: '返回条数上限（type="all" 每节默认 8/硬顶 12；type="template" 默认 12/硬顶 30）。',
			},
			entryType: {
				type: 'string',
				enum: ['all', 'preset', 'team'],
				description: '模板条目类型消歧：preset、team 或 all（默认）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		presentCall(args) {
			if (!args || typeof args !== 'object') return undefined
			const kind = args.type === 'team' || args.type === 'template' || args.type === 'all'
				? args.type
				: 'preset'
			const label = kind === 'team'
				? '团队'
				: (kind === 'template' ? '模板' : (kind === 'all' ? '预设与模板' : '预设'))
			const id = typeof args.id === 'string' ? args.id.trim() : ''
			const query = typeof args.query === 'string' ? args.query.trim() : ''
			const tag = typeof args.tag === 'string' ? args.tag.trim() : ''
			const lang = args.lang === 'en' || args.lang === 'zh' ? args.lang : ''
			const entryType = args.entryType === 'preset' || args.entryType === 'team' || args.entryType === 'all'
				? args.entryType
				: ''
			const limit = Number.isFinite(Number(args.limit)) ? Math.floor(Number(args.limit)) : undefined
			let title
			let callKind = 'read'
			if (id) {
				title = `查询${label} ${id}`
			} else if (query || tag) {
				const filterText = [query, tag ? `#${tag}` : ''].filter(Boolean).join(' ')
				title = `检索${label}：${filterText}`
				callKind = 'search'
			} else {
				title = `列出${label}`
			}
			const rawInput = { type: kind }
			if (id) rawInput.id = id
			if (query) rawInput.query = query
			if (tag) rawInput.tag = tag
			if (lang) rawInput.lang = lang
			if (entryType) rawInput.entryType = entryType
			if (limit !== undefined) rawInput.limit = limit
			return {
				card: 'generic',
				kind: callKind,
				title,
				rawInput,
			}
		},
		async execute(args) {
			const safeArgs = args && typeof args === 'object' ? args : {}
			const kind = safeArgs.type === 'team' || safeArgs.type === 'template' || safeArgs.type === 'all'
				? safeArgs.type
				: 'preset'
			const id = typeof safeArgs.id === 'string' ? safeArgs.id.trim() : ''

			if (kind === 'all') {
				const rawLimit = Number.isFinite(Number(safeArgs.limit)) ? Math.floor(Number(safeArgs.limit)) : 8
				const perSectionLimit = Math.max(1, Math.min(12, rawLimit))
				const totalCap = 24

				const presetRes = await listTool.execute({
					query: safeArgs.query,
					tag: safeArgs.tag,
					include_disabled: safeArgs.include_disabled,
				})
				const allMatchedPresets = Array.isArray(presetRes?.presets) ? presetRes.presets : []

				const teamRes = await teamTool.execute({ action: 'list' })
				const includeDisabled = safeArgs.include_disabled !== false
				const kw = typeof safeArgs.query === 'string' ? safeArgs.query.trim().toLowerCase() : ''
				const allMatchedTeams = (Array.isArray(teamRes?.teams) ? teamRes.teams : []).filter((tm) => {
					if (!includeDisabled && tm.enabled === false) return false
					if (kw !== '') {
						const hay = [tm.id, tm.name, tm.description, tm.notes ?? '']
						if (!hay.some((s) => typeof s === 'string' && s.toLowerCase().includes(kw))) return false
					}
					return true
				})

				const tplRes = searchTemplatesSafe({ ...safeArgs, limit: perSectionLimit }, 8)
				const allMatchedTemplates = Array.isArray(tplRes?.templates) ? tplRes.templates : []

				let pTake = Math.min(allMatchedPresets.length, perSectionLimit)
				let tTake = Math.min(allMatchedTeams.length, perSectionLimit)
				let tplTake = Math.min(allMatchedTemplates.length, perSectionLimit)

				// 总条数硬顶 24
				while (pTake + tTake + tplTake > totalCap) {
					if (tplTake >= pTake && tplTake >= tTake && tplTake > 0) tplTake--
					else if (pTake >= tTake && pTake > 0) pTake--
					else if (tTake > 0) tTake--
				}

				const presets = allMatchedPresets.slice(0, pTake)
				const teams = allMatchedTeams.slice(0, tTake).map(summarizeInstalledTeam)
				const templates = allMatchedTemplates.slice(0, tplTake)

				return {
					ok: true,
					installed: { presets, teams },
					templates,
					counts: {
						presets: allMatchedPresets.length,
						teams: allMatchedTeams.length,
						templates: typeof tplRes.total === 'number' ? tplRes.total : allMatchedTemplates.length,
					},
					truncated: {
						presets: allMatchedPresets.length > presets.length,
						teams: allMatchedTeams.length > teams.length,
						templates: (typeof tplRes.total === 'number' ? tplRes.total : allMatchedTemplates.length) > templates.length,
					},
				}
			}

			if (kind === 'template') {
				if (id !== '') {
					if (!cloudStarters || typeof cloudStarters.getTemplateDetail !== 'function') {
						return { ok: false, code: 'template_catalog_unavailable', message: '模板库当前不可用。' }
					}
					return cloudStarters.getTemplateDetail({
						id,
						entryType: safeArgs.entryType === 'preset' || safeArgs.entryType === 'team' ? safeArgs.entryType : undefined,
						lang: safeArgs.lang === 'en' ? 'en' : 'zh',
					})
				}
				return searchTemplatesSafe(safeArgs, 12)
			}

			if (kind === 'team') {
				if (id !== '') return teamTool.execute({ action: 'get', id })
				const res = await teamTool.execute({ action: 'list' })
				if (!res.ok) return res
				const includeDisabled = safeArgs.include_disabled !== false
				const kw = typeof safeArgs.query === 'string' ? safeArgs.query.trim().toLowerCase() : ''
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
				query: safeArgs.query,
				tag: safeArgs.tag,
				include_disabled: safeArgs.include_disabled,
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
		presentCall(args) {
			if (!args || typeof args !== 'object') return undefined
			const action = typeof args.action === 'string' ? args.action.trim() : ''
			const data = args.data && typeof args.data === 'object' ? args.data : {}
			const id = (typeof args.id === 'string' && args.id.trim())
				|| (typeof data.id === 'string' && data.id.trim())
				|| ''
			const batchCount = Array.isArray(args.items) ? args.items.length : 0
			let callKind = 'edit'
			if (action === 'delete' || action === 'delete_team' || action === 'remove_team_member') callKind = 'delete'
			else if (action === 'history' || action === 'trash') callKind = 'read'
			const suffix = id ? ` ${id}` : (batchCount > 0 ? `（${batchCount} 项）` : '')
			const title = action ? `管理预设：${action}${suffix}` : '管理预设'
			const rawInput = {}
			if (action) rawInput.action = action
			if (id) rawInput.id = id
			if (typeof args.scope === 'string' && args.scope) rawInput.scope = args.scope
			return {
				card: 'generic',
				kind: callKind,
				title,
				...(Object.keys(rawInput).length > 0 ? { rawInput } : {}),
			}
		},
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
