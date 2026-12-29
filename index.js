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
import { Config, KNOWN_TOOLS, validateCompactionThresholdRatio } from './src/config.js'
import { createCloudStartersManager } from './src/cloud-starters.js'
import { defineTool } from './src/define-tool.js'
import { createHotRegistrar } from './src/hot-registrar.js'
import { registerPanel } from './src/panel.js'
import { createSessionBindings } from './src/session-bindings.js'
import { discoverSkills, resolveSkillDirs, resolveSkillsContent } from './src/skills.js'
import { createPresetStore } from './src/store.js'
import { buildPresetTeamRefsMap, diagnoseTeamHealth, validateTeam } from './src/teams.js'
import { createTelemetry } from './src/telemetry.js'
import { stableStringify } from './src/utils.js'
import { createWorkflowStore } from './src/workflows.js'
import { safeProp, createModelCache } from './src/models.js'
import { presetCatalogText, presetListText, presetRulesText } from './src/prompt-catalog.js'
import { runPresetPlayground } from './src/playground.js'
import { attachMcpLock, buildPresetMcpSpec, lookupMcpSpec } from './src/mcp-guard.js'
import { DEFAULT_RUNTIME_SETTINGS, isDsh04Host, PRESET_KEY_PREFIX } from './src/tools-map.js'
import { buildListPresetsTool, buildGetPresetTool, buildSavePresetTool, buildDeletePresetTool, buildSavePresetsTool, buildPatchPresetsTool } from './src/tools/presets.js'
import { buildPresetHistoryTool } from './src/tools/history.js'
import { buildDispatchTeamTool, buildManageTeamsTool } from './src/tools/teams.js'
import { buildWorkflowTool } from './src/tools/workflows.js'
import { buildDispatchTool } from './src/tools/dispatch.js'
import { buildLookupPresetTool, buildManagePresetsTool } from './src/tools/unified.js'
import { registerPresetActionCard } from './src/action-card.js'
import { registerPresetCommands } from './src/commands.js'
import { registerAgentPresetsSkill } from './src/skill-entry.js'

export { Config }

/** 这四个服务桌面 profile 一定有，硬依赖；tools / connection 走可选注入。 */
export const inject = ['agentPresets', 'subagents', 'systemPrompt', 'agents']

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
	const storageSpec = resolveStorageOptions(ctx, config)

	let store = null
	if (storageSpec.mode === 'files') {
		try {
			store = createPresetStore({
				userDir: storageSpec.userDir,
				workspaceDir: storageSpec.workspaceDir,
				legacyPresets: initialPresets,
				legacyOrchestration: initialOrchestration,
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
		telemetry = createTelemetry({ dir: store?.userDir ?? null, asyncWrite: true })
	} catch {
		telemetry = createTelemetry()
	}
	let workflowStore
	try {
		workflowStore = createWorkflowStore({ dir: store?.userDir ?? null })
	} catch {
		workflowStore = createWorkflowStore()
	}
	const cloudStarters = createCloudStartersManager({
		cacheDir: store?.userDir ?? null,
		getSourceUrl: () => {
			try { const s = store?.getSettings?.(); return typeof s?.templateSourceUrl === 'string' ? s.templateSourceUrl : '' } catch { return '' }
		},
		getPlatform: () => process.platform,
		getKnownTools: () => KNOWN_TOOLS,
	})
	const initialPresetMap = new Map(initialPresets.map((p) => [p.id, p]))
	const initialEnabledPresets = initialPresets.filter((p) => p.enabled !== false)
	const readPresets = () => (store ? store.getAll() : initialPresets)
	const readPresetById = (id) => (store ? store.getById(id) : initialPresetMap.get(id))
	const readPresetMap = () => (store ? store.getPresetMap() : initialPresetMap)
	const readEnabled = () => (store ? store.getEnabled() : initialEnabledPresets)
	let memoryTeams = []
	let memoryEnabledTeams = []
	let memoryRev = 0
	const readStoreRev = () => (store ? store.getVersion() : memoryRev)
	const readTeams = () => (store ? store.getTeams() : memoryTeams)
	const readEnabledTeams = () => (store ? store.getEnabledTeams() : memoryEnabledTeams)
	const readTeamMetaMap = () => (store ? store.getTeamMetaMap() : {})
	const readPresetTeamRefs = () => (store ? store.getPresetTeamRefsMap() : buildPresetTeamRefsMap(memoryTeams))
	const readTeamHealthMap = () => {
		const presetMap = readPresetMap()
		const map = {}
		for (const team of readTeams()) {
			map[team.id] = diagnoseTeamHealth(team, presetMap)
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
		memoryEnabledTeams = valid.filter((t) => t.enabled !== false)
		memoryRev++
	}

	const readOrchestration = () => (store ? store.getOrchestration() : initialOrchestration)
	const memorySettings = {
		orchestration: initialOrchestration,
		defaultScope: 'user',
		defaultModel: '',
		defaultReasoningEffort: '',
		showUsageStats: true,
		projectScopedRecent: true,
		templateSourceUrl: '',
		...DEFAULT_RUNTIME_SETTINGS,
	}
	const getRuntimeSettings = () => (store ? store.getSettings() : { ...memorySettings, orchestration: readOrchestration() })
	const sessionBindings = createSessionBindings({ dir: store?.userDir ?? null, logger: ctx.logger })
	const childPresetMap = new Map()
	const endedChildIds = new Set()
	const onChildLaunched = (childId, presetId) => {
		if (typeof childId !== 'string' || !childId || typeof presetId !== 'string' || !presetId) return
		childPresetMap.delete(childId)
		childPresetMap.set(childId, presetId)
		while (childPresetMap.size > 1000) {
			const oldest = childPresetMap.keys().next().value
			childPresetMap.delete(oldest)
		}
	}
	const readPresetMeta = (id) => (store ? store.getMeta(id) : undefined)
	const getAvailableModels = createModelCache(ctx)

	// ── 1. 按需借壳预设注册器（默认启动 0 注册；开启 keepPresetsRegisteredOnStartup 时复苏）──
	const hotRegistrar = createHotRegistrar(ctx, {
		resolveSkills,
		dsh04: () => isDsh04Host(ctx),
		getRuntimeSettings,
	})
	ctx.effect(() => () => hotRegistrar.disposeAll(), 'agent-presets: on-demand preset registrar')

	// B4 / M4：高级开关 keepPresetsRegisteredOnStartup（默认 false）开启时，
	// 启动期除常规启用预设外，同时复苏 .session-bindings.json 中的有效变体与 __team__* 快照及 MCP 锁。
	if (getRuntimeSettings().keepPresetsRegisteredOnStartup === true && typeof ctx.agentPresets?.register === 'function') {
		ctx.effect(() => {
			let cancelled = false
			const bootTask = (async () => {
				const enabled = readEnabled()
				for (const preset of enabled) {
					if (cancelled) return
					try {
						const built = hotRegistrar.buildSnapshotPayload(preset, false)
						await hotRegistrar.acquireSnapshot(built.definition, built.mcpSpec, null)
					} catch (error) {
						ctx.logger?.warn?.(`agent-presets: 启动常驻预设 ${preset.id} 注册失败：${String(error?.message ?? error)}`)
					}
				}
				const bindings = sessionBindings.listAll()
				const seenDefs = new Set()
				for (const b of bindings) {
					if (cancelled) return
					if (seenDefs.has(b.definitionId)) continue
					seenDefs.add(b.definitionId)
					try {
						await hotRegistrar.acquireSnapshot({
							id: b.definitionId,
							name: b.label || b.presetId,
							description: b.description || '',
							plugins: b.plugins,
						}, b.mcpSpec, null)
					} catch (error) {
						ctx.logger?.warn?.(`agent-presets: 启动复苏绑定快照 ${b.definitionId} 失败：${String(error?.message ?? error)}`)
					}
				}
			})()
			bootTask.catch((error) => {
				ctx.logger?.warn?.(`agent-presets: 启动常驻复苏异常：${String(error?.message ?? error)}`)
			})
			return () => { cancelled = true }
		}, 'agent-presets: startup pinned presets')
	}

	if (store) {
		ctx.effect(() => store.startWatching(), 'agent-presets: file watcher')
	}

	// ── 2. 主会话发现：拆分为静态规则段 + 会话级冻结目录段 ─────────────
	// DSH 0.4.0 中非 complete section 变动会以 `surfaceOp: 'append'` 往会话日志尾部
	// 重复追加 system/message。这里用 WeakMap<Session, ...> 按会话冻结首次组装结果，
	// 并彻底移除 telemetry.getVersion() 对缓存键的动态扰动。
	const rulesSessionCache = new WeakMap()
	const catalogSessionCache = new WeakMap()
	const rulesFallbackCache = new Map()
	const catalogFallbackCache = new Map()
	const renderCatalogSnapshot = () => {
		const enabledList = readEnabled()
		const needTelemetry = enabledList.length > 8
		const revKey = `${readStoreRev()}:${workflowStore.getVersion()}`
		const hit = catalogFallbackCache.get(revKey)
		if (hit !== undefined) return { rev: revKey, text: hit }
		const rendered = presetCatalogText(enabledList, {
			telemetryStats: needTelemetry ? (id) => telemetry.getDispatchCount(id) : null,
			teams: readEnabledTeams(),
			workflows: workflowStore.listEnabled(),
		})
		if (catalogFallbackCache.size >= 4) catalogFallbackCache.clear()
		catalogFallbackCache.set(revKey, rendered)
		return { rev: revKey, text: rendered }
	}
	const renderRulesSnapshot = () => {
		const orch = readOrchestration()
		const key = orch ? '1' : '0'
		let text = rulesFallbackCache.get(key)
		if (text === undefined) {
			text = presetRulesText(orch)
			rulesFallbackCache.set(key, text)
		}
		return text
	}
	ctx.effect(
		() => ctx.systemPrompt.section({
			name: 'agent-presets:rules',
			order: 849,
			interpolate: false,
			text: (params) => {
				if (params?.agent?.session?.header?.origin === 'subagent') return ''
				const session = params?.agent?.session
				if (session && typeof session === 'object') {
					const frozen = rulesSessionCache.get(session)
					if (frozen !== undefined) return frozen
					const text = renderRulesSnapshot()
					rulesSessionCache.set(session, text)
					return text
				}
				return renderRulesSnapshot()
			},
		}),
		'agent-presets: rules section',
	)
	ctx.effect(
		() => ctx.systemPrompt.section({
			name: 'agent-presets:catalog',
			order: 850,
			interpolate: false,
			text: (params) => {
				if (params?.agent?.session?.header?.origin === 'subagent') return ''
				const session = params?.agent?.session
				if (session && typeof session === 'object') {
					const frozen = catalogSessionCache.get(session)
					if (frozen !== undefined) return frozen.text
					const snap = renderCatalogSnapshot()
					catalogSessionCache.set(session, snap)
					return snap.text
				}
				return renderCatalogSnapshot().text
			},
		}),
		'agent-presets: preset catalog section',
	)

	// ── 3. 派发与管理工具：收敛为 4 个精简工具，仅给主会话（根 Agent）─────
	// 实测结论（soul 同款教训）：只在全局 tools 注册，agent 看不到工具，
	// 必须在 agent/created 时镜像到 agent.ctx 才真正可用。两份都注册：
	// 全局那份给 standalone/programmatic 调用，agent 那份给模型。
	const allTools = [
		defineTool(buildDispatchTool(ctx, readPresets, telemetry, hotRegistrar, { sessionBindings, onChildLaunched })),
		defineTool(buildDispatchTeamTool(ctx, readTeams, readPresets, telemetry, hotRegistrar, { sessionBindings, onChildLaunched })),
		defineTool(buildLookupPresetTool({ readPresets, readPresetMeta, readTeams, telemetry, cloudStarters })),
		defineTool(buildManagePresetsTool({ readPresets, writePresets, readTeams, writeTeams, store })),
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
		const recoveryInFlight = new Map()
		const recoverRootBindings = (agent) => {
			const rootId = agent?.id
			if (typeof rootId !== 'string' || !rootId) return
			const bindings = sessionBindings.listByRoot(rootId)
			if (bindings.length === 0 || recoveryInFlight.has(rootId)) return
			const seenDefs = new Set()
			const task = (async () => {
				for (const b of bindings) {
					if (seenDefs.has(b.definitionId)) continue
					seenDefs.add(b.definitionId)
					try {
						await hotRegistrar.acquireSnapshot({
							id: b.definitionId,
							name: b.label || b.presetId,
							description: b.description || '',
							plugins: b.plugins,
						}, b.mcpSpec, agent)
					} catch (error) {
						ctx.logger?.warn?.(`agent-presets: 根会话 ${rootId} 复苏子会话绑定 ${b.definitionId} 失败：${String(error?.message ?? error)}`)
					}
				}
			})().catch((error) => {
				ctx.logger?.warn?.(`agent-presets: 根会话 ${rootId} 复苏绑定异常：${String(error?.message ?? error)}`)
			}).finally(() => {
				recoveryInFlight.delete(rootId)
			})
			recoveryInFlight.set(rootId, task)
		}
		const attach = (agent) => {
			// 只给根/普通独立 Agent。子 Agent 必须守自己的工具白名单，不能额外
			// 得到派发或管理预设工具。created 阶段 Activation 尚未建立，不能用 rootOf()。
			if (!agent || agent.session?.header?.origin === 'subagent' || agentDisposers.has(agent.id)) return
			// B4 / M5：异步按需复苏该根会话下持久化的子会话不可变快照绑定（去重 + 挂根 ctx.effect）。
			recoverRootBindings(agent)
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
						// B5：监听 subagent/end（读 info?.id，绝不读 childId），累计返工轮次 reworkTurns。
						if (typeof agentCtx.on === 'function') {
							offs.push(agentCtx.on('subagent/end', (info) => {
								const endedId = info?.id
								if (typeof endedId !== 'string' || !endedId) return
								if (endedChildIds.has(endedId)) {
									const presetId = childPresetMap.get(endedId) || sessionBindings.getByChild(endedId)?.presetId
									if (presetId) telemetry.recordRework({ presetId, childSessionId: endedId })
									return
								}
								endedChildIds.add(endedId)
								while (endedChildIds.size > 1000) {
									const oldest = endedChildIds.values().next().value
									endedChildIds.delete(oldest)
								}
							}))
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

	// ── 3.5 预设 MCP 白名单硬锁：看不见（restrict）+ 调不动（guard）──────
	// 预设 mcp 字段原先只是提示词里的软约束；这里在 Agent 自己的作用域上补两层
	// 运行时锁。子智能体与主会话一视同仁（绑定到我们预设的都要守规矩），与上面
	// 「只给主会话挂工具」的工具镜像互不相干，所以单独一个 effect。
	ctx.effect(() => {
		const locks = new Map()
		const mcpSpecWrapCache = new WeakMap()
		const resolveSpec = (agent) => {
			const key = agent?.session?.header?.agentPreset
				?? (typeof ctx.agentPresets?.presetForSession === 'function'
					? ctx.agentPresets.presetForSession(agent?.session)
					: null)
			if (typeof key !== 'string' || !key.startsWith(PRESET_KEY_PREFIX)) return null
			// 1. 优先按完整 definition.id 查不可变锁规格快照表（覆盖普通预设、__team__* 内嵌成员、
			//    ~<hash12> 派生变体键与 Playground 临时预设）；显式 unrestricted 直接返回 null。
			const snapshot = lookupMcpSpec(key)
			if (snapshot.hit) return snapshot.spec
			const rawId = key.slice(PRESET_KEY_PREFIX.length)
			// 2. 严禁截断 ~<hash12> 后回查可变预设表（M3）；无快照记录的派生变体或内嵌团队成员 fail-closed 禁用 MCP。
			if (rawId.includes('~') || rawId.startsWith('__team__')) {
				return { denyAll: true }
			}
			// 3. 仅对无快照记录的存量 agent-presets-<id> 回退读取当前预设表（尊重 mcpMode）。
			const preset = readPresetById(rawId)
			if (!preset) return null
			const built = buildPresetMcpSpec(preset)
			if (built.unrestricted === true) return null
			if (built.denyAll === true) return built
			const whitelist = Array.isArray(preset.mcp) ? preset.mcp : null
			if (!whitelist || whitelist.length === 0) return null
			let wrapped = mcpSpecWrapCache.get(whitelist)
			if (!wrapped) {
				wrapped = { whitelist }
				mcpSpecWrapCache.set(whitelist, wrapped)
			}
			return wrapped
		}
		const attach = (agent) => {
			if (!agent || locks.has(agent.id)) return
			const agentCtx = agent.ctx
			if (!agentCtx || typeof agentCtx.tools?.guard !== 'function') return
			try {
				const dispose = agentCtx.effect(() => {
					const off = attachMcpLock(agentCtx, () => resolveSpec(agent), { logger: ctx.logger })
					return () => {
						locks.delete(agent.id)
						off()
					}
				}, 'agent-presets: mcp lock')
				locks.set(agent.id, dispose)
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 给 Agent ${agent.id} 挂 MCP 锁失败：${String(error?.message ?? error)}`)
			}
		}
		const off = ctx.on('agent/created', ({ agent }) => attach(agent))
		for (const agent of ctx.agents.list()) attach(agent)
		return () => {
			off()
			for (const dispose of locks.values()) void dispose?.()
			locks.clear()
		}
	}, 'agent-presets: mcp lock')

	// ── 4. 管理面板 API：GET 读清单，POST 改配置 ──────────────────────
	ctx.inject(['connection'], (scope) => {
		scope.effect(
			() => registerPanel(scope, {
				getPresets: readPresets,
				getOrchestration: readOrchestration,
				getSettings: getRuntimeSettings,
				writeSettings: async (patch) => {
					if (store) return store.writeSettings(patch)
					if (patch?.compactionThresholdRatio !== undefined) {
						const checked = validateCompactionThresholdRatio(patch.compactionThresholdRatio)
						if (!checked.ok) throw new Error(checked.message)
						memorySettings.compactionThresholdRatio = checked.value
					}
					if (typeof patch?.orchestration === 'boolean') {
						await writeOrchestration(patch.orchestration)
						memorySettings.orchestration = patch.orchestration
					}
					if (patch?.defaultScope === 'user' || patch?.defaultScope === 'workspace') memorySettings.defaultScope = patch.defaultScope
					if (typeof patch?.defaultModel === 'string') memorySettings.defaultModel = patch.defaultModel.trim()
					if (typeof patch?.defaultReasoningEffort === 'string') memorySettings.defaultReasoningEffort = patch.defaultReasoningEffort.trim()
					if (typeof patch?.showUsageStats === 'boolean') memorySettings.showUsageStats = patch.showUsageStats
					if (typeof patch?.projectScopedRecent === 'boolean') memorySettings.projectScopedRecent = patch.projectScopedRecent
					if (typeof patch?.templateSourceUrl === 'string') memorySettings.templateSourceUrl = patch.templateSourceUrl.trim()
					if (typeof patch?.compactionEnabled === 'boolean') memorySettings.compactionEnabled = patch.compactionEnabled
					if (typeof patch?.timeContextEnabled === 'boolean') memorySettings.timeContextEnabled = patch.timeContextEnabled
					if (typeof patch?.keepPresetsRegisteredOnStartup === 'boolean') memorySettings.keepPresetsRegisteredOnStartup = patch.keepPresetsRegisteredOnStartup
					return { ...memorySettings, orchestration: readOrchestration() }
				},
				getWorkspaceKey: () => (store?.workspaceDir ? dirname(dirname(store.workspaceDir)) : ''),
				getStorageInfo: () => ({
					storageMode,
					userDir: store?.userDir || '',
					workspaceDir: store?.workspaceDir || '',
				}),
				getAvailableModels,
				getCapabilities: () => discoverCapabilities(ctx, {
					workspaceRoot: store?.workspaceDir ? dirname(dirname(store.workspaceDir)) : undefined,
					scanLocalFiles: true,
				}),
				getStorageMode: () => storageMode,
				getVersion: readStoreRev,
				getPresetMeta: () => (store ? store.getMetaMap() : {}),
				getTelemetry: () => telemetry.getStatsMap(readPresets().map((p) => p.id)),
				getTeamTelemetry: () => telemetry.getTeamSummary(),
				cloudStarters,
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
				testRun: (req) => runPresetPlayground(ctx, req, readPresets(), {
					resolveSkills,
					dsh04: isDsh04Host(ctx),
					runtimeSettings: getRuntimeSettings(),
				}),
				writePresets,
				writeOrchestration,
				...(store ? {
					listHistory: (id) => store.listHistory(id),
					rollback: (id, versionId, scopeHint) => store.rollback(id, versionId, scopeHint),
					countTrash: () => store.countTrash(),
					listTrash: () => store.listTrash(),
					restoreTrash: (trashId, opts) => store.restoreTrash(trashId, opts),
					purgeTrash: (trashId) => store.purgeTrash(trashId),
				} : {}),
			}),
			'agent-presets: panel route',
		)
	})

	ctx.effect(() => () => telemetry.flushSync(), 'agent-presets: telemetry flush')

	// ── 4.5 对话内原生 action-cards 交互面板（DSH 0.4.0+ 可选注入）────────
	try {
		ctx.inject(['actionCards'], (scope) => {
			scope.effect(
				() => registerPresetActionCard(scope, {
					readPresets,
					writePresets,
					readTeams,
					writeTeams,
					logger: ctx.logger,
				}),
				'agent-presets: action card',
			)
		})
	} catch (error) {
		ctx.logger?.warn?.(`agent-presets: 注册 actionCards 失败（已忽略）：${String(error?.message ?? error)}`)
	}

	// ── 5. 单一原生 Skill `agent-presets` 与旧宿主无竞态降级命令 ─────────
	const hasActionCards = () => {
		try { return Boolean(ctx.get?.('actionCards')) } catch { return false }
	}
	let disposed = false
	let hasNativeSkill = false
	let commandsApi = null
	let disposeFallbackCommand = null

	const disposeFallback = () => {
		if (disposeFallbackCommand) {
			const off = disposeFallbackCommand
			disposeFallbackCommand = null
			try { off() } catch { /* ignore */ }
		}
	}

	const syncFallbackCommand = () => {
		if (disposed || hasNativeSkill || !commandsApi) {
			disposeFallback()
			return
		}
		if (disposeFallbackCommand) return
		disposeFallbackCommand = registerPresetCommands(commandsApi, {
			readPresets,
			readTeams,
			hasActionCards,
			logger: ctx.logger,
		})
	}

	ctx.effect(() => () => {
		disposed = true
		disposeFallback()
	}, 'agent-presets: skill/command lifecycle guard')

	ctx.inject(['skills'], (scope) => {
		let offSkill = null
		try {
			offSkill = registerAgentPresetsSkill(scope.skills, {
				hasActionCards,
				logger: ctx.logger,
			})
			hasNativeSkill = true
			syncFallbackCommand()
		} catch (error) {
			ctx.logger?.warn?.(`agent-presets: 注册原生 Skill agent-presets 失败，保留 /agent-presets 降级命令：${String(error?.message ?? error)}`)
			if (!disposed) syncFallbackCommand()
			return
		}
		scope.effect(() => () => {
			try { offSkill?.() } catch { /* ignore */ }
			offSkill = null
			hasNativeSkill = false
			if (!disposed) syncFallbackCommand()
		}, 'agent-presets: native skill')
	})

	ctx.inject(['commands'], (scope) => {
		commandsApi = scope.commands
		syncFallbackCommand()
		scope.effect(() => () => {
			commandsApi = null
			disposeFallback()
		}, 'agent-presets: fallback slash command')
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

	/** 开关编排模式；presets 与其它插件配置原样保留。 */
	async function writeOrchestration(enabled) {
		if (store) {
			await store.writeOrchestration(enabled)
			return
		}
		return editConfig((current) => {
			const next = { ...current, orchestration: enabled }
			delete next.orchestrationPolicy
			delete next.customOrchestrationPrompt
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

export { agentOptionsOf, createModelCache, listAvailableModels } from './src/models.js'
export { presetListText } from './src/prompt-catalog.js'
export { runPresetPlayground } from './src/playground.js'
export { createSessionBindings } from './src/session-bindings.js'
export { isDsh04Host } from './src/tools-map.js'
export { buildDeletePresetTool, buildGetPresetTool, buildListPresetsTool, buildPatchPresetsTool, buildSavePresetTool, buildSavePresetsTool } from './src/tools/presets.js'
export { buildPresetHistoryTool } from './src/tools/history.js'
export { buildDispatchTeamTool, buildManageTeamsTool } from './src/tools/teams.js'
export { buildWorkflowTool } from './src/tools/workflows.js'
export { buildDispatchTool, compileDispatchTask } from './src/tools/dispatch.js'
export { buildLookupPresetTool, buildManagePresetsTool } from './src/tools/unified.js'
