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
 * @module dsh-agent-presets
 */

import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { discoverCapabilities } from './src/capabilities.js'
import { Config, KNOWN_TOOLS, ORCHESTRATION_POLICIES, PERSONA_MODES, RUNTIME_CONTEXT_MODES, validateConfig, validatePreset } from './src/config.js'
import { defineTool } from './src/define-tool.js'
import { createHotRegistrar } from './src/hot-registrar.js'
import { lintPreset } from './src/linter.js'
import { registerPanel } from './src/panel.js'
import { discoverSkills, resolveSkillDirs, resolveSkillsContent } from './src/skills.js'
import { createPresetStore } from './src/store.js'
import { buildPresetTeamRefsMap, compileTeamDispatchPlan, diagnoseTeamHealth, formatTeamCatalogLine, TEAM_MODES, validateTeam } from './src/teams.js'
import { createTelemetry } from './src/telemetry.js'
import { extractTemplateVars, renderTemplate } from './src/template.js'
import { buildPresetPlugins, classifyToolCapabilities, presetKey } from './src/tools-map.js'
import { buildWorkflowExecutionPlan, createWorkflowStore } from './src/workflows.js'

export { Config }

/** 这四个服务桌面 profile 一定有，硬依赖；tools / connection 走可选注入。 */
export const inject = ['agentPresets', 'subagents', 'systemPrompt', 'agents']

/** 把数组或动态读取函数统一包装为读取函数，兼顾热更新与老单测直传数组。 */
function asPresetReader(presetsOrGetter) {
	return typeof presetsOrGetter === 'function'
		? presetsOrGetter
		: () => (Array.isArray(presetsOrGetter) ? presetsOrGetter : [])
}

/** 安全读取 Cordis Context 或任意对象上的可选属性，防止严格代理抛错。 */
function safeProp(obj, key) {
	if (!obj) return undefined
	try {
		return obj[key]
	} catch {
		return undefined
	}
}

/**
 * 解析存储模式与目录：
 * - storageMode='config'：显式使用旧版 cordis.patch.yml 模式；
 * - storageMode='files' / 指定 storageDir / 环境变量 / 宿主提供可写 baseDir /
 *   真实 DSH 宿主上下文（存在 `~/.dsh` 且具备 Cordis `root` 或 `connection` 服务）：
 *   启用零重启 Markdown 分层热存储（默认落盘 `~/.dsh/agent-presets`）；
 * - 其余（如无目录上下文的极简测试桩）：回退 legacy config 模式，绝不误写用户真实主目录。
 */
export function resolveStorageOptions(ctx, config) {
	if (config?.storageMode === 'config') return { mode: 'config' }
	const envDir = typeof process.env.DSH_AGENT_PRESETS_DIR === 'string' && process.env.DSH_AGENT_PRESETS_DIR.trim() !== ''
		? process.env.DSH_AGENT_PRESETS_DIR.trim()
		: null
	const rawBaseDir = safeProp(ctx, 'baseDir') ?? safeProp(safeProp(ctx, 'root'), 'baseDir')
	const candidateBaseDir = typeof rawBaseDir === 'string' && rawBaseDir.trim() !== '' ? rawBaseDir.trim() : null
	// Electron 打包环境下 baseDir 可能落在只读的 app.asar 内，自动跳过只读归档目录
	const baseDir = candidateBaseDir && !candidateBaseDir.toLowerCase().includes('.asar') ? candidateBaseDir : null

	let dshHome = null
	try {
		const home = homedir()
		if (home) dshHome = join(home, '.dsh')
	} catch {
		dshHome = null
	}
	const isLiveDshHost = Boolean(safeProp(ctx, 'root') || ctx?.get?.('connection'))
	const autoDshDir = isLiveDshHost && dshHome && existsSync(dshHome)
		? join(dshHome, 'agent-presets')
		: null

	const explicitFiles = config?.storageMode === 'files'
	const userDir = config?.storageDir
		|| envDir
		|| (baseDir ? join(baseDir, 'agent-presets') : null)
		|| (explicitFiles && dshHome ? join(dshHome, 'agent-presets') : null)
		|| autoDshDir

	if (!userDir) return { mode: 'config' }

	const rawWs = safeProp(ctx, 'workspaceDir')
	const rawCwd = safeProp(ctx, 'cwd')
	const ctxWorkspace = (typeof rawWs === 'string' && rawWs.trim() !== '')
		? join(rawWs.trim(), '.dsh', 'presets')
		: ((typeof rawCwd === 'string' && rawCwd.trim() !== '') ? join(rawCwd.trim(), '.dsh', 'presets') : null)
	const workspaceDir = config?.workspaceDir || ctxWorkspace || null
	return { mode: 'files', userDir, workspaceDir }
}

/**
 * 插件入口。config 已被 Standard Schema 校验。
 *
 * @param ctx - Cordis 上下文。
 * @param config - 校验后的插件配置。
 */
export function apply(ctx, config) {
	const initialPresets = config.presets ?? []
	const initialOrchestration = config.orchestration === true
	const initialPolicy = config.orchestrationPolicy || 'balanced'
	const initialCustomPrompt = config.customOrchestrationPrompt || ''
	const storageSpec = resolveStorageOptions(ctx, config)

	let store = null
	if (storageSpec.mode === 'files') {
		try {
			store = createPresetStore({
				userDir: storageSpec.userDir,
				workspaceDir: storageSpec.workspaceDir,
				legacyPresets: initialPresets,
				legacyOrchestration: initialOrchestration,
				legacyOrchestrationPolicy: initialPolicy,
				legacyCustomOrchestrationPrompt: initialCustomPrompt,
				logger: ctx.logger,
			})
		} catch (error) {
			ctx.logger?.warn?.(`agent-presets: 初始化文件存储失败，自动回退配置模式：${String(error?.message ?? error)}`)
			store = null
		}
	}

	const storageMode = store ? 'files' : 'config'
	let telemetry
	try {
		telemetry = createTelemetry({ dir: store?.userDir ?? null })
	} catch {
		telemetry = createTelemetry()
	}
	let workflowStore
	try {
		workflowStore = createWorkflowStore({ dir: store?.userDir ?? null })
	} catch {
		workflowStore = createWorkflowStore()
	}
	const readPresets = () => (store ? store.getAll() : initialPresets)
	const readEnabled = () => readPresets().filter((preset) => preset.enabled !== false)
	let memoryTeams = []
	const readTeams = () => (store ? store.getTeams() : memoryTeams)
	const readEnabledTeams = () => readTeams().filter((team) => team.enabled !== false)
	const readTeamMetaMap = () => (store ? store.getTeamMetaMap() : {})
	const readPresetTeamRefs = () => (store ? store.getPresetTeamRefsMap() : buildPresetTeamRefsMap(memoryTeams))
	const readTeamHealthMap = () => {
		const allP = readPresets()
		const map = {}
		for (const team of readTeams()) {
			map[team.id] = diagnoseTeamHealth(team, allP)
		}
		return map
	}
	const fallbackSkillDirs = resolveSkillDirs({
		workspaceDir: storageSpec.workspaceDir,
	})
	const listSkills = () => (store ? store.listSkills() : discoverSkills(fallbackSkillDirs))
	const resolveSkills = (ids) => (store ? store.resolveSkills(ids) : resolveSkillsContent(ids, fallbackSkillDirs))

	async function writeTeams(update, writeOptions) {
		if (store) {
			await store.mutateTeams(update, writeOptions)
			return
		}
		const nextRaw = update(memoryTeams.map((t) => structuredClone(t)))
		if (!Array.isArray(nextRaw)) throw new Error('teams 必须是数组')
		const seen = new Set()
		const valid = []
		for (const item of nextRaw) {
			const checked = validateTeam(item, seen)
			if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
			valid.push(checked.value)
		}
		memoryTeams = valid
	}

	const readOrchestration = () => (store ? store.getOrchestration() : initialOrchestration)
	const readPolicy = () => (store ? store.getOrchestrationPolicy() : initialPolicy)
	const readCustomPrompt = () => (store ? store.getCustomOrchestrationPrompt() : initialCustomPrompt)
	const readPresetMeta = (id) => (store ? store.getMeta(id) : undefined)
	const getAvailableModels = createModelCache(ctx)

	// ── 1. 把启用的预设注册成真正的 agent preset（支持增量热更新与 Skill 注入）──
	// HotPresetRegistrar 维护按 ID 的活跃注册表：文件存储模式下变更只增量替换
	// 受影响的 preset，无需重启插件；清理时同样严格等待 pending 注册完成。
	const hotRegistrar = createHotRegistrar(ctx, { resolveSkills })
	if (store) {
		store.setOnChange((nextPresets) => hotRegistrar.sync(nextPresets))
	}
	ctx.effect(() => {
		hotRegistrar.sync(readPresets())
		return () => hotRegistrar.disposeAll()
	}, 'agent-presets: hot preset registrar')

	if (store) {
		ctx.effect(() => store.startWatching(), 'agent-presets: file watcher')
	}

	// ── 2. 主会话发现：提示词里注入精简清单（不含完整 systemPrompt）────
	// text() 动态读取实时清单：热存储模式下增删改下一轮立即反映，无需重启插件。
	ctx.effect(
		() => ctx.systemPrompt.section({
			name: 'agent-presets:presets',
			order: 850,
			interpolate: false,
			text: (params) => {
				if (params?.agent?.session?.header?.origin === 'subagent') return ''
				const enabledList = readEnabled()
				return presetListText(enabledList, readOrchestration(), {
					teamMode: isTeamModeEnabled(ctx, params?.agent),
					storageMode,
					orchestrationPolicy: readPolicy(),
					customOrchestrationPrompt: readCustomPrompt(),
					telemetryStats: telemetry.getStatsMap(enabledList.map((p) => p.id)),
					teams: readEnabledTeams(),
					workflows: workflowStore.list().filter((w) => w.enabled !== false),
				})
			},
		}),
		'agent-presets: preset list section',
	)

	// ── 3. 派发与管理工具：仅给主会话（根 Agent），子 Agent 不挂 ─────────
	// 实测结论（soul 同款教训）：只在全局 tools 注册，agent 看不到工具，
	// 必须在 agent/created 时镜像到 agent.ctx 才真正可用。两份都注册：
	// 全局那份给 standalone/programmatic 调用，agent 那份给模型。
	const allTools = [
		defineTool(buildDispatchTool(ctx, readPresets, telemetry)),
		defineTool(buildDispatchTeamTool(ctx, readTeams, readPresets, telemetry)),
		defineTool(buildManageTeamsTool(readTeams, writeTeams, readPresets)),
		defineTool(buildListPresetsTool(readPresets, readPresetMeta, telemetry)),
		defineTool(buildGetPresetTool(readPresets, readPresetMeta, telemetry)),
		defineTool(buildSavePresetTool(writePresets)),
		defineTool(buildDeletePresetTool(writePresets)),
		defineTool(buildSavePresetsTool(writePresets)),
		defineTool(buildPatchPresetsTool(writePresets)),
		defineTool(buildPresetHistoryTool(store)),
		defineTool(buildWorkflowTool(ctx, workflowStore, readPresets, telemetry)),
	]
	ctx.inject(['tools'], (scope) => {
		scope.effect(() => {
			const offs = []
			try {
				for (const tool of allTools) {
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
			// 得到派发或管理预设工具。created 阶段 Activation 尚未建立，不能用 rootOf()。
			if (!agent || agent.session?.header?.origin === 'subagent' || agentDisposers.has(agent.id)) return
			const agentCtx = agent.ctx
			if (!agentCtx || typeof agentCtx.tools?.register !== 'function') return
			// 同样不能冒泡，理由同全局注册：插件整体 FAILED 比少一个工具严重得多。
			try {
				const dispose = agentCtx.effect(() => {
					const offs = []
					try {
						for (const tool of allTools) {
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
				getPresets: readPresets,
				getOrchestration: readOrchestration,
				getOrchestrationPolicy: readPolicy,
				getCustomOrchestrationPrompt: readCustomPrompt,
				getAvailableModels,
				getCapabilities: () => discoverCapabilities(ctx, {
					workspaceRoot: store?.workspaceDir ? dirname(dirname(store.workspaceDir)) : undefined,
					scanLocalFiles: true,
				}),
				getStorageMode: () => storageMode,
				getPresetMeta: () => (store ? store.getMetaMap() : {}),
				getTelemetry: () => telemetry.getStatsMap(readPresets().map((p) => p.id)),
				clearTelemetry: () => telemetry.clear(),
				listWorkflows: () => workflowStore.list(),
				saveWorkflow: (wf, opts) => workflowStore.upsert(wf, opts),
				deleteWorkflow: (id) => workflowStore.remove(id),
				getTeams: readTeams,
				getTeamMeta: readTeamMetaMap,
				getTeamHealth: readTeamHealthMap,
				getPresetTeamRefs: readPresetTeamRefs,
				writeTeams,
				listSkills,
				isWorkspaceAvailable: () => Boolean(store?.workspaceDir),
				testRun: (req) => runPresetPlayground(ctx, req, readPresets(), { resolveSkills }),
				writePresets,
				writeOrchestration,
				...(store ? {
					listHistory: (id) => store.listHistory(id),
					rollback: (id, versionId, scopeHint) => store.rollback(id, versionId, scopeHint),
					listTrash: () => store.listTrash(),
					restoreTrash: (trashId, opts) => store.restoreTrash(trashId, opts),
					purgeTrash: (trashId) => store.purgeTrash(trashId),
				} : {}),
			}),
			'agent-presets: panel route',
		)
	})

	/**
	 * 在串行写回调里基于最新 presets 计算下一份清单，避免并发覆盖。
	 *
	 * - 文件存储模式：走原子写盘 + 读回校验 + 增量热同步（零重启，不失效工具）；
	 * - 旧配置模式：走 configEditor + verifyLandedPresets 写后对账。
	 */
	async function writePresets(update, writeOptions) {
		if (store) {
			await store.mutatePresets(update, writeOptions)
			return
		}
		let intended
		await editConfig((current) => {
			// 首次保存时 patch 可能还没显式写 presets，回退到当前生效的默认清单。
			intended = { ...current, presets: update(current.presets ?? initialPresets) }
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

	/** 开关编排模式与策略；presets 与其它插件配置原样保留。 */
	async function writeOrchestration(enabled, policyOptions = {}) {
		if (store) {
			await store.writeOrchestration(enabled, policyOptions)
			return
		}
		return editConfig((current) => {
			const next = { ...current, orchestration: enabled }
			if (typeof policyOptions.policy === 'string' && ORCHESTRATION_POLICIES.includes(policyOptions.policy)) {
				next.orchestrationPolicy = policyOptions.policy
			}
			if (typeof policyOptions.customPrompt === 'string') {
				if (policyOptions.customPrompt.trim() === '') delete next.customOrchestrationPrompt
				else next.customOrchestrationPrompt = policyOptions.customPrompt.trim()
			}
			return next
		})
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

/** 带自动清理定时器的异步超时包装，避免慢 Provider 挂死事件循环或阻塞面板首屏。 */
async function withTimeout(promise, timeoutMs, fallback) {
	if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
		try {
			return await promise
		} catch {
			return fallback
		}
	}
	let timer
	try {
		return await Promise.race([
			Promise.resolve(promise),
			new Promise((resolve) => {
				timer = setTimeout(() => resolve(fallback), timeoutMs)
			}),
		])
	} catch {
		return fallback
	} finally {
		if (timer !== undefined) clearTimeout(timer)
	}
}

/**
 * 读取当前宿主已注册的可用模型清单，供管理面板下拉选择。
 *
 * `llm` 为可选服务，不写进顶层 inject；多 Provider 并发拉取并带单点超时隔离，
 * 单个慢或异常 Provider 不拖垮整个面板首屏。
 *
 * @param ctx - Cordis 上下文。
 * @param options - `{ timeoutMs?: number }`，默认每个异步查询 3000ms。
 */
export async function listAvailableModels(ctx, options = {}) {
	const timeoutMs = Number.isFinite(options?.timeoutMs) ? options.timeoutMs : 3000
	const llm = ctx.get?.('llm')
	if (typeof llm?.listProviders !== 'function' || typeof llm?.listModels !== 'function') return []
	let providers
	try {
		providers = llm.listProviders()
	} catch {
		return []
	}
	if (!Array.isArray(providers)) return []

	const perProvider = await Promise.all(providers.map(async (provider) => {
		const providerId = provider?.id
		if (typeof providerId !== 'string' || providerId === '') return []
		const providerName = typeof provider?.name === 'string' && provider.name !== '' ? provider.name : providerId
		const models = await withTimeout(
			Promise.resolve().then(() => llm.listModels(providerId)),
			timeoutMs,
			null,
		)
		if (!Array.isArray(models)) return []
		const resolvedList = await Promise.all(models.map(async (model) => {
			const modelId = model?.id
			if (typeof modelId !== 'string' || modelId === '') return null
			const value = `${providerId}/${modelId}`
			let reasoningEfforts = []
			let defaultReasoningEffort
			if (typeof llm.resolveModelInfo === 'function') {
				const info = await withTimeout(
					Promise.resolve().then(() => llm.resolveModelInfo(providerId, modelId)),
					timeoutMs,
					null,
				)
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
		return resolvedList.filter(Boolean)
	}))

	const seen = new Set()
	const result = []
	for (const list of perProvider) {
		for (const item of list) {
			if (seen.has(item.value)) continue
			seen.add(item.value)
			result.push(item)
		}
	}
	return result
}

/**
 * 带 TTL 缓存与并发去重的模型列表读取器，防止面板每次刷新重复拉取模型元数据。
 *
 * @param ctx - Cordis 上下文。
 * @param options - `{ ttlMs?: number, timeoutMs?: number, now?: () => number }`。
 */
export function createModelCache(ctx, options = {}) {
	const ttlMs = Number.isFinite(options?.ttlMs) ? options.ttlMs : 60_000
	const timeoutMs = Number.isFinite(options?.timeoutMs) ? options.timeoutMs : 3000
	const now = typeof options?.now === 'function' ? options.now : () => Date.now()
	let cached = null
	let cachedAt = 0
	let inflight = null

	return async function getAvailableModels(req = {}) {
		const forceRefresh = req?.forceRefresh === true
		if (!forceRefresh && cached !== null && (now() - cachedAt) < ttlMs) {
			return cached
		}
		if (!forceRefresh && inflight) {
			return inflight
		}
		const pending = listAvailableModels(ctx, { timeoutMs }).then((list) => {
			cached = list
			cachedAt = now()
			if (inflight === pending) inflight = null
			return list
		}, () => {
			if (inflight === pending) inflight = null
			return cached ?? []
		})
		inflight = pending
		return pending
	}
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
/** 格式化单条预设清单行。 */
function formatPresetCatalogLine(preset) {
	const toolsText = Array.isArray(preset.tools) && preset.tools.length > 0
		? preset.tools.join(', ')
		: '无（纯推理）'
	const caps = classifyToolCapabilities(preset.tools, preset.mcp)
	const capsText = caps.length > 0 ? ` [${caps.join('+')}]` : ''
	const tagsText = Array.isArray(preset.tags) && preset.tags.length > 0
		? ` ${preset.tags.map((t) => `#${t}`).join(' ')}`
		: ''
	const vars = extractTemplateVars((preset.systemPrompt || '') + '\n' + (preset.outputContract || ''))
	const varsText = vars.length > 0
		? ` {vars: ${vars.map((v) => (v.required ? v.name : `${v.name}?`)).join(', ')}}`
		: ''
	const skillsText = Array.isArray(preset.skills) && preset.skills.length > 0
		? ` [Skills: ${preset.skills.join(', ')}]`
		: ''
	const pinMark = preset.pinned === true ? '★ ' : ''
	return `- ${pinMark}${preset.id}｜${preset.name}：${preset.description}${capsText}${skillsText}${tagsText}${varsText}（工具：${toolsText}）`
}

/**
 * 精简清单与可选编排约束：完整 systemPrompt 仍只留在执行预设里。
 *
 * - 支持四种编排策略（balanced / strict-review / parallel-explore / custom）；
 * - 启用预设数超过 compactThreshold（默认 15）时自动切换两级渐进式发现：
 *   仅常驻置顶 + 高频核心预设（最多 10 个）与标签聚合索引，其余按需用 `list_preset_agents` 召回，省 60%+ Token。
 *
 * @param enabled - 已启用的预设。
 * @param orchestration - 是否让主会话按 Orchestrator 方式工作。
 * @param options - 可选项：`teamMode`, `storageMode`, `orchestrationPolicy`, `customOrchestrationPrompt`, `telemetryStats`, `workflows`, `compactThreshold`。
 */
export function presetListText(enabled, orchestration = false, options = {}) {
	const {
		teamMode = false,
		storageMode = 'config',
		orchestrationPolicy = 'balanced',
		customOrchestrationPrompt = '',
		telemetryStats = null,
		teams = [],
		workflows = [],
		compactThreshold = 15,
	} = options
	const writeNote = storageMode === 'files'
		? '当前已启用零重启热存储：新建、修改、批量更新与删除均即时热生效，不重启插件、不失效工具，可在同一步骤里保存后立即派发；覆盖前自动留存历史版本、删除移入回收站，可用 `preset_history` 查看、回滚或恢复。'
		: '要一次新建或整批重写多份预设时用 `save_preset_agents`（一次调用只写一次配置）。写配置会让插件重启，当前步骤手里的工具表随即失效，同一步骤里再调用保存、删除或派发都会报 unknown tool，下一个步骤才恢复；所以不要在同一步骤里连续调用写操作。'
	const lines = [
		'# 预定义子智能体（Agent Presets）',
		'查看全部预设（含已停用预设、模型与标签摘要）调用 `list_preset_agents`；要读取某份预设的完整系统提示词以便审阅或优化时，调用 `get_preset_agent`。',
		'当用户要求新建或修改可复用的预设子智能体时，调用 `save_preset_agent` 保存（保存后立即生效并在「智能体预设」面板可见）。',
		'要批量调整多份预设的个别字段（如统一换模型、改思考强度、批量启停或增减工具/标签）时，优先用 `patch_preset_agents`（无需重写系统提示词）。',
		'当用户明确要求删除某个预设时，调用 `delete_preset_agent`（只是暂时不用请改用 save_preset_agent 或 patch_preset_agents 把 enabled 设为 false）。',
		writeNote,
	]
	if (enabled.length === 0) return lines.join('\n')
	lines.push(
		'派发独立任务时优先调用 `dispatch_preset_agent`，`preset_id` 从下面清单选，任务范围写进 `task_scope`；并行派发多个同预设子任务时建议传 `task_label` 方便区分；这些预设已封装好系统提示词、模型和工具，不要临时重复编写。',
		'当用户明确点名下方某个预设的名称或 ID 时，必须直接调用 `dispatch_preset_agent` 派发给对应预设执行，不要自己代劳。',
	)
	if (orchestration) {
		const heading = teamMode ? '## 编排模式（已启用｜协同智能体团队）' : '## 编排模式（已启用）'
		if (orchestrationPolicy === 'custom' && typeof customOrchestrationPrompt === 'string' && customOrchestrationPrompt.trim() !== '') {
			lines.push('', heading, customOrchestrationPrompt.trim())
		} else if (orchestrationPolicy === 'strict-review') {
			lines.push(
				'',
				heading,
				'你是严格门控型 Orchestrator：任何代码或文档变更必须走「规划拆单 → 独立实现 → 独立审查/测试验收」三道门禁，禁止未经独立验收直接宣称完成；简单问答不必强行编排。',
				teamMode
					? '1. 用共享任务板（`team_task_*`）建立含依赖链的任务：实现任务完成后才解锁审查与测试任务，并标明文件修改边界。'
					: '1. 先拆出规划、实现与独立验证阶段，明确验收标准后再派发。',
				'2. 同一波次内无依赖的子任务并行调用 `dispatch_preset_agent`（带清晰 `task_label`）；优先给审查/验证任务选择只读或测试专用预设。',
				'3. 审查发现阻断项时，优先用 `send_message` 续派原实现者返工并再次验收；未通过不得宣称完成。',
			)
		} else if (orchestrationPolicy === 'parallel-explore') {
			lines.push(
				'',
				heading,
				'你是并行探索型 Orchestrator：面对开放性调研、架构选型或复杂排障，主动并行派发多视角专家（如调研 + 架构 + 挑刺审校），汇总对比权衡后再收敛结论。',
				teamMode
					? '1. 在共享任务板（`team_task_*`）创建并行探索子任务，明确各视角边界，避免重复劳动。'
					: '1. 拆出 2-4 个互补视角，同一批次并行调用 `dispatch_preset_agent`（附带明确 `task_label`）。',
				'2. 等全部视角返回后交叉比对分歧与盲区，必要时用 `send_message` 追问证据，最后综合输出带权衡矩阵的结论。',
				'3. 不得把未返回或失败的视角说成已完成，清晰标出缺口。',
			)
		} else {
			// 默认高信号 5 条编排短规则：清晰分流、优先整队拉起、并行与写边界隔离、原人返工、自动协同原生智能体团队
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
	}

	if (enabled.length > compactThreshold) {
		// 两级渐进式发现：置顶优先 + 历史派发量高的优先，常驻最多 10 份核心预设，其余走标签目录按需召回。
		const maxCore = Math.min(10, compactThreshold)
		const ranked = enabled
			.map((preset, index) => ({
				preset,
				index,
				pinned: preset.pinned === true ? 1 : 0,
				hits: telemetryStats?.[preset.id]?.dispatches ?? 0,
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
			.map(([tag, count]) => `#${tag}(${count})`)
		if (untagged > 0) indexParts.push(`未分类(${untagged})`)

		lines.push('', `## 可用预设（共 ${enabled.length} 个｜渐进式发现：常驻核心 ${core.length} 个，其余 ${omittedCount} 个请用 list_preset_agents 按需检索）`)
		for (const preset of core) {
			lines.push(formatPresetCatalogLine(preset))
		}
		lines.push(`- 更多预设标签索引：${indexParts.join(' · ')}（调用 \`list_preset_agents({ tag / query })\` 即可秒查）`)
	} else {
		lines.push('', '## 可用预设')
		for (const preset of enabled) {
			lines.push(formatPresetCatalogLine(preset))
		}
	}

	if (Array.isArray(teams) && teams.length > 0) {
		lines.push('', '## 可用预设团队（调用 `dispatch_preset_team` 一键拉起全队，成员管理用 `manage_preset_teams`）')
		for (const team of teams) {
			lines.push(formatTeamCatalogLine(team, enabled))
		}
	} else if (Array.isArray(workflows) && workflows.length > 0) {
		lines.push('', '## 可用多智能体编排剧本（调用 `preset_workflow` 查看计划或一键启动首波）')
		for (const wf of workflows) {
			const stageText = (wf.stages || []).map((s) => `${s.id}[${(s.presets || []).join('+')}]`).join(' → ')
			lines.push(`- ${wf.id}｜${wf.name}：${wf.description}（流程：${stageText}）`)
		}
	}
	return lines.join('\n')
}

/** 序列化单个预设的摘要视图（不含完整 systemPrompt，节省主会话上下文）。 */
function summarizePreset(preset, meta, stats) {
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

/**
 * 构造 preset_history 工具定义：查看预设历史版本、一键回滚、查看回收站并恢复误删预设。
 *
 * @param store - 文件存储实例（传统 cordis.patch.yml 模式下为 null）。
 */
export function buildPresetHistoryTool(store) {
	return {
		name: 'preset_history',
		description:
			'管理预设的历史版本与回收站（文件存储模式下可用）：查看某份预设的历史快照（list）、回滚到指定版本（rollback）、' +
			'列出回收站中的已删除预设（list_trash）以及恢复已删除预设（restore）。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'rollback', 'list_trash', 'restore'],
				description: '操作类型：list（查看预设历史）、rollback（回滚版本）、list_trash（查看回收站）、restore（恢复已删预设）。',
			},
			id: {
				type: 'string',
				description: '预设短 ID（action 为 list / rollback 时必填）。',
			},
			version_id: {
				type: 'string',
				description: '要回滚到的版本号（action 为 rollback 时必填，来自 list 返回）。',
			},
			trash_id: {
				type: 'string',
				description: '要恢复的回收站记录 ID（action 为 restore 时必填，来自 list_trash 返回）。',
			},
			overwrite: {
				type: 'boolean',
				description: 'action 为 restore 且同 ID 预设已存在时是否覆盖恢复，默认 false。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			if (!store) {
				return {
					ok: false,
					code: 'unsupported_mode',
					message: '当前运行在传统 cordis.patch.yml 配置模式，历史版本与回收站需要启用文件存储模式（storageMode: "files"）。',
				}
			}
			try {
				if (args.action === 'list') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					if (id === '') return { ok: false, code: 'invalid_id', message: 'list 需要提供非空预设 id。' }
					const versions = store.listHistory(id)
					return { ok: true, id, count: versions.length, versions }
				}
				if (args.action === 'rollback') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const versionId = typeof args.version_id === 'string' ? args.version_id.trim() : ''
					if (id === '' || versionId === '') {
						return { ok: false, code: 'invalid_args', message: 'rollback 需要同时提供 id 与 version_id。' }
					}
					const restored = await store.rollback(id, versionId)
					return {
						ok: true,
						action: 'rolled_back',
						preset: summarizePreset(restored, store.getMeta(restored.id)),
						message: `已将预设「${restored.name}」（${restored.id}）回滚至版本 ${versionId}，已热生效。`,
					}
				}
				if (args.action === 'list_trash') {
					const items = store.listTrash()
					return { ok: true, count: items.length, items }
				}
				if (args.action === 'restore') {
					const trashId = typeof args.trash_id === 'string' ? args.trash_id.trim() : ''
					if (trashId === '') return { ok: false, code: 'invalid_args', message: 'restore 需要提供 trash_id。' }
					const restored = await store.restoreTrash(trashId, { overwrite: args.overwrite === true })
					if (restored && restored.kind === 'team') {
						return {
							ok: true,
							action: 'restored',
							kind: 'team',
							team: restored.team,
							message: `已从回收站恢复预设团队「${restored.team.name}」（${restored.team.id}），已热生效。`,
						}
					}
					return {
						ok: true,
						action: 'restored',
						kind: 'preset',
						preset: summarizePreset(restored, store.getMeta(restored.id)),
						message: `已从回收站恢复预设「${restored.name}」（${restored.id}），已热生效。`,
					}
				}
				return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			} catch (error) {
				return { ok: false, code: 'history_failed', message: String(error?.message ?? error) }
			}
		},
	}
}

/**
 * 构造 preset_workflow 工具定义：管理并执行多智能体编排剧本（Workflow / Playbook）。
 *
 * @param ctx - 插件上下文。
 * @param workflowStore - 工作流存储实例。
 * @param presetsOrGetter - 预设清单或读取函数。
 * @param telemetry - 可选遥测记录器。
 */
export function buildWorkflowTool(ctx, workflowStore, presetsOrGetter, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'preset_workflow',
		description:
			'管理与运行可复用的多智能体编排剧本（Workflow / Playbook）：查看全部剧本（list）、读取详情（get）、保存新剧本（save）、删除剧本（delete）、' +
			'以及按目标编译拓扑波次执行计划（plan，可选 launch_first_wave: true 立即并行派发第一波子智能体）。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'get', 'save', 'delete', 'plan'],
				description: '操作类型：list / get / save / delete / plan。',
			},
			id: {
				type: 'string',
				description: '工作流 ID（get / delete / plan 时必填；save 时也可放在 workflow.id）。',
			},
			workflow: {
				type: 'object',
				properties: {
					id: { type: 'string' },
					name: { type: 'string' },
					description: { type: 'string' },
					enabled: { type: 'boolean' },
					stages: {
						type: 'array',
						minItems: 1,
						items: {
							type: 'object',
							properties: {
								id: { type: 'string' },
								presets: { type: 'array', minItems: 1, items: { type: 'string' } },
								goal: { type: 'string' },
								dependsOn: { type: 'array', items: { type: 'string' } },
								parallel: { type: 'boolean' },
							},
							required: ['id', 'presets', 'goal'],
						},
					},
				},
				required: ['id', 'name', 'description', 'stages'],
				description: 'action 为 save 时要保存的工作流定义（含 stages DAG 阶段）。',
			},
			overwrite: {
				type: 'boolean',
				description: 'action 为 save 且同 ID 已存在时是否覆盖，默认 false。',
			},
			goal: {
				type: 'string',
				description: 'action 为 plan 时的总体任务目标，会注入到每个阶段的派发指令中。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: 'action 为 plan 时传递给阶段目标与预设模板的变量键值表。',
			},
			launch_first_wave: {
				type: 'boolean',
				description: 'action 为 plan 时是否立即并行派发第 1 波全部子智能体，默认 false（仅输出执行计划）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args, exec) {
			try {
				if (args.action === 'list') {
					const list = workflowStore.list()
					return { ok: true, count: list.length, workflows: list }
				}
				if (args.action === 'get') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const wf = workflowStore.get(id)
					if (!wf) return { ok: false, code: 'workflow_not_found', message: `找不到工作流 ${JSON.stringify(id)}。` }
					return { ok: true, workflow: wf }
				}
				if (args.action === 'save') {
					if (!args.workflow) return { ok: false, code: 'invalid_workflow', message: 'save 需要提供 workflow 对象。' }
					const res = workflowStore.upsert(args.workflow, { overwrite: args.overwrite === true })
					return {
						ok: true,
						...res,
						message: `已保存多智能体工作流「${res.workflow.name}」（${res.workflow.id}），共 ${res.workflow.stages.length} 个阶段。`,
					}
				}
				if (args.action === 'delete') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const removed = workflowStore.remove(id)
					return { ok: true, action: 'deleted', id: removed.id, message: `已删除工作流「${removed.name}」（${removed.id}）。` }
				}
				if (args.action === 'plan') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const wf = workflowStore.get(id)
					if (!wf) return { ok: false, code: 'workflow_not_found', message: `找不到工作流 ${JSON.stringify(id)}。` }
					const allPresets = readPresets()
					const plan = buildWorkflowExecutionPlan(wf, allPresets, args.goal || '', args.vars || {})
					if (!plan.ok) return plan
					if (args.launch_first_wave !== true) {
						return {
							...plan,
							message: `已生成 ${plan.totalWaves} 个波次的执行计划；可按波次并行调用 dispatch_preset_agent，或重调并传 launch_first_wave: true 立即启动第 1 波。`,
						}
					}
					const firstWave = plan.waves[0]
					const dispatchList = firstWave ? firstWave.stages.flatMap((s) => s.dispatches) : []
					const launched = await Promise.all(dispatchList.map(async (item) => {
						const preset = allPresets.find((p) => p.id === item.preset_id)
						const compiled = compileDispatchTask(preset, {
							task_scope: item.task_scope,
							task_label: item.task_label,
							vars: args.vars,
						})
						if (!compiled.ok) return { preset_id: item.preset_id, ok: false, message: compiled.message }
						const startedAt = Date.now()
						try {
							const activation = await ctx.subagents.startActivation({
								provider: 'spawn',
								label: compiled.label,
								prompt: [{ type: 'text', text: compiled.promptText }],
								parent: exec?.agent,
								signal: exec?.signal,
								delivery: 'parent',
								maxDepth: ctx.subagents.resolveMaxDepth(),
								agentPreset: presetKey(preset.id),
								agentOptions: compiled.agentOptions,
							})
							telemetry?.record({
								presetId: preset.id,
								status: 'ok',
								durationMs: Date.now() - startedAt,
								label: compiled.label,
								model: preset.model,
								taskPreview: item.task_scope,
							})
							return { preset_id: item.preset_id, ok: true, name: activation.name, sessionId: activation.childId }
						} catch (error) {
							telemetry?.record({
								presetId: preset.id,
								status: 'failed',
								durationMs: Date.now() - startedAt,
								label: compiled.label,
								errorCode: 'dispatch_failed',
								taskPreview: item.task_scope,
							})
							return { preset_id: item.preset_id, ok: false, message: String(error?.message ?? error) }
						}
					}))
					return {
						...plan,
						launchedFirstWave: launched,
						message: `已并行启动第 1 波 ${launched.filter((x) => x.ok).length}/${launched.length} 个子智能体；待其完成后继续按后续波次派发。`,
					}
				}
				return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			} catch (error) {
				return { ok: false, code: 'workflow_failed', message: String(error?.message ?? error) }
			}
		},
	}
}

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
				const startedAt = Date.now()
				try {
					const activation = await ctx.subagents.startActivation({
						provider: 'spawn',
						label: compiled.label,
						prompt: [{ type: 'text', text: compiled.promptText }],
						parent: exec?.agent,
						signal: exec?.signal,
						delivery: 'parent',
						maxDepth: ctx.subagents.resolveMaxDepth(),
						agentPreset: presetKey(preset.id),
						agentOptions: compiled.agentOptions,
					})
					telemetry?.record({
						presetId: preset.id,
						status: 'ok',
						durationMs: Date.now() - startedAt,
						label: compiled.label,
						model: preset.model,
						taskPreview: item.task_scope,
					})
					return {
						memberId: item.memberId,
						preset_id: item.preset_id,
						label: compiled.label,
						ok: true,
						name: activation.name,
						sessionId: activation.childId,
					}
				} catch (error) {
					telemetry?.record({
						presetId: preset.id,
						status: 'failed',
						durationMs: Date.now() - startedAt,
						label: compiled.label,
						errorCode: 'dispatch_failed',
						taskPreview: item.task_scope,
					})
					return {
						memberId: item.memberId,
						preset_id: item.preset_id,
						label: compiled.label,
						ok: false,
						message: String(error?.message ?? error),
					}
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

/**
 * 构造 dispatch_preset_agent 工具定义。
 *
 * @param ctx - 插件上下文（借它拿 subagents 服务）。
 * @param presetsOrGetter - 全部预设或动态读取函数（含停用，报错时可提示"已停用"）。
 * @param telemetry - 可选本地遥测记录器。
 */
export function buildDispatchTool(ctx, presetsOrGetter, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'dispatch_preset_agent',
		description:
			'按预定义模板派发子智能体。只需指定预设 ID 和本次任务范围，子智能体的系统提示词、模型、工具权限由预设决定。' +
			'支持传 task_label 区分并行任务、按次覆盖 model_override / reasoning_effort_override，以及附带重点文件与验收标准。' +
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
			task_label: {
				type: 'string',
				description: '可选自定义任务标签（如「资料搜集员 · 竞品A」），并行派发多个同预设时强烈建议传入以区分显示名。',
			},
			model_override: {
				type: 'string',
				description: '可选本次临时覆盖模型（格式 provider/model），不影响预设本身。',
			},
			reasoning_effort_override: {
				type: 'string',
				description: '可选本次临时覆盖思考强度（如 low / medium / high / max），不影响预设本身；传空字符串 "" 表示本次清除预设的思考强度。',
			},
			files: {
				type: 'array',
				items: { type: 'string' },
				description: '可选重点关注的文件或目录路径清单，帮助子智能体直达关键位置。',
			},
			acceptance_criteria: {
				type: 'array',
				items: { type: 'string' },
				description: '可选验收标准清单，子智能体交付前需逐条自检。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '可选模板变量表（如 { "language": "TypeScript", "target_dir": "src/api" }），只用于替换预设自身的系统提示词与交付契约里的 {{var}} 占位符；本次传入的 task_scope / context 原样透传，不做替换。',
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
			const preset = readPresets().find((item) => item.id === args.preset_id)
			if (!preset) {
				return { ok: false, code: 'preset_not_found', message: `没有找到预设 ${JSON.stringify(args.preset_id)}，先看清单再派发。` }
			}
			if (preset.enabled === false) {
				return { ok: false, code: 'preset_disabled', message: `预设 ${preset.id} 已停用，请在面板启用后再派发。` }
			}
			const compiled = compileDispatchTask(preset, args)
			if (!compiled.ok) return compiled
			const startedAt = Date.now()
			try {
				const activation = await ctx.subagents.startActivation({
					provider: 'spawn', // 空白上下文子智能体；fork 不支持挂预设，已砍
					label: compiled.label,
					prompt: [{ type: 'text', text: compiled.promptText }],
					parent: exec?.agent,
					signal: exec?.signal,
					delivery: 'parent', // 完成通知发给主会话
					maxDepth: ctx.subagents.resolveMaxDepth(), // 跟随 Host 当前设置，不绕过 0 / 1 限制
					agentPreset: presetKey(preset.id),
					agentOptions: compiled.agentOptions,
				})
				telemetry?.record({
					presetId: preset.id,
					status: 'ok',
					durationMs: Date.now() - startedAt,
					label: compiled.label,
					model: args.model_override || preset.model,
					taskPreview: args.task_scope,
				})
				return {
					ok: true,
					name: activation.name,
					label: compiled.label,
					sessionId: activation.childId,
					message: '子智能体已开始工作。完成后会自动收到通知；可用 send_message 按名称或 Session ID 沟通。',
				}
			} catch (error) {
				telemetry?.record({
					presetId: preset.id,
					status: 'failed',
					durationMs: Date.now() - startedAt,
					label: compiled.label,
					model: args.model_override || preset.model,
					errorCode: 'dispatch_failed',
					taskPreview: args.task_scope,
				})
				return { ok: false, code: 'dispatch_failed', message: String(error?.message ?? error) }
			}
		},
	}
}

/**
 * 统一编译派发任务（预设自身模板变量替换、按次模型/思考强度覆盖、文件与验收标准拼接），
 * 供 dispatch_preset_agent 与编辑器 Playground 试跑复用同一套逻辑。
 *
 * 变量渲染只作用于 `preset.systemPrompt` 与 `preset.outputContract`；
 * 调用方本次传入的 `task_scope` / `context` 原样透传，不做替换。
 */
export function compileDispatchTask(preset, args) {
	let effectiveModel = preset.model
	if (args.model_override !== undefined) {
		const trimmed = args.model_override.trim()
		if (trimmed === '') {
			effectiveModel = undefined
		} else {
			const slash = trimmed.indexOf('/')
			const provider = slash < 0 ? '' : trimmed.slice(0, slash).trim()
			const modelName = slash < 0 ? '' : trimmed.slice(slash + 1).trim()
			if (provider === '' || modelName === '') {
				return { ok: false, code: 'invalid_model', message: `model_override ${JSON.stringify(args.model_override)} 必须是 "provider/model" 格式。` }
			}
			effectiveModel = `${provider}/${modelName}`
		}
	}
	let effectiveEffort = preset.reasoningEffort
	if (args.reasoning_effort_override !== undefined) {
		const trimmed = args.reasoning_effort_override.trim()
		effectiveEffort = trimmed === '' ? undefined : trimmed
	}

	const varsInput = args.vars && typeof args.vars === 'object' ? args.vars : {}
	// 只对预设自身模板（systemPrompt / outputContract）做变量渲染与必填校验；
	// 调用方本次传入的 task_scope / context 原样透传，避免误伤 Mustache / Vue / GitHub Actions
	// 等同名占位符，或静默改写用户贴进来的代码片段。
	const sysRender = renderTemplate(preset.systemPrompt || '', varsInput)
	const contractRender = renderTemplate(preset.outputContract || '', varsInput)
	const scopeText = typeof args.task_scope === 'string' ? args.task_scope : ''
	const ctxText = typeof args.context === 'string' ? args.context : ''
	const missing = [...new Set([...sysRender.missing, ...contractRender.missing])]
	if (missing.length > 0) {
		return {
			ok: false,
			code: 'missing_vars',
			missing,
			message: `预设 ${preset.id} 缺少必填模板变量：${missing.join(', ')}，请在 vars 中提供。`,
		}
	}

	const label = typeof args.task_label === 'string' && args.task_label.trim() !== ''
		? args.task_label.trim()
		: preset.name
	const files = Array.isArray(args.files)
		? args.files.map((f) => f.trim()).filter(Boolean)
		: []
	const criteria = Array.isArray(args.acceptance_criteria)
		? args.acceptance_criteria.map((c) => c.trim()).filter(Boolean)
		: []
	const resolvedSystemVars = Object.entries(sysRender.resolved)

	const promptParts = []
	if (resolvedSystemVars.length > 0) {
		promptParts.push(
			'# 模板参数（替换系统提示词中的 {{变量}}）',
			...resolvedSystemVars.map(([k, v]) => `- ${k} = ${v}`),
			'',
		)
	}
	promptParts.push('# 本次任务', scopeText)
	if (ctxText.trim() !== '') {
		promptParts.push('', '# 背景信息', ctxText)
	}
	if (files.length > 0) {
		promptParts.push('', '# 重点关注文件', ...files.map((f) => `- ${f}`))
	}
	if (criteria.length > 0) {
		promptParts.push('', '# 验收标准', ...criteria.map((c, idx) => `${idx + 1}. ${c}`))
	}
	if (contractRender.text.trim() !== '') {
		promptParts.push('', '# 交付契约', contractRender.text.trim())
	}

	return {
		ok: true,
		label,
		promptText: promptParts.join('\n'),
		agentOptions: agentOptionsOf(effectiveModel, effectiveEffort),
		resolvedVars: { ...sysRender.resolved, ...contractRender.resolved },
	}
}

/**
 * 编辑器内置 Playground 试跑：
 * - 默认 `live: false`：零 Token 消耗输出编译后的精确执行计划（plugins / agentOptions / 渲染后 prompt / 体检结果）；
 * - 可选 `live: true`：注册一次性临时预设并调用原生 subagents 试跑（默认 readOnly 自动剥离写文件与终端工具保障安全）。
 *
 * @param options - `{ resolveSkills?: (ids: string[]) => { resolved: Array<object> } }`，技能正文解析器；缺省则不注入技能正文。
 */
export async function runPresetPlayground(ctx, req, allPresets = [], options = {}) {
	const validated = validatePreset(req.preset, new Set())
	if (validated.issues) {
		throw new Error(validated.issues.map((i) => i.message).join('；'))
	}
	const draft = validated.value
	const taskScope = typeof req.taskScope === 'string' && req.taskScope.trim() !== ''
		? req.taskScope.trim()
		: '请简要说明你的职责、可用工具范围，并按你的输出格式给出一份示例交付。'
	// 只读沙箱：除剥离写文件/终端工具外，同步清空 extraPlugins（任意插件行会逃逸沙箱）
	// 与 mcp（避免试跑提示词声称拥有实际未授权的外部工具）。
	const effectiveDraft = req.readOnly !== false
		? {
			...draft,
			tools: (draft.tools ?? []).filter((t) => !['write', 'edit', 'pwsh', 'bash'].includes(t)),
			extraPlugins: undefined,
			mcp: undefined,
		}
		: draft
	const compiled = compileDispatchTask(effectiveDraft, {
		task_scope: taskScope,
		context: req.context,
		vars: req.vars,
		task_label: `${draft.name}（Playground 试跑）`,
	})
	if (!compiled.ok) throw new Error(compiled.message)
	const plugins = buildPresetPlugins(effectiveDraft, { resolveSkills: options.resolveSkills })
	const lint = lintPreset(draft, { allPresets })
	const preview = {
		label: compiled.label,
		readOnlySandbox: req.readOnly !== false,
		effectiveTools: effectiveDraft.tools ?? [],
		agentOptions: compiled.agentOptions ?? null,
		promptText: compiled.promptText,
		plugins,
		lint,
	}

	if (req.live !== true) {
		return { mode: 'preview', preview }
	}
	const agents = typeof ctx?.agents?.list === 'function' ? ctx.agents.list() : []
	const rootAgent = agents.find((a) => a && a.session?.header?.origin !== 'subagent')
	if (!rootAgent || typeof ctx?.subagents?.startActivation !== 'function' || typeof ctx?.agentPresets?.register !== 'function') {
		return {
			mode: 'preview',
			preview,
			notice: '当前没有活跃的主会话，已降级为编译预览；打开任意主会话后即可发起实跑。',
		}
	}

	const tempKey = `agent-presets-playground-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
	let disposeTemp
	try {
		disposeTemp = await ctx.agentPresets.register({
			id: tempKey,
			name: compiled.label,
			description: draft.description,
			plugins,
		})
		const activation = await ctx.subagents.startActivation({
			provider: 'spawn',
			label: compiled.label,
			prompt: [{ type: 'text', text: compiled.promptText }],
			parent: rootAgent,
			delivery: 'parent',
			maxDepth: ctx.subagents.resolveMaxDepth(),
			agentPreset: tempKey,
			agentOptions: compiled.agentOptions,
		})
		return {
			mode: 'live',
			name: activation.name,
			sessionId: activation.childId,
			preview,
			message: `已启动沙箱试跑子智能体「${activation.name}」（Session: ${activation.childId}），结果将自动回到当前主会话。`,
		}
	} finally {
		if (disposeTemp) {
			try { await disposeTemp() } catch { /* ignore */ }
		}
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
