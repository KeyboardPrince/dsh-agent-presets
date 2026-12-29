/**
 * 性能优化不变量与回归门禁测试：
 * 覆盖冷启动索引缓存自愈、增量落盘并发串行、面板多视图与 returnState 契约、
 * 异步遥测持久化、MCP 守卫零分配短路、热加载技能版本短路、以及 client.js 语法/模块加载校验。
 *
 * 用法：node test/perf-invariants.test.mjs
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, existsSync, writeFileSync, statSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPresetStore } from '../src/store.js'
import { createHotRegistrar } from '../src/hot-registrar.js'
import { createTelemetry } from '../src/telemetry.js'
import { attachMcpLock } from '../src/mcp-guard.js'
import { registerPanel } from '../src/panel.js'
import { createCloudStartersManager } from '../src/cloud-starters.js'
import { serializeMarkdownPreset } from '../src/markdown-codec.js'
import { discoverCapabilities } from '../src/capabilities.js'
import { apply as applyPlugin, presetListText } from '../index.js'

const here = dirname(fileURLToPath(import.meta.url))
const PERF_STARTER_CATALOG = JSON.parse(readFileSync(join(here, '..', 'templates', 'catalog.json'), 'utf8'))
const assert = (name, cond, detail) => {
	if (!cond) {
		console.error('FAIL', name, detail ? '— ' + detail : '')
		process.exitCode = 1
	} else {
		console.log('PASS', name)
	}
}

const makePreset = (id, extra = {}) => ({
	id,
	name: `预设 ${id}`,
	description: `说明 ${id}`,
	systemPrompt: `你是 ${id}，负责专注任务。`,
	tools: ['read', 'glob', 'grep'],
	enabled: true,
	...extra,
})

const makeTeam = (id, presetId, extra = {}) => ({
	id,
	name: `团队 ${id}`,
	description: `协作 ${id}`,
	enabled: true,
	mode: 'parallel',
	members: [{ memberId: 'm1', name: `成员 ${presetId}`, systemPrompt: `你是 ${presetId}`, tools: ['read'], stage: 1, sourcePresetId: presetId }],
	...extra,
})

const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-perf-inv-'))

try {
	// ── 1. .index.cache.json 生成、温启动、损坏自愈与外部编辑感知 ─────────
	{
		const dir = join(rootTmp, 'cache-test')
		const userDir = join(dir, 'user')
		const wsDir = join(dir, 'ws', '.dsh', 'presets')
		mkdirSync(userDir, { recursive: true })
		mkdirSync(wsDir, { recursive: true })

		const s1 = createPresetStore({ userDir, workspaceDir: wsDir })
		await s1.mutatePresets(() => [makePreset('alpha'), makePreset('beta')], {
			scopeOverrides: { beta: 'workspace' },
		})
		await s1.mutateTeams(() => [makeTeam('squad-a', 'alpha')])
		s1.flushIndexCache()

		const cacheFile = join(userDir, '.index.cache.json')
		assert('缓存文件仅落在 userDir，绝不污染项目 workspaceDir',
			existsSync(cacheFile) && !existsSync(join(wsDir, '.index.cache.json')))

		// 温启动：从缓存恢复完整数据与 scope 元信息
		const s2 = createPresetStore({ userDir, workspaceDir: wsDir })
		assert('温启动准确恢复所有预设、团队与 workspace 作用域',
			s2.getAll().length === 2
			&& s2.getById('beta')?.name === '预设 beta'
			&& s2.getMeta('beta')?.scope === 'workspace'
			&& s2.getTeams().length === 1)
		s2.flushIndexCache()

		// 损坏缓存文件：静默自愈，回退扫描 .md
		writeFileSync(cacheFile, '{corrupted json!!!', 'utf8')
		const s3 = createPresetStore({ userDir, workspaceDir: wsDir })
		assert('缓存 JSON 损坏时自动自愈并完整读取磁盘预设',
			s3.getAll().length === 2 && s3.getById('alpha')?.name === '预设 alpha')
		s3.flushIndexCache()

		// 外部直接修改 .md 文件：mtime/size 变更必须使缓存条目失效
		const alphaPath = join(userDir, 'alpha.md')
		const updatedMd = serializeMarkdownPreset(makePreset('alpha', { name: '外部修改后的 Alpha', description: '外部新说明' }))
		writeFileSync(alphaPath, updatedMd, 'utf8')
		const future = new Date(Date.now() + 5000)
		utimesSync(alphaPath, future, future)
		const s4 = createPresetStore({ userDir, workspaceDir: wsDir })
		assert('外部修改 .md 后冷启动自动失效旧缓存并读取最新内容',
			s4.getById('alpha')?.name === '外部修改后的 Alpha')
		s4.flushIndexCache()

		// 外部直接删除 .md 文件
		rmSync(alphaPath)
		const s5 = createPresetStore({ userDir, workspaceDir: wsDir })
		assert('外部删除 .md 后冷启动自动剔除孤立缓存项',
			s5.getAll().length === 1 && s5.getById('alpha') === undefined)
		s5.flushIndexCache()
	}

	// ── 2. 增量落盘不重写未修改文件 + 并发混合写串行不丢数 ──────────────────
	{
		const dir = join(rootTmp, 'incremental-test')
		const userDir = join(dir, 'user')
		const store = createPresetStore({ userDir })
		await store.mutatePresets(() => [makePreset('p1'), makePreset('p2'), makePreset('p3')])

		const p2Path = join(userDir, 'p2.md')
		const oldTime = new Date(Date.now() - 60_000)
		utimesSync(p2Path, oldTime, oldTime)
		const beforeMtime = statSync(p2Path).mtimeMs

		const events = []
		store.setOnChange((_next, info) => events.push(info))

		// 只修改 p1，p2 不应被重写；并发触发 presets + teams + orchestration 写入
		await Promise.all([
			store.mutatePresets((cur) => cur.map((p) => (p.id === 'p1' ? { ...p, enabled: false } : p))),
			store.mutateTeams(() => [makeTeam('t1', 'p1')]),
			store.writeOrchestration(true),
		])

		const afterMtime = statSync(p2Path).mtimeMs
		assert('单份修改增量落盘不重写未变更的 .md 文件', Math.abs(afterMtime - beforeMtime) < 2)
		assert('并发混合写后 presets / teams / orchestration 全部一致落盘',
			store.getById('p1')?.enabled === false
			&& store.getTeams().length === 1
			&& store.getOrchestration() === true)
		assert('onChange 回调精确区分 presetsChanged / teamsChanged / settingsChanged',
			events.some((e) => e.presetsChanged === true && e.teamsChanged === false)
			&& events.some((e) => e.presetsChanged === false && e.teamsChanged === true)
			&& events.some((e) => e.presetsChanged === false && e.settingsChanged === true))

		// 删除进入回收站 -> countTrash 准确 -> restoreTrash 恢复并递增版本
		const vBefore = store.getVersion()
		await store.mutatePresets((cur) => cur.filter((p) => p.id !== 'p3'))
		assert('删除预设后 countTrash 零读盘计数准确且版本递增',
			store.countTrash() === 1 && store.getVersion() > vBefore)
		const trashItems = store.listTrash()
		await store.restoreTrash(trashItems[0].trashId)
		assert('恢复回收站后预设回归且 countTrash 归零',
			store.getById('p3') !== undefined && store.countTrash() === 0)
		store.flushIndexCache()
	}

	// ── 3. Panel 多视图 (?view=composer / ?view=panel / ?view=starters / ifRev / returnState) ──
	{
		const dir = join(rootTmp, 'panel-views')
		const store = createPresetStore({ userDir: join(dir, 'user') })
		await store.mutatePresets(() => [makePreset('a1'), makePreset('a2', { enabled: false })])
		await store.mutateTeams(() => [makeTeam('tm1', 'a1'), makeTeam('tm2', 'a1', { enabled: false })])

		let handler
		registerPanel(
			{ connection: { fetch: { register: (r) => { handler = r.fetch; return () => {} } } } },
			{
				getPresets: () => store.getAll(),
				getOrchestration: () => store.getOrchestration(),
				cloudStarters: createCloudStartersManager({ cacheDir: null, getSourceUrl: () => '', getPlatform: () => 'win32', fetchImpl: async () => new Response(JSON.stringify(PERF_STARTER_CATALOG), { status: 200 }) }),
				getAvailableModels: async () => [{ value: 'deepseek/r1', label: 'R1' }],
				getStorageMode: () => 'files',
				getPresetMeta: () => store.getMetaMap(),
				getTeams: () => store.getTeams(),
				getTeamMeta: () => store.getTeamMetaMap(),
				getPresetTeamRefs: () => store.getPresetTeamRefsMap(),
				countTrash: () => store.countTrash(),
				getVersion: () => store.getVersion(),
				listSkills: () => [],
				writePresets: (u, o) => store.mutatePresets(u, o),
				writeTeams: (u, o) => store.mutateTeams(u, o),
				writeOrchestration: (e, o) => store.writeOrchestration(e, o),
			},
		)

		const getJson = async (qs = '') => (await handler(new Request(`http://local/api/agent-presets/presets${qs}`))).json()
		const postJson = async (body) => (await handler(new Request('http://local/api/agent-presets/presets', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		}))).json()

		const comp1 = await getJson('?view=composer')
		assert('GET ?view=composer 仅返回启用项摘要且无 systemPrompt',
			comp1.ok === true && comp1.presets.length === 1 && comp1.presets[0].id === 'a1'
			&& comp1.presets[0].systemPrompt === undefined && comp1.teams.length === 1)

		const compHit = await getJson(`?view=composer&ifRev=${comp1.rev}`)
		assert('GET ?view=composer&ifRev= 命中未变更短路',
			compHit.ok === true && compHit.unchanged === true && compHit.presets === undefined)

		const startersRes = await getJson('?view=starters')
		assert('GET ?view=starters 首屏零网络秒开内置快照并返回双语模板与 catalogRevision',
			startersRes.ok === true && startersRes.startersByLang.zh.length >= 20 && startersRes.starterTeamsByLang.en.length >= 8 &&
			startersRes.meta?.source === 'bundled' && startersRes.meta?.catalogRevision >= 1 && startersRes.meta?.fromCache === true &&
			startersRes.starterTeamsByLang.en[0].members.every((m) => typeof m.systemPrompt === 'string'), JSON.stringify({ok:startersRes.ok,a:startersRes.startersByLang?.zh?.length,b:startersRes.starterTeamsByLang?.en?.length,meta:startersRes.meta}))

		const startersRefreshRes = await getJson('?view=starters&refresh=1')
		assert('GET ?view=starters&refresh=1 纯本地内置零网络并返回 bundled 快照',
			startersRefreshRes.ok === true && startersRefreshRes.meta?.source === 'bundled' && startersRefreshRes.startersByLang.zh.length === 24)

		const panelRes = await getJson('?view=panel')
		assert('GET ?view=panel 不携带静态模板、未消费载荷与大段 systemPrompt',
			panelRes.ok === true && panelRes.presets.length === 2
			&& panelRes.presets[0].systemPrompt === undefined
			&& typeof panelRes.presets[0].promptLength === 'number'
			&& panelRes.startersByLang === undefined && panelRes.telemetry === undefined && panelRes.workflows === undefined)

		const detailRes = await getJson('?view=preset&id=a1')
		assert('GET ?view=preset&id= 按需返回单份预设完整 systemPrompt',
			detailRes.ok === true && detailRes.preset?.id === 'a1' && typeof detailRes.preset?.systemPrompt === 'string' && detailRes.preset.systemPrompt.length > 0)

		const panelHit = await getJson(`?view=panel&ifRev=${panelRes.rev}`)
		assert('GET ?view=panel&ifRev= 命中未变更短路', panelHit.ok === true && panelHit.unchanged === true)

		const postRes = await postJson({ action: 'setEnabled', ids: ['a2'], enabled: true, returnState: true })
		assert('POST 携带 returnState: true 内联返回最新可变状态切片且 rev 递增',
			postRes.ok === true && postRes.state
			&& postRes.state.rev > panelRes.rev
			&& postRes.state.presets.find((p) => p.id === 'a2')?.enabled === true)

		const compAfter = await getJson(`?view=composer&ifRev=${comp1.rev}`)
		assert('写操作递增版本后旧 ifRev 自动失效并返回最新启用列表',
			compAfter.unchanged !== true && compAfter.presets.length === 2)

		const bareRes = await getJson('')
		assert('无参数 GET 保持 100% 向后兼容（含 startersByLang 与 telemetry）',
			bareRes.ok === true && Array.isArray(bareRes.startersByLang?.zh) && bareRes.telemetry !== undefined)
		store.flushIndexCache()
	}

	// ── 4. 异步 Telemetry 批量落盘 + flushSync + 增量桶与重读完全一致 ───────
	{
		const dir = join(rootTmp, 'telemetry-async')
		const tel = createTelemetry({ dir, asyncWrite: true })
		const v0 = tel.getVersion()
		for (let i = 0; i < 1200; i++) {
			tel.record({
				presetId: `p-${i % 7}`,
				status: i % 10 === 0 ? 'failed' : 'ok',
				durationMs: 100 + (i % 50),
				label: `run-${i}`,
				taskPreview: 'test',
			})
		}
		assert('Telemetry 版本号随写入单调递增', tel.getVersion() === v0 + 1200)
		tel.flushSync()
		const memStats = tel.getStatsMap(['p-0', 'p-1', 'p-2', 'p-6'])
		const reloaded = createTelemetry({ dir })
		const diskStats = reloaded.getStatsMap(['p-0', 'p-1', 'p-2', 'p-6'])
		assert('触发 1200 条滚动压缩后内存增量统计与重启重读统计 100% 一致',
			['p-0', 'p-1', 'p-2', 'p-6'].every((id) =>
				memStats[id].dispatches === diskStats[id].dispatches
				&& memStats[id].successCount === diskStats[id].successCount
				&& memStats[id].errorCount === diskStats[id].errorCount
				&& memStats[id].avgDurationMs === diskStats[id].avgDurationMs
				&& tel.getDispatchCount(id) === reloaded.getDispatchCount(id),
			))
	}

	// ── 5. MCP Guard 非 MCP 工具短路 & 无锁代理零扫描 tools/change ───────────
	{
		let resolveCalls = 0
		let defCalls = 0
		let guardFn = null
		let changeFn = null
		const mockCtx = {
			tools: {
				definitions: () => { defCalls++; return [{ name: 'mcp__github__list' }, { name: 'mcp__slack__post' }] },
				restrict: () => () => {},
				guard: (fn) => { guardFn = fn; return () => {} },
			},
			on: (_ev, fn) => { changeFn = fn; return () => {} },
		}
		const off = attachMcpLock(mockCtx, () => { resolveCalls++; return { whitelist: ['github'] } })
		const beforeResolve = resolveCalls
		const nonMcpRes = guardFn({ name: 'read' })
		guardFn({ name: 'grep' })
		assert('非 MCP 工具调用在 guard 中直接短路，不调用 resolveSpec', resolveCalls === beforeResolve && nonMcpRes === undefined)
		const deniedReason = guardFn({ name: 'mcp__slack__post' })
		const allowedRes = guardFn({ name: 'mcp__github__list' })
		assert('编译后白名单准确放行允许的 MCP 并拦截未授权 MCP',
			typeof deniedReason === 'string' && deniedReason.includes('mcp__slack__post') && allowedRes === undefined)
		off()

		let unlockedDefCalls = 0
		let unlockedChangeFn = null
		const offUnlocked = attachMcpLock({
			tools: {
				definitions: () => { unlockedDefCalls++; return [] },
				restrict: () => () => {},
				guard: () => () => {},
			},
			on: (_ev, fn) => { unlockedChangeFn = fn; return () => {} },
		}, () => null)
		unlockedChangeFn()
		unlockedChangeFn()
		assert('无 MCP 限制的代理在 tools/change 上直接短路，零调用 tools.definitions()', unlockedDefCalls === 0)
		offUnlocked()
	}

	// ── 6. HotRegistrar 引用 + skillsVersion 短路与技能更新感知 ─────────────
	{
		let regCalls = 0
		let skillResolveCalls = 0
		let skillContent = 'v1 content'
		const fakeCtx = {
			agentPresets: { register: async () => { regCalls++; return async () => {} } },
			logger: { warn: () => {} },
		}
		const registrar = createHotRegistrar(fakeCtx, {
			resolveSkills: (ids) => {
				skillResolveCalls++
				return { resolved: ids.map((id) => ({ id, name: id, body: skillContent })), missing: [] }
			},
		})
		const p = makePreset('sk-agent', { skills: ['s1'] })
		await registrar.sync([p], { skillsVersion: 1 })
		assert('首次注册调用 register 与 resolveSkills 各 1 次', regCalls === 1 && skillResolveCalls === 1)
		await registrar.sync([p], { skillsVersion: 1 })
		assert('同引用且同 skillsVersion 的 sync 零开销短路', regCalls === 1 && skillResolveCalls === 1)
		skillContent = 'v2 updated'
		await registrar.sync([p], { skillsVersion: 2 })
		assert('skillsVersion 变化后自动重新解析技能并热重注预设', regCalls === 2 && skillResolveCalls === 2)
		await registrar.disposeAll()
	}

	// ── 7. systemPrompt.section 会话级冻结（P0-3）与规则/目录拆分 ─────────────
	{
		const dir = join(rootTmp, 'prompt-cache')
		const sections = []
		const cleanups = []
		let storePresets = [makePreset('x1')]
		let toolsMap = new Map()
		const fakeCtx = {
			profile: { dir },
			workspace: null,
			logger: { warn: () => {}, info: () => {} },
			agentPresets: { register: async () => async () => {} },
			systemPrompt: { section: (sec) => { sections.push(sec); return () => {} } },
			tools: { register: (tool) => { toolsMap.set(tool.name, tool); return () => {} }, list: () => [] },
			agents: { list: () => [] },
			inject: (deps, fn) => {
				if (Array.isArray(deps) && deps.every((d) => Boolean(fakeCtx[d]))) {
					fn({ ...fakeCtx, effect: (f) => cleanups.push(f()) })
				}
			},
			on: () => () => {},
			effect: (fn) => cleanups.push(fn()),
			get: () => undefined,
		}
		applyPlugin(fakeCtx, { storageMode: 'files', storageDir: dir, presets: storePresets })
		const rulesSec = sections.find((s) => s.name === 'agent-presets:rules')
		const catalogSec = sections.find((s) => s.name === 'agent-presets:catalog')
		assert('主会话拆分为 agent-presets:rules 与 agent-presets:catalog 两段且规则段提示 lookup_preset 实时查询',
			Boolean(rulesSec && catalogSec) &&
			rulesSec.text().includes('lookup_preset') &&
			!catalogSec.text().includes('## 主动派单'))

		const text1 = catalogSec.text()
		const text2 = catalogSec.text()
		assert('systemPrompt.section.text 未变更时命中同字符串引用缓存',
			typeof text1 === 'string' && text1.includes('x1') && text1 === text2)

		// 会话级冻结：会话 A 首次渲染后，新增预设不会修改会话 A 的目录文本（消除 surfaceOp: append）；新会话 B 拿到最新目录。
		const sessionA = { header: {} }
		const sessionB = { header: {} }
		const aBefore = catalogSec.text({ agent: { id: 'a', session: sessionA } })
		const aRulesBefore = rulesSec.text({ agent: { id: 'a', session: sessionA } })
		await toolsMap.get('manage_presets').execute({
			action: 'save',
			id: 'x2',
			data: { name: '新增 X2', description: '会话中新增', system_prompt: '你是 X2' },
		})
		const aAfter = catalogSec.text({ agent: { id: 'a', session: sessionA } })
		const aRulesAfter = rulesSec.text({ agent: { id: 'a', session: sessionA } })
		const bAfter = catalogSec.text({ agent: { id: 'b', session: sessionB } })
		assert('同会话多次组装目录与规则文本完全冻结不追加，新会话拿到最新目录',
			aBefore.includes('x1') && !aBefore.includes('x2') &&
			aAfter === aBefore &&
			aRulesAfter === aRulesBefore &&
			bAfter.includes('x1') && bAfter.includes('x2'))

		for (const fn of cleanups) { if (typeof fn === 'function') fn() }
	}

	// ── 8. client.js 运行时加载冒烟 + helpers/i18n 快速路径语义一致性 ───────
	{
		const clientCode = readFileSync(join(here, '..', 'client.js'), 'utf8')
		let loadedPlugin = null
		const fakeWindow = {
			__ModuleLoader__: {
				load(mod) {
					const stubReact = {
						createElement: () => null,
						Fragment: Symbol('Fragment'),
						memo: (c) => c,
						useCallback: (f) => f,
						useEffect: () => {},
						useLayoutEffect: () => {},
						useMemo: (f) => f(),
						useRef: (v) => ({ current: v }),
						useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
					}
					loadedPlugin = mod.factory((name) => {
						if (name === 'react') return stubReact
						throw new Error(name)
					})
				},
			},
		}
		new Function('window', clientCode)(fakeWindow)
		const registeredSlots = []
		loadedPlugin.apply({
			get: () => null,
			slots: {
				inject: (_name, fn) => fn(),
				register: (meta) => registeredSlots.push(meta.name),
			},
		})
		assert('client.js 零语法/引用错误并成功注册 3 个 UI 槽位',
			registeredSlots.includes('sidebar.panellist')
			&& registeredSlots.includes('main')
			&& registeredSlots.includes('conversation.input.left'))

		const i18nSrc = readFileSync(join(here, '..', 'src', 'client', 'i18n.js'), 'utf8')
		const helpersSrc = readFileSync(join(here, '..', 'src', 'client', 'helpers.js'), 'utf8')
		const env = new Function(
			`${i18nSrc}\n${helpersSrc}\nreturn { t, setLocale: (l) => { activeLocaleService = { locale: l } }, isDraftDirty, buildModelMap, formatPresetMetaLine }`,
		)()
		env.setLocale('zh')
		const zhStr = env.t('starterImportedToast', { p: 3, s: 1 })
		env.setLocale('en')
		const enStr = env.t('starterImportedToast', { p: 3, s: 1 })
		assert('i18n t() 快速替换与动态中英切换完全准确',
			zhStr.includes('3') && zhStr.includes('1') && enStr.includes('3 added') && enStr.includes('1 skipped'))

		const baseDraft = { id: 'a', name: 'A', description: 'd', systemPrompt: 'p', model: '', reasoningEffort: '', scope: 'user', enabled: true, mcpText: 'github, context7', skills: ['s1', 's2'], tools: ['read', 'write'] }
		const reorderedDraft = { ...baseDraft, mcpText: 'github，context7', skills: ['s2', 's1'], tools: ['write', 'read'] }
		const changedDraft = { ...baseDraft, tools: ['read', 'edit'] }
		assert('isDraftDirty 零 JSON.stringify 快速比较正确处理乱序数组与 MCP 分隔符',
			env.isDraftDirty(baseDraft, reorderedDraft) === false && env.isDraftDirty(baseDraft, changedDraft) === true)

		const models = [{ value: 'deepseek/r1', label: 'DeepSeek R1', reasoningEfforts: [{ id: 'high', name: '高' }] }]
		const modelMap = env.buildModelMap(models)
		const pSample = makePreset('m', { model: 'deepseek/r1', reasoningEffort: 'high' })
		assert('formatPresetMetaLine 传入 Map 与 Array 输出 100% 一致',
			env.formatPresetMetaLine(pSample, models, { scope: 'workspace' })
			=== env.formatPresetMetaLine(pSample, modelMap, { scope: 'workspace' }))
	}

	// ── 9. Cordis 严格代理门禁：未 inject 读取 ctx.root / 可选服务绝不抛错 ──
	{
		const dir = join(rootTmp, 'strict-cordis-proxy')
		const allowedProps = new Set(['agentPresets', 'subagents', 'systemPrompt', 'agents', 'logger', 'effect', 'inject', 'on', 'get', 'fiber'])
		let panelHandler = null
		const cleanups = []
		const baseTarget = {
			logger: { warn: () => {}, info: () => {} },
			agentPresets: { register: async () => async () => {} },
			subagents: { startActivation: async () => ({}), resolveMaxDepth: () => 2 },
			systemPrompt: { section: () => () => {} },
			agents: { list: () => [] },
			on: () => () => {},
			effect: (fn) => cleanups.push(fn()),
			get: (name) => (name === 'connection' ? { fetch: { register: (r) => { panelHandler = r.fetch; return () => {} } } } : undefined),
			inject: (deps, fn) => {
				if (Array.isArray(deps) && deps.includes('connection')) {
					fn({
						connection: { fetch: { register: (r) => { panelHandler = r.fetch; return () => {} } } },
						effect: (fn2) => cleanups.push(fn2()),
					})
				}
			},
		}
		const strictCtx = new Proxy(baseTarget, {
			get(target, prop, receiver) {
				if (typeof prop === 'string' && !allowedProps.has(prop)) {
					throw new Error(`cannot get property "${prop}" without inject`)
				}
				return Reflect.get(target, prop, receiver)
			},
		})
		const caps = await discoverCapabilities(strictCtx, { scanLocalFiles: false })
		assert('Cordis 严格代理下 discoverCapabilities 不因读取 ctx.root 抛错',
			Array.isArray(caps.builtinTools) && Array.isArray(caps.mcpServers))

		applyPlugin(strictCtx, { storageMode: 'files', storageDir: dir, presets: [makePreset('strict-1')] })
		const resp = await panelHandler(new Request('http://local/api/agent-presets/presets?view=panel'))
		const data = await resp.json()
		assert('Cordis 严格代理下面板 GET ?view=panel 返回 ok: true 且完整加载预设',
			resp.status === 200 && data.ok === true && data.presets.length === 1 && data.presets[0].id === 'strict-1')
		for (const fn of cleanups) { if (typeof fn === 'function') fn() }
	}

	// ── 10. 100 预设极限规模门禁：0 启动注册、并发租约共享、提示词与工具字数硬封顶 ──
	{
		const dir = join(rootTmp, 'scale-100')
		const hundredPresets = Array.from({ length: 100 }, (_, i) => makePreset(`p-${i}`, {
			tags: [`g-${i % 8}`],
			pinned: i < 2,
		}))
		const twentyTeams = Array.from({ length: 20 }, (_, i) => makeTeam(`t-${i}`, `p-${i % 10}`))

		let startupRegs = 0
		const mountedTools = []
		const cleanups = []
		const scaleCtx = {
			logger: { warn: () => {}, info: () => {} },
			agentPresets: { register: async () => { startupRegs++; return async () => {} } },
			subagents: { startActivation: async () => ({ name: 'c', childId: 'c1' }), resolveMaxDepth: () => 2 },
			systemPrompt: { section: () => () => {} },
			agents: { list: () => [] },
			on: () => () => {},
			effect: (fn) => cleanups.push(fn()),
			get: () => undefined,
			inject: (deps, fn) => {
				if (deps[0] === 'tools') {
					fn({
						effect: (f) => cleanups.push(f()),
						tools: { register: (tool) => { mountedTools.push(tool); return () => {} } },
					})
				}
			},
		}
		applyPlugin(scaleCtx, { storageMode: 'files', storageDir: dir, presets: hundredPresets })
		assert('100 预设启动时宿主 agentPresets.register 调用严格为 0（模式下拉框 0 污染）', startupRegs === 0)
		assert('主会话仅挂载 4 个精简工具', mountedTools.length === 4)

		const prompt100 = presetListText(hundredPresets, false, { teams: twentyTeams })
		assert('100 预设 + 20 团队系统提示词字数硬封顶（<= 1400 字）',
			prompt100.length <= 1400 && prompt100.includes('常驻核心 8 个') && prompt100.includes('常驻 3 个'),
			`actual=${prompt100.length}`)

		// 并发同预设 5 路派发：共享 1 次 register 与 1 次 dispose，结束后 0 残留租约
		let jitRegs = 0
		let jitDisposes = 0
		const activeSet = new Set()
		const jitReg = createHotRegistrar({
			agentPresets: {
				register: async (def) => {
					if (activeSet.has(def.id)) throw new Error('Duplicate ' + def.id)
					activeSet.add(def.id)
					jitRegs++
					await new Promise((r) => setTimeout(r, 10))
					return async () => {
						jitDisposes++
						activeSet.delete(def.id)
					}
				},
			},
			logger: { warn: () => {} },
		})
		const target = makePreset('shared-worker')
		await Promise.all(Array.from({ length: 5 }, () => jitReg.withRegistered(target, async () => {
			await new Promise((r) => setTimeout(r, 15))
			return 'ok'
		})))
		assert('并发 5 路派发同预设共享 1 次临时注册与 1 次注销且零残留',
			jitRegs === 1 && jitDisposes === 1 && activeSet.size === 0 && jitReg.leaseIds().length === 0,
			`regs=${jitRegs} disposes=${jitDisposes} active=${activeSet.size}`)

		// 主会话级保活租约：主会话活着期间预设保持在线以支持 send_message 续聊，主会话关闭后自动注销
		let ownerCleanup = null
		const fakeOwner = {
			id: 'root-session-1',
			ctx: {
				effect: (fn) => {
					const d = fn()
					ownerCleanup = d
					return () => d?.()
				},
			},
		}
		await jitReg.withRegistered(target, async () => 'turn1', fakeOwner)
		await jitReg.withRegistered(target, async () => 'turn2', fakeOwner)
		const aliveDuringSession = activeSet.has('agent-presets-shared-worker') && jitRegs === 2
		await ownerCleanup?.()
		await new Promise((r) => setTimeout(r, 15))
		assert('主会话保活租约：会话期间复用 1 次注册保障续聊，主会话关闭后自动注销归零',
			aliveDuringSession && activeSet.size === 0 && jitDisposes === 2 && jitReg.leaseIds().length === 0)

		// ── 10b. A3 并发死锁回归：A/B 共享租约 -> 热编辑 -> A 再派发不阻塞且 B 不受影响 ──
		{
			const activeKeys = new Map()
			let regSeq = 0
			let disposeSeq = 0
			const multiReg = createHotRegistrar({
				agentPresets: {
					register: async (def) => {
						if (activeKeys.has(def.id)) throw new Error('Duplicate ' + def.id)
						regSeq++
						activeKeys.set(def.id, def.plugins[0].config.prefix)
						return async () => {
							disposeSeq++
							activeKeys.delete(def.id)
						}
					},
				},
				logger: { warn: () => {} },
			}, { maxVariantsPerOwner: 2 })
			let cleanupA = null
			let cleanupB = null
			const ownerA = { id: 'owner-A', ctx: { effect: (fn) => { const d = fn(); cleanupA = d; return d } } }
			const ownerB = { id: 'owner-B', ctx: { effect: (fn) => { const d = fn(); cleanupB = d; return d } } }

			const v1 = makePreset('hot-edit', { systemPrompt: 'version 1' })
			const v2 = makePreset('hot-edit', { systemPrompt: 'version 2' })
			let keyA1; let keyB1; let keyA2
			await multiReg.withRegistered(v1, async (k) => { keyA1 = k }, ownerA)
			await multiReg.withRegistered(v1, async (k) => { keyB1 = k }, ownerB)
			// 热编辑为 v2 后，A 立即再派发：绝不等待 B 释放，自动派生 ~<hash12> 并与 B 共存
			const a2Done = await Promise.race([
				multiReg.withRegistered(v2, async (k) => { keyA2 = k; return 'ok' }, ownerA),
				new Promise((_, rej) => setTimeout(() => rej(new Error('DEADLOCK')), 500)),
			])
			assert('双主会话共享租约热编辑后 A 再次派发不阻塞且 B 租约不受影响',
				a2Done === 'ok' &&
				keyA1 === 'agent-presets-hot-edit' &&
				keyB1 === 'agent-presets-hot-edit' &&
				/^agent-presets-hot-edit~[0-9a-f]{12}$/.test(keyA2) &&
				activeKeys.get(keyB1)?.includes('version 1') &&
				activeKeys.get(keyA2)?.includes('version 2'))

			await cleanupA?.()
			await new Promise((r) => setTimeout(r, 15))
			assert('A 关闭仅释放自身变体与自身引用，B 持有的 steady 租约仍在线',
				!activeKeys.has(keyA2) && activeKeys.has(keyB1))
			await cleanupB?.()
			await new Promise((r) => setTimeout(r, 15))
			assert('B 关闭后全部租约清零', activeKeys.size === 0 && multiReg.leaseIds().length === 0)

			// 同预设不同 vars 并发派发互不干扰
			const varKeys = await Promise.all([
				multiReg.withRegistered(makePreset('var-p', { systemPrompt: 'lang=Rust' }), async (k) => k, ownerA, { forceVariant: true }),
				multiReg.withRegistered(makePreset('var-p', { systemPrompt: 'lang=Go' }), async (k) => k, ownerA, { forceVariant: true }),
				multiReg.withRegistered(makePreset('var-p', { systemPrompt: 'lang=TS' }), async (k) => k, ownerA, { forceVariant: true }),
			])
			assert('同预设不同 vars 并发派发生成独立 ~<hash12> 键且触发软上限淘汰最旧闲置变体',
				new Set(varKeys).size === 3 &&
				varKeys.every((k) => /^agent-presets-var-p~[0-9a-f]{12}$/.test(k)) &&
				multiReg.ownerLeaseIds('owner-A').length === 2 &&
				!activeKeys.has(varKeys[0]) &&
				activeKeys.has(varKeys[1]) &&
				activeKeys.has(varKeys[2]))

			// 活跃引用中的变体租约绝不被软上限提前注销
			let inflightRelease
			const inflightPromise = multiReg.withRegistered(
				makePreset('var-p', { systemPrompt: 'lang=Go' }),
				async (k) => {
					await new Promise((r) => { inflightRelease = r })
					return k
				},
				ownerA,
				{ forceVariant: true },
			)
			await new Promise((r) => setTimeout(r, 5))
			await multiReg.withRegistered(makePreset('var-p', { systemPrompt: 'lang=Py' }), async (k) => k, ownerA, { forceVariant: true })
			await multiReg.withRegistered(makePreset('var-p', { systemPrompt: 'lang=Zig' }), async (k) => k, ownerA, { forceVariant: true })
			const goAliveWhileActive = activeKeys.has(varKeys[1])
			inflightRelease()
			await inflightPromise
			await new Promise((r) => setTimeout(r, 15))
			assert('软上限淘汰跳过活跃引用变体，待结束后才按上限回收',
				goAliveWhileActive && multiReg.ownerLeaseIds('owner-A').length === 2)
			await cleanupA?.()
			await multiReg.disposeAll()
		}

		for (const fn of cleanups) { if (typeof fn === 'function') fn() }
	}
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}

console.log('done')
