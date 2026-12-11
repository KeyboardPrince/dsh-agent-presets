/**
 * 管理面板的 Host 半边：一条已鉴权的 /api 路由，浏览器侧边栏面板调用。
 *
 * 两条规矩（抄 soul 的结论，少走弯路）：
 * - 只开一条路由，GET 读清单、POST 做操作（upsert/delete/setEnabled），面板是
 *   一个界面一个数据源，拆十几条路径只会让两侧对不上账。
 * - connection 是可选服务：没有它的 profile 丢面板但保派发工具，
 *   插件本体照常激活。
 *
 * @module dsh-agent-presets/panel
 */

import { ORCHESTRATION_POLICIES, validateConfig, validatePreset, KNOWN_TOOLS } from './config.js'
import { lintPreset } from './linter.js'
import { applyImportPayload, applyTeamImportPayload, exportPresetPack, inspectImportPayload } from './pack.js'
import { getStarterTemplates } from './starters.js'
import { buildPresetTeamRefsMap, diagnoseTeamHealth, validateTeam } from './teams.js'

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

/**
 * 构造路由处理器。
 *
 * @param deps - 预设清单、编排开关的读取与写回函数。
 */
function createPanelHandler(deps) {
	return async function handler(request) {
		try {
			if (request.method === 'GET') {
				let forceRefresh = false
				let lang = 'zh'
				try {
					const parsed = new URL(request.url, 'http://localhost')
					forceRefresh = parsed.searchParams.get('refreshModels') === '1'
					if (parsed.searchParams.get('lang') === 'en') lang = 'en'
				} catch {
					forceRefresh = false
				}
				const availableModels = typeof deps.getAvailableModels === 'function'
					? await deps.getAvailableModels({ forceRefresh })
					: []
				const platform = typeof deps.getPlatform === 'function'
					? deps.getPlatform()
					: process.platform
				const capabilities = typeof deps.getCapabilities === 'function'
					? await deps.getCapabilities()
					: { platform, defaultShellTool: platform === 'win32' ? 'pwsh' : 'bash', builtinTools: KNOWN_TOOLS, mcpServers: [] }
				const storageMode = typeof deps.getStorageMode === 'function' ? deps.getStorageMode() : 'config'
				const presetMeta = typeof deps.getPresetMeta === 'function' ? deps.getPresetMeta() : {}
				const trashItems = typeof deps.listTrash === 'function' ? deps.listTrash() : []
				const workspaceAvailable = typeof deps.isWorkspaceAvailable === 'function' ? deps.isWorkspaceAvailable() === true : false
				const orchestrationPolicy = typeof deps.getOrchestrationPolicy === 'function' ? deps.getOrchestrationPolicy() : 'balanced'
				const customOrchestrationPrompt = typeof deps.getCustomOrchestrationPrompt === 'function' ? deps.getCustomOrchestrationPrompt() : ''
				const telemetry = typeof deps.getTelemetry === 'function' ? deps.getTelemetry() : {}
				const workflows = typeof deps.listWorkflows === 'function' ? deps.listWorkflows() : []
				const teams = typeof deps.getTeams === 'function' ? deps.getTeams() : []
				const teamMeta = typeof deps.getTeamMeta === 'function' ? deps.getTeamMeta() : {}
				const presets = deps.getPresets()
				const teamHealth = typeof deps.getTeamHealth === 'function'
					? deps.getTeamHealth()
					: Object.fromEntries(teams.map((t) => [t.id, diagnoseTeamHealth(t, presets)]))
				const presetTeamRefs = typeof deps.getPresetTeamRefs === 'function'
					? deps.getPresetTeamRefs()
					: buildPresetTeamRefsMap(teams)
				const availableSkills = typeof deps.listSkills === 'function' ? deps.listSkills() : []
				const startersZh = getStarterTemplates({ platform, lang: 'zh' })
				const startersEn = getStarterTemplates({ platform, lang: 'en' })
				const starters = lang === 'en' ? startersEn : startersZh
				return Response.json({
					ok: true,
					presets,
					knownTools: KNOWN_TOOLS,
					orchestration: deps.getOrchestration() === true,
					orchestrationPolicy,
					customOrchestrationPrompt,
					availableModels: Array.isArray(availableModels) ? availableModels : [],
					platform,
					capabilities,
					starters,
					startersByLang: { zh: startersZh, en: startersEn },
					storageMode,
					presetMeta,
					trashCount: Array.isArray(trashItems) ? trashItems.length : 0,
					workspaceAvailable,
					telemetry,
					workflows,
					teams,
					teamMeta,
					teamHealth,
					presetTeamRefs,
					availableSkills,
				})
			}
			if (request.method !== 'POST') {
				return Response.json({ ok: false, message: '不支持的方法。' }, { status: 405 })
			}
			const body = await request.json()
			if (body?.action === 'refreshModels') {
				const availableModels = typeof deps.getAvailableModels === 'function'
					? await deps.getAvailableModels({ forceRefresh: true })
					: []
				return Response.json({ ok: true, availableModels: Array.isArray(availableModels) ? availableModels : [] })
			}
			if (body?.action === 'setOrchestration') {
				if (typeof body.enabled !== 'boolean') throw new Error('setOrchestration 需要布尔 enabled')
				if (body.policy !== undefined && !ORCHESTRATION_POLICIES.includes(body.policy)) {
					throw new Error(`setOrchestration 的 policy 必须是 ${ORCHESTRATION_POLICIES.join(' / ')} 之一`)
				}
				await deps.writeOrchestration(body.enabled, {
					policy: body.policy,
					customPrompt: typeof body.customPrompt === 'string' ? body.customPrompt : undefined,
				})
				return Response.json({ ok: true })
			}
			if (body?.action === 'setPinned') {
				if (typeof body.id !== 'string' || body.id.trim() === '' || typeof body.pinned !== 'boolean') {
					throw new Error('setPinned 需要非空 id 与布尔 pinned')
				}
				await deps.writePresets((current) => {
					const idx = current.findIndex((p) => p.id === body.id.trim())
					if (idx < 0) throw new Error(`setPinned 找不到预设：${body.id}`)
					const next = current.slice()
					const copy = { ...next[idx] }
					if (body.pinned) copy.pinned = true
					else delete copy.pinned
					next[idx] = copy
					const validated = validateConfig({ presets: next })
					if (validated.issues) throw new Error(validated.issues.map((i) => i.message).join('；'))
					return validated.value.presets
				})
				return Response.json({ ok: true })
			}
			if (body?.action === 'exportPack') {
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
				if (selected.length === 0 && selectedTeams.length === 0) throw new Error('没有可导出的预设或团队。')
				const workflows = body.includeWorkflows !== false && selectedTeams.length === 0 && typeof deps.listWorkflows === 'function'
					? deps.listWorkflows()
					: []
				const exported = exportPresetPack(selected, {
					format: body.format === 'markdown' ? 'markdown' : 'json',
					teams: body.format === 'markdown' && selected.length > 0 ? [] : selectedTeams,
					allPresets: all,
					teamOnly: hasExplicitTeamIds && !hasExplicitIds,
					workflows: body.format === 'markdown' ? [] : workflows,
				})
				return Response.json({ ok: true, ...exported })
			}
			if (body?.action === 'inspectImport') {
				const availableModels = typeof deps.getAvailableModels === 'function'
					? await deps.getAvailableModels({ forceRefresh: false })
					: []
				const inspection = inspectImportPayload(body.content, {
					existingPresets: deps.getPresets(),
					existingTeams: typeof deps.getTeams === 'function' ? deps.getTeams() : [],
					availableModels,
				})
				return Response.json({ ok: true, inspection })
			}
			if (body?.action === 'applyImport') {
				const availableModels = typeof deps.getAvailableModels === 'function'
					? await deps.getAvailableModels({ forceRefresh: false })
					: []
				const inspection = inspectImportPayload(body.content, {
					existingPresets: deps.getPresets(),
					existingTeams: typeof deps.getTeams === 'function' ? deps.getTeams() : [],
					availableModels,
				})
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
				return Response.json({
					ok: true,
					...importSummary,
					importedTeams: teamSummary.imported,
					skippedTeams: teamSummary.skipped,
					importedWorkflows,
				})
			}
			if (body?.action === 'upsertTeam') {
				if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队保存。')
				if (!body.team || typeof body.team !== 'object') throw new Error('upsertTeam 需要 team 对象')
				const writeOptions = {}
				if (body.scope === 'user' || body.scope === 'workspace') {
					writeOptions.scopeOverrides = { [body.team.id]: body.scope }
				}
				if (typeof body.originalId === 'string' && body.originalId !== '' && body.originalId !== body.team.id) {
					writeOptions.renamedFrom = { [body.team.id]: body.originalId }
				}
				await deps.writeTeams((current) => applyTeamUpsert(current, body), writeOptions)
				return Response.json({ ok: true })
			}
			if (body?.action === 'deleteTeam') {
				if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队删除。')
				await deps.writeTeams((current) => applyTeamDelete(current, body))
				return Response.json({ ok: true })
			}
			if (body?.action === 'setTeamEnabled') {
				if (typeof deps.writeTeams !== 'function') throw new Error('当前环境不支持预设团队启停。')
				if (typeof body.enabled !== 'boolean') throw new Error('setTeamEnabled 需要布尔 enabled')
				const ids = typeof body.id === 'string' && body.id.trim() !== ''
					? [body.id.trim()]
					: requireIdList(body.ids, 'setTeamEnabled')
				await deps.writeTeams((current) => {
					const missing = ids.filter((id) => !current.some((t) => t.id === id))
					if (missing.length > 0) throw new Error(`setTeamEnabled 找不到团队：${missing.join(', ')}`)
					return current.map((t) => (ids.includes(t.id) ? { ...t, enabled: body.enabled } : t))
				})
				return Response.json({ ok: true })
			}
			if (body?.action === 'checkDeleteImpact') {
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
				return Response.json({ ok: true, affected })
			}
			if (body?.action === 'saveWorkflow') {
				if (typeof deps.saveWorkflow !== 'function') throw new Error('当前环境不支持工作流剧本保存。')
				const saved = deps.saveWorkflow(body.workflow, { overwrite: body.overwrite === true })
				return Response.json({ ok: true, ...saved })
			}
			if (body?.action === 'deleteWorkflow') {
				if (typeof deps.deleteWorkflow !== 'function') throw new Error('当前环境不支持工作流剧本删除。')
				if (typeof body.id !== 'string' || body.id.trim() === '') throw new Error('deleteWorkflow 需要非空 id')
				const removed = deps.deleteWorkflow(body.id.trim())
				return Response.json({ ok: true, id: removed.id })
			}
			if (body?.action === 'clearTelemetry') {
				deps.clearTelemetry?.()
				return Response.json({ ok: true })
			}
			if (body?.action === 'lint') {
				if (!body.preset || typeof body.preset !== 'object') throw new Error('lint 需要 preset 对象')
				const platform = typeof deps.getPlatform === 'function' ? deps.getPlatform() : process.platform
				const report = lintPreset(body.preset, { allPresets: deps.getPresets(), platform })
				return Response.json({ ok: true, report })
			}
			if (body?.action === 'testRun') {
				if (!body.preset || typeof body.preset !== 'object') throw new Error('testRun 需要 preset 对象')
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
				return Response.json({ ok: true, ...result })
			}
			if (body?.action === 'importStarters') {
				const ids = requireIdList(body.ids, 'importStarters')
				const platform = typeof deps.getPlatform === 'function' ? deps.getPlatform() : process.platform
				const lang = body.lang === 'en' ? 'en' : 'zh'
				const catalog = new Map(getStarterTemplates({ platform, lang }).map((t) => [t.id, t]))
				const missing = ids.filter((id) => !catalog.has(id))
				if (missing.length > 0) throw new Error(`未知模板 ID：${missing.join(', ')}`)
				const imported = []
				const skipped = []
				const inheritReasoningEffort = body.inheritReasoningEffort === true
				const conflictMode = body.conflictMode === 'skip' ? 'skip' : 'rename'
				const scope = body.scope === 'workspace' || body.scope === 'user' ? body.scope : ''
				// scopeOverrides 必须是提前建好的对象引用：写入走串行事务，回调真正执行时才算得出最终 ID。
				// 若在调用 writePresets 前按长度求值，这里永远拿到空对象，scope 会静默失效。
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
							enabled: true,
						}
						if (tpl.reasoningEffort && !inheritReasoningEffort) candidate.reasoningEffort = tpl.reasoningEffort
						if (tpl.runtimeContext) candidate.runtimeContext = tpl.runtimeContext
						if (Array.isArray(tpl.tools) && tpl.tools.length > 0) candidate.tools = tpl.tools
						if (Array.isArray(tpl.tags) && tpl.tags.length > 0) candidate.tags = tpl.tags
						if (tpl.outputContract) candidate.outputContract = tpl.outputContract
						const checked = validatePreset(candidate, new Set())
						if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
						next.push(checked.value)
						imported.push(finalId)
						if (scope) scopeOverrides[finalId] = scope
					}
					return next
				}, scope ? { scopeOverrides } : undefined)
				return Response.json({ ok: true, imported, skipped })
			}
			if (body?.action === 'getHistory') {
				if (typeof deps.listHistory !== 'function') {
					throw new Error('当前存储模式不支持历史版本查看。')
				}
				if (typeof body.id !== 'string' || body.id.trim() === '') {
					throw new Error('getHistory 需要非空 id')
				}
				return Response.json({ ok: true, versions: deps.listHistory(body.id.trim()) })
			}
			if (body?.action === 'rollback') {
				if (typeof deps.rollback !== 'function') {
					throw new Error('当前存储模式不支持历史版本回滚。')
				}
				if (typeof body.id !== 'string' || body.id.trim() === '' || typeof body.versionId !== 'string' || body.versionId.trim() === '') {
					throw new Error('rollback 需要 id 与 versionId')
				}
				const restored = await deps.rollback(body.id.trim(), body.versionId.trim(), body.scope)
				return Response.json({ ok: true, preset: restored })
			}
			if (body?.action === 'listTrash') {
				const items = typeof deps.listTrash === 'function' ? deps.listTrash() : []
				return Response.json({ ok: true, items })
			}
			if (body?.action === 'restoreTrash') {
				if (typeof deps.restoreTrash !== 'function') {
					throw new Error('当前存储模式不支持回收站恢复。')
				}
				if (typeof body.trashId !== 'string' || body.trashId.trim() === '') {
					throw new Error('restoreTrash 需要 trashId')
				}
				const restored = await deps.restoreTrash(body.trashId.trim(), { overwrite: body.overwrite === true })
				if (restored && restored.kind === 'team') {
					return Response.json({ ok: true, kind: 'team', team: restored.team })
				}
				return Response.json({ ok: true, kind: 'preset', preset: restored })
			}
			if (body?.action === 'purgeTrash') {
				if (typeof deps.purgeTrash !== 'function') {
					throw new Error('当前存储模式不支持清空回收站。')
				}
				const result = await deps.purgeTrash(typeof body.trashId === 'string' && body.trashId.trim() !== '' ? body.trashId.trim() : undefined)
				return Response.json({ ok: true, ...result })
			}
			// 读—改—写必须落在串行写回调里，并透传作用域与改名上下文给文件存储。
			const writeOptions = {}
			if (body?.action === 'upsert' && body.preset && typeof body.preset === 'object') {
				if (body.scope === 'user' || body.scope === 'workspace') {
					writeOptions.scopeOverrides = { [body.preset.id]: body.scope }
				}
				if (typeof body.originalId === 'string' && body.originalId !== '' && body.originalId !== body.preset.id) {
					writeOptions.renamedFrom = { [body.preset.id]: body.originalId }
				}
			}
			await deps.writePresets((current) => applyAction(current, body), writeOptions)
			return Response.json({ ok: true })
		} catch (error) {
			return Response.json({ ok: false, message: String(error?.message ?? error) }, { status: 400 })
		}
	}
}

/**
 * 把一个动作应用到当前清单，返回新的完整清单。
 *
 * 批量动作（`ids`）一次请求只写一次配置：插件重启一次，面板也只刷新一次。
 * 批量里只要有一个 ID 在当前清单中不存在就整批拒绝，绝不静默删一半。
 *
 * @param current - 当前生效的预设数组。
 * @param body - `{ action: 'upsert' | 'delete' | 'setEnabled', ... }`。
 * @throws 动作不认识或校验失败时抛错（转成 400 响应）。
 */
function applyAction(current, body) {
	if (!body || typeof body !== 'object') throw new Error('请求体必须是对象')
	if (body.action === 'delete') {
		if (typeof body.id === 'string' && body.id !== '') {
			if (!current.some((preset) => preset.id === body.id)) {
				throw new Error(`delete 找不到预设：${body.id}`)
			}
			return current.filter((preset) => preset.id !== body.id)
		}
		const ids = requireIdList(body.ids, 'delete')
		const missing = ids.filter((id) => !current.some((preset) => preset.id === id))
		if (missing.length > 0) throw new Error(`delete 找不到预设：${missing.join(', ')}`)
		return current.filter((preset) => !ids.includes(preset.id))
	}
	if (body.action === 'setEnabled') {
		if (typeof body.enabled !== 'boolean') throw new Error('setEnabled 需要布尔 enabled')
		const ids = requireIdList(body.ids, 'setEnabled')
		const missing = ids.filter((id) => !current.some((preset) => preset.id === id))
		if (missing.length > 0) throw new Error(`setEnabled 找不到预设：${missing.join(', ')}`)
		// 只改 enabled，其余字段原样带过去；顺序不变，面板不会因为批量操作乱跳。
		const next = current.map((preset) => (ids.includes(preset.id) ? { ...preset, enabled: body.enabled } : preset))
		const validated = validateConfig({ presets: next })
		if (validated.issues) {
			throw new Error(validated.issues.map((issue) => issue.message).join('；'))
		}
		return validated.value.presets
	}
	if (body.action !== 'upsert') throw new Error('action 只支持 upsert / delete / setEnabled')
	if (!body.preset || typeof body.preset !== 'object') throw new Error('upsert 需要 preset 对象')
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
		throw new Error(`找不到要编辑的预设：${originalId}，可能已被删除，请刷新列表。`)
	}
	const nextPresets = index >= 0 ? current.slice() : [...current, body.preset]
	if (index >= 0) nextPresets[index] = body.preset
	const validated = validateConfig({ presets: nextPresets })
	if (validated.issues) {
		throw new Error(validated.issues.map((issue) => issue.message).join('；'))
	}
	return validated.value.presets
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
	if (!Array.isArray(raw) || raw.length === 0) throw new Error(`${action} 需要 id 或非空 ids 数组`)
	if (raw.some((id) => typeof id !== 'string' || id === '')) throw new Error(`${action} 的 ids 必须都是非空字符串`)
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
		throw new Error(`找不到要编辑的团队：${originalId}，可能已被删除，请刷新列表。`)
	}
	const nextTeams = index >= 0 ? current.slice() : [...current, body.team]
	if (index >= 0) nextTeams[index] = body.team
	const seen = new Set()
	const valid = []
	for (const item of nextTeams) {
		const checked = validateTeam(item, seen)
		if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
		valid.push(checked.value)
	}
	return valid
}

function applyTeamDelete(current, body) {
	if (typeof body.id === 'string' && body.id !== '') {
		if (!current.some((t) => t.id === body.id)) throw new Error(`deleteTeam 找不到团队：${body.id}`)
		return current.filter((t) => t.id !== body.id)
	}
	const ids = requireIdList(body.ids, 'deleteTeam')
	const missing = ids.filter((id) => !current.some((t) => t.id === id))
	if (missing.length > 0) throw new Error(`deleteTeam 找不到团队：${missing.join(', ')}`)
	return current.filter((t) => !ids.includes(t.id))
}
