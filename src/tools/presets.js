/**
 * 预设管理类工具定义：读取、查看、新建/修改、删除、批量保存与批量局部更新。
 *
 * @module
 */

import { KNOWN_TOOLS, PERSONA_MODES, RUNTIME_CONTEXT_MODES, validateConfig } from '../config.js'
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
	if (preset.outputContract) summary.output_contract = preset.outputContract
	if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) summary.extra_plugins = preset.extraPlugins
	const vars = extractTemplateVars((preset.systemPrompt || '') + '\n' + (preset.outputContract || ''))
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
			'列出已保存的子智能体预设摘要（默认包含已停用预设、模型、思考强度、工具权限、标签、置顶状态与调用统计，不含完整系统提示词）。' +
			'适合盘点全部预设、查找被停用的预设、或在预设超过 15 个时按关键词/标签召回；需要看完整系统提示词请调用 get_preset_agent。',
		parameters: {
			query: {
				type: 'string',
				description: '可选搜索词，按 ID / 名称 / 说明 / 工具名 / 标签不区分大小写过滤。',
			},
			tag: {
				type: 'string',
				description: '可选标签过滤（精确匹配单个标签，不区分大小写）。',
			},
			include_disabled: {
				type: 'boolean',
				description: '是否包含已停用的预设，默认 true。',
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
		description:
			'读取单个预设子智能体的完整配置（含完整 system_prompt、model、reasoning_effort、tools、mcp、output_contract、tags 与最近调用统计）。' +
			'当用户要求审查、优化、复制或排错某个预设时，先调用本工具再修改，避免盲猜覆盖。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '要读取的预设短 ID。',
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
		description:
			'新建或修改一个可复用的子智能体预设并保存到「智能体预设」。' +
			'保存后立即生效，面板可查看，主会话也可马上用 dispatch_preset_agent 派发；删除请用 delete_preset_agent。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '预设短 ID（小写字母开头，仅含小写字母/数字/连字符，如 unit-tester）。',
			},
			name: {
				type: 'string',
				description: '预设显示名称（如 单元测试工程师）。新建时必填；修改已有预设（overwrite: true）时可省略以保留原值。',
			},
			description: {
				type: 'string',
				description: '一句话用途说明，供主会话判断何时派发。新建时必填；修改已有预设（overwrite: true）时可省略以保留原值。',
			},
			system_prompt: {
				type: 'string',
				description: '子智能体的完整系统提示词（职责、流程、输出格式与边界）。新建时必填；修改已有预设（overwrite: true）时可省略以保留原值。',
			},
			tools: {
				type: 'array',
				items: { type: 'string' },
				description: '允许使用的工具白名单，可选：' + KNOWN_TOOLS.join(', ') + '；省略或空数组表示纯推理（无工具）。',
			},
			model: {
				type: 'string',
				description: '可选指定模型，格式 provider/model；省略则继承主会话模型；更新时传空字符串 "" 可清除。',
			},
			reasoning_effort: {
				type: 'string',
				description: '可选思考强度（如 low / medium / high / max）；省略则跟随模型默认；更新时传空字符串 "" 可清除。',
			},
			runtime_context: {
				type: 'string',
				enum: RUNTIME_CONTEXT_MODES,
				description: '可选运行时上下文注入策略：auto（默认，带本地文件/终端工具时自动注入）、always（始终注入）、never（始终关闭）。',
			},
			persona_mode: {
				type: 'string',
				enum: PERSONA_MODES,
				description: '可选人设模式：complete（默认，完全由预设提示词接管）、append（保留宿主基础规范并追加预设人设）。',
			},
			tags: {
				type: 'array',
				items: { type: 'string' },
				description: '可选分类标签数组（如 ["coding", "review"]）；传空数组 [] 可清空标签。',
			},
			mcp: {
				type: 'array',
				items: { type: 'string' },
				description: '可选允许的 MCP Server 名称或工具前缀白名单（如 ["github", "context7"]）；传空数组 [] 可清空。',
			},
			skills: {
				type: 'array',
				items: { type: 'string' },
				description: '可选挂载的本地技能 ID 数组（仅扫描 .dsh/skills/<id>/SKILL.md，启动时自动注入正文）；传空数组 [] 可清空。',
			},
			output_contract: {
				type: 'string',
				description: '可选默认交付契约/输出验收要求（每次派发时自动附加，支持 {{var|default}}）；传空字符串 "" 可清除。',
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
				description: '可选高级透传的额外 DSH 插件行数组。',
			},
			enabled: {
				type: 'boolean',
				description: '是否启用，默认 true。',
			},
			pinned: {
				type: 'boolean',
				description: '是否置顶（在 50+ 预设渐进式发现中优先常驻主会话清单）。',
			},
			overwrite: {
				type: 'boolean',
				description: '同 ID 已存在时是否覆盖更新，默认 false（新建保持 false 防误覆盖；修改已有预设传 true）。',
			},
			scope: {
				type: 'string',
				enum: ['user', 'workspace'],
				description: '可选存储作用域（文件存储模式下生效）：user 存全局 Profile，workspace 存当前项目 .dsh/presets。',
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
					const nextContract = args.output_contract !== undefined ? args.output_contract.trim() : base.outputContract
					if (typeof nextContract === 'string' && nextContract !== '') {
						candidate.outputContract = nextContract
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
		description:
			'从「智能体预设」删除一个预设子智能体。删除不可撤销，只在用户明确要求删除时调用；' +
			'若只是暂时不用，请改用 save_preset_agent 或 patch_preset_agents 把 enabled 设为 false。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '要删除的预设短 ID，见系统提示词「预定义子智能体」清单或 list_preset_agents。',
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
			'一次新建或整批重写多个预设子智能体，整批校验后只写一次配置（插件只重启一次）。' +
			'同 ID 已存在时按 overwrite 决定是否覆盖；任一份不合法则整批不写入。' +
			'仅改部分字段（如统一换模型、改思考强度、批量启停）请优先用 patch_preset_agents；单份新建/修改用 save_preset_agent。',
		parameters: {
			presets: {
				type: 'array',
				required: true,
				minItems: 1,
				items: {
					type: 'object',
					properties: {
						id: { type: 'string', description: '预设短 ID（小写字母开头，仅含小写字母/数字/连字符）。' },
						name: { type: 'string', description: '预设显示名称。' },
						description: { type: 'string', description: '一句话用途说明。' },
						system_prompt: { type: 'string', description: '子智能体的完整系统提示词（推荐字段名）。' },
						systemPrompt: { type: 'string', description: 'system_prompt 的兼容别名。' },
						tools: { type: 'array', items: { type: 'string' }, description: '工具白名单，可选：' + KNOWN_TOOLS.join(', ') + '；空数组表示纯推理。' },
						model: { type: 'string', description: '可选模型，格式 provider/model；省略则继承主会话模型。' },
						reasoning_effort: { type: 'string', description: '可选思考强度（如 low / medium / high / max）。' },
						reasoningEffort: { type: 'string', description: 'reasoning_effort 的兼容别名。' },
						runtime_context: { type: 'string', enum: RUNTIME_CONTEXT_MODES, description: '可选运行时上下文策略（auto / always / never）。' },
						runtimeContext: { type: 'string', enum: RUNTIME_CONTEXT_MODES, description: 'runtime_context 的兼容别名。' },
						persona_mode: { type: 'string', enum: PERSONA_MODES, description: '可选人设模式（complete / append）。' },
						personaMode: { type: 'string', enum: PERSONA_MODES, description: 'persona_mode 的兼容别名。' },
						tags: { type: 'array', items: { type: 'string' }, description: '可选分类标签数组。' },
						mcp: { type: 'array', items: { type: 'string' }, description: '可选 MCP Server 白名单数组。' },
						output_contract: { type: 'string', description: '可选默认交付契约。' },
						outputContract: { type: 'string', description: 'output_contract 的兼容别名。' },
						skills: { type: 'array', items: { type: 'string' }, description: '可选挂载的本地技能 ID 数组（仅扫描 .dsh/skills/<id>/SKILL.md，启动时自动注入正文）；传空数组 [] 可清空。' },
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
							description: '可选高级透传的额外 DSH 插件行数组。',
						},
						enabled: { type: 'boolean', description: '是否启用，默认 true。' },
						pinned: { type: 'boolean', description: '是否置顶（在 50+ 预设渐进式发现中优先常驻主会话清单）。' },
						overwrite: { type: 'boolean', description: '同 ID 已存在时是否覆盖，默认 false。' },
					},
					required: ['id', 'name', 'description'],
				},
				description: '要保存的预设列表（至少 1 份）。overwrite 为 true 时在同 ID 预设基础上合并：未提供的可选字段沿用原值；传空字符串 ""、空数组 [] 或 false 表示显式清除。',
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
						const existed = next.findIndex((item) => item.id === id)
						if (existed >= 0 && raw.overwrite !== true) {
							issues.push(`预设 ${id} 已存在；如需覆盖请在该份上带 overwrite: true`)
							return
						}
						const systemPrompt = raw.system_prompt !== undefined ? raw.system_prompt : raw.systemPrompt
						const reasoningEffort = raw.reasoning_effort !== undefined ? raw.reasoning_effort : raw.reasoningEffort
						const runtimeContext = raw.runtime_context !== undefined ? raw.runtime_context : raw.runtimeContext
						const personaMode = raw.persona_mode !== undefined ? raw.persona_mode : raw.personaMode
						const outputContract = raw.output_contract !== undefined ? raw.output_contract : raw.outputContract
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
						const nextContract = pick(outputContract, base.outputContract)
						if (typeof nextContract === 'string' && nextContract.trim() !== '') {
							candidate.outputContract = nextContract.trim()
						}
						const nextExtra = pick(raw.extra_plugins, base.extraPlugins)
						if (Array.isArray(nextExtra) && nextExtra.length > 0) candidate.extraPlugins = nextExtra
						if (pick(raw.pinned, base.pinned) === true) candidate.pinned = true
						if (existed >= 0) next[existed] = candidate
						else next.push(candidate)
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
		description:
			'批量局部更新多份预设的指定字段（如统一换模型、改思考强度、批量启停、增减工具或标签、切换运行时上下文），' +
			'保留原有系统提示词和未指定字段，整批校验后只写一次配置。必须显式传 ids、match_tag 或 all: true 之一来圈定目标范围。',
		parameters: {
			ids: {
				type: 'array',
				minItems: 1,
				items: { type: 'string' },
				description: '要修改的预设 ID 列表（与 match_tag / all 至少选其一）。',
			},
			match_tag: {
				type: 'string',
				description: '按标签圈定目标预设（与 ids / all 至少选其一）。',
			},
			all: {
				type: 'boolean',
				description: '传 true 表示对当前全部预设生效（与 ids / match_tag 至少选其一）。',
			},
			enabled: {
				type: 'boolean',
				description: '可选：统一启用（true）或停用（false）。',
			},
			pinned: {
				type: 'boolean',
				description: '可选：统一置顶（true）或取消置顶（false）。',
			},
			model: {
				type: 'string',
				description: '可选：统一设置模型（provider/model），传空字符串 "" 表示恢复继承主会话模型。',
			},
			reasoning_effort: {
				type: 'string',
				description: '可选：统一设置思考强度，传空字符串 "" 表示恢复跟随默认。',
			},
			runtime_context: {
				type: 'string',
				enum: RUNTIME_CONTEXT_MODES,
				description: '可选：统一设置运行时上下文策略（auto / always / never）。',
			},
			persona_mode: {
				type: 'string',
				enum: PERSONA_MODES,
				description: '可选：统一设置人设模式（complete / append）。',
			},
			add_tools: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：为目标预设追加这些工具（自动去重）。',
			},
			remove_tools: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：从目标预设移除这些工具。',
			},
			add_tags: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：为目标预设追加标签。',
			},
			remove_tags: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：从目标预设移除标签。',
			},
			add_skills: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：为目标预设追加本地技能 ID（来自 .dsh/skills/*/SKILL.md）。',
			},
			remove_skills: {
				type: 'array',
				items: { type: 'string' },
				description: '可选：从目标预设移除本地技能 ID。',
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
						const missing = requested.filter((id) => !list.some((p) => p.id === id))
						if (missing.length > 0) throw new Error(`找不到以下预设：${missing.join(', ')}`)
						targetSet = new Set(requested)
						if (hasTag) {
							for (const id of [...targetSet]) {
								const p = list.find((item) => item.id === id)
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
