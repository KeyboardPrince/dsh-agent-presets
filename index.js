/**
 * Agent Presets —— 预定义子智能体。
 *
 * 核心思路：把"子智能体的静态设定"（系统提示词 / 模型 / 工具白名单）
 * 做成可配置的预设，主会话派发时只传 preset_id + 本次任务范围。
 *
 * 地基全部复用官方机制：
 * - 预设 = agent preset（agentPresets.register）：persona 行装系统提示词，
 *   工具行装白名单；没有"另起炉灶的运行框架"。
 * - 派发 = subagents.startActivation（原生 subagent 工具内部同一个接口），
 *   子智能体进原生树，send_message / wait_agent / Agent Teams 直接可用。
 * - 发现 = systemPrompt.section：主会话提示词里只注入精简清单
 *   （id / name / description），绝不注入完整 systemPrompt。
 *
 * @module @local/dsh-agent-presets
 */

import { Config, KNOWN_TOOLS, validateConfig } from './src/config.js'
import { defineTool } from './src/define-tool.js'
import { registerPanel } from './src/panel.js'
import { buildPresetPlugins, presetKey } from './src/tools-map.js'

export { Config }

/** 这四个服务桌面 profile 一定有，硬依赖；tools / connection 走可选注入。 */
export const inject = ['agentPresets', 'subagents', 'systemPrompt', 'agents']

/**
 * 插件入口。config 已被 Standard Schema 校验，内含 presets 数组。
 *
 * @param ctx - Cordis 上下文。
 * @param config - 校验后的 `{ presets, orchestration? }`。
 */
export function apply(ctx, config) {
	const presets = config.presets ?? []
	const orchestration = config.orchestration === true
	const enabled = presets.filter((preset) => preset.enabled !== false)

	// ── 1. 把启用的预设注册成真正的 agent preset ──────────────────────
	// 清理必须等待 pending 注册完成并释放旧 ID。否则慢注册时重载，新实例会
	// 先撞 Duplicate，旧实例随后又把唯一记录删掉，预设就彻底消失。
	for (const preset of enabled) {
		ctx.effect(() => {
			const pending = (async () => {
				try {
					return await ctx.agentPresets.register({
						id: presetKey(preset.id),
						name: preset.name,
						description: preset.description,
						plugins: buildPresetPlugins(preset),
					})
				} catch (error) {
					ctx.logger?.warn?.(`agent-presets: 预设 ${preset.id} 注册失败：${String(error?.message ?? error)}`)
					return undefined
				}
			})()
			return async () => {
				try {
					const dispose = await pending
					await dispose?.()
				} catch (error) {
					ctx.logger?.warn?.(`agent-presets: 预设 ${preset.id} 注销失败：${String(error?.message ?? error)}`)
				}
			}
		}, `agent-presets: preset ${preset.id}`)
	}

	// ── 2. 主会话发现：提示词里注入精简清单（不含完整 systemPrompt）────
	// 清单随配置变化而变，而配置变化 = 插件重启 = apply 重建，不存在
	// mid-session 漂移；即使当前没有启用预设，也保留创建引导。
	ctx.effect(
		() => ctx.systemPrompt.section({
			name: 'agent-presets:presets',
			order: 850,
			interpolate: false,
			text: (params) => {
				if (params?.agent?.session?.header?.origin === 'subagent') return ''
				return presetListText(enabled, orchestration, {
					teamMode: isTeamModeEnabled(ctx, params?.agent),
				})
			},
		}),
		'agent-presets: preset list section',
	)

	// ── 3. 派发与创建工具：仅给主会话（根 Agent），子 Agent 不挂 ─────────
	// 实测结论（soul 同款教训）：只在全局 tools 注册，agent 看不到工具，
	// 必须在 agent/created 时镜像到 agent.ctx 才真正可用。两份都注册：
	// 全局那份给 standalone/programmatic 调用，agent 那份给模型。
	const dispatchTool = defineTool(buildDispatchTool(ctx, presets))
	const savePresetTool = defineTool(buildSavePresetTool(writePresets))
	const deletePresetTool = defineTool(buildDeletePresetTool(writePresets))
	const batchPresetTool = defineTool(buildSavePresetsTool(writePresets))
	ctx.inject(['tools'], (scope) => {
		scope.effect(() => {
			const offs = []
			try {
				for (const tool of [dispatchTool, savePresetTool, deletePresetTool, batchPresetTool]) {
					offs.push(scope.tools.register(tool))
				}
			} catch (error) {
				// 注册撞名等失败绝不能冒泡：apply 抛错会让整个插件 FAILED，连派发工具都一起没了。
				for (const off of offs) off()
				ctx.logger?.warn?.(`agent-presets: 全局注册工具失败：${String(error?.message ?? error)}`)
				return () => {}
			}
			return () => {
				for (const off of offs.reverse()) off()
			}
		}, 'agent-presets: tools (global)')
	})
	ctx.effect(() => {
		// agent 销毁时 effect 自动注销并从 Map 移除；插件卸载时遍历 Map
		// 兜底（agent.ctx 的注册不会随插件卸载自动消失）。
		const agentDisposers = new Map()
		const attach = (agent) => {
			// 只给根/普通独立 Agent。子 Agent 必须守自己的工具白名单，不能额外
			// 得到派发或创建预设工具。created 阶段 Activation 尚未建立，不能用 rootOf()。
			if (!agent || agent.session?.header?.origin === 'subagent' || agentDisposers.has(agent.id)) return
			const agentCtx = agent.ctx
			if (!agentCtx || typeof agentCtx.tools?.register !== 'function') return
			// 同样不能冒泡，理由同全局注册：插件整体 FAILED 比少一个工具严重得多。
			try {
				const dispose = agentCtx.effect(() => {
					const offs = []
					try {
						for (const tool of [dispatchTool, savePresetTool, deletePresetTool, batchPresetTool]) {
							offs.push(agentCtx.tools.register(tool))
						}
					} catch (error) {
						// 半截注册自己收干净，否则同名残留会让下次重载再撞一次。
						for (const off of offs) off()
						throw error
					}
					return () => {
						agentDisposers.delete(agent.id)
						for (const off of offs.reverse()) off()
					}
				}, 'agent-presets: tools (agent)')
				agentDisposers.set(agent.id, dispose)
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 给 Agent ${agent.id} 挂工具失败：${String(error?.message ?? error)}`)
			}
		}
		// 先订阅再补挂，避免创建与遍历之间漏 Agent；Map 保证重复事件幂等。
		const off = ctx.on('agent/created', ({ agent }) => attach(agent))
		for (const agent of ctx.agents.list()) attach(agent)
		return () => {
			off()
			for (const dispose of agentDisposers.values()) void dispose?.()
			agentDisposers.clear()
		}
	}, 'agent-presets: tool mirroring')

	// ── 4. 管理面板 API：GET 读清单，POST 改配置 ──────────────────────
	ctx.inject(['connection'], (scope) => {
		scope.effect(
			() => registerPanel(scope, {
				getPresets: () => presets,
				getOrchestration: () => orchestration,
				getAvailableModels: () => listAvailableModels(ctx),
				writePresets,
				writeOrchestration,
			}),
			'agent-presets: panel route',
		)
	})

	/**
	 * 在串行写回调里基于最新 presets 计算下一份清单，避免并发覆盖。
	 *
	 * 写完必须对账：实测出现过「工具返回成功、配置却没变」。静默成功比失败更危险，
	 * 所以拿磁盘上实际落地的值和意图值比一遍，对不上就抛错，让调用方看到失败。
	 */
	async function writePresets(update) {
		let intended
		await editConfig((current) => {
			// 首次保存时 patch 可能还没显式写 presets，回退到当前生效的默认清单。
			intended = { ...current, presets: update(current.presets ?? presets) }
			return intended
		})
		const problem = verifyLandedPresets(intended.presets, readLandedPresets())
		if (problem) throw new Error(problem)
	}

	/** 读磁盘上实际落地的 presets；读不到就返回 undefined（无法对账，不因此判失败）。 */
	function readLandedPresets() {
		const editor = ctx.get('configEditor')
		const id = ctx.fiber?.entry?.options?.id
		if (typeof editor?.configuration !== 'function' || id === undefined) return undefined
		try {
			const row = editor.configuration().find((item) => item?.entry?.options?.id === id)
			return row?.override?.presets
		} catch (error) {
			ctx.logger?.warn?.(`agent-presets: 写后对账读取失败，跳过对账：${String(error?.message ?? error)}`)
			return undefined
		}
	}

	/** 开关编排模式；presets 与其它插件配置原样保留。 */
	async function writeOrchestration(enabled) {
		return editConfig((current) => ({ ...current, orchestration: enabled }))
	}

	/** configEditor 负责校验、串行写入；保存后插件重启并重建注册。 */
	async function editConfig(update) {
		const editor = ctx.get('configEditor')
		const entry = ctx.fiber?.entry
		if (editor === undefined || entry === undefined) {
			throw new Error('当前 profile 无法保存配置（缺 configEditor 或插件 entry），请手动编辑 cordis.patch.yml。')
		}
		await editor.edit(entry, update)
	}
}

/**
 * 写后对账：意图写入的 presets 与磁盘上实际落地的 presets 是否一致。
 *
 * @param intended - 这次写入打算落地的 presets（已通过校验）。
 * @param landed - 从磁盘读回的 presets；undefined 表示读不到，无法对账。
 * @returns 一致或无法对账时返回 null；不一致时返回一句可读的问题描述。
 */
export function verifyLandedPresets(intended, landed) {
	if (!Array.isArray(intended)) return null
	if (landed === undefined || landed === null) return null
	if (stableStringify(intended) === stableStringify(landed)) return null
	const ids = (list) => list.map((item) => item?.id).join(', ')
	return `配置写入后对账失败：磁盘上实际是 ${landed.length} 份预设（${ids(landed)}），本次意图是 ${intended.length} 份（${ids(intended)}）。写入可能丢失，请重试一次。`
}

/** 键序无关的稳定序列化，避免 YAML 往返后键顺序不同造成误报。 */
function stableStringify(value) {
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
	if (value !== null && typeof value === 'object') {
		return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
	}
	return JSON.stringify(value)
}

/**
 * 读取当前宿主已注册的可用模型清单，供管理面板下拉选择。
 *
 * `llm` 为可选服务，不写进顶层 inject；读取失败或无可用路由时安全返回空数组，
 * 不影响插件和面板的其余功能。
 *
 * @param ctx - Cordis 上下文。
 */
export async function listAvailableModels(ctx) {
	const llm = ctx.get?.('llm')
	if (typeof llm?.listProviders !== 'function' || typeof llm?.listModels !== 'function') return []
	let providers
	try {
		providers = llm.listProviders()
	} catch {
		return []
	}
	if (!Array.isArray(providers)) return []
	const seen = new Set()
	const result = []
	for (const provider of providers) {
		const providerId = provider?.id
		if (typeof providerId !== 'string' || providerId === '') continue
		const providerName = typeof provider?.name === 'string' && provider.name !== '' ? provider.name : providerId
		let models
		try {
			models = await llm.listModels(providerId)
		} catch {
			continue
		}
		if (!Array.isArray(models)) continue
		const resolvedList = await Promise.all(models.map(async (model) => {
			const modelId = model?.id
			if (typeof modelId !== 'string' || modelId === '') return null
			const value = `${providerId}/${modelId}`
			if (seen.has(value)) return null
			seen.add(value)
			let reasoningEfforts = []
			let defaultReasoningEffort
			if (typeof llm.resolveModelInfo === 'function') {
				try {
					const info = await llm.resolveModelInfo(providerId, modelId)
					if (Array.isArray(info?.reasoning?.efforts)) {
						reasoningEfforts = info.reasoning.efforts
							.filter((e) => typeof e?.id === 'string' && e.id !== '')
							.map((e) => ({
								id: e.id,
								name: typeof e.name === 'string' && e.name !== '' ? e.name : e.id,
							}))
					}
					if (typeof info?.reasoning?.defaultEffort === 'string' && info.reasoning.defaultEffort !== '') {
						defaultReasoningEffort = info.reasoning.defaultEffort
					}
				} catch {
					// 单个模型详情解析失败不影响列表展示
				}
			}
			const item = {
				value,
				label: typeof model?.name === 'string' && model.name !== '' ? model.name : modelId,
				providerId,
				providerName,
				reasoningEfforts,
			}
			if (defaultReasoningEffort !== undefined) item.defaultReasoningEffort = defaultReasoningEffort
			return item
		}))
		for (const item of resolvedList) {
			if (item) result.push(item)
		}
	}
	return result
}

/**
 * 安全读取当前会话是否开启了智能体团队（Agent Teams）。
 *
 * `agentTeams` 为可选服务（不写进顶层 inject），且独立恢复的子会话可能因无在线根
 * 抛出 UNAUTHORIZED，这里统一兜底为 false，避免影响提示词组装。
 *
 * @param ctx - Cordis 上下文。
 * @param agent - 当前组装提示词的 Agent。
 */
function isTeamModeEnabled(ctx, agent) {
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
export function presetListText(enabled, orchestration = false, options = {}) {
	const { teamMode = false } = options
	const lines = [
		'# 预定义子智能体（Agent Presets）',
		'当用户要求新建或修改可复用的预设子智能体时，调用 `save_preset_agent` 保存（保存后立即生效并在「智能体预设」面板可见）。',
		'当用户明确要求删除某个预设时，调用 `delete_preset_agent`（删除不可撤销，只在用户明确要求时调用；只是暂时不用请改用 save_preset_agent 把 enabled 设为 false）。',
		'要一次保存多份预设时用 `save_preset_agents`（一次调用只写一次配置）。写配置会让插件重启，当前步骤手里的工具表随即失效，同一步骤里再调用保存、删除或派发都会报 unknown tool，下一个步骤才恢复；所以不要在同一步骤里连续调用写操作。',
	]
	if (enabled.length === 0) return lines.join('\n')
	lines.push(
		'派发独立任务时优先调用 `dispatch_preset_agent`，`preset_id` 从下面清单选，任务范围写进 `task_scope`；这些预设已封装好系统提示词、模型和工具，不要临时重复编写。',
		'当用户明确点名下方某个预设的名称或 ID 时，必须直接调用 `dispatch_preset_agent` 派发给对应预设执行，不要自己代劳。',
	)
	if (orchestration) {
		if (teamMode) {
			lines.push(
				'',
				'## 编排模式（已启用｜协同智能体团队）',
				'你是 Orchestrator（大管家）：主会话专注统筹、管任务板与验收汇总，复杂任务尽量拆单派给预设子智能体执行，不要自己包揽重活；简单任务不必强行编排。',
				'1. 先制定简短计划，用共享任务板（`team_task_*`）拆建任务，标明依赖关系与预期修改范围，避免多个子智能体同时改同一批文件，并明确最终验收标准。',
				'2. 独立且就绪的子任务要在同一批次并行调用多次 `dispatch_preset_agent`，不要等一个完成后才启动下一个；按下方预设的工具权限选对人。',
				'3. 每个 `task_scope` 必须自包含，写清目标、边界和交付形式；子智能体看不到主会话历史。',
				'4. 遇到补充要求或返工，优先用 `send_message` 找原执行子智能体接着处理，保持上下文连续性，不要动辄重开空白子智能体。',
				'5. 等关键结果返回后检查覆盖面、矛盾和失败项，更新任务板状态；必要时补派验证任务，再综合成最终答案。',
				'6. 不得把未返回或失败的结果说成已完成；部分失败时明确报告缺口。',
			)
		} else {
			lines.push(
				'',
				'## 编排模式（已启用）',
				'你是 Orchestrator（大管家）：主会话专注规划、盯进度与验收汇总，复杂任务尽量派给预设子智能体执行，不要自己包揽重活；简单任务不必强行编排。',
				'1. 先制定简短计划，拆出可独立完成的子任务，并明确最终验收标准。',
				'2. 独立子任务要在同一批次并行调用多次 `dispatch_preset_agent`，不要等一个完成后才启动下一个；按下方预设的工具权限选对人。',
				'3. 每个 `task_scope` 必须自包含，写清目标、边界和交付形式；子智能体看不到主会话历史。',
				'4. 遇到补充要求或返工，优先用 `send_message` 找原执行子智能体接着处理，保持上下文连续性，不要重复开空白子智能体。',
				'5. 等关键结果返回后检查覆盖面、矛盾和失败项；必要时补派验证任务，再综合成最终答案。',
				'6. 不得把未返回或失败的结果说成已完成；部分失败时明确报告缺口。',
			)
		}
	}
	lines.push('', '## 可用预设')
	for (const preset of enabled) {
		const toolsText = Array.isArray(preset.tools) && preset.tools.length > 0
			? preset.tools.join(', ')
			: '无（纯推理）'
		lines.push(`- ${preset.id}｜${preset.name}：${preset.description}（工具：${toolsText}）`)
	}
	return lines.join('\n')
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
				description: '可选指定模型，格式 provider/model；省略则继承主会话模型。',
			},
			reasoning_effort: {
				type: 'string',
				description: '可选思考强度（如 low / medium / high / max）；省略则跟随模型默认。',
			},
			enabled: {
				type: 'boolean',
				description: '是否启用，默认 true。',
			},
			overwrite: {
				type: 'boolean',
				description: '同 ID 已存在时是否覆盖更新，默认 false（新建保持 false 防误覆盖；修改已有预设传 true）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const id = args.id.trim()
			try {
				let existed = false
				let savedPreset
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
					const nextPresets = existed ? list.slice() : [...list, candidate]
					if (existed) nextPresets[index] = candidate
					const validated = validateConfig({ presets: nextPresets })
					if (validated.issues) {
						throw new Error(validated.issues.map((issue) => issue.message).join('；'))
					}
					savedPreset = validated.value.presets[existed ? index : validated.value.presets.length - 1]
					return validated.value.presets
				})
				return {
					ok: true,
					action: existed ? 'updated' : 'created',
					preset: {
						id: savedPreset.id,
						name: savedPreset.name,
						enabled: savedPreset.enabled,
						tools: savedPreset.tools ?? [],
					},
					message: existed
						? `已更新预设「${savedPreset.name}」（${savedPreset.id}），配置已立即生效。`
						: `已创建预设「${savedPreset.name}」（${savedPreset.id}），可在「智能体预设」面板查看，也可直接派发。`,
				}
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
			'若只是暂时不用，请改用 save_preset_agent 把 enabled 设为 false。',
		parameters: {
			id: {
				type: 'string',
				required: true,
				description: '要删除的预设短 ID，见系统提示词「预定义子智能体」清单。',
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
 * 为什么要它：写配置会让插件重启，宿主按「注册对象身份」校验当前步骤的工具表，
 * 所以同一步骤里第二次写操作必然报 unknown tool。逐个调 save_preset_agent
 * 会被这个机制卡住；把多份合成一次写入就绕开了。
 *
 * 整批校验、整批失败：任何一份不合法都不写配置，避免留下半截清单。
 *
 * @param writePresets - 串行写回配置的函数。
 */
export function buildSavePresetsTool(writePresets) {
	return {
		name: 'save_preset_agents',
		description:
			'一次新建或修改多个预设子智能体，整批校验后只写一次配置（插件只重启一次）。' +
			'同 ID 已存在时按 overwrite 决定是否覆盖；任一份不合法则整批不写入。' +
			'单份请用 save_preset_agent；需要批量导入或批量改提示词时用本工具。',
		parameters: {
			presets: {
				type: 'array',
				required: true,
				items: {
					type: 'object',
					properties: {
						id: { type: 'string', description: '预设短 ID（小写字母开头，仅含小写字母/数字/连字符）。' },
						name: { type: 'string', description: '预设显示名称。' },
						description: { type: 'string', description: '一句话用途说明。' },
						systemPrompt: { type: 'string', description: '子智能体的完整系统提示词。' },
						tools: { type: 'array', items: { type: 'string' }, description: '工具白名单，可选：' + KNOWN_TOOLS.join(', ') + '；空数组表示纯推理。' },
						model: { type: 'string', description: '可选模型，格式 provider/model；省略则继承主会话模型。' },
						reasoningEffort: { type: 'string', description: '可选思考强度（如 low / medium / high / max）。' },
						enabled: { type: 'boolean', description: '是否启用，默认 true。' },
						overwrite: { type: 'boolean', description: '同 ID 已存在时是否覆盖，默认 false。' },
					},
					required: ['id', 'name', 'description', 'systemPrompt'],
				},
				description: '要保存的预设列表。overwrite 为 true 时整批替换同 ID 的预设（不保留未提供的字段）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			const incoming = args.presets
			const summary = []
			try {
				await writePresets((current) => {
					const list = Array.isArray(current) ? current : []
					const next = list.slice()
					const seen = new Set()
					const issues = []
					incoming.forEach((raw, index) => {
						const id = typeof raw.id === 'string' ? raw.id.trim() : ''
						const at = `第 ${index + 1} 份`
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
						const candidate = {
							id,
							name: raw.name,
							description: raw.description,
							systemPrompt: raw.systemPrompt,
						}
						if (raw.enabled !== undefined) candidate.enabled = raw.enabled
						if (typeof raw.model === 'string' && raw.model.trim() !== '') candidate.model = raw.model.trim()
						if (typeof raw.reasoningEffort === 'string' && raw.reasoningEffort.trim() !== '') {
							candidate.reasoningEffort = raw.reasoningEffort.trim()
						}
						if (Array.isArray(raw.tools)) candidate.tools = raw.tools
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
 * 构造 dispatch_preset_agent 工具定义。
 *
 * @param ctx - 插件上下文（借它拿 subagents 服务）。
 * @param presets - 全部预设（含停用，报错时可提示"已停用"）。
 */
export function buildDispatchTool(ctx, presets) {
	return {
		name: 'dispatch_preset_agent',
		description:
			'按预定义模板派发子智能体。只需指定预设 ID 和本次任务范围，子智能体的系统提示词、模型、工具权限由预设决定。' +
			'调用立即返回子智能体名称与 Session ID，不等待执行结果；完成后会自动收到完成通知，' +
			'之后可用 send_message 继续沟通，或接入 Agent Teams 协作。子智能体是空白上下文，任务必须自包含。',
		parameters: {
			preset_id: {
				type: 'string',
				required: true,
				description: '预设 ID，见系统提示词「预定义子智能体」清单。',
			},
			task_scope: {
				type: 'string',
				required: true,
				description: '本次任务的具体范围或目标（例如要搜集的主题与边界）。子智能体看不到主会话历史，这里必须写完整。',
			},
			context: {
				type: 'string',
				description: '可选补充背景：主会话中子智能体需要知道的关键前提。省略则不传。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		// 每次调用只启动一个独立子智能体，无共享内存状态；和官方 subagent 一样，
		// 必须声明并发安全，Host 才会让同批次多个派发真正并行，否则会被串成 barrier。
		isConcurrencySafe: () => true,
		async execute(args, exec) {
			if (args.task_scope.trim() === '') {
				return { ok: false, code: 'invalid_task', message: 'task_scope 不能只包含空白，请写清本次任务范围。' }
			}
			const preset = presets.find((item) => item.id === args.preset_id)
			if (!preset) {
				return { ok: false, code: 'preset_not_found', message: `没有找到预设 ${JSON.stringify(args.preset_id)}，先看清单再派发。` }
			}
			if (preset.enabled === false) {
				return { ok: false, code: 'preset_disabled', message: `预设 ${preset.id} 已停用，请在面板启用后再派发。` }
			}
			const promptText = [
				'# 本次任务',
				args.task_scope,
				...(args.context ? ['', '# 背景信息', args.context] : []),
			].join('\n')
			try {
				const activation = await ctx.subagents.startActivation({
					provider: 'spawn', // 空白上下文子智能体；fork 不支持挂预设，已砍
					label: preset.name,
					prompt: [{ type: 'text', text: promptText }],
					parent: exec.agent,
					signal: exec.signal,
					delivery: 'parent', // 完成通知发给主会话
					maxDepth: ctx.subagents.resolveMaxDepth(), // 跟随 Host 当前设置，不绕过 0 / 1 限制
					agentPreset: presetKey(preset.id),
					agentOptions: agentOptionsOf(preset.model, preset.reasoningEffort),
				})
				return {
					ok: true,
					name: activation.name,
					sessionId: activation.childId,
					message: '子智能体已开始工作。完成后会自动收到通知；可用 send_message 按名称或 Session ID 沟通。',
				}
			} catch (error) {
				return { ok: false, code: 'dispatch_failed', message: String(error?.message ?? error) }
			}
		},
	}
}

/**
 * 预设的 "provider/model" + reasoningEffort → startActivation 的 agentOptions。
 *
 * 与校验同一条规则：第一个 / 之前是 provider，之后全部是 model；
 * model 名本身允许带斜杠（如 magpie/auto/kimi-k3.1-pro）。
 *
 * @param model - 可选的 "provider/model"；省略则继承父会话模型。
 * @param reasoningEffort - 可选的思考强度（如 low / high / max）。
 */
export function agentOptionsOf(model, reasoningEffort) {
	const options = {}
	if (typeof model === 'string' && model !== '') {
		const slash = model.indexOf('/')
		if (slash > 0 && slash < model.length - 1) {
			options.provider = model.slice(0, slash)
			options.model = model.slice(slash + 1)
		}
	}
	if (typeof reasoningEffort === 'string' && reasoningEffort.trim() !== '') {
		options.reasoningEffort = reasoningEffort.trim()
	}
	return Object.keys(options).length > 0 ? options : undefined
}
