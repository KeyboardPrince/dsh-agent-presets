/**
 * 预设管理类工具定义：读取、查看、新建/修改、删除、批量保存与批量局部更新。
 *
 * @module
 */

import { KNOWN_TOOLS, PERSONA_MODES, RUNTIME_CONTEXT_MODES, SKILLS_MODES, validateConfig } from '../config.js'
import { lintPreset } from '../linter.js'
import { extractTemplateVars } from '../template.js'
import { classifyToolCapabilities } from '../tools-map.js'

/** 把数组或动态读取函数统一包装为读取函数，兼顾热更新与老单测直传数组。 */
export function asPresetReader(presetsOrGetter) {
	return typeof presetsOrGetter === 'function'
		? presetsOrGetter
		: () => (Array.isArray(presetsOrGetter) ? presetsOrGetter : [])
}
/** 序列化单个预设的摘要视图（不含完整 systemPrompt，节省主会话上下文）。 */
export function summarizePreset(preset, meta, stats) {
	const summary = {
		id: preset.id,
		name: preset.name,
		description: preset.description,
		enabled: preset.enabled !== false,
		tools: preset.tools ?? [],
		capabilities: classifyToolCapabilities(preset.tools, preset.mcp),
		prompt_length: typeof preset.systemPrompt === 'string' ? preset.systemPrompt.length : 0,
	}
	if (preset.pinned === true) summary.pinned = true
	if (preset.model) summary.model = preset.model
	if (preset.reasoningEffort) summary.reasoning_effort = preset.reasoningEffort
	if (preset.runtimeContext) summary.runtime_context = preset.runtimeContext
	if (preset.personaMode) summary.persona_mode = preset.personaMode
	if (Array.isArray(preset.tags) && preset.tags.length > 0) summary.tags = preset.tags
	if (Array.isArray(preset.mcp) && preset.mcp.length > 0) summary.mcp = preset.mcp
	if (Array.isArray(preset.skills) && preset.skills.length > 0) summary.skills = preset.skills
	if (preset.skillsMode) summary.skills_mode = preset.skillsMode
	if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) summary.extra_plugins = preset.extraPlugins
	const vars = extractTemplateVars(preset.systemPrompt || '')
	if (vars.length > 0) summary.variables = vars
	if (meta?.scope) summary.scope = meta.scope
	if (meta?.overridesUser) summary.overrides_user = true
	if (typeof meta?.historyCount === 'number' && meta.historyCount > 0) summary.history_count = meta.historyCount
	if (stats && stats.dispatches > 0) {
		summary.stats = {
			dispatches: stats.dispatches,
			success_rate: stats.successRate,
			avg_duration_ms: stats.avgDurationMs,
			stale: stats.stale,
		}
	}
	return summary
}
/**
 * 构造 list_preset_agents 工具定义：只读检索预设摘要（含已停用预设）。
 *
 * @param presetsOrGetter - 预设数组或读取函数。
 * @param readMeta - 可选读取单个预设存储元信息的函数。
 * @param telemetry - 可选本地遥测实例。
 */
export function buildListPresetsTool(presetsOrGetter, readMeta, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	const getMeta = typeof readMeta === 'function' ? readMeta : () => undefined
	return {
		name: 'list_preset_agents',
		description:
			'列出预设摘要（含停用项、模型、权限、标签、置顶与统计，不含完整提示词）。适合盘点、查停用项或按关键词/标签召回；查完整提示词用 get_preset_agent。',
		parameters: {
			query: {
				type: 'string',
				description: '关键词过滤（匹配 ID/名称/说明/工具/标签，不区分大小写）。',
			},
			tag: {
				type: 'string',
				description: '精确标签过滤（不区分大小写）。',
			},
			include_disabled: {
				type: 'boolean',
				description: '含停用预设，默认 true。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		async execute(args) {
			const all = readPresets()
			const statsMap = telemetry ? telemetry.getStatsMap(all.map((p) => p.id)) : {}
			const includeDisabled = args.include_disabled !== false
			const keyword = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
			const tagFilter = typeof args.tag === 'string' ? args.tag.trim().toLowerCase() : ''
			const matched = all.filter((preset) => {
				if (!includeDisabled && preset.enabled === false) return false
				if (tagFilter !== '' && !(preset.tags ?? []).includes(tagFilter)) return false
				if (keyword !== '') {
					const haystack = [
						preset.id,
						preset.name,
						preset.description,
						preset.model ?? '',
						...(preset.tools ?? []),
						...(preset.tags ?? []),
						...(preset.mcp ?? []),
						...(preset.skills ?? []),
					]
					if (!haystack.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword))) {
						return false
					}
				}
				return true
			})
			return {
				ok: true,
				total: all.length,
				matched: matched.length,
				presets: matched.map((p) => summarizePreset(p, getMeta(p.id), statsMap[p.id])),
			}
		},
	}
}
/**
 * 构造 get_preset_agent 工具定义：按 ID 读取单份预设完整定义（含完整 system_prompt）。
 *
 * @param presetsOrGetter - 预设数组或读取函数。
 * @param readMeta - 可选读取单个预设存储元信息的函数。
 * @param telemetry - 可选本地遥测实例。
 */
export function buildGetPresetTool(presetsOrGetter, readMeta, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	const getMeta = typeof readMeta === 'function' ? readMeta : () => undefined
	return {
		name: 'get_preset_agent',
		description: '按 ID 读取单份预设完整配置（含 system_prompt 与最近调用统计）。审查/修改前先调用避免盲覆盖。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '预设 ID。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		async execute(args) {
			const id = typeof args.id === 'string' ? args.id.trim() : ''
			if (id === '') {
				return { ok: false, code: 'invalid_id', message: 'id 不能为空，请传要读取的预设短 ID。' }
			}
			const preset = readPresets().find((item) => item.id === id)
			if (!preset) {
				return { ok: false, code: 'preset_not_found', message: `没有找到预设 ${JSON.stringify(id)}，可先调用 list_preset_agents 查看全部预设。` }
			}
			const stats = telemetry ? telemetry.getStatsMap([preset.id])[preset.id] : undefined
			return {
				ok: true,
				preset: {
					...summarizePreset(preset, getMeta(preset.id), stats),
					system_prompt: preset.systemPrompt,
					...(stats && stats.recentRuns?.length > 0 ? { recent_runs: stats.recentRuns } : {}),
				},
			}
		},
	}
}
/**
 * 构造 save_preset_agent 工具定义：让主会话能替用户新建或修改预设子智能体（删除见 buildDeletePresetTool）。
 *
 * @param writePresets - 串行写回配置的函数。
 */
export function buildSavePresetTool(writePresets) {
	return {
		name: 'save_preset_agent',
		description: '新建或修改预设子智能体并立即生效；删除用 delete_preset_agent。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '短 ID（小写字母开头，仅含小写字母/数字/连字符）。',
			},
			name: {
				type: 'string',
				description: '显示名称（新建必填；overwrite 时可省）。',
			},
			description: {
				type: 'string',
				description: '一句话用途（新建必填；overwrite 时可省）。',
			},
			system_prompt: {
				type: 'string',
				description: '完整系统提示词（新建必填；overwrite 时可省）。',
			},
			tools: {
				type: 'array',
				items: { type: 'string' },
				description: '工具白名单，可选：' + KNOWN_TOOLS.join(', ') + '；空/省略=纯推理。',
			},
			model: {
				type: 'string',
				description: '模型（provider/model）；省略继承主会话，"" 清除。',
			},
			reasoning_effort: {
				type: 'string',
				description: '思考强度（low/medium/high/max）；省略跟随默认，"" 清除。',
			},
			runtime_context: {
				type: 'string',
				enum: RUNTIME_CONTEXT_MODES,
				description: '运行时上下文注入：auto（默认）/always/never。',
			},
			persona_mode: {
				type: 'string',
				enum: PERSONA_MODES,
				description: '人设模式：complete（默认完全接管）/append（追加到宿主规范）。',
			},
			tags: {
				type: 'array',
				items: { type: 'string' },
				description: '分类标签数组；[] 清空。',
			},
			mcp: {
				type: 'array',
				items: { type: 'string' },
				description: 'MCP 白名单（Server 名或前缀如 github/*）；非空时硬拦截白名单外 MCP，[]/省略=不限。',
			},
			skills: {
				type: 'array',
				items: { type: 'string' },
				description: '本地技能 ID 数组（.dsh/skills/<id>/SKILL.md）；[] 清空。',
			},
			skills_mode: {
				type: 'string',
				enum: SKILLS_MODES,
				description: '技能加载模式：inline（默认内联全文）或 progressive（渐进式按需调 load_preset_skill）。',
			},
			extra_plugins: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						id: { type: 'string' },
						name: { type: 'string' },
						config: { type: 'object', additionalProperties: true },
					},
					required: ['id', 'name'],
				},
				description: '高级透传的额外 DSH 插件行。',
			},
			enabled: {
				type: 'boolean',
				description: '是否启用，默认 true。',
			},
			pinned: {
				type: 'boolean',
				description: '是否置顶（常驻主会话清单）。',
			},
			overwrite: {
				type: 'boolean',
				description: '同 ID 已存在时是否覆盖，默认 false。',
			},
			scope: {
				type: 'string',
				enum: ['user', 'workspace'],
				description: '文件模式存储作用域：user（全局）或 workspace（.dsh/presets）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const id = args.id.trim()
			if (id === '') {
				return { ok: false, code: 'invalid_id', message: 'id 不能为空，请传小写字母开头的预设短 ID。' }
			}
			try {
				let existed = false
				let savedPreset
				const writeOptions = args.scope ? { scopeOverrides: { [id]: args.scope } } : undefined
				await writePresets((current) => {
					const list = Array.isArray(current) ? current : []
					const index = list.findIndex((item) => item.id === id)
					if (index >= 0 && args.overwrite !== true) {
						throw new Error(`预设 ${id} 已存在；如需修改请传 overwrite: true，否则请换一个新 ID。`)
					}
					existed = index >= 0
					const base = existed ? list[index] : {}
					const candidate = {
						id,
						name: args.name !== undefined ? args.name : base.name,
						description: args.description !== undefined ? args.description : base.description,
						systemPrompt: args.system_prompt !== undefined ? args.system_prompt : base.systemPrompt,
						enabled: args.enabled !== undefined ? args.enabled : (base.enabled !== false),
					}
					const nextModel = args.model !== undefined ? args.model.trim() : base.model
					if (typeof nextModel === 'string' && nextModel !== '') {
						candidate.model = nextModel
					}
					const nextEffort = args.reasoning_effort !== undefined ? args.reasoning_effort.trim() : base.reasoningEffort
					if (typeof nextEffort === 'string' && nextEffort !== '') {
						candidate.reasoningEffort = nextEffort
					}
					const nextTools = args.tools !== undefined ? args.tools : base.tools
					if (Array.isArray(nextTools) && nextTools.length > 0) {
						candidate.tools = nextTools
					}
					const nextRuntimeContext = args.runtime_context !== undefined ? args.runtime_context : base.runtimeContext
					if (typeof nextRuntimeContext === 'string' && nextRuntimeContext !== '') {
						candidate.runtimeContext = nextRuntimeContext
					}
					const nextPersonaMode = args.persona_mode !== undefined ? args.persona_mode : base.personaMode
					if (typeof nextPersonaMode === 'string' && nextPersonaMode !== '') {
						candidate.personaMode = nextPersonaMode
					}
					const nextTags = args.tags !== undefined ? args.tags : base.tags
					if (Array.isArray(nextTags) && nextTags.length > 0) {
						candidate.tags = nextTags
					}
					const nextMcp = args.mcp !== undefined ? args.mcp : base.mcp
					if (Array.isArray(nextMcp) && nextMcp.length > 0) {
						candidate.mcp = nextMcp
					}
					const nextSkills = args.skills !== undefined ? args.skills : base.skills
					if (Array.isArray(nextSkills) && nextSkills.length > 0) {
						candidate.skills = nextSkills
					}
					const nextSkillsMode = args.skills_mode !== undefined ? args.skills_mode : base.skillsMode
					if (typeof nextSkillsMode === 'string' && nextSkillsMode !== '') {
						candidate.skillsMode = nextSkillsMode
					}
					const nextExtra = args.extra_plugins !== undefined ? args.extra_plugins : base.extraPlugins
					if (Array.isArray(nextExtra) && nextExtra.length > 0) {
						candidate.extraPlugins = nextExtra
					}
					const nextPinned = args.pinned !== undefined ? args.pinned : base.pinned
					if (nextPinned === true) {
						candidate.pinned = true
					}
					const nextPresets = existed ? list.slice() : [...list, candidate]
					if (existed) nextPresets[index] = candidate
					const validated = validateConfig({ presets: nextPresets })
					if (validated.issues) {
						throw new Error(validated.issues.map((issue) => issue.message).join('；'))
					}
					savedPreset = validated.value.presets[existed ? index : validated.value.presets.length - 1]
					return validated.value.presets
				}, writeOptions)
				const lint = lintPreset(savedPreset)
				const response = {
					ok: true,
					action: existed ? 'updated' : 'created',
					preset: summarizePreset(savedPreset),
					message: existed
						? `已更新预设「${savedPreset.name}」（${savedPreset.id}），配置已立即生效。`
						: `已创建预设「${savedPreset.name}」（${savedPreset.id}），可在「智能体预设」面板查看，也可直接派发。`,
				}
				if (lint.warnings.length > 0) {
					response.lint_warnings = lint.warnings.map((w) => w.message)
				}
				return response
			} catch (error) {
				return { ok: false, code: 'save_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
/**
 * 构造 delete_preset_agent 工具定义：让主会话能按用户明确要求删除预设子智能体。
 *
 * 删除不可撤销，所以只在用户明确要求时调用；只是暂时不用应改用
 * save_preset_agent 把 enabled 设为 false（停用后清单里不出现，面板仍可见）。
 *
 * @param writePresets - 串行写回配置的函数。
 */
export function buildDeletePresetTool(writePresets) {
	return {
		name: 'delete_preset_agent',
		description: '永久删除预设（仅在用户明确要求时调用）；暂时不用请改设 enabled: false。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '要删除的预设 ID。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const id = typeof args.id === 'string' ? args.id.trim() : ''
			if (id === '') {
				return { ok: false, code: 'invalid_id', message: 'id 不能为空，请传要删除的预设短 ID。' }
			}
			try {
				let removed
				await writePresets((current) => {
					const list = Array.isArray(current) ? current : []
					removed = list.find((item) => item.id === id)
					if (!removed) {
						throw new Error(`没有找到预设 ${JSON.stringify(id)}，先看清单再删除。`)
					}
					const validated = validateConfig({ presets: list.filter((item) => item.id !== id) })
					if (validated.issues) {
						throw new Error(validated.issues.map((issue) => issue.message).join('；'))
					}
					return validated.value.presets
				})
				return {
					ok: true,
					action: 'deleted',
					id,
					name: removed.name,
					message: `已删除预设「${removed.name}」（${id}），配置已立即生效。`,
				}
			} catch (error) {
				return { ok: false, code: 'delete_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
/**
 * 构造 save_preset_agents 工具定义：一次调用写多份预设，只触发一次配置写入。
 *
 * 统一支持 snake_case（system_prompt / reasoning_effort / runtime_context / persona_mode），
 * 同时向后兼容旧版 camelCase 字段名，避免模型切换工具时踩命名陷阱。
 *
 * @param writePresets - 串行写回配置的函数。
 */
export function buildSavePresetsTool(writePresets) {
	return {
		name: 'save_preset_agents',
		description:
			'整批新建/重写多份预设，整批校验后单次写入（任一份非法则全批拒绝）。局部修改用 patch_preset_agents；单份用 save_preset_agent。',
		parameters: {
			presets: {
				type: 'array',
				required: true,
				minItems: 1,
				items: {
					type: 'object',
					properties: {
						id: { type: 'string', description: '预设 ID。' },
						name: { type: 'string', description: '显示名称。' },
						description: { type: 'string', description: '一句话用途。' },
						system_prompt: { type: 'string', description: '完整系统提示词。' },
						systemPrompt: { type: 'string', description: '同 system_prompt。' },
						tools: { type: 'array', items: { type: 'string' }, description: '工具白名单（同 save_preset_agent）；[]=纯推理。' },
						model: { type: 'string', description: 'provider/model；省略继承主会话。' },
						reasoning_effort: { type: 'string', description: '思考强度。' },
						reasoningEffort: { type: 'string', description: '同 reasoning_effort。' },
						runtime_context: { type: 'string', enum: RUNTIME_CONTEXT_MODES, description: '上下文策略。' },
						runtimeContext: { type: 'string', enum: RUNTIME_CONTEXT_MODES, description: '同 runtime_context。' },
						persona_mode: { type: 'string', enum: PERSONA_MODES, description: '人设模式。' },
						personaMode: { type: 'string', enum: PERSONA_MODES, description: '同 persona_mode。' },
						tags: { type: 'array', items: { type: 'string' }, description: '分类标签。' },
						mcp: { type: 'array', items: { type: 'string' }, description: 'MCP 白名单；留空不限。' },
						skills: { type: 'array', items: { type: 'string' }, description: '本地技能 ID（.dsh/skills/<id>/SKILL.md）。' },
						skills_mode: { type: 'string', enum: SKILLS_MODES, description: '技能加载模式。' },
						skillsMode: { type: 'string', enum: SKILLS_MODES, description: '同 skills_mode。' },
						extra_plugins: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									id: { type: 'string' },
									name: { type: 'string' },
									config: { type: 'object', additionalProperties: true },
								},
								required: ['id', 'name'],
							},
							description: '额外 DSH 插件行。',
						},
						enabled: { type: 'boolean', description: '默认 true。' },
						pinned: { type: 'boolean', description: '是否置顶。' },
						overwrite: { type: 'boolean', description: '同 ID 覆盖，默认 false。' },
					},
					required: ['id', 'name', 'description'],
				},
				description: '预设列表（≥1）。overwrite: true 时未传字段沿用原值，"" / [] / false 显式清除。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const incoming = args.presets
			if (!Array.isArray(incoming) || incoming.length === 0) {
				return { ok: false, code: 'save_failed', message: 'presets 不能为空数组，至少需要提供 1 份预设。' }
			}
			const summary = []
			try {
				await writePresets((current) => {
					const list = Array.isArray(current) ? current : []
					const next = list.slice()
					const idToIndex = new Map()
					for (let i = 0; i < next.length; i++) idToIndex.set(next[i].id, i)
					const seen = new Set()
					const issues = []
					incoming.forEach((raw, index) => {
						const at = `第 ${index + 1} 份`
						if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
							issues.push(`${at}必须是对象`)
							return
						}
						const id = typeof raw.id === 'string' ? raw.id.trim() : ''
						if (id === '') {
							issues.push(`${at}缺少 id`)
							return
						}
						if (seen.has(id)) {
							issues.push(`${at}的 id ${JSON.stringify(id)} 在本批里重复`)
							return
						}
						seen.add(id)
						const existed = idToIndex.has(id) ? idToIndex.get(id) : -1
						if (existed >= 0 && raw.overwrite !== true) {
							issues.push(`预设 ${id} 已存在；如需覆盖请在该份上带 overwrite: true`)
							return
						}
						const systemPrompt = raw.system_prompt !== undefined ? raw.system_prompt : raw.systemPrompt
						const reasoningEffort = raw.reasoning_effort !== undefined ? raw.reasoning_effort : raw.reasoningEffort
						const runtimeContext = raw.runtime_context !== undefined ? raw.runtime_context : raw.runtimeContext
						const personaMode = raw.persona_mode !== undefined ? raw.persona_mode : raw.personaMode
						// overwrite 时以同 ID 旧预设为基底：未提供的可选字段沿用原值，
						// 传空字符串 "" / 空数组 [] / false 表示显式清除（与 save_preset_agent 契约一致）。
						const base = existed >= 0 ? next[existed] : {}
						const pick = (incomingValue, baseValue) => (incomingValue !== undefined ? incomingValue : baseValue)
						const candidate = {
							id,
							name: pick(raw.name, base.name),
							description: pick(raw.description, base.description),
							systemPrompt: pick(systemPrompt, base.systemPrompt),
							enabled: pick(raw.enabled, base.enabled !== false),
						}
						const nextModel = pick(raw.model, base.model)
						if (typeof nextModel === 'string' && nextModel.trim() !== '') candidate.model = nextModel.trim()
						const nextEffort = pick(reasoningEffort, base.reasoningEffort)
						if (typeof nextEffort === 'string' && nextEffort.trim() !== '') {
							candidate.reasoningEffort = nextEffort.trim()
						}
						const nextRuntimeContext = pick(runtimeContext, base.runtimeContext)
						if (typeof nextRuntimeContext === 'string' && nextRuntimeContext !== '') {
							candidate.runtimeContext = nextRuntimeContext
						}
						const nextPersonaMode = pick(personaMode, base.personaMode)
						if (typeof nextPersonaMode === 'string' && nextPersonaMode !== '') {
							candidate.personaMode = nextPersonaMode
						}
						const nextTools = pick(raw.tools, base.tools)
						if (Array.isArray(nextTools) && nextTools.length > 0) candidate.tools = nextTools
						const nextTags = pick(raw.tags, base.tags)
						if (Array.isArray(nextTags) && nextTags.length > 0) candidate.tags = nextTags
						const nextMcp = pick(raw.mcp, base.mcp)
						if (Array.isArray(nextMcp) && nextMcp.length > 0) candidate.mcp = nextMcp
						const nextSkills = pick(raw.skills, base.skills)
						if (Array.isArray(nextSkills) && nextSkills.length > 0) candidate.skills = nextSkills
						const nextSkillsMode = pick(raw.skills_mode !== undefined ? raw.skills_mode : raw.skillsMode, base.skillsMode)
						if (typeof nextSkillsMode === 'string' && nextSkillsMode !== '') candidate.skillsMode = nextSkillsMode
						const nextExtra = pick(raw.extra_plugins, base.extraPlugins)
						if (Array.isArray(nextExtra) && nextExtra.length > 0) candidate.extraPlugins = nextExtra
						if (pick(raw.pinned, base.pinned) === true) candidate.pinned = true
						if (existed >= 0) next[existed] = candidate
						else {
							idToIndex.set(id, next.length)
							next.push(candidate)
						}
						summary.push({ id, action: existed >= 0 ? 'updated' : 'created' })
					})
					if (issues.length > 0) throw new Error(issues.join('；'))
					const validated = validateConfig({ presets: next })
					if (validated.issues) {
						throw new Error(validated.issues.map((issue) => issue.message).join('；'))
					}
					return validated.value.presets
				})
				return {
					ok: true,
					presets: summary,
					message: `已保存 ${summary.length} 份预设，配置只写一次并立即生效。`,
				}
			} catch (error) {
				return { ok: false, code: 'save_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
/**
 * 构造 patch_preset_agents 工具定义：批量局部修改多份预设的指定字段（绝不要求重发 systemPrompt）。
 *
 * @param writePresets - 串行写回配置的函数。
 */
export function buildPatchPresetsTool(writePresets) {
	return {
		name: 'patch_preset_agents',
		description: '批量局部修改多份预设（保留系统提示词与未指定字段，单次写入）。须传 ids / match_tag / all: true 之一。',
		parameters: {
			ids: {
				type: 'array',
				minItems: 1,
				items: { type: 'string' },
				description: '目标预设 ID 列表。',
			},
			match_tag: {
				type: 'string',
				description: '按标签匹配目标。',
			},
			all: {
				type: 'boolean',
				description: 'true 作用于全部预设。',
			},
			enabled: {
				type: 'boolean',
				description: '统一启停。',
			},
			pinned: {
				type: 'boolean',
				description: '统一置顶/取消。',
			},
			model: {
				type: 'string',
				description: '统一设模型（provider/model，"" 清除）。',
			},
			reasoning_effort: {
				type: 'string',
				description: '统一设思考强度（"" 清除）。',
			},
			runtime_context: {
				type: 'string',
				enum: RUNTIME_CONTEXT_MODES,
				description: '统一设上下文策略。',
			},
			persona_mode: {
				type: 'string',
				enum: PERSONA_MODES,
				description: '统一设人设模式。',
			},
			add_tools: {
				type: 'array',
				items: { type: 'string' },
				description: '追加工具（去重）。',
			},
			remove_tools: {
				type: 'array',
				items: { type: 'string' },
				description: '移除工具。',
			},
			add_tags: {
				type: 'array',
				items: { type: 'string' },
				description: '追加标签。',
			},
			remove_tags: {
				type: 'array',
				items: { type: 'string' },
				description: '移除标签。',
			},
			add_skills: {
				type: 'array',
				items: { type: 'string' },
				description: '追加本地技能 ID。',
			},
			remove_skills: {
				type: 'array',
				items: { type: 'string' },
				description: '移除本地技能 ID。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const hasIds = Array.isArray(args.ids) && args.ids.length > 0
			const tagFilter = typeof args.match_tag === 'string' ? args.match_tag.trim().toLowerCase() : ''
			const hasTag = tagFilter !== ''
			const applyAll = args.all === true
			if (!hasIds && !hasTag && !applyAll) {
				return { ok: false, code: 'invalid_selector', message: '请至少提供 ids、match_tag 或 all: true 之一来指定要修改的预设。' }
			}
			const hasPatchField = [
				args.enabled, args.pinned, args.model, args.reasoning_effort,
				args.runtime_context, args.persona_mode,
				args.add_tools, args.remove_tools, args.add_tags, args.remove_tags,
				args.add_skills, args.remove_skills,
			].some((v) => v !== undefined)
			if (!hasPatchField) {
				return { ok: false, code: 'empty_patch', message: '请至少指定一个要修改的字段（如 model / reasoning_effort / enabled / add_tools 等）。' }
			}
			try {
				let updatedIds = []
				await writePresets((current) => {
					const list = Array.isArray(current) ? current : []
					let targetSet
					if (applyAll) {
						targetSet = new Set(list.map((p) => p.id))
					} else if (hasIds) {
						const requested = [...new Set(args.ids.map((id) => id.trim()).filter(Boolean))]
						if (requested.length === 0) throw new Error('ids 不能为空。')
						const listById = new Map()
						for (const p of list) listById.set(p.id, p)
						const missing = requested.filter((id) => !listById.has(id))
						if (missing.length > 0) throw new Error(`找不到以下预设：${missing.join(', ')}`)
						targetSet = new Set(requested)
						if (hasTag) {
							for (const id of [...targetSet]) {
								const p = listById.get(id)
								if (!(p?.tags ?? []).includes(tagFilter)) targetSet.delete(id)
							}
						}
					} else {
						targetSet = new Set(list.filter((p) => (p.tags ?? []).includes(tagFilter)).map((p) => p.id))
					}
					if (targetSet.size === 0) {
						throw new Error('没有匹配到任何预设，未写入配置。')
					}
					const removeToolsSet = new Set(args.remove_tools ?? [])
					const removeTagsSet = new Set((args.remove_tags ?? []).map((t) => t.trim().toLowerCase()))
					const removeSkillsSet = new Set((args.remove_skills ?? []).map((s) => s.trim()))
					const next = list.map((preset) => {
						if (!targetSet.has(preset.id)) return preset
						const copy = { ...preset }
						if (args.enabled !== undefined) copy.enabled = args.enabled
						if (args.pinned !== undefined) {
							if (args.pinned) copy.pinned = true
							else delete copy.pinned
						}
						if (args.model !== undefined) {
							const trimmed = args.model.trim()
							if (trimmed === '') delete copy.model
							else copy.model = trimmed
						}
						if (args.reasoning_effort !== undefined) {
							const trimmed = args.reasoning_effort.trim()
							if (trimmed === '') delete copy.reasoningEffort
							else copy.reasoningEffort = trimmed
						}
						if (args.runtime_context !== undefined) copy.runtimeContext = args.runtime_context
						if (args.persona_mode !== undefined) copy.personaMode = args.persona_mode
						if (args.add_tools !== undefined || args.remove_tools !== undefined) {
							const merged = [
								...(copy.tools ?? []).filter((t) => !removeToolsSet.has(t)),
								...(args.add_tools ?? []),
							]
							if (merged.length > 0) copy.tools = [...new Set(merged)]
							else delete copy.tools
						}
						if (args.add_tags !== undefined || args.remove_tags !== undefined) {
							const merged = [
								...(copy.tags ?? []).filter((t) => !removeTagsSet.has(t)),
								...(args.add_tags ?? []),
							]
							if (merged.length > 0) copy.tags = merged
							else delete copy.tags
						}
						if (args.add_skills !== undefined || args.remove_skills !== undefined) {
							const merged = [
								...(copy.skills ?? []).filter((s) => !removeSkillsSet.has(s)),
								...(args.add_skills ?? []),
							]
							if (merged.length > 0) copy.skills = [...new Set(merged)]
							else delete copy.skills
						}
						return copy
					})
					const validated = validateConfig({ presets: next })
					if (validated.issues) {
						throw new Error(validated.issues.map((issue) => issue.message).join('；'))
					}
					updatedIds = [...targetSet]
					return validated.value.presets
				})
				return {
					ok: true,
					updated: updatedIds,
					count: updatedIds.length,
					message: `已批量局部更新 ${updatedIds.length} 份预设（${updatedIds.join(', ')}），原有系统提示词完整保留。`,
				}
			} catch (error) {
				return { ok: false, code: 'patch_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
