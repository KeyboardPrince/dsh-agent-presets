/**
 * 管理面板的 Host 半边：一条已鉴权的 /api 路由，浏览器侧边栏面板调用。
 *
 * 两条规矩（抄 soul 的结论，少走弯路）：
 * - 只开一条路由，GET 读清单、POST 做操作（upsert/delete/setEnabled），面板是
 *   一个界面一个数据源，拆十几条路径只会让两侧对不上账。
 * - connection 是可选服务：没有它的 profile 丢面板但保派发工具，
 *   插件本体照常激活。
 *
 * 动作分发走 `ACTION_HANDLERS` 分发表：新增动作只加一条表项，不再往 if 链里塞。
 * 状态码约定：客户端参数 / 校验错一律 `HttpError(400)`；依赖抛错、存储写盘失败等
 * 服务端内部故障落到 500，两者都带 `{ ok: false, message }`。
 *
 * @module dsh-agent-presets/panel
 */

import { isDefaultCloudSourceUrl, normalizeLang, validateTemplateSourceUrl } from './cloud-starters.js'
import { DEFAULT_COMPACTION_THRESHOLD_RATIO, validateCompactionThresholdRatio, validateConfig, validatePreset, KNOWN_TOOLS } from './config.js'
import { lintPreset, lintTeam } from './linter.js'
import { applyImportPayload, applyTeamImportPayload, auditPresetSecurity, auditTeamSecurity, exportPresetPack, inspectImportPayload } from './pack.js'
import { buildPresetTeamRefsMap, computePresetSourceHash, diagnoseTeamHealth, validateTeam } from './teams.js'
import { classifyToolCapabilities } from './tools-map.js'

/** 面板调用的唯一路由。 */
export const PANEL_ROUTE = '/api/agent-presets/presets'

/**
 * 注册面板路由。
 *
 * @param scope - 注入了 `connection` 的作用域。
 * @param deps - 预设清单、编排开关的读取与写回函数。
 * @returns 路由的注销函数。
 */
export function registerPanel(scope, deps) {
	return scope.connection.fetch.register({
		path: PANEL_ROUTE,
		methods: ['GET', 'POST'],
		requestBody: 'buffered',
		fetch: createPanelHandler(deps),
	})
}

/** 带状态码的轻量错误：只有它会被翻译成 400，其余异常一律按 500 处理。 */
class HttpError extends Error {
	constructor(status, message) {
		super(message)
		this.name = 'HttpError'
		this.status = status
	}
}

/** 客户端参数或校验错误。 */
function badRequest(message) {
	return new HttpError(400, message)
}

/**
 * 构造路由处理器。
 *
 * @param deps - 预设清单、编排开关的读取与写回函数。
 */
function createPanelHandler(deps) {
	return async function handler(request) {
		try {
			if (request.method === 'GET') return await handleGet(deps, request)
			if (request.method !== 'POST') {
				return Response.json({ ok: false, message: '不支持的方法。' }, { status: 405 })
			}
			let body
			try {
				body = await request.json()
			} catch {
				throw badRequest('请求体必须是合法 JSON')
			}
			const action = body && typeof body === 'object' ? body.action : undefined
			const run = typeof action === 'string' && Object.prototype.hasOwnProperty.call(ACTION_HANDLERS, action)
				? ACTION_HANDLERS[action]
				: null
			if (!run) throw badRequest(`未知 action：${String(action)}`)
			const payload = await run(deps, body)
			if (body.returnState === true && STATE_PATCH_ACTIONS.has(action)) {
				return Response.json({ ok: true, ...payload, state: buildMutablePanelState(deps, { omitPrompt: true }) })
			}
			return Response.json({ ok: true, ...payload })
		} catch (error) {
			const status = error instanceof HttpError ? error.status : 500
			return Response.json({ ok: false, message: String(error?.message ?? error) }, { status })
		}
	}
}

/** 写操作携带 returnState: true 时顺带回传最新可变状态切片，消除客户端二次全量 GET。 */
const STATE_PATCH_ACTIONS = new Set([
	'upsert', 'delete', 'setEnabled', 'batchPatch', 'setPinned',
	'upsertTeam', 'deleteTeam', 'setTeamEnabled', 'batchPatchTeams', 'saveMemberAsPreset', 'syncTeamMemberFromSource',
	'setOrchestration', 'updateSettings', 'clearTelemetry',
	'applyImport', 'importStarters', 'importStarterTeams',
	'rollback', 'restoreTrash', 'purgeTrash',
])

function readTrashCount(deps) {
	if (typeof deps.countTrash === 'function') return deps.countTrash()
	if (typeof deps.listTrash === 'function') {
		const items = deps.listTrash()
		return Array.isArray(items) ? items.length : 0
	}
	return 0
}

function readTeamHealth(deps, teams, presets) {
	if (typeof deps.getTeamHealth === 'function') return deps.getTeamHealth()
	const presetMap = new Map((presets || []).map((p) => [p.id, p]))
	const map = {}
	for (let i = 0; i < teams.length; i++) {
		map[teams[i].id] = diagnoseTeamHealth(teams[i], presetMap)
	}
	return map
}

function readRev(deps) {
	return typeof deps.getVersion === 'function' ? deps.getVersion() : null
}

/** 剥离列表页无需展示的完整 systemPrompt，仅保留 promptLength 供列表统计。 */
function stripPresetPrompt(preset) {
	const { systemPrompt, ...rest } = preset
	return {
		...rest,
		promptLength: typeof systemPrompt === 'string' ? systemPrompt.length : 0,
	}
}

function readSettings(deps) {
	const base = {
		orchestration: deps.getOrchestration() === true,
		defaultScope: 'user',
		defaultModel: '',
		defaultReasoningEffort: '',
		showUsageStats: true,
		projectScopedRecent: true,
		templateSourceUrl: '',
		compactionEnabled: true,
		compactionThresholdRatio: DEFAULT_COMPACTION_THRESHOLD_RATIO,
		timeContextEnabled: false,
		keepPresetsRegisteredOnStartup: false,
	}
	if (typeof deps.getSettings !== 'function') return base
	const raw = deps.getSettings()
	if (!raw || typeof raw !== 'object') return base
	let thresholdRatio = base.compactionThresholdRatio
	if (raw.compactionThresholdRatio !== undefined) {
		const checked = validateCompactionThresholdRatio(raw.compactionThresholdRatio)
		if (checked.ok) thresholdRatio = checked.value
	}
	return {
		orchestration: typeof raw.orchestration === 'boolean' ? raw.orchestration : base.orchestration,
		defaultScope: raw.defaultScope === 'workspace' ? 'workspace' : 'user',
		defaultModel: typeof raw.defaultModel === 'string' ? raw.defaultModel : '',
		defaultReasoningEffort: typeof raw.defaultReasoningEffort === 'string' ? raw.defaultReasoningEffort : '',
		showUsageStats: raw.showUsageStats !== false,
		projectScopedRecent: raw.projectScopedRecent !== false,
		templateSourceUrl: typeof raw.templateSourceUrl === 'string' ? raw.templateSourceUrl : '',
		compactionEnabled: raw.compactionEnabled !== false,
		compactionThresholdRatio: thresholdRatio,
		timeContextEnabled: raw.timeContextEnabled === true,
		keepPresetsRegisteredOnStartup: raw.keepPresetsRegisteredOnStartup === true,
	}
}

/** 构造极轻量使用统计摘要（仅含计数与最近时间，不含 recentRuns 详情，零体积负担）。 */
function readUsageSummary(deps) {
	const raw = typeof deps.getTelemetry === 'function' ? deps.getTelemetry() : null
	const teamRaw = typeof deps.getTeamTelemetry === 'function' ? deps.getTeamTelemetry() : null
	const byPreset = {}
	let totalDispatches = 0
	for (const [id, item] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
		if (!item || typeof item.dispatches !== 'number' || item.dispatches <= 0) continue
		totalDispatches += item.dispatches
		const launchSuccessRate = typeof item.launchSuccessRate === 'number'
			? item.launchSuccessRate
			: (typeof item.successRate === 'number' ? item.successRate : null)
		byPreset[id] = {
			dispatches: item.dispatches,
			successRate: typeof item.successRate === 'number' ? item.successRate : launchSuccessRate,
			launchSuccessRate,
			completionRate: typeof item.completionRate === 'number' ? item.completionRate : null,
			completed: typeof item.completed === 'number' ? item.completed : 0,
			settled: typeof item.settled === 'number' ? item.settled : 0,
			maxTokensCount: typeof item.stopReasons?.['max-tokens'] === 'number' ? item.stopReasons['max-tokens'] : 0,
			effortDowngraded: typeof item.effortDowngraded === 'number' ? item.effortDowngraded : 0,
			avgRunDurationMs: typeof item.avgRunDurationMs === 'number' ? item.avgRunDurationMs : 0,
			reworkTurns: typeof item.reworkTurns === 'number' ? item.reworkTurns : 0,
			lastUsedAt: item.lastUsedAt || null,
			stale: item.stale === true,
		}
	}
	const byTeam = {}
	for (const [id, item] of Object.entries(teamRaw && typeof teamRaw === 'object' ? teamRaw : {})) {
		if (!item || typeof item.dispatches !== 'number' || item.dispatches <= 0) continue
		byTeam[id] = {
			dispatches: item.dispatches,
			successRate: typeof item.successRate === 'number' ? item.successRate : null,
			lastUsedAt: item.lastUsedAt || null,
		}
	}
	return { totalDispatches, byPreset, byTeam }
}

/** 构造面板写后增量刷新所需的可变状态切片（不含静态模板、模型、能力与未消费的遥测）。 */
function buildMutablePanelState(deps, options = {}) {
	const rawPresets = deps.getPresets()
	const presets = options.omitPrompt === true ? rawPresets.map(stripPresetPrompt) : rawPresets
	const teams = typeof deps.getTeams === 'function' ? deps.getTeams() : []
	const settings = readSettings(deps)
	return {
		rev: readRev(deps),
		presets,
		orchestration: settings.orchestration,
		settings,
		usageSummary: readUsageSummary(deps),
		presetMeta: typeof deps.getPresetMeta === 'function' ? deps.getPresetMeta() : {},
		trashCount: readTrashCount(deps),
		teams,
		teamMeta: typeof deps.getTeamMeta === 'function' ? deps.getTeamMeta() : {},
		teamHealth: readTeamHealth(deps, teams, rawPresets),
		presetTeamRefs: typeof deps.getPresetTeamRefs === 'function' ? deps.getPresetTeamRefs() : buildPresetTeamRefsMap(teams),
	}
}

/**
 * GET：支持多视图按需返回，同时保持无参数调用 100% 向后兼容。
 * - `?view=composer`：聊天框点将专用超轻视图（仅启用项摘要，支持 `?ifRev=` 零拷贝短路）
 * - `?view=starters`：模板库静态数据专用视图（客户端首次打开模板库拉取一次即缓存）
 * - `?view=panel`：管理面板主视图（省去死载荷与重复模板，支持 `?ifRev=` 短路）
 * - 无参数：完整向后兼容响应（已用 countTrash 缓存 + 冻结 starters 提速 200×+）
 */
async function handleGet(deps, request) {
	let forceRefresh = false
	let startersRefresh = false
	let lang = 'zh'
	let view = ''
	let ifRev = null
	let presetId = ''
	try {
		const parsed = new URL(request.url, 'http://localhost')
		forceRefresh = parsed.searchParams.get('refreshModels') === '1'
		startersRefresh = parsed.searchParams.get('refresh') === '1'
		if (parsed.searchParams.get('lang') === 'en') lang = 'en'
		view = parsed.searchParams.get('view') || ''
		presetId = (parsed.searchParams.get('id') || '').trim()
		const rawRev = parsed.searchParams.get('ifRev')
		if (rawRev !== null && rawRev !== '') ifRev = Number(rawRev)
	} catch {
		forceRefresh = false
	}

	const platform = typeof deps.getPlatform === 'function'
		? deps.getPlatform()
		: process.platform
	const rev = readRev(deps)

	// 0. 单份预设详情按需拉取（编辑/复制时仅拉这 1 份完整 systemPrompt，列表页零正文传输）
	if (view === 'preset') {
		if (!presetId) {
			return Response.json({ ok: false, error: '缺少参数 id' }, { status: 400 })
		}
		const found = deps.getPresets().find((p) => p.id === presetId)
		if (!found) {
			return Response.json({ ok: false, error: `找不到预设：${presetId}` }, { status: 404 })
		}
		return Response.json({ ok: true, rev, preset: found, sourceHash: computePresetSourceHash(found) })
	}

	// 1. 混合模板库按需视图：首屏零网络秒开 getLocalCatalog()，&refresh=1 强制云端检查更新
	if (view === 'starters') {
		const manager = deps.cloudStarters
		if (!manager || typeof manager.getCatalog !== 'function') {
			return Response.json({
				ok: true,
				startersByLang: { zh: [], en: [] },
				starterTeamsByLang: { zh: [], en: [] },
				meta: { syncedAt: null, sourceUrl: '', source: 'none', catalogRevision: 0, fromCache: false },
			})
		}
		const cloud = typeof manager.getLocalCatalog === 'function'
			? manager.getLocalCatalog()
			: await manager.getCatalog({ forceRefresh: false })
		if (!cloud.ok) {
			return Response.json({
				ok: false,
				code: cloud.code || 'cloud_starters_unavailable',
				error: cloud.error || cloud.message || '云端模板库不可用',
				message: cloud.message || cloud.error || '云端模板库不可用',
				retryable: true,
			})
		}
		const catalog = cloud.catalog
		return Response.json({
			ok: true,
			startersByLang: {
				zh: manager.getPresetTemplates('zh', catalog),
				en: manager.getPresetTemplates('en', catalog),
			},
			starterTeamsByLang: {
				zh: manager.getTeamTemplates('zh', catalog),
				en: manager.getTeamTemplates('en', catalog),
			},
			meta: cloud.meta || {
				syncedAt: cloud.syncedAt || null,
				sourceUrl: cloud.sourceUrl || '',
				source: cloud.source || 'cloud-cache',
				catalogRevision: cloud.catalogRevision || 0,
				fromCache: cloud.fromCache === true,
			},
		})
	}

	// 2. 对话框快捷点将超轻视图：仅返回启用项摘要（~2 KB），支持 ifRev 零传输短路
	if (view === 'composer') {
		if (rev !== null && ifRev !== null && rev === ifRev) {
			return Response.json({ ok: true, unchanged: true, rev })
		}
		const allPresets = deps.getPresets()
		const allTeams = typeof deps.getTeams === 'function' ? deps.getTeams() : []
		const presetMeta = typeof deps.getPresetMeta === 'function' ? deps.getPresetMeta() : {}
		const usage = readUsageSummary(deps)
		const presets = []
		for (let i = 0; i < allPresets.length; i++) {
			const p = allPresets[i]
			if (p.enabled === false) continue
			const item = {
				id: p.id,
				name: p.name,
				description: p.description,
				caps: classifyToolCapabilities(p.tools, p.mcp),
			}
			if (p.pinned === true) item.pinned = true
			if (p.model) item.model = p.model
			if (presetMeta[p.id]?.scope === 'workspace') item.scope = 'workspace'
			if (usage.byPreset[p.id]?.dispatches > 0) item.dispatches = usage.byPreset[p.id].dispatches
			presets.push(item)
		}
		const teams = []
		for (let i = 0; i < allTeams.length; i++) {
			const tm = allTeams[i]
			if (tm.enabled === false) continue
			teams.push({
				id: tm.id,
				name: tm.name,
				description: tm.description,
				mode: tm.mode,
				members: Array.isArray(tm.members) ? tm.members.map((m) => ({ memberId: m.memberId, name: m.name || m.alias || m.memberId, roleInTeam: m.roleInTeam || '' })) : [],
			})
		}
		const settings = readSettings(deps)
		const workspaceKey = typeof deps.getWorkspaceKey === 'function' ? deps.getWorkspaceKey() : ''
		return Response.json({
			ok: true,
			rev,
			presets,
			teams,
			orchestration: settings.orchestration,
			projectScopedRecent: settings.projectScopedRecent !== false,
			workspaceKey,
		})
	}

	// 3. 面板精简视图：不含死载荷（telemetry/workflows）与重复静态模板，支持 ifRev 短路
	if (view === 'panel' && !forceRefresh && rev !== null && ifRev !== null && rev === ifRev) {
		return Response.json({ ok: true, unchanged: true, rev })
	}

	const defaultCapabilities = {
		platform,
		defaultShellTool: platform === 'win32' ? 'pwsh' : 'bash',
		builtinTools: KNOWN_TOOLS,
		mcpServers: [],
	}
	const [availableModels, capabilities] = await Promise.all([
		typeof deps.getAvailableModels === 'function'
			? Promise.resolve().then(() => deps.getAvailableModels({ forceRefresh })).catch(() => [])
			: [],
		typeof deps.getCapabilities === 'function'
			? Promise.resolve().then(() => deps.getCapabilities()).catch(() => defaultCapabilities)
			: defaultCapabilities,
	])
	const storageMode = typeof deps.getStorageMode === 'function' ? deps.getStorageMode() : 'config'
	const workspaceAvailable = typeof deps.isWorkspaceAvailable === 'function' ? deps.isWorkspaceAvailable() === true : false
	const availableSkills = typeof deps.listSkills === 'function' ? deps.listSkills() : []
	const mutable = buildMutablePanelState(deps, { omitPrompt: view === 'panel' })

	const workspaceKey = typeof deps.getWorkspaceKey === 'function' ? deps.getWorkspaceKey() : ''
	const storageInfo = typeof deps.getStorageInfo === 'function'
		? deps.getStorageInfo()
		: { storageMode, userDir: '', workspaceDir: '' }

	if (view === 'panel') {
		return Response.json({
			ok: true,
			...mutable,
			knownTools: KNOWN_TOOLS,
			availableModels: Array.isArray(availableModels) ? availableModels : [],
			platform,
			capabilities,
			storageMode,
			storageInfo,
			workspaceAvailable,
			workspaceKey,
			availableSkills,
		})
	}

	// 4. 完整兼容模式（无 view 参数）：保留全部历史字段，仍享受全部后端缓存提速
	const telemetry = typeof deps.getTelemetry === 'function' ? deps.getTelemetry() : {}
	const workflows = typeof deps.listWorkflows === 'function' ? deps.listWorkflows() : []
	let startersByLang = { zh: [], en: [] }
	let starterTeamsByLang = { zh: [], en: [] }
	if (deps.cloudStarters && (typeof deps.cloudStarters.getLocalCatalog === 'function' || typeof deps.cloudStarters.getCatalog === 'function')) {
		const cloud = typeof deps.cloudStarters.getLocalCatalog === 'function'
			? deps.cloudStarters.getLocalCatalog()
			: await deps.cloudStarters.getCatalog({ forceRefresh: false }).catch(() => ({ ok: false }))
		if (cloud && cloud.ok) {
			startersByLang = {
				zh: deps.cloudStarters.getPresetTemplates('zh', cloud.catalog),
				en: deps.cloudStarters.getPresetTemplates('en', cloud.catalog),
			}
			starterTeamsByLang = {
				zh: deps.cloudStarters.getTeamTemplates('zh', cloud.catalog),
				en: deps.cloudStarters.getTeamTemplates('en', cloud.catalog),
			}
		}
	}
	const starters = lang === 'en' ? startersByLang.en : startersByLang.zh
	const starterTeams = lang === 'en' ? starterTeamsByLang.en : starterTeamsByLang.zh
	return Response.json({
		ok: true,
		...mutable,
		knownTools: KNOWN_TOOLS,
		availableModels: Array.isArray(availableModels) ? availableModels : [],
		platform,
		capabilities,
		starters,
		startersByLang,
		starterTeams,
		starterTeamsByLang,
		storageMode,
		workspaceAvailable,
		telemetry,
		workflows,
		availableSkills,
	})
}

/** 导入内容解析失败属于客户端输入问题，统一翻成 400。 */
function inspectImportOrThrow(deps, body, availableModels) {
	try {
		return inspectImportPayload(body.content, {
			existingPresets: deps.getPresets(),
			existingTeams: typeof deps.getTeams === 'function' ? deps.getTeams() : [],
			availableModels,
		})
	} catch (error) {
		throw badRequest(String(error?.message ?? error))
	}
}

/**
 * 预设清单的三类写动作共用一条读—改—写通道。
 * 写回调必须落在串行写锁里，并透传作用域与改名上下文给文件存储。
 */
async function writePresetsAction(deps, body) {
	const writeOptions = {}
	if (body.action === 'upsert' && body.preset && typeof body.preset === 'object') {
		if (body.scope === 'user' || body.scope === 'workspace') {
			writeOptions.scopeOverrides = { [body.preset.id]: body.scope }
		}
		if (typeof body.originalId === 'string' && body.originalId !== '' && body.originalId !== body.preset.id) {
			writeOptions.renamedFrom = { [body.preset.id]: body.originalId }
		}
	}
	await deps.writePresets((current) => applyAction(current, body), writeOptions)
	return {}
}

/**
 * POST 动作分发表：键是 `body.action`，值是 `(deps, body) => payload`。
 * 返回的对象会被展开进 `{ ok: true, ...payload }`。
 */
const ACTION_HANDLERS = {
	async refreshModels(deps) {
		const availableModels = typeof deps.getAvailableModels === 'function'
			? await deps.getAvailableModels({ forceRefresh: true })
			: []
		return { availableModels: Array.isArray(availableModels) ? availableModels : [] }
	},

	async setOrchestration(deps, body) {
		if (typeof body.enabled !== 'boolean') throw badRequest('setOrchestration 需要布尔 enabled')
		await deps.writeOrchestration(body.enabled)
		return {}
	},

	async updateSettings(deps, body) {
		if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
			throw badRequest('updateSettings 需要 settings 对象')
		}
		const patch = {}
		if (body.settings.orchestration !== undefined) {
			if (typeof body.settings.orchestration !== 'boolean') throw badRequest('settings.orchestration 必须是布尔值')
			patch.orchestration = body.settings.orchestration
		}
		if (body.settings.defaultScope !== undefined) {
			if (body.settings.defaultScope !== 'user' && body.settings.defaultScope !== 'workspace') {
				throw badRequest('settings.defaultScope 必须是 user 或 workspace')
			}
			patch.defaultScope = body.settings.defaultScope
		}
		if (body.settings.defaultModel !== undefined) {
			if (typeof body.settings.defaultModel !== 'string') throw badRequest('settings.defaultModel 必须是字符串')
			patch.defaultModel = body.settings.defaultModel.trim()
		}
		if (body.settings.defaultReasoningEffort !== undefined) {
			if (typeof body.settings.defaultReasoningEffort !== 'string') throw badRequest('settings.defaultReasoningEffort 必须是字符串')
			patch.defaultReasoningEffort = body.settings.defaultReasoningEffort.trim()
		}
		if (body.settings.showUsageStats !== undefined) {
			if (typeof body.settings.showUsageStats !== 'boolean') throw badRequest('settings.showUsageStats 必须是布尔值')
			patch.showUsageStats = body.settings.showUsageStats
		}
		if (body.settings.projectScopedRecent !== undefined) {
			if (typeof body.settings.projectScopedRecent !== 'boolean') throw badRequest('settings.projectScopedRecent 必须是布尔值')
			patch.projectScopedRecent = body.settings.projectScopedRecent
		}
		if (body.settings.templateSourceUrl !== undefined) {
			const checkedUrl = validateTemplateSourceUrl(body.settings.templateSourceUrl)
			if (!checkedUrl.ok) throw badRequest(checkedUrl.message)
			patch.templateSourceUrl = checkedUrl.value
		}
		if (body.settings.compactionEnabled !== undefined) {
			if (typeof body.settings.compactionEnabled !== 'boolean') throw badRequest('settings.compactionEnabled 必须是布尔值')
			patch.compactionEnabled = body.settings.compactionEnabled
		}
		if (body.settings.compactionThresholdRatio !== undefined) {
			const checkedRatio = validateCompactionThresholdRatio(body.settings.compactionThresholdRatio)
			if (!checkedRatio.ok) throw badRequest(checkedRatio.message)
			patch.compactionThresholdRatio = checkedRatio.value
		}
		if (body.settings.timeContextEnabled !== undefined) {
			if (typeof body.settings.timeContextEnabled !== 'boolean') throw badRequest('settings.timeContextEnabled 必须是布尔值')
			patch.timeContextEnabled = body.settings.timeContextEnabled
		}
		if (body.settings.keepPresetsRegisteredOnStartup !== undefined) {
			if (typeof body.settings.keepPresetsRegisteredOnStartup !== 'boolean') throw badRequest('settings.keepPresetsRegisteredOnStartup 必须是布尔值')
			patch.keepPresetsRegisteredOnStartup = body.settings.keepPresetsRegisteredOnStartup
		}
		if (typeof deps.writeSettings === 'function') {
			const settings = await deps.writeSettings(patch)
			return { settings }
		}
		if (typeof patch.orchestration === 'boolean' && typeof deps.writeOrchestration === 'function') {
			await deps.writeOrchestration(patch.orchestration)
		}
		return { settings: readSettings(deps) }
	},

	async setPinned(deps, body) {
		if (typeof body.id !== 'string' || body.id.trim() === '' || typeof body.pinned !== 'boolean') {
			throw badRequest('setPinned 需要非空 id 与布尔 pinned')
		}
		await deps.writePresets((current) => {
			const idx = current.findIndex((p) => p.id === body.id.trim())
			if (idx < 0) throw badRequest(`setPinned 找不到预设：${body.id}`)
			const next = current.slice()
			const copy = { ...next[idx] }
			if (body.pinned) copy.pinned = true
			else delete copy.pinned
			next[idx] = copy
			const validated = validateConfig({ presets: next })
			if (validated.issues) throw badRequest(validated.issues.map((i) => i.message).join('；'))
			return validated.value.presets
		})
		return {}
	},

	async exportPack(deps, body) {
		const all = deps.getPresets()
		const allTeams = typeof deps.getTeams === 'function' ? deps.getTeams() : []
		const hasExplicitTeamIds = Array.isArray(body.teamIds) && body.teamIds.length > 0
		const hasExplicitIds = Array.isArray(body.ids) && body.ids.length > 0
		const selectedTeams = hasExplicitTeamIds
			? allTeams.filter((t) => body.teamIds.includes(t.id))
			: (body.includeTeams !== false && !hasExplicitIds ? allTeams : [])
		const selected = hasExplicitIds
			? all.filter((p) => body.ids.includes(p.id))
			: (hasExplicitTeamIds ? [] : all)
		if (selected.length === 0 && selectedTeams.length === 0) throw badRequest('没有可导出的预设或团队。')
		const workflows = body.includeWorkflows !== false && selectedTeams.length === 0 && typeof deps.listWorkflows === 'function'
			? deps.listWorkflows()
			: []
		return exportPresetPack(selected, {
			format: body.format === 'markdown' ? 'markdown' : 'json',
			teams: body.format === 'markdown' && selected.length > 0 ? [] : selectedTeams,
			allPresets: all,
			teamOnly: hasExplicitTeamIds && !hasExplicitIds,
			workflows: body.format === 'markdown' ? [] : workflows,
		})
	},

	async inspectImport(deps, body) {
		const availableModels = typeof deps.getAvailableModels === 'function'
			? await deps.getAvailableModels({ forceRefresh: false })
			: []
		return { inspection: inspectImportOrThrow(deps, body, availableModels) }
	},

	async applyImport(deps, body) {
		const availableModels = typeof deps.getAvailableModels === 'function'
			? await deps.getAvailableModels({ forceRefresh: false })
			: []
		const inspection = inspectImportOrThrow(deps, body, availableModels)
		let importSummary = { imported: [], skipped: [] }
		const presetIdRemap = {}
		if (inspection.presets.length > 0) {
			await deps.writePresets((current) => {
				const applied = applyImportPayload(inspection.presets, {
					currentPresets: current,
					conflictMode: body.conflictMode || 'rename',
					modelMap: body.modelMap || {},
					stripHighRisk: body.stripHighRisk === true,
				})
				importSummary = { imported: applied.imported, skipped: applied.skipped }
				for (const item of applied.imported) {
					if (item.action === 'renamed' && item.from) {
						presetIdRemap[item.from] = item.id
					}
				}
				return applied.presets
			})
		}
		let teamSummary = { imported: [], skipped: [] }
		if (body.importTeams !== false && inspection.teams.length > 0 && typeof deps.writeTeams === 'function') {
			await deps.writeTeams((current) => {
				const applied = applyTeamImportPayload(inspection.teams, {
					currentTeams: current,
					conflictMode: body.conflictMode || 'rename',
					presetIdRemap,
				})
				teamSummary = { imported: applied.imported, skipped: applied.skipped }
				return applied.teams
			})
		}
		let importedWorkflows = 0
		if (body.importWorkflows !== false && inspection.workflows.length > 0 && typeof deps.saveWorkflow === 'function') {
			for (const wf of inspection.workflows) {
				try {
					deps.saveWorkflow(wf, { overwrite: body.conflictMode === 'overwrite' })
					importedWorkflows++
				} catch { /* ignore conflicting workflow */ }
			}
		}
		return {
			...importSummary,
			importedTeams: teamSummary.imported,
			skippedTeams: teamSummary.skipped,
			importedWorkflows,
		}
	},

	async upsertTeam(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队保存。')
		if (!body.team || typeof body.team !== 'object') throw badRequest('upsertTeam 需要 team 对象')
		const writeOptions = {}
		if (body.scope === 'user' || body.scope === 'workspace') {
			writeOptions.scopeOverrides = { [body.team.id]: body.scope }
		}
		if (typeof body.originalId === 'string' && body.originalId !== '' && body.originalId !== body.team.id) {
			writeOptions.renamedFrom = { [body.team.id]: body.originalId }
		}
		await deps.writeTeams((current) => applyTeamUpsert(current, body), writeOptions)
		return {}
	},

	async deleteTeam(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队删除。')
		await deps.writeTeams((current) => applyTeamDelete(current, body))
		return {}
	},

	async setTeamEnabled(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队启停。')
		if (typeof body.enabled !== 'boolean') throw badRequest('setTeamEnabled 需要布尔 enabled')
		const ids = typeof body.id === 'string' && body.id.trim() !== ''
			? [body.id.trim()]
			: requireIdList(body.ids, 'setTeamEnabled')
		await deps.writeTeams((current) => {
			const curIds = new Set(current.map((t) => t.id))
			const idSet = new Set(ids)
			const missing = ids.filter((id) => !curIds.has(id))
			if (missing.length > 0) throw badRequest(`setTeamEnabled 找不到团队：${missing.join(', ')}`)
			return current.map((t) => (idSet.has(t.id) ? { ...t, enabled: body.enabled } : t))
		})
		return {}
	},

	async checkDeleteImpact(deps, body) {
		const ids = typeof body.id === 'string' && body.id.trim() !== ''
			? [body.id.trim()]
			: requireIdList(body.ids, 'checkDeleteImpact')
		const refsMap = typeof deps.getPresetTeamRefs === 'function'
			? deps.getPresetTeamRefs()
			: buildPresetTeamRefsMap(typeof deps.getTeams === 'function' ? deps.getTeams() : [])
		const affected = []
		for (const id of ids) {
			if (refsMap[id]?.length > 0) affected.push({ presetId: id, teams: refsMap[id] })
		}
		return { affected }
	},

	async saveWorkflow(deps, body) {
		if (typeof deps.saveWorkflow !== 'function') throw new Error('当前环境不支持工作流剧本保存。')
		const saved = deps.saveWorkflow(body.workflow, { overwrite: body.overwrite === true })
		return { ...saved }
	},

	async deleteWorkflow(deps, body) {
		if (typeof deps.deleteWorkflow !== 'function') throw new Error('当前环境不支持工作流剧本删除。')
		if (typeof body.id !== 'string' || body.id.trim() === '') throw badRequest('deleteWorkflow 需要非空 id')
		const removed = deps.deleteWorkflow(body.id.trim())
		return { id: removed.id }
	},

	async clearTelemetry(deps) {
		deps.clearTelemetry?.()
		return {}
	},

	async lint(deps, body) {
		if (body.team && typeof body.team === 'object') {
			return { report: lintTeam(body.team) }
		}
		if (!body.preset || typeof body.preset !== 'object') throw badRequest('lint 需要 preset 对象')
		const platform = typeof deps.getPlatform === 'function' ? deps.getPlatform() : process.platform
		let availableSkillIds
		if (typeof deps.listSkills === 'function') {
			try {
				const list = deps.listSkills()
				if (Array.isArray(list)) availableSkillIds = list.map((s) => s?.id).filter(Boolean)
			} catch { /* ignore */ }
		}
		let availableMcpServers
		if (typeof deps.getCapabilities === 'function') {
			try {
				const caps = await deps.getCapabilities()
				if (Array.isArray(caps?.mcpServers)) availableMcpServers = caps.mcpServers.map((s) => (typeof s === 'string' ? s : s?.id)).filter(Boolean)
			} catch { /* ignore */ }
		}
		return {
			report: lintPreset(body.preset, {
				allPresets: deps.getPresets(),
				platform,
				...(availableSkillIds ? { availableSkillIds } : {}),
				...(availableMcpServers ? { availableMcpServers } : {}),
			}),
		}
	},

	async testRun(deps, body) {
		if (!body.preset || typeof body.preset !== 'object') throw badRequest('testRun 需要 preset 对象')
		if (typeof deps.testRun !== 'function') {
			throw new Error('当前环境不支持 Playground 试跑。')
		}
		const result = await deps.testRun({
			preset: body.preset,
			taskScope: body.taskScope,
			context: body.context,
			vars: body.vars,
			readOnly: body.readOnly !== false,
			live: body.live === true,
		})
		return { ...result }
	},

	async importStarters(deps, body) {
		const ids = requireIdList(body.ids, 'importStarters')
		const lang = normalizeLang(body.lang)
		const manager = deps.cloudStarters
		if (!manager || (typeof manager.getEffectiveCatalog !== 'function' && typeof manager.getCatalog !== 'function')) {
			throw new Error('当前环境未配置云端模板库。')
		}

		const cloud = typeof manager.getEffectiveCatalog === 'function'
			? manager.getEffectiveCatalog(body.expectedRevision)
			: await manager.getCatalog({ forceRefresh: false })
		if (!cloud.ok) {
			if (cloud.code === 'catalog_revision_mismatch') throw badRequest(cloud.message)
			throw new Error(cloud.message || cloud.error || '模板库不可用')
		}
		const sourceUrl = typeof cloud.sourceUrl === 'string' ? cloud.sourceUrl.trim() : (typeof cloud.meta?.sourceUrl === 'string' ? cloud.meta.sourceUrl.trim() : '')
		const isExternalSource = sourceUrl !== '' && !isDefaultCloudSourceUrl(sourceUrl)
		const templates = manager.getPresetTemplates(lang, cloud.catalog)
		const catalog = new Map(templates.map((t) => [t.id, t]))
		const missing = ids.filter((id) => !catalog.has(id))
		if (missing.length > 0) throw badRequest(`未知模板 ID：${missing.join(', ')}`)

		const warnings = []
		const securityWarnings = []
		const blocked = []
		const ignoredMcp = []
		for (const id of ids) {
			const tpl = catalog.get(id)
			if (Array.isArray(tpl.droppedTools) && tpl.droppedTools.length > 0) warnings.push({ id, droppedTools: tpl.droppedTools })
			if (Array.isArray(tpl.mcp) && tpl.mcp.length > 0) ignoredMcp.push({ id, mcp: tpl.mcp })
			const audit = auditPresetSecurity(tpl)
			const hasExtraPlugins = Array.isArray(tpl.extraPlugins) && tpl.extraPlugins.length > 0
			if (audit.risk !== 'low' || hasExtraPlugins) {
				securityWarnings.push({ id, name: tpl.name, risk: audit.risk, flags: audit.flags, findings: audit.findings })
			}
			if (isExternalSource && (hasExtraPlugins || audit.risk === 'high')) {
				blocked.push(`${id}（${audit.flags.join('、') || '高危权限'}）`)
			}
		}
		if (blocked.length > 0 && body.confirmHighRisk !== true) {
			throw badRequest(`已阻断外部模板源的高危模板静默导入：${blocked.join('；')}。请核验来源后显式确认 confirmHighRisk。`)
		}
		const imported = []
		const skipped = []
		const inheritReasoningEffort = body.inheritReasoningEffort === true
		const conflictMode = body.conflictMode === 'skip' ? 'skip' : 'rename'
		const scopeOverrides = {}
		await deps.writePresets((current) => {
			const existingIds = new Set(current.map((p) => p.id))
			const next = current.slice()
			for (const starterId of ids) {
				const tpl = catalog.get(starterId)
				if (conflictMode === 'skip' && existingIds.has(tpl.id)) {
					skipped.push(tpl.id)
					continue
				}
				let finalId = tpl.id
				let suffix = 2
				while (existingIds.has(finalId)) {
					finalId = `${tpl.id}-${suffix++}`
				}
				existingIds.add(finalId)
				const candidate = {
					id: finalId,
					name: tpl.name,
					description: tpl.description,
					systemPrompt: tpl.systemPrompt,
					mcpMode: 'none',
					enabled: true,
				}
				if (tpl.reasoningEffort && !inheritReasoningEffort) candidate.reasoningEffort = tpl.reasoningEffort
				if (tpl.runtimeContext) candidate.runtimeContext = tpl.runtimeContext
				if (Array.isArray(tpl.tools) && tpl.tools.length > 0) candidate.tools = tpl.tools
				if (Array.isArray(tpl.tags) && tpl.tags.length > 0) candidate.tags = tpl.tags
				const checked = validatePreset(candidate, new Set())
				if (checked.issues) throw badRequest(checked.issues.map((i) => i.message).join('；'))
				next.push(checked.value)
				imported.push(finalId)
				scopeOverrides[finalId] = 'user'
			}
			return next
		}, { scopeOverrides })
		return {
			imported,
			skipped,
			warnings,
			...(ignoredMcp.length > 0 ? { ignoredMcp } : {}),
			...(securityWarnings.length > 0 ? { securityWarnings } : {}),
		}
	},

	async importStarterTeams(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队保存。')
		const ids = requireIdList(body.ids, 'importStarterTeams')
		const lang = body.lang === 'en' ? 'en' : 'zh'
		const manager = deps.cloudStarters
		if (!manager || (typeof manager.getEffectiveCatalog !== 'function' && typeof manager.getCatalog !== 'function')) {
			throw new Error('当前环境未配置云端模板库。')
		}
		const cloud = typeof manager.getEffectiveCatalog === 'function'
			? manager.getEffectiveCatalog(body.expectedRevision)
			: await manager.getCatalog({ forceRefresh: false })
		if (!cloud.ok) {
			if (cloud.code === 'catalog_revision_mismatch') throw badRequest(cloud.message)
			throw new Error(cloud.message || cloud.error || '模板库不可用')
		}
		const sourceUrl = typeof cloud.sourceUrl === 'string' ? cloud.sourceUrl.trim() : (typeof cloud.meta?.sourceUrl === 'string' ? cloud.meta.sourceUrl.trim() : '')
		const isExternalSource = sourceUrl !== '' && !isDefaultCloudSourceUrl(sourceUrl)
		const templates = manager.getTeamTemplates(lang, cloud.catalog)
		const catalog = new Map(templates.map((t) => [t.id, t]))
		const unknown = ids.filter((id) => !catalog.has(id))
		if (unknown.length > 0) throw badRequest(`未知团队模板 ID：${unknown.join(', ')}`)
		const selected = ids.map((id) => catalog.get(id))
		const stripExtraPlugins = body.stripExtraPlugins === true
		const warnings = []
		const securityWarnings = []
		const blockedExtraPlugins = []
		const blockedHighRisk = []
		for (const tpl of selected) {
			const dropped = [...new Set((tpl.members || []).flatMap((m) => Array.isArray(m.droppedTools) ? m.droppedTools : []))]
			if (dropped.length > 0) warnings.push({ id: tpl.id, droppedTools: dropped })
			const audit = auditTeamSecurity(tpl)
			if (audit.risk !== 'low' || audit.hasExtraPlugins) {
				securityWarnings.push({ id: tpl.id, name: tpl.name, risk: audit.risk, flags: audit.flags, members: audit.memberReports })
			}
			if (audit.hasExtraPlugins && !stripExtraPlugins && !(body.allowExtraPlugins === true && (!isExternalSource || body.confirmHighRisk === true))) {
				blockedExtraPlugins.push(tpl.id)
			} else if (isExternalSource && audit.risk === 'high' && !stripExtraPlugins && body.confirmHighRisk !== true) {
				blockedHighRisk.push(`${tpl.id}（${audit.flags.join('、')}）`)
			} else if (isExternalSource && stripExtraPlugins && body.confirmHighRisk !== true) {
				// 剥离 extraPlugins 后复核剩余风险（如 mcp: ['*']、shell、提示词注入等）。
				const sanitized = {
					...tpl,
					members: (tpl.members || []).map((m) => {
						const c = { ...m }
						delete c.extraPlugins
						return c
					}),
				}
				const reAudit = auditTeamSecurity(sanitized)
				if (reAudit.risk === 'high') {
					blockedHighRisk.push(`${tpl.id}（${reAudit.flags.join('、')}）`)
				}
			}
		}
		if (blockedExtraPlugins.length > 0) {
			throw badRequest(`已阻断包含未经授权 extraPlugins 的团队模板导入：${blockedExtraPlugins.join(', ')}。可传 stripExtraPlugins: true 剥离后导入。`)
		}
		if (blockedHighRisk.length > 0) {
			throw badRequest(`已阻断外部模板源的高危团队模板静默导入：${blockedHighRisk.join('；')}。请核验来源后显式确认 confirmHighRisk。`)
		}
		const inheritReasoningEffort = body.inheritReasoningEffort === true
		const conflictMode = body.conflictMode === 'skip' ? 'skip' : 'rename'
		const strippedExtraPlugins = []
		const prepared = selected.map((tpl) => ({
			...tpl,
			members: (tpl.members || []).map((m) => {
				const copy = { ...m, mcpMode: 'none' }
				delete copy.mcp
				delete copy.droppedTools
				if (stripExtraPlugins && Array.isArray(copy.extraPlugins) && copy.extraPlugins.length > 0) {
					strippedExtraPlugins.push({ teamId: tpl.id, memberId: copy.memberId, plugins: copy.extraPlugins.map((e) => e?.name || e?.id) })
					delete copy.extraPlugins
				}
				if (inheritReasoningEffort) delete copy.reasoningEffort
				return copy
			}),
		}))
		const importedTeams = []
		const skippedTeams = []
		const teamScopeOverrides = {}
		await deps.writeTeams((current) => {
			const applied = applyTeamImportPayload(prepared, { currentTeams: current, conflictMode, presetIdRemap: {} })
			for (const item of applied.imported) {
				importedTeams.push(item)
				teamScopeOverrides[item.id] = 'user'
			}
			for (const id of applied.skipped) skippedTeams.push(id)
			return applied.teams
		}, { scopeOverrides: teamScopeOverrides })
		return {
			importedTeams,
			skippedTeams,
			warnings,
			...(strippedExtraPlugins.length > 0 ? { strippedExtraPlugins } : {}),
			...(securityWarnings.length > 0 ? { securityWarnings } : {}),
		}
	},

	async getHistory(deps, body) {
		if (typeof deps.listHistory !== 'function') {
			throw new Error('当前存储模式不支持历史版本查看。')
		}
		if (typeof body.id !== 'string' || body.id.trim() === '') {
			throw badRequest('getHistory 需要非空 id')
		}
		return { versions: deps.listHistory(body.id.trim()) }
	},

	async rollback(deps, body) {
		if (typeof deps.rollback !== 'function') {
			throw new Error('当前存储模式不支持历史版本回滚。')
		}
		if (typeof body.id !== 'string' || body.id.trim() === '' || typeof body.versionId !== 'string' || body.versionId.trim() === '') {
			throw badRequest('rollback 需要 id 与 versionId')
		}
		const restored = await deps.rollback(body.id.trim(), body.versionId.trim(), body.scope)
		return { preset: restored }
	},

	async listTrash(deps) {
		const items = typeof deps.listTrash === 'function' ? deps.listTrash() : []
		return { items }
	},

	async restoreTrash(deps, body) {
		if (typeof deps.restoreTrash !== 'function') {
			throw new Error('当前存储模式不支持回收站恢复。')
		}
		if (typeof body.trashId !== 'string' || body.trashId.trim() === '') {
			throw badRequest('restoreTrash 需要 trashId')
		}
		const restored = await deps.restoreTrash(body.trashId.trim(), { overwrite: body.overwrite === true })
		if (restored && restored.kind === 'team') {
			return { kind: 'team', team: restored.team }
		}
		return { kind: 'preset', preset: restored }
	},

	async purgeTrash(deps, body) {
		if (typeof deps.purgeTrash !== 'function') {
			throw new Error('当前存储模式不支持清空回收站。')
		}
		const result = await deps.purgeTrash(typeof body.trashId === 'string' && body.trashId.trim() !== '' ? body.trashId.trim() : undefined)
		return { ...result }
	},

	async upsert(deps, body) {
		return writePresetsAction(deps, body)
	},

	async delete(deps, body) {
		return writePresetsAction(deps, body)
	},

	async setEnabled(deps, body) {
		return writePresetsAction(deps, body)
	},

	async batchPatch(deps, body) {
		return writePresetsAction(deps, body)
	},

	async batchPatchTeams(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队保存。')
		const ids = requireIdList(body.ids, 'batchPatchTeams')
		const hasModel = body.model !== undefined
		const hasEffort = body.reasoningEffort !== undefined
		if (!hasModel && !hasEffort) throw badRequest('batchPatchTeams 至少需要提供 model 或 reasoningEffort')
		if (hasModel && typeof body.model !== 'string') throw badRequest('batchPatchTeams 的 model 必须是字符串')
		if (hasEffort && typeof body.reasoningEffort !== 'string') throw badRequest('batchPatchTeams 的 reasoningEffort 必须是字符串')
		await deps.writeTeams((current) => {
			const curIds = new Set(current.map((t) => t.id))
			const missing = ids.filter((id) => !curIds.has(id))
			if (missing.length > 0) throw badRequest(`batchPatchTeams 找不到团队：${missing.join(', ')}`)
			const idSet = new Set(ids)
			return current.map((team) => {
				if (!idSet.has(team.id)) return team
				const members = (team.members || []).map((m) => {
					const next = { ...m }
					if (hasModel) {
						const v = body.model.trim()
						if (v === '') delete next.model
						else next.model = v
					}
					if (hasEffort) {
						const v = body.reasoningEffort.trim()
						if (v === '') delete next.reasoningEffort
						else next.reasoningEffort = v
					}
					return next
				})
				const checked = validateTeam({ ...team, members })
				if (checked.issues) throw badRequest(checked.issues.map((i) => i.message).join('；'))
				return checked.value
			})
		})
		return {}
	},

	async saveMemberAsPreset(deps, body) {
		if (!body.member || typeof body.member !== 'object') throw badRequest('saveMemberAsPreset 需要 member 对象')
		const member = body.member
		const existing = deps.getPresets()
		const existingIds = new Set(existing.map((p) => p.id))
		const sourceId = typeof member.sourcePresetId === 'string' ? member.sourcePresetId.trim() : ''
		let base = /^[a-z][a-z0-9-]*$/.test(sourceId) ? sourceId : ''
		if (base === '') {
			const s = String(member.name || member.alias || '').normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
			base = s !== '' && /^[a-z]/.test(s) ? s : 'member'
		}
		let id = base
		let seq = 2
		while (existingIds.has(id)) {
			id = `${base}-${seq++}`
		}
		const candidate = {
			id,
			name: typeof member.name === 'string' && member.name.trim() !== '' ? member.name.trim() : (typeof member.alias === 'string' && member.alias.trim() !== '' ? member.alias.trim() : id),
			description: typeof member.description === 'string' && member.description.trim() !== '' ? member.description.trim() : '从团队成员另存为子智能体',
			systemPrompt: typeof member.systemPrompt === 'string' ? member.systemPrompt : '',
			enabled: member.enabled !== false,
		}
		for (const key of ['tools', 'model', 'reasoningEffort', 'skills', 'skillsMode', 'mcp', 'mcpMode', 'runtimeContext', 'personaMode', 'compaction', 'timeContext', 'subagentControl', 'loadProjectInstructions', 'timeoutMs', 'extraPlugins']) {
			if (member[key] !== undefined) candidate[key] = member[key]
		}
		const checked = validatePreset(candidate, new Set())
		if (checked.issues) throw badRequest(checked.issues.map((i) => i.message).join('；'))
		const preset = checked.value
		await deps.writePresets((current) => [...current, preset], { scopeOverrides: { [preset.id]: 'user' } })
		return { preset }
	},

	async syncTeamMemberFromSource(deps, body) {
		if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队保存。')
		const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : (typeof body.id === 'string' ? body.id.trim() : '')
		const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : ''
		if (!teamId || !memberId) throw badRequest('syncTeamMemberFromSource 需要非空 teamId 与 memberId')
		const presets = deps.getPresets()
		let updatedTeam = null
		let updatedMember = null
		await deps.writeTeams((current) => {
			const teamIdx = current.findIndex((t) => t.id === teamId)
			if (teamIdx < 0) throw badRequest(`syncTeamMemberFromSource 找不到团队：${teamId}`)
			const team = current[teamIdx]
			const members = Array.isArray(team.members) ? team.members : []
			const memIdx = members.findIndex((m) => m.memberId === memberId)
			if (memIdx < 0) throw badRequest(`团队 ${teamId} 中找不到成员：${memberId}`)
			const member = members[memIdx]
			const sourceId = typeof member.sourcePresetId === 'string' ? member.sourcePresetId.trim() : ''
			if (!sourceId) throw badRequest(`成员 ${memberId} 没有关联源预设（sourcePresetId）`)
			const src = presets.find((p) => p.id === sourceId)
			if (!src) throw badRequest(`找不到源预设：${sourceId}`)

			// 仅保留团队内专属字段（memberId / alias / stage / roleInTeam / writeScopes / sourcePresetId），
			// 核心配置字段完整同步源预设并刷新 sourcePresetHash。
			const synced = {
				memberId: member.memberId,
				name: src.name,
				systemPrompt: src.systemPrompt,
				enabled: src.enabled !== false,
				stage: team.mode === 'staged' ? (member.stage || 1) : 1,
				sourcePresetId: sourceId,
				sourcePresetHash: computePresetSourceHash(src),
			}
			if (typeof src.description === 'string' && src.description !== '') synced.description = src.description
			if (Array.isArray(src.tools) && src.tools.length > 0) synced.tools = src.tools.slice()
			if (src.model !== undefined) synced.model = src.model
			if (src.reasoningEffort !== undefined) synced.reasoningEffort = src.reasoningEffort
			if (Array.isArray(src.skills) && src.skills.length > 0) synced.skills = src.skills.slice()
			if (src.skillsMode !== undefined) synced.skillsMode = src.skillsMode
			if (Array.isArray(src.mcp) && src.mcp.length > 0) synced.mcp = src.mcp.slice()
			if (src.mcpMode !== undefined) synced.mcpMode = src.mcpMode
			if (src.runtimeContext !== undefined) synced.runtimeContext = src.runtimeContext
			if (src.personaMode !== undefined) synced.personaMode = src.personaMode
			if (src.compaction !== undefined) synced.compaction = src.compaction
			if (src.timeContext !== undefined) synced.timeContext = src.timeContext
			if (src.subagentControl !== undefined) synced.subagentControl = src.subagentControl
			if (src.loadProjectInstructions !== undefined) synced.loadProjectInstructions = src.loadProjectInstructions
			if (src.timeoutMs !== undefined) synced.timeoutMs = src.timeoutMs
			if (Array.isArray(src.extraPlugins) && src.extraPlugins.length > 0) synced.extraPlugins = structuredClone(src.extraPlugins)
			if (typeof member.alias === 'string' && member.alias !== '') synced.alias = member.alias
			if (typeof member.roleInTeam === 'string' && member.roleInTeam !== '') synced.roleInTeam = member.roleInTeam
			if (Array.isArray(member.writeScopes) && member.writeScopes.length > 0) synced.writeScopes = member.writeScopes.slice()

			const nextMembers = members.slice()
			nextMembers[memIdx] = synced
			const checked = validateTeam({ ...team, members: nextMembers })
			if (checked.issues) throw badRequest(checked.issues.map((i) => i.message).join('；'))
			updatedTeam = checked.value
			updatedMember = updatedTeam.members[memIdx]
			const nextTeams = current.slice()
			nextTeams[teamIdx] = updatedTeam
			return nextTeams
		})
		return { team: updatedTeam, member: updatedMember }
	},
}

/**
 * 把一个动作应用到当前清单，返回新的完整清单。
 *
 * 批量动作（`ids`）一次请求只写一次配置：插件重启一次，面板也只刷新一次。
 * 批量里只要有一个 ID 在当前清单中不存在就整批拒绝，绝不静默删一半。
 *
 * @param current - 当前生效的预设数组。
 * @param body - `{ action: 'upsert' | 'delete' | 'setEnabled', ... }`。
 * @throws 动作不认识或校验失败时抛 HttpError(400)。
 */
function applyAction(current, body) {
	if (!body || typeof body !== 'object') throw badRequest('请求体必须是对象')
	if (body.action === 'delete') {
		if (typeof body.id === 'string' && body.id !== '') {
			if (!current.some((preset) => preset.id === body.id)) {
				throw badRequest(`delete 找不到预设：${body.id}`)
			}
			return current.filter((preset) => preset.id !== body.id)
		}
		const ids = requireIdList(body.ids, 'delete')
		const curIds = new Set(current.map((p) => p.id))
		const idSet = new Set(ids)
		const missing = ids.filter((id) => !curIds.has(id))
		if (missing.length > 0) throw badRequest(`delete 找不到预设：${missing.join(', ')}`)
		return current.filter((preset) => !idSet.has(preset.id))
	}
	if (body.action === 'setEnabled') {
		if (typeof body.enabled !== 'boolean') throw badRequest('setEnabled 需要布尔 enabled')
		const ids = requireIdList(body.ids, 'setEnabled')
		const curIds = new Set(current.map((p) => p.id))
		const idSet = new Set(ids)
		const missing = ids.filter((id) => !curIds.has(id))
		if (missing.length > 0) throw badRequest(`setEnabled 找不到预设：${missing.join(', ')}`)
		// 只改 enabled，其余字段原样带过去；顺序不变，面板不会因为批量操作乱跳。
		return current.map((preset) => (idSet.has(preset.id) ? { ...preset, enabled: body.enabled } : preset))
	}
	if (body.action === 'batchPatch') {
		const ids = requireIdList(body.ids, 'batchPatch')
		const hasModel = body.model !== undefined
		const hasEffort = body.reasoningEffort !== undefined
		if (!hasModel && !hasEffort) throw badRequest('batchPatch 至少需要提供 model 或 reasoningEffort')
		if (hasModel && typeof body.model !== 'string') throw badRequest('batchPatch 的 model 必须是字符串')
		if (hasEffort && typeof body.reasoningEffort !== 'string') throw badRequest('batchPatch 的 reasoningEffort 必须是字符串')
		const curIds = new Set(current.map((p) => p.id))
		const idSet = new Set(ids)
		const missing = ids.filter((id) => !curIds.has(id))
		if (missing.length > 0) throw badRequest(`batchPatch 找不到预设：${missing.join(', ')}`)
		return current.map((preset) => {
			if (!idSet.has(preset.id)) return preset
			const next = { ...preset }
			if (hasModel) {
				const m = body.model.trim()
				if (m === '') delete next.model
				else next.model = m
			}
			if (hasEffort) {
				const e = body.reasoningEffort.trim()
				if (e === '') delete next.reasoningEffort
				else next.reasoningEffort = e
			}
			const checked = validatePreset(next, new Set())
			if (checked.issues) {
				throw badRequest(checked.issues.map((issue) => '预设校验失败：' + issue.message).join('；'))
			}
			return checked.value
		})
	}
	if (body.action !== 'upsert') throw badRequest('action 只支持 upsert / delete / setEnabled / batchPatch')
	if (!body.preset || typeof body.preset !== 'object') throw badRequest('upsert 需要 preset 对象')
	// originalId：编辑已有预设时的原 ID；显式传 null 表示“新建”。
	// 新建时手填已有 ID 必须撞名被拒，绝不能按 id 静默覆盖旧行。
	// 编辑已有预设（非空字符串 originalId）若原行已不存在（并发删除），显式报错不静默新建。
	// 其余情况（未传 originalId）按 body.preset.id 定位旧行（兼容旧调用方）。
	const creating = body.originalId === null
	const editingExplicit = typeof body.originalId === 'string' && body.originalId !== ''
	const originalId = creating
		? ''
		: (editingExplicit ? body.originalId : body.preset.id)
	const index = creating ? -1 : current.findIndex((preset) => preset.id === originalId)
	if (editingExplicit && index < 0) {
		throw badRequest(`找不到要编辑的预设：${originalId}，可能已被删除，请刷新列表。`)
	}
	const nextPresets = index >= 0 ? current.slice() : [...current, body.preset]
	if (index >= 0) nextPresets[index] = body.preset
	// 增量校验：仅对本次新增/修改的单个预设做完整 validatePreset + ID 查重，避免全量 O(N) 重验
	const seen = new Set()
	for (let i = 0; i < nextPresets.length; i++) {
		if (i === (index >= 0 ? index : nextPresets.length - 1)) continue
		seen.add(nextPresets[i].id)
	}
	const checked = validatePreset(body.preset, seen)
	if (checked.issues) {
		throw badRequest(checked.issues.map((issue) => '预设校验失败：' + issue.message).join('；'))
	}
	nextPresets[index >= 0 ? index : nextPresets.length - 1] = checked.value
	return nextPresets
}

/**
 * 批量动作的 ID 清单必须是非空字符串数组；去重后返回。
 *
 * 空数组直接拒绝：否则「批量删除 0 个」会被当成合法请求，
 * 前端却以为操作成功了。
 *
 * @param raw - 请求体里的 `ids`。
 * @param action - 动作名，用于报错文案。
 */
function requireIdList(raw, action) {
	if (!Array.isArray(raw) || raw.length === 0) throw badRequest(`${action} 需要 id 或非空 ids 数组`)
	if (raw.some((id) => typeof id !== 'string' || id === '')) throw badRequest(`${action} 的 ids 必须都是非空字符串`)
	return [...new Set(raw)]
}

function applyTeamUpsert(current, body) {
	const creating = body.originalId === null
	const editingExplicit = typeof body.originalId === 'string' && body.originalId !== ''
	const originalId = creating
		? ''
		: (editingExplicit ? body.originalId : body.team.id)
	const index = creating ? -1 : current.findIndex((t) => t.id === originalId)
	if (editingExplicit && index < 0) {
		throw badRequest(`找不到要编辑的团队：${originalId}，可能已被删除，请刷新列表。`)
	}
	const nextTeams = index >= 0 ? current.slice() : [...current, body.team]
	if (index >= 0) nextTeams[index] = body.team
	const seen = new Set()
	const valid = []
	for (const item of nextTeams) {
		const checked = validateTeam(item, seen)
		if (checked.issues) throw badRequest(checked.issues.map((i) => i.message).join('；'))
		valid.push(checked.value)
	}
	return valid
}

function applyTeamDelete(current, body) {
	if (typeof body.id === 'string' && body.id !== '') {
		if (!current.some((t) => t.id === body.id)) throw badRequest(`deleteTeam 找不到团队：${body.id}`)
		return current.filter((t) => t.id !== body.id)
	}
	const ids = requireIdList(body.ids, 'deleteTeam')
	const curIds = new Set(current.map((t) => t.id))
	const idSet = new Set(ids)
	const missing = ids.filter((id) => !curIds.has(id))
	if (missing.length > 0) throw badRequest(`deleteTeam 找不到团队：${missing.join(', ')}`)
	return current.filter((t) => !idSet.has(t.id))
}
