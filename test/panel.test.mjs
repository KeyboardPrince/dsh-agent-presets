/**
 * 面板路由 + 配置校验的离线单元测试（不依赖 DSH 运行时）。
 * 用法：node test/panel.test.mjs
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerPanel } from '../src/panel.js'
import { createTelemetry } from '../src/telemetry.js'
import { validateConfig, validatePreset, DEFAULT_PRESETS } from '../src/config.js'
import { createCloudStartersManager } from '../src/cloud-starters.js'
import { validateTeam } from '../src/teams.js'
import { agentOptionsOf } from '../index.js'

let handler
const scope = { connection: { fetch: { register: (r) => { handler = r.fetch; return () => {} } } } }
// 面板测试自带种子预设：插件本身不内置任何预设（DEFAULT_PRESETS 为空）。
const SEED = [
	{ id: 'researcher', name: '资料搜集员', description: '种子', systemPrompt: '你是资料搜集员。', tools: ['read'], enabled: true },
	{ id: 'coder', name: '代码实现手', description: '种子', systemPrompt: '你是代码实现手。', tools: ['read'], enabled: true },
	{ id: 'reviewer', name: '代码审查员', description: '种子', systemPrompt: '你是代码审查员。', tools: ['read'], enabled: true },
	{ id: 'writer', name: '写作与总结助手', description: '种子', systemPrompt: '你是写作助手。', tools: [], enabled: true },
]
const STARTER_CATALOG = JSON.parse(readFileSync(new URL('../templates/catalog.json', import.meta.url), 'utf8'))
const makeCloudStarters = (platform = 'win32') => createCloudStartersManager({
	cacheDir: null,
	getSourceUrl: () => '',
	getPlatform: () => platform,
	fetchImpl: async () => new Response(JSON.stringify(STARTER_CATALOG), { status: 200, headers: { 'content-type': 'application/json' } }),
})

let presets = structuredClone(SEED)
let saved = null
let orchestration = false
registerPanel(scope, {
	getPresets: () => presets,
	getOrchestration: () => orchestration,
	writePresets: async (update) => {
		saved = typeof update === 'function' ? update(presets) : update
		presets = saved
	},
	writeOrchestration: async (enabled) => { orchestration = enabled },
})

const url = 'http://x/api/agent-presets/presets'
const get = async () => (await handler(new Request(url))).json()
const post = async (body) => {
	const r = await handler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
	return { status: r.status, data: await r.json() }
}
const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

const g = await get()
assert('GET 返回当前清单', g.ok && g.presets.length === 4 && g.presets[0].id === 'researcher')
assert('GET 返回已知工具表', Array.isArray(g.knownTools) && g.knownTools.includes('web_search'))
assert('GET 默认返回空可用模型数组', Array.isArray(g.availableModels) && g.availableModels.length === 0)
assert('GET 默认关闭编排模式', g.orchestration === false)
const rOrchestration = await post({ action: 'setOrchestration', enabled: true })
assert('编排模式可开启并持久化', rOrchestration.data.ok && orchestration === true && (await get()).orchestration === true)
const rBadOrchestration = await post({ action: 'setOrchestration', enabled: 'yes' })
assert('非法编排开关被拒且不改状态', rBadOrchestration.status === 400 && orchestration === true)

const p2 = { id: 'tester', name: '测试员', description: '只读测试', systemPrompt: '你是测试员', tools: ['read'], enabled: true }
const r1 = await post({ action: 'upsert', preset: p2 })
assert('upsert 成功', r1.status === 200 && r1.data.ok)
assert('写回五份预设', saved.length === 5)
// 回归防线：未提供的字段必须整个省略。带 key: undefined 时 YAML 落盘变 null，
// configEditor 的"写入值 vs 生效值"对比会误判为被覆盖而拒绝保存。
assert('未提供的 model 字段不出现在写回值里', !saved.some(p => Object.keys(p).includes('model') && p.model === undefined))
assert('写回值无 undefined 字段', saved.every(p => Object.values(p).every(v => v !== undefined)))

const r2 = await post({ action: 'upsert', preset: { ...p2, tools: ['rm_rf'] } })
assert('未知工具名被拒', r2.status === 400 && !r2.data.ok)

const r3 = await post({ action: 'upsert', preset: { ...p2, model: 'deepseek' } })
assert('model 缺 provider 被拒', r3.status === 400 && !r3.data.ok)

// 模型路由只在第一个 / 处分段：provider 是 magpie，model 可以是 auto/kimi-k3.1-pro。
const nestedModel = validateConfig({ presets: [{ ...p2, model: 'magpie/auto/kimi-k3.1-pro', reasoningEffort: 'high' }] })
assert('模型名允许包含斜杠且保留思考强度', !nestedModel.issues && nestedModel.value.presets[0].model === 'magpie/auto/kimi-k3.1-pro' && nestedModel.value.presets[0].reasoningEffort === 'high')
assert('未提供 reasoningEffort 时不出现在写回值里', !Object.keys(validateConfig({ presets: [p2] }).value.presets[0]).includes('reasoningEffort'))
assert('空白 reasoningEffort 被拒', !!validateConfig({ presets: [{ ...p2, reasoningEffort: '   ' }] }).issues)
assert('多级模型名与思考强度完整传给运行时', JSON.stringify(agentOptionsOf('magpie/auto/kimi-k3.1-pro', 'high')) === JSON.stringify({ provider: 'magpie', model: 'auto/kimi-k3.1-pro', reasoningEffort: 'high' }))
assert('仅指定思考强度时继承模型并传 reasoningEffort', JSON.stringify(agentOptionsOf(undefined, 'low')) === JSON.stringify({ reasoningEffort: 'low' }))

const r4 = await post({ action: 'upsert', preset: { ...p2, name: '测试员v2', model: 'deepseek/deepseek-chat' } })
assert('同 id 覆盖更新', r4.data.ok && saved.length === 5 && saved.find(p => p.id === 'tester').name === '测试员v2')

const rKeepOrder = await post({ action: 'upsert', preset: { ...presets[0], enabled: false } })
assert('启停或编辑首条预设保持原有顺序', rKeepOrder.data.ok && saved[0].id === 'researcher' && saved[4].id === 'tester' && saved[0].enabled === false)
await post({ action: 'upsert', preset: { ...presets[0], enabled: true } })

const r5 = await post({ action: 'upsert', preset: { ...p2, enabled: false } })
assert('停用生效', saved.find(p => p.id === 'tester').enabled === false)

const r6 = await post({ action: 'delete', id: 'tester' })
assert('删除后剩种子预设', r6.data.ok && saved.length === 4 && saved[0].id === 'researcher')

// 改 ID：originalId 定位旧行，新 ID 替换且总数不变
await post({ action: 'upsert', preset: p2 })
const rRename = await post({ action: 'upsert', preset: { ...p2, id: 'tester-v2' }, originalId: 'tester' })
assert('改 ID 生效', rRename.data.ok && saved.length === 5 && saved.some(p => p.id === 'tester-v2') && !saved.some(p => p.id === 'tester'))
// 改 ID 撞上已有 ID 要被拒
const rClash = await post({ action: 'upsert', preset: { ...p2, id: 'researcher' }, originalId: 'tester-v2' })
assert('改 ID 撞名被拒', rClash.status === 400 && !rClash.data.ok)
await post({ action: 'delete', id: 'tester-v2' })

const r7 = await post({ action: 'hack' })
assert('未知 action 被拒', r7.status === 400)

// ── 批量开关 / 批量删除 ──────────────────────────────────────────────
// 先把清单恢复成已知的四份种子，批量断言才好数。
for (const p of presets) await post({ action: 'delete', id: p.id })
for (const p of SEED) await post({ action: 'upsert', originalId: null, preset: p })
assert('批量测试前清单回到四份种子', presets.length === 4)

const rBatchOff = await post({ action: 'setEnabled', ids: ['researcher', 'coder'], enabled: false })
assert('批量停用成功', rBatchOff.data.ok && saved.length === 4)
assert('批量停用只动选中的两份',
	saved.find(p => p.id === 'researcher').enabled === false &&
	saved.find(p => p.id === 'coder').enabled === false &&
	saved.find(p => p.id === 'reviewer').enabled === true &&
	saved.find(p => p.id === 'writer').enabled === true)
assert('批量停用不改变顺序', saved.map(p => p.id).join(',') === 'researcher,coder,reviewer,writer')
assert('批量停用不丢字段', saved.find(p => p.id === 'researcher').systemPrompt === '你是资料搜集员。')

const rBatchOn = await post({ action: 'setEnabled', ids: ['researcher', 'coder'], enabled: true })
assert('批量启用成功', rBatchOn.data.ok && saved.every(p => p.enabled === true))

const rBatchDelete = await post({ action: 'delete', ids: ['coder', 'writer'] })
assert('批量删除成功且只剩两份', rBatchDelete.data.ok && saved.length === 2 && saved.map(p => p.id).join(',') === 'researcher,reviewer')

// 批量操作要么全成要么全不成：清单里没有的 ID 整批拒绝，不能删一半。
const beforePartial = structuredClone(presets)
const rPartial = await post({ action: 'delete', ids: ['researcher', 'nope'] })
assert('批量删除含不存在的 ID 整批拒绝且不改清单',
	rPartial.status === 400 && !rPartial.data.ok && JSON.stringify(presets) === JSON.stringify(beforePartial))
const rPartialEnable = await post({ action: 'setEnabled', ids: ['reviewer', 'nope'], enabled: false })
assert('批量开关含不存在的 ID 整批拒绝且不改清单',
	rPartialEnable.status === 400 && !rPartialEnable.data.ok && JSON.stringify(presets) === JSON.stringify(beforePartial))

assert('批量删除空数组被拒', (await post({ action: 'delete', ids: [] })).status === 400)
assert('批量开关空数组被拒', (await post({ action: 'setEnabled', ids: [], enabled: false })).status === 400)
assert('批量删除缺 ids 被拒', (await post({ action: 'delete' })).status === 400)
assert('批量开关缺 ids 被拒', (await post({ action: 'setEnabled', enabled: false })).status === 400)
assert('批量开关缺 enabled 被拒', (await post({ action: 'setEnabled', ids: ['researcher'] })).status === 400)
assert('批量开关非布尔 enabled 被拒', (await post({ action: 'setEnabled', ids: ['researcher'], enabled: 'yes' })).status === 400)
assert('批量 ids 里有非字符串被拒', (await post({ action: 'delete', ids: ['researcher', 1] })).status === 400)
assert('批量 ids 里有空字符串被拒', (await post({ action: 'delete', ids: ['researcher', ''] })).status === 400)

// 单条 delete 仍然可用（老面板/脚本还在用），且 id 优先于 ids。
await post({ action: 'upsert', originalId: null, preset: SEED[3] })
assert('单条 delete 仍可用', (await post({ action: 'delete', id: 'writer' })).data.ok)
assert('单条与批量同时传时按 id 走', (await post({ action: 'delete', id: 'reviewer', ids: ['researcher'] })).data.ok && presets.length === 1 && presets[0].id === 'researcher')
// 重复 ID 去重后只算一份。
await post({ action: 'upsert', originalId: null, preset: SEED[1] })
assert('批量 ids 重复不报错', (await post({ action: 'delete', ids: ['coder', 'coder'] })).data.ok && presets.length === 1)

// 批量动作与单条动作并发时同样不能丢修改（串行写锁里基于最新 current 计算）。
let bulkHandler
let bulkPresets = SEED.map((p) => ({ ...p }))
let bulkChain = Promise.resolve()
registerPanel(
	{ connection: { fetch: { register: (r) => { bulkHandler = r.fetch; return () => {} } } } },
	{
		getPresets: () => bulkPresets,
		writePresets: (update) => {
			bulkChain = bulkChain.then(() => { bulkPresets = update(bulkPresets) })
			return bulkChain
		},
	},
)
const sendBulk = (body) => bulkHandler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
await Promise.all([
	sendBulk({ action: 'setEnabled', ids: ['researcher', 'coder'], enabled: false }),
	sendBulk({ action: 'delete', ids: ['writer'] }),
	sendBulk({ action: 'setEnabled', ids: ['reviewer'], enabled: false }),
])
assert('并发批量操作不丢修改',
	bulkPresets.length === 3 &&
	bulkPresets.find(p => p.id === 'researcher').enabled === false &&
	bulkPresets.find(p => p.id === 'coder').enabled === false &&
	bulkPresets.find(p => p.id === 'reviewer').enabled === false &&
	!bulkPresets.some(p => p.id === 'writer'))

// originalId: null 明确表示“新建”，手填已有 ID 只能报冲突，不能覆盖旧预设。
const beforeCreateClash = structuredClone(presets)
const rCreateClash = await post({ action: 'upsert', originalId: null, preset: { ...p2, id: 'researcher', name: '误覆盖' } })
assert('新建撞已有 ID 被拒且不覆盖', rCreateClash.status === 400 && JSON.stringify(presets) === JSON.stringify(beforeCreateClash))

assert('空预设数组合法', validateConfig({ presets: [] }).value.presets.length === 0)
// 干净安装：插件不内置任何预设，配置里没写 presets 就是空清单。
assert('插件不内置预设', DEFAULT_PRESETS.length === 0)
assert('配置省略 presets 时是空清单', validateConfig({}).value.presets.length === 0 && validateConfig(undefined).value.presets.length === 0)
assert('非对象 config 拒绝', !!validateConfig('x').issues)

// 两个请求同时读旧清单时，更新必须在串行写锁内基于最新 current 计算。
let concurrentHandler
let concurrentPresets = [{ ...p2, id: 'a' }]
let writeChain = Promise.resolve()
let entered = 0
let openGate
const gate = new Promise((resolve) => { openGate = resolve })
registerPanel(
	{ connection: { fetch: { register: (r) => { concurrentHandler = r.fetch; return () => {} } } } },
	{
		getPresets: () => concurrentPresets,
		writePresets: (update) => {
			entered++
			if (entered === 2) openGate()
			writeChain = writeChain.then(async () => {
				await gate
				concurrentPresets = typeof update === 'function' ? update(concurrentPresets) : update
			})
			return writeChain
		},
	},
)
const sendConcurrent = (body) => concurrentHandler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
const concurrentA = sendConcurrent({ action: 'upsert', originalId: null, preset: { ...p2, id: 'b' } })
const concurrentB = sendConcurrent({ action: 'upsert', originalId: null, preset: { ...p2, id: 'c' } })
await gate
await Promise.all([concurrentA, concurrentB])
assert('并发 POST 不丢先完成的修改', ['a', 'b', 'c'].every((id) => concurrentPresets.some((p) => p.id === id)))
const orchestrationConfig = validateConfig({ orchestration: true })
assert('配置接受布尔编排开关', !orchestrationConfig.issues && orchestrationConfig.value.orchestration === true && orchestrationConfig.value.presets.length === 0)
assert('配置拒绝非布尔编排开关', !!validateConfig({ orchestration: 'yes' }).issues)

let modelHandler
let lastForceRefresh = null
registerPanel(
	{ connection: { fetch: { register: (r) => { modelHandler = r.fetch; return () => {} } } } },
	{
		getPresets: () => presets,
		getOrchestration: () => false,
		getPlatform: () => 'darwin',
		getAvailableModels: async ({ forceRefresh } = {}) => {
			lastForceRefresh = forceRefresh
			return [{ value: 'magpie/auto/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', providerId: 'magpie', providerName: 'Magpie' }]
		},
		writePresets: async () => {},
		writeOrchestration: async () => {},
	},
)
const mg = await (await modelHandler(new Request(url))).json()
assert('GET 透传可用模型列表、平台信息与中英双语模板',
	Array.isArray(mg.availableModels) &&
	mg.availableModels.length === 1 &&
	mg.availableModels[0].value === 'magpie/auto/deepseek-v4.1-flash' &&
	mg.platform === 'darwin' &&
	lastForceRefresh === false &&
	Array.isArray(mg.startersByLang?.zh) &&
	Array.isArray(mg.startersByLang?.en))
await modelHandler(new Request(url + '?refreshModels=1'))
assert('GET ?refreshModels=1 透传强制刷新标记', lastForceRefresh === true)
lastForceRefresh = false
const postRefresh = await (await modelHandler(new Request(url, { method: 'POST', body: JSON.stringify({ action: 'refreshModels' }) }))).json()
assert('POST refreshModels 在裸路径上支持强制刷新模型缓存', postRefresh.ok === true && lastForceRefresh === true && postRefresh.availableModels.length === 1)

// 单条删除不存在的 ID 应返回 400，不能静默写盘重启；显式编辑已被删除的 originalId 应报冲突。
const rMissingSingle = await post({ action: 'delete', id: 'nonexistent-id' })
assert('单条删除不存在的 ID 被拒', rMissingSingle.status === 400 && !rMissingSingle.data.ok)
const rEditMissing = await post({ action: 'upsert', originalId: 'already-gone', preset: { ...p2, id: 'already-gone' } })
assert('编辑不存在的 originalId 报并发冲突而不静默新建', rEditMissing.status === 400 && !rEditMissing.data.ok)

// runtimeContext / personaMode / tags 校验与归一化。
const richCfg = validateConfig({
	presets: [{ ...p2, runtimeContext: 'always', personaMode: 'append', tags: [' Coding ', 'coding', 'Review'] }],
})
assert('校验接受并归一化 runtimeContext / personaMode / tags',
	!richCfg.issues &&
	richCfg.value.presets[0].runtimeContext === 'always' &&
	richCfg.value.presets[0].personaMode === 'append' &&
	JSON.stringify(richCfg.value.presets[0].tags) === JSON.stringify(['coding', 'review']))
assert('非法 runtimeContext 被拒', !!validateConfig({ presets: [{ ...p2, runtimeContext: 'maybe' }] }).issues)
assert('非法 personaMode 被拒', !!validateConfig({ presets: [{ ...p2, personaMode: 'merge' }] }).issues)
assert('空字符串标签被拒', !!validateConfig({ presets: [{ ...p2, tags: ['ok', '  '] }] }).issues)
// ── Starter Gallery 模板库 ──────────────────────────────────────────
const STARTER_COMBOS = [
	{ platform: 'win32', lang: 'zh' },
	{ platform: 'win32', lang: 'en' },
	{ platform: 'linux', lang: 'zh' },
	{ platform: 'linux', lang: 'en' },
]
let starterIssues = []
let starterSize = 0
for (const combo of STARTER_COMBOS) {
	const starterMgr = makeCloudStarters(combo.platform)
	await starterMgr.getCatalog()
	const list = starterMgr.getPresetTemplates(combo.lang)
	starterSize = list.length
	const ids = list.map((tpl) => tpl.id)
	if (new Set(ids).size !== ids.length) starterIssues.push(combo.platform + '/' + combo.lang + ' 模板 ID 重复')
	const shell = combo.platform === 'win32' ? 'pwsh' : 'bash'
	for (const tpl of list) {
		const candidate = {
			id: tpl.id,
			name: tpl.name,
			description: tpl.description,
			systemPrompt: tpl.systemPrompt,
			enabled: true,
		}
		if (tpl.reasoningEffort) candidate.reasoningEffort = tpl.reasoningEffort
		if (tpl.runtimeContext) candidate.runtimeContext = tpl.runtimeContext
		if (Array.isArray(tpl.tools) && tpl.tools.length > 0) candidate.tools = tpl.tools
		if (Array.isArray(tpl.tags) && tpl.tags.length > 0) candidate.tags = tpl.tags
		const checked = validatePreset(candidate, new Set())
		if (checked.issues) starterIssues.push(combo.platform + '/' + combo.lang + '/' + tpl.id + '：' + checked.issues.map((i) => i.message).join('；'))
		if (typeof tpl.category !== 'string' || tpl.category.trim() === '') starterIssues.push(tpl.id + ' 缺 category')
		if ('outputContract' in tpl) starterIssues.push(tpl.id + ' 模板不应再带交付契约')
		const terminals = (tpl.tools || []).filter((name) => name === 'pwsh' || name === 'bash')
		if (terminals.length > 0 && (terminals.length > 1 || terminals[0] !== shell)) {
			starterIssues.push(combo.platform + '/' + tpl.id + ' 终端工具未按平台适配：' + terminals.join(','))
		}
	}
}
assert('24 套模板在 win32/linux × zh/en 下全部通过 validatePreset 且终端工具按平台适配',
	starterIssues.length === 0 && starterSize === 24, starterIssues.join(' | '))

// 独立的模板库面板实例：模拟文件存储「先跑回调、再读 scopeOverrides」的时序。
const makeStarterPanel = (platform = 'win32') => {
	const ctx = { presets: [], resolvedScopes: null, optionsPassed: 'unset' }
	const holder = {}
	registerPanel(
		{ connection: { fetch: { register: (r) => { holder.handler = r.fetch; return () => {} } } } },
		{
			getPresets: () => ctx.presets,
			getPlatform: () => platform,
			cloudStarters: makeCloudStarters(platform),
			writePresets: async (update, options) => {
				ctx.optionsPassed = options
				ctx.presets = update(ctx.presets)
				// 与 src/store.js mutatePresets 一致：回调跑完之后才读 scopeOverrides
				ctx.resolvedScopes = options && options.scopeOverrides ? { ...options.scopeOverrides } : null
			},
		},
	)
	ctx.post = async (body) => {
		const r = await holder.handler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
		return { status: r.status, data: await r.json() }
	}
	return ctx
}

const allStarterIds = STARTER_CATALOG.presets.zh.map((tpl) => tpl.id)

const sAll = makeStarterPanel()
const rStarterAll = await sAll.post({ action: 'importStarters', ids: allStarterIds, lang: 'zh' })
assert('importStarters 一次导入全部 24 套模板',
	rStarterAll.data.ok && rStarterAll.data.imported.length === 24 && sAll.presets.length === 24 && rStarterAll.data.skipped.length === 0)
assert('importStarters 全部以全局 user 作用域落盘', sAll.resolvedScopes && Object.values(sAll.resolvedScopes).every((v) => v === 'user'))
assert('模板推理档位随模板落盘且不再写交付契约',
	sAll.presets.find((p) => p.id === 'coder').reasoningEffort === 'high' &&
	!Object.keys(sAll.presets.find((p) => p.id === 'researcher')).includes('outputContract'))

const rStarterSkip = await sAll.post({ action: 'importStarters', ids: allStarterIds, lang: 'zh', conflictMode: 'skip' })
assert('conflictMode=skip 跳过已存在模板且不新增',
	rStarterSkip.data.ok && rStarterSkip.data.imported.length === 0 && rStarterSkip.data.skipped.length === 24 && sAll.presets.length === 24)

const rStarterRename = await sAll.post({ action: 'importStarters', ids: ['researcher'], lang: 'zh' })
assert('默认冲突策略另存副本（-2 后缀）',
	rStarterRename.data.ok && rStarterRename.data.imported[0] === 'researcher-2' && sAll.presets.length === 25)

const sScope = makeStarterPanel()
const rStarterScope = await sScope.post({ action: 'importStarters', ids: ['sql-dba', 'git-pr-curator'], lang: 'zh', scope: 'workspace' })
assert('importStarters 忽略旧 scope 参数并统一写全局 user 作用域',
	rStarterScope.data.ok &&
	sScope.resolvedScopes !== null &&
	sScope.resolvedScopes['sql-dba'] === 'user' &&
	sScope.resolvedScopes['git-pr-curator'] === 'user')

const sInherit = makeStarterPanel()
const rStarterInherit = await sInherit.post({ action: 'importStarters', ids: ['coder', 'critic'], lang: 'zh', inheritReasoningEffort: true })
assert('inheritReasoningEffort=true 时不写入 reasoningEffort',
	rStarterInherit.data.ok &&
	sInherit.presets.length === 2 &&
	sInherit.presets.every((p) => !Object.keys(p).includes('reasoningEffort')) &&
	sInherit.presets.find((p) => p.id === 'critic').tools === undefined)

const sBad = makeStarterPanel()
const rStarterBad = await sBad.post({ action: 'importStarters', ids: ['nope-template'] })
assert('未知模板 ID 被拒且不写盘', rStarterBad.status === 400 && !rStarterBad.data.ok && sBad.presets.length === 0)

const sEn = makeStarterPanel('linux')
const rStarterEn = await sEn.post({ action: 'importStarters', ids: ['unit-tester'], lang: 'en' })
assert('lang=en 导入英文模板并按 linux 适配 bash',
	rStarterEn.data.ok && sEn.presets[0].name === 'Unit Test Engineer' && sEn.presets[0].tools.includes('bash') && !sEn.presets[0].tools.includes('pwsh'))

// ── 官方精选团队模板：校验内嵌成员完整性 ────────────────────────────
{
	const mgrZh = makeCloudStarters('win32')
	const mgrEn = makeCloudStarters('win32')
	await mgrZh.getCatalog()
	await mgrEn.getCatalog()
	const teamsZh = mgrZh.getTeamTemplates('zh')
	const teamsEn = mgrEn.getTeamTemplates('en')
	const teamIssues = []
	for (const [lang, list] of [['zh', teamsZh], ['en', teamsEn]]) {
		const seen = new Set()
		for (const team of list) {
			const checked = validateTeam(team, seen)
			if (checked.issues) {
				teamIssues.push(`${lang}/${team.id}：${checked.issues.map((i) => i.message).join('；')}`)
				continue
			}
			if (!checked.value.members.every((m) => typeof m.systemPrompt === 'string' && m.systemPrompt.length > 0)) teamIssues.push(`${lang}/${team.id} 缺内嵌 systemPrompt`)
		}
	}
	assert('8 套团队模板在 zh/en 下全部通过 validateTeam 且成员为完整内嵌快照',
		teamIssues.length === 0 && teamsZh.length === 8 && teamsEn.length === 8, teamIssues.join(' | '))
}

const makeStarterTeamPanel = (platform = 'win32') => {
	const ctx = { presets: [], teams: [], presetScopes: null, teamScopes: null }
	const holder = {}
	registerPanel(
		{ connection: { fetch: { register: (r) => { holder.handler = r.fetch; return () => {} } } } },
		{
			getPresets: () => ctx.presets,
			getTeams: () => ctx.teams,
			getPlatform: () => platform,
			cloudStarters: makeCloudStarters(platform),
			writePresets: async (update, options) => {
				ctx.presets = update(ctx.presets)
				ctx.presetScopes = options && options.scopeOverrides ? { ...options.scopeOverrides } : null
			},
			writeTeams: async (update, options) => {
				ctx.teams = update(ctx.teams)
				ctx.teamScopes = options && options.scopeOverrides ? { ...options.scopeOverrides } : null
			},
		},
	)
	ctx.post = async (body) => {
		const r = await holder.handler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
		return { status: r.status, data: await r.json() }
	}
	return ctx
}

const tAuto = makeStarterTeamPanel()
const rAuto = await tAuto.post({ action: 'importStarterTeams', ids: ['pr-quality-gate'], lang: 'zh' })
assert('importStarterTeams 落盘自包含内嵌团队且不创建子智能体预设',
	rAuto.data.ok &&
	rAuto.data.importedTeams.length === 1 &&
	rAuto.data.importedTeams[0].id === 'pr-quality-gate' &&
	tAuto.presets.length === 0 &&
	tAuto.teams.length === 1 &&
	tAuto.teams[0].members.every((m) => typeof m.systemPrompt === 'string' && m.systemPrompt.length > 0 && m.presetId === undefined))
assert('importStarterTeams 以全局 user 作用域落盘团队', tAuto.teamScopes?.['pr-quality-gate'] === 'user')

const tReuse = makeStarterTeamPanel()
tReuse.presets = [{ id: 'reviewer', name: '已有审查员', description: '种子', systemPrompt: 's', enabled: true }]
const rReuse = await tReuse.post({ action: 'importStarterTeams', ids: ['pr-quality-gate'], lang: 'zh' })
assert('importStarterTeams 不再自动补齐子智能体预设',
	rReuse.data.ok && tReuse.presets.length === 1 && tReuse.teams.length === 1)

const rTeamSkip = await tReuse.post({ action: 'importStarterTeams', ids: ['pr-quality-gate'], lang: 'zh', conflictMode: 'skip' })
assert('importStarterTeams conflictMode=skip 跳过已存在团队',
	rTeamSkip.data.ok &&
	rTeamSkip.data.importedTeams.length === 0 &&
	rTeamSkip.data.skippedTeams[0] === 'pr-quality-gate' &&
	tReuse.teams.length === 1)

const rTeamRename = await tReuse.post({ action: 'importStarterTeams', ids: ['pr-quality-gate'], lang: 'zh' })
assert('importStarterTeams 默认冲突策略另存副本',
	rTeamRename.data.ok && rTeamRename.data.importedTeams[0].id === 'pr-quality-gate-imported' && tReuse.teams.length === 2)

const tScope = makeStarterTeamPanel()
const rTeamScope = await tScope.post({
	action: 'importStarterTeams', ids: ['product-to-arch'], lang: 'zh', scope: 'workspace', inheritReasoningEffort: true,
})
assert('importStarterTeams 忽略旧 scope 统一 user 落盘，inheritReasoningEffort 清空成员档位',
	rTeamScope.data.ok &&
	tScope.teamScopes?.['product-to-arch'] === 'user' &&
	tScope.presets.length === 0 &&
	tScope.teams[0].members.every((m) => !Object.keys(m).includes('reasoningEffort')))

const tDeep = makeStarterTeamPanel()
const rDeep = await tDeep.post({ action: 'importStarterTeams', ids: ['deep-research-panel'], lang: 'zh' })
assert('同预设多实例团队导入后内嵌快照完整',
	rDeep.data.ok &&
	tDeep.teams[0].members.filter((m) => m.sourcePresetId === 'researcher').length === 2 &&
	tDeep.teams[0].members.every((m) => typeof m.systemPrompt === 'string' && m.systemPrompt.length > 0))

const tBadTeam = makeStarterTeamPanel()
const rBadTeam = await tBadTeam.post({ action: 'importStarterTeams', ids: ['nope-team'], lang: 'zh' })
assert('未知团队模板 ID 被拒且不写盘',
	rBadTeam.status === 400 && !rBadTeam.data.ok && tBadTeam.presets.length === 0 && tBadTeam.teams.length === 0)

// ── 状态码分流：客户端参数错 400，依赖内部故障 500 ──────────────────
let errHandler
registerPanel(
	{ connection: { fetch: { register: (r) => { errHandler = r.fetch; return () => {} } } } },
	{
		getPresets: () => [],
		cloudStarters: makeCloudStarters('win32'),
		writePresets: async () => { throw new Error('磁盘写盘失败') },
	},
)
const sendErr = async (body) => {
	const r = await errHandler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
	return { status: r.status, data: await r.json() }
}
const r500 = await sendErr({ action: 'importStarters', ids: ['coder'] })
assert('依赖内部故障返回 500', r500.status === 500 && !r500.data.ok && r500.data.message.includes('磁盘写盘失败'))
const r400 = await sendErr({ action: 'importStarters', ids: ['nope'] })
assert('客户端参数错仍返回 400', r400.status === 400 && !r400.data.ok)
const rBadJson = await errHandler(new Request(url, { method: 'POST', body: '{oops' }))
assert('非法 JSON 请求体返回 400', rBadJson.status === 400 && (await rBadJson.json()).ok === false)
const rProto = await sendErr({ action: 'constructor' })
assert('原型链上的 action 名不被当成合法动作', rProto.status === 400 && !rProto.data.ok)

// ── batchPatch 批量修改模型与思考强度 + view=composer 扩展字段 ────────
{
	const bp = makeStarterPanel()
	await bp.post({ action: 'importStarters', ids: ['coder', 'reviewer'], lang: 'zh' })
	const rBatch = await bp.post({
		action: 'batchPatch',
		ids: ['coder', 'reviewer'],
		model: 'magpie/auto/deepseek-v4.1-flash',
		reasoningEffort: 'medium',
	})
	assert('batchPatch 批量更新模型与思考强度成功',
		rBatch.status === 200 && rBatch.data.ok &&
		bp.presets.every((p) => p.model === 'magpie/auto/deepseek-v4.1-flash' && p.reasoningEffort === 'medium'))
	const rClear = await bp.post({
		action: 'batchPatch',
		ids: ['coder'],
		model: '',
		reasoningEffort: '',
	})
	assert('batchPatch 传空字符串清除模型与思考强度',
		rClear.status === 200 && rClear.data.ok &&
		bp.presets.find((p) => p.id === 'coder').model === undefined &&
		bp.presets.find((p) => p.id === 'coder').reasoningEffort === undefined &&
		bp.presets.find((p) => p.id === 'reviewer').model === 'magpie/auto/deepseek-v4.1-flash')
	const rBadBatch = await bp.post({ action: 'batchPatch', ids: ['coder'] })
	assert('batchPatch 未传 model/reasoningEffort 返回 400', rBadBatch.status === 400 && !rBadBatch.data.ok)

	let compHandler
	registerPanel(
		{ connection: { fetch: { register: (r) => { compHandler = r.fetch; return () => {} } } } },
		{
			getPresets: () => bp.presets,
			getOrchestration: () => true,
			writePresets: async () => {},
		},
	)
	const compRes = await (await compHandler(new Request(url + '?view=composer'))).json()
	const revItem = compRes.presets.find((p) => p.id === 'reviewer')
	assert('view=composer 返回 orchestration 状态及能力标签/模型短摘要（不含 systemPrompt）',
		compRes.ok === true &&
		compRes.orchestration === true &&
		Array.isArray(revItem?.caps) && revItem.caps.length > 0 &&
		revItem.model === 'magpie/auto/deepseek-v4.1-flash' &&
		revItem.systemPrompt === undefined)
}

// ── updateSettings / usageSummary / workspaceKey 回归 ────────────────────
{
	let curSettings = {
		orchestration: false,
		defaultScope: 'user',
		defaultModel: '',
		defaultReasoningEffort: '',
		showUsageStats: true,
		projectScopedRecent: true,
	}
	let telMap = {
		coder: { dispatches: 5, successRate: 80, lastUsedAt: '2026-12-16T08:00:00.000Z', stale: false },
	}
	let setHandler
	registerPanel(
		{ connection: { fetch: { register: (r) => { setHandler = r.fetch; return () => {} } } } },
		{
			getPresets: () => [{ id: 'coder', name: 'Coder', description: 'Code', systemPrompt: 'p', enabled: true }],
			getOrchestration: () => curSettings.orchestration,
			getSettings: () => curSettings,
			writeSettings: async (patch) => { curSettings = { ...curSettings, ...patch }; return curSettings },
			getTelemetry: () => telMap,
			clearTelemetry: () => { telMap = {} },
			getPresetMeta: () => ({ coder: { scope: 'workspace' } }),
			getWorkspaceKey: () => '/repo/demo',
			getStorageInfo: () => ({ storageMode: 'files', userDir: '/home/.dsh/agent-presets', workspaceDir: '/repo/demo/.dsh/presets' }),
			writePresets: async () => {},
		},
	)
	const panelInit = await (await setHandler(new Request(url + '?view=panel'))).json()
	assert('view=panel 返回 settings、usageSummary、workspaceKey 与 storageInfo（不带顶层 telemetry）',
		panelInit.ok === true &&
		panelInit.telemetry === undefined &&
		panelInit.usageSummary?.totalDispatches === 5 &&
		panelInit.usageSummary?.byPreset?.coder?.dispatches === 5 &&
		panelInit.workspaceKey === '/repo/demo' &&
		panelInit.storageInfo?.workspaceDir === '/repo/demo/.dsh/presets')

	const compWs = await (await setHandler(new Request(url + '?view=composer'))).json()
	assert('view=composer 返回 workspaceKey、projectScopedRecent、项目级 scope 与 dispatches',
		compWs.ok === true &&
		compWs.workspaceKey === '/repo/demo' &&
		compWs.projectScopedRecent === true &&
		compWs.presets[0]?.scope === 'workspace' &&
		compWs.presets[0]?.dispatches === 5)

	const rUpd = await (await setHandler(new Request(url, {
		method: 'POST',
		body: JSON.stringify({
			action: 'updateSettings',
			settings: { orchestration: true, defaultScope: 'workspace', defaultModel: 'deepseek/r1', showUsageStats: false, projectScopedRecent: false },
			returnState: true,
		}),
	}))).json()
	assert('updateSettings 校验并持久化全部设置且随 returnState 回传最新状态',
		rUpd.ok === true &&
		rUpd.state?.orchestration === true &&
		rUpd.state?.settings?.defaultScope === 'workspace' &&
		rUpd.state?.settings?.defaultModel === 'deepseek/r1' &&
		rUpd.state?.settings?.showUsageStats === false &&
		rUpd.state?.settings?.projectScopedRecent === false)

	const rClr = await (await setHandler(new Request(url, {
		method: 'POST',
		body: JSON.stringify({ action: 'clearTelemetry', returnState: true }),
	}))).json()
	assert('clearTelemetry 清空统计并通过 returnState 返回 totalDispatches=0',
		rClr.ok === true && rClr.state?.usageSummary?.totalDispatches === 0)

	const rHttpExt = await setHandler(new Request(url, {
		method: 'POST',
		body: JSON.stringify({ action: 'updateSettings', settings: { templateSourceUrl: 'http://example.com/catalog.json' } }),
	}))
	assert('updateSettings 拒绝明文外网 http:// templateSourceUrl', rHttpExt.status === 400)

	const rHttpLocal = await setHandler(new Request(url, {
		method: 'POST',
		body: JSON.stringify({ action: 'updateSettings', settings: { templateSourceUrl: 'http://127.0.0.1:4000/catalog.json' } }),
	}))
	assert('updateSettings 放行 http://127.0.0.1 templateSourceUrl', rHttpLocal.status === 200)
}


// ── 团队遥测 + 团队批量操作 / 成员另存为子智能体 ─────────────────────
{
	const tDir = mkdtempSync(join(tmpdir(), 'dsh-panel-team-'))
	try {
		const tel = createTelemetry({ dir: tDir })
		tel.recordTeamDispatch({ teamId: 'alpha-team', status: 'ok', durationMs: 120, memberCount: 2 })
		const ts = tel.getTeamSummary()
		assert('telemetry.recordTeamDispatch 记录并在 getTeamSummary 暴露团队统计',
			ts['alpha-team']?.dispatches === 1 && ts['alpha-team']?.successRate === 100 && typeof ts['alpha-team']?.lastUsedAt === 'string')
		const telReloaded = createTelemetry({ dir: tDir })
		assert('团队遥测在 createTelemetry 重载后仍从 _telemetry.jsonl 恢复',
			telReloaded.getTeamSummary()['alpha-team']?.dispatches === 1)
	} finally {
		rmSync(tDir, { recursive: true, force: true })
	}

	let teamPanelTeams = [
		{ id: 'pt1', name: '团一', description: 'd', enabled: true, mode: 'parallel', members: [
			{ memberId: 'm1', name: '甲成员', systemPrompt: '甲提示词', tools: ['read'], model: 'acme/a', reasoningEffort: 'low', stage: 1, sourcePresetId: 'coder' },
			{ memberId: 'm2', name: '乙成员', systemPrompt: '乙提示词', tools: ['read'], stage: 1 },
		] },
		{ id: 'pt2', name: '团二', description: 'd', enabled: true, mode: 'parallel', members: [
			{ memberId: 'm1', name: '丙成员', systemPrompt: '丙提示词', stage: 1 },
		] },
	]
	let teamPanelPresets = [{ id: 'coder', name: 'Coder', description: 'c', systemPrompt: 'p', enabled: true }]
	let teamHandler
	let lastScopeOpts = null
	registerPanel(
		{ connection: { fetch: { register: (r) => { teamHandler = r.fetch; return () => {} } } } },
		{
			getPresets: () => teamPanelPresets,
			getOrchestration: () => false,
			getTeams: () => teamPanelTeams,
			writeTeams: async (update) => { teamPanelTeams = update(teamPanelTeams) },
			writePresets: async (update, opts) => { teamPanelPresets = update(teamPanelPresets); lastScopeOpts = opts || null },
			getTeamTelemetry: () => ({ pt1: { dispatches: 3, successRate: 100, lastUsedAt: '2026-12-19T00:00:00.000Z' } }),
		},
	)
	const tp = async (body) => {
		const r = await teamHandler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))
		return { status: r.status, data: await r.json() }
	}
	const tpg = async (qs = '') => (await teamHandler(new Request(url + qs))).json()

	const tsum = await tpg('?view=panel')
	assert('panel usageSummary 包含 byTeam 团队统计',
		tsum.usageSummary?.byTeam?.pt1?.dispatches === 3 && tsum.usageSummary?.byTeam?.pt1?.successRate === 100)

	const bp = await tp({ action: 'batchPatchTeams', ids: ['pt1'], model: 'acme/m2', reasoningEffort: 'high' })
	assert('POST batchPatchTeams 更新选中团队全部内嵌成员的 model 与 reasoningEffort',
		bp.status === 200 && bp.data.ok &&
		teamPanelTeams[0].members.every((m) => m.model === 'acme/m2' && m.reasoningEffort === 'high') &&
		teamPanelTeams[1].members[0].model === undefined)
	const bpClear = await tp({ action: 'batchPatchTeams', ids: ['pt1'], model: '', reasoningEffort: '' })
	assert('POST batchPatchTeams 空字符串清除 model 与 reasoningEffort',
		bpClear.status === 200 && teamPanelTeams[0].members.every((m) => m.model === undefined && m.reasoningEffort === undefined))
	const bpMissing = await tp({ action: 'batchPatchTeams', ids: ['nope'], model: 'acme/m2' })
	assert('POST batchPatchTeams 缺失团队 ID 返回 400', bpMissing.status === 400 && !bpMissing.data.ok)

	const smp = await tp({ action: 'saveMemberAsPreset', member: teamPanelTeams[0].members[0] })
	assert('POST saveMemberAsPreset 从内嵌成员创建独立子智能体并自动 -2 后缀避撞',
		smp.status === 200 && smp.data.ok && smp.data.preset?.id === 'coder-2' &&
		smp.data.preset?.systemPrompt === '甲提示词' &&
		teamPanelPresets.some((p) => p.id === 'coder-2') &&
		lastScopeOpts?.scopeOverrides?.['coder-2'] === 'user')
	const smp2 = await tp({ action: 'saveMemberAsPreset', member: { name: 'Data Analyst', systemPrompt: '分析数据', description: 'x', enabled: true } })
	assert('POST saveMemberAsPreset 无 sourcePresetId 时由 name 生成合法 slug id',
		smp2.status === 200 && smp2.data.preset?.id === 'data-analyst' && teamPanelPresets.some((p) => p.id === 'data-analyst'))

	const stEn = await tp({ action: 'setTeamEnabled', ids: ['pt1', 'pt2'], enabled: false })
	assert('POST setTeamEnabled 支持批量 ids 数组', stEn.status === 200 && teamPanelTeams.every((t) => t.enabled === false))
	const stEn2 = await tp({ action: 'setTeamEnabled', ids: ['pt1', 'pt2'], enabled: true })
	assert('POST setTeamEnabled 批量恢复启用', stEn2.status === 200 && teamPanelTeams.every((t) => t.enabled === true))
	const dlt = await tp({ action: 'deleteTeam', ids: ['pt2'] })
	assert('POST deleteTeam 支持批量 ids 数组', dlt.status === 200 && teamPanelTeams.length === 1 && teamPanelTeams[0].id === 'pt1')
}

console.log('done')
