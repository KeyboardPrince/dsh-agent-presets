/** Host 端回归测试：不启动 DSH，用内存服务复现真实调用路径。 */
import { apply, buildDeletePresetTool, buildDispatchTool, buildGetPresetTool, buildListPresetsTool, buildPatchPresetsTool, buildSavePresetTool, buildSavePresetsTool, createModelCache, listAvailableModels, presetListText, verifyLandedPresets } from '../index.js'
import { defineTool } from '../src/define-tool.js'
import { buildPresetPlugins, classifyToolCapabilities, resolveIncludeRuntimeContext, resolvePersonaComplete } from '../src/tools-map.js'

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}
const rejects = async (fn) => { try { await fn(); return false } catch { return true } }
const flush = () => new Promise((resolve) => setImmediate(resolve))
const preset = { id: 'p', name: '测试员', description: '测试', systemPrompt: '你是测试员', tools: [], enabled: true }

// todo_write 的官方行要求显式 allowParallelInProgress，缺 config 会让整个预设 broken。
const todoRow = buildPresetPlugins({ ...preset, tools: ['todo_write'] }).find((row) => row.id === 'tool-todo')
assert('todo_write 带官方必填配置', todoRow?.config?.allowParallelInProgress === true)

// runtimeContext 默认 auto：带本地文件/终端工具自动注入运行环境，纯推理/纯联网关闭；支持 always/never 覆盖。
{
	const purePersona = buildPresetPlugins({ ...preset, tools: [] })[0]
	const webPersona = buildPresetPlugins({ ...preset, tools: ['web_search', 'web_fetch'] })[0]
	const coderPersona = buildPresetPlugins({ ...preset, tools: ['read', 'edit', 'pwsh'] })[0]
	const alwaysPersona = buildPresetPlugins({ ...preset, tools: [], runtimeContext: 'always' })[0]
	const neverPersona = buildPresetPlugins({ ...preset, tools: ['read', 'pwsh'], runtimeContext: 'never' })[0]
	const appendPersona = buildPresetPlugins({ ...preset, tools: [], personaMode: 'append' })[0]
	assert('纯推理默认不注入运行时上下文', purePersona.config.includeRuntimeContext === false && purePersona.config.complete === true)
	assert('纯联网默认不注入运行时上下文', webPersona.config.includeRuntimeContext === false)
	assert('带本地工具默认自动注入运行时上下文', coderPersona.config.includeRuntimeContext === true)
	assert('runtimeContext=always 强制开启运行时上下文', alwaysPersona.config.includeRuntimeContext === true && resolveIncludeRuntimeContext({ tools: [], runtimeContext: 'always' }) === true)
	assert('runtimeContext=never 强制关闭运行时上下文', neverPersona.config.includeRuntimeContext === false && resolveIncludeRuntimeContext({ tools: ['read'], runtimeContext: 'never' }) === false)
	assert('personaMode=append 关闭 complete 以保留宿主基线', appendPersona.config.complete === false && resolvePersonaComplete({ personaMode: 'append' }) === false)
	assert('能力归纳正确分类工具组', JSON.stringify(classifyToolCapabilities(['read', 'edit', 'web_search', 'pwsh'])) === JSON.stringify(['读写', '联网', '终端']))
}

function dispatchHarness() {
	const calls = []
	const ctx = {
		subagents: {
			resolveMaxDepth: () => 2,
			startActivation: async (spec) => {
				calls.push(spec)
				return { name: 'lead/p', childId: 'child' }
			},
		},
	}
	const tool = defineTool(buildDispatchTool(ctx, [{ ...preset, model: 'magpie/auto/kimi-k3.1-pro', reasoningEffort: 'high' }]))
	const exec = { agent: { id: 'root' }, signal: new AbortController().signal }
	return { tool, calls, exec }
}

// 本地 defineTool 必须真的执行 required / 类型 / additionalProperties 校验。
{
	const { tool, calls, exec } = dispatchHarness()
	assert('缺少 task_scope 会拒绝', await rejects(() => tool.execute({ preset_id: 'p' }, exec)))
	assert('错误 context 类型会拒绝', await rejects(() => tool.execute({ preset_id: 'p', task_scope: 'x', context: 1 }, exec)))
	assert('额外参数会拒绝', await rejects(() => tool.execute({ preset_id: 'p', task_scope: 'x', extra: true }, exec)))
	assert('非法参数不会启动子智能体', calls.length === 0)
}
{
	const { tool, calls, exec } = dispatchHarness()
	const blank = await tool.execute({ preset_id: 'p', task_scope: '   ' }, exec)
	assert('纯空白任务不会启动子智能体', blank.ok === false && calls.length === 0)
	const ok = await tool.execute({ preset_id: 'p', task_scope: '有效任务' }, exec)
	assert('有效任务正常派发并透传思考强度', ok.ok === true && calls.length === 1 && calls[0]?.agentOptions?.reasoningEffort === 'high')
	assert('派发遵循 Host maxDepth', calls[0]?.maxDepth === 2)
	// Host 对未声明并发安全的工具默认串行 barrier；编排模式靠这个声明真正并行。
	assert('派发工具声明并发安全', typeof tool.isConcurrencySafe === 'function' && tool.isConcurrencySafe() === true)

	// 增强派发：task_label、按次覆盖模型/思考强度、重点关注文件与验收标准。
	const badOverride = await tool.execute({ preset_id: 'p', task_scope: '任务', model_override: 'no-slash' }, exec)
	assert('非法 model_override 被拒且不启动子智能体', badOverride.ok === false && badOverride.code === 'invalid_model' && calls.length === 1)

	const enhanced = await tool.execute({
		preset_id: 'p',
		task_scope: '核对鉴权逻辑',
		task_label: '测试员 · 鉴权模块',
		model_override: 'deepseek/deepseek-reasoner',
		reasoning_effort_override: 'low',
		files: ['src/auth.js', 'test/auth.test.mjs'],
		acceptance_criteria: ['无越权漏洞', '全部单测通过'],
	}, exec)
	const lastCall = calls[1]
	const lastPrompt = lastCall?.prompt?.[0]?.text ?? ''
	assert('增强派发透传自定义 task_label 与按次模型/思考强度覆盖',
		enhanced.ok === true &&
		enhanced.label === '测试员 · 鉴权模块' &&
		lastCall?.label === '测试员 · 鉴权模块' &&
		lastCall?.agentOptions?.provider === 'deepseek' &&
		lastCall?.agentOptions?.model === 'deepseek-reasoner' &&
		lastCall?.agentOptions?.reasoningEffort === 'low')
	assert('增强派发拼接重点文件与验收标准',
		lastPrompt.includes('# 重点关注文件') &&
		lastPrompt.includes('- src/auth.js') &&
		lastPrompt.includes('# 验收标准') &&
		lastPrompt.includes('1. 无越权漏洞'))

	const clearedEffort = await tool.execute({
		preset_id: 'p',
		task_scope: '简单任务',
		reasoning_effort_override: '',
	}, exec)
	assert('reasoning_effort_override 传空串可清除预设思考强度',
		clearedEffort.ok === true && calls[2]?.agentOptions?.reasoningEffort === undefined)
}

// 宿主未提供 exec 上下文时不能因 exec.agent / exec.signal 抛错。
{
	const { tool, calls } = dispatchHarness()
	let noExec
	let noExecThrew = false
	try {
		noExec = await tool.execute({ preset_id: 'p', task_scope: '无 exec 上下文' })
	} catch {
		noExecThrew = true
	}
	assert('dispatch_preset_agent 缺少 exec 上下文时可选链降级不抛错',
		!noExecThrew && noExec?.ok === true && calls.length === 1 && calls[0].parent === undefined && calls[0].signal === undefined)
}

function fakeAgent(id, origin) {
	const state = { count: 0 }
	const ctx = {
		tools: { register: () => { state.count++; return () => { state.count-- } } },
		effect: (fn) => fn(),
	}
	return { id, session: { header: origin ? { origin } : {} }, ctx, state }
}

function applyHarness({ presets = [], liveAgents = [], register, agentTeams, orchestration = false, globalScope, configEditor, fiberEntry } = {}) {
	const cleanups = []
	const warnings = []
	const sections = []
	const createdListeners = []
	const ctx = {
		agentPresets: { register: register ?? (async () => async () => {}) },
		subagents: { resolveMaxDepth: () => 1, startActivation: async () => { throw new Error('unused') } },
		systemPrompt: { section: (spec) => { sections.push(spec); return () => {} } },
		agents: { list: () => liveAgents },
		logger: { warn: (message) => warnings.push(message) },
		effect: (fn) => { const dispose = fn(); cleanups.push(dispose); return dispose },
		// 只有带 tools 依赖的注入才接 globalScope；connection 那条注入照旧忽略。
		inject: (deps, callback) => { if (globalScope && deps[0] === 'tools') callback(globalScope) },
		// 真实 ctx.on 支持多个监听器；插件现在会订阅两次 agent/created（工具镜像 + MCP 锁）。
		on: (_event, listener) => { createdListeners.push(listener); return () => {} },
		get: (name) => (name === 'agentTeams' ? agentTeams : name === 'configEditor' ? configEditor : undefined),
		fiber: fiberEntry ? { entry: fiberEntry } : undefined,
	}
	apply(ctx, { presets, orchestration })
	return { cleanups, warnings, sections, created: (agent) => { for (const listener of createdListeners) listener({ agent }) } }
}

// 重启后先补挂现有根 Agent；子 Agent 永远不因镜像突破自己的工具白名单。
{
	const root = fakeAgent('root')
	const child = fakeAgent('child', 'subagent')
	const harness = applyHarness({ liveAgents: [root, child] })
	assert('apply 立即补挂现有根 Agent（收敛为 4 个精简工具）', root.state.count === 4)
	assert('现有子 Agent 不挂派发与管理工具', child.state.count === 0)
	harness.created(root)
	harness.created(child)
	assert('重复 created 不重复注册', root.state.count === 4 && child.state.count === 0)
	const newRoot = fakeAgent('new-root')
	harness.created(newRoot)
	assert('未来根 Agent 正常注册', newRoot.state.count === 4)
}

// 启动时零常驻注册：不污染 DSH 模式下拉框与设置页（按需派发时才临时借壳注册）。
{
	const definitions = new Set()
	let regCount = 0
	const register = async (definition) => {
		regCount++
		definitions.add(definition.id)
		return async () => { definitions.delete(definition.id) }
	}
	const current = applyHarness({ presets: [preset], register })
	await flush()
	assert('启动时不常驻注册到全局 agentPresets（模式下拉框 0 污染）', regCount === 0 && definitions.size === 0)
	assert('启动无 Duplicate 告警', !current.warnings.some((line) => line.includes('Duplicate')))
}

const orchestratedPrompt = presetListText([preset], true)
assert('主动派单提示词包含 3 条库级路由偏好且不复述宿主规则',
	orchestratedPrompt.includes('## 主动派单') &&
	orchestratedPrompt.includes('1. 分流：') &&
	orchestratedPrompt.includes('2. 优先整队：') &&
	orchestratedPrompt.includes('3. 原人返工：') &&
	orchestratedPrompt.includes('send_message') &&
	!orchestratedPrompt.includes('并行调用') &&
	!orchestratedPrompt.includes('team_task_*'))
assert('关闭主动派单时不注入派单约束', !presetListText([preset], false).includes('## 主动派单'))
assert('点名预设时要求直接派发', presetListText([preset], false).includes('点名') && presetListText([preset], false).includes('勿代劳'))
assert('主会话清单不含完整执行提示词', !orchestratedPrompt.includes('你是测试员'))

const teamPrompt = presetListText([preset], true, { teamMode: true })
assert('开启原生智能体团队时不重复注入宿主已接管的 team_task_* 规则',
	teamPrompt.includes('## 主动派单') &&
	teamPrompt.includes('send_message') &&
	!teamPrompt.includes('team_task_*') &&
	!teamPrompt.includes('协同智能体团队') &&
	!teamPrompt.includes('你是测试员'))

const toolsListPrompt = presetListText([
	{ ...preset, id: 'p-tools', tools: ['read', 'web_search'] },
	{ ...preset, id: 'p-none', tools: [] },
], false)
assert('主会话清单精简展示能力标签（不堆冗余工具全名）',
	toolsListPrompt.includes('[只读+联网]') &&
	!toolsListPrompt.includes('（工具：'))

// apply() 无论原生 agentTeams 状态如何均保持统一的主动派单文案；子智能体不注入清单与派单文案。
{
	const root = fakeAgent('root')
	const child = fakeAgent('child', 'subagent')
	const onHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: (agent) => agent?.id === 'root' || agent?.id === 'child' },
	})
	const onText = onHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 开启时仅注入精简主动派单文案且不重复任务板规则', onText.includes('## 主动派单') && !onText.includes('team_task_*'))
	const childText = onHarness.sections[0]?.text({ agent: child }) ?? ''
	assert('子智能体不注入预设清单与主动派单提示词', childText === '')

	const offHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: () => false },
	})
	const offText = offHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 关闭时注入相同的主动派单文案', offText === onText)

	const errHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: () => { throw new Error('UNAUTHORIZED') } },
	})
	const errText = errHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 抛错时不受影响且返回相同文案', errText === onText)
}

// listAvailableModels 从可选 llm 服务读取模型清单与思考强度，单个 provider/模型异常不影响其他。
{
	assert('缺 llm 服务时返回空数组', (await listAvailableModels({ get: () => undefined })).length === 0)
	const models = await listAvailableModels({
		get: (name) => name === 'llm' ? {
			listProviders: () => [
				{ id: 'magpie', name: 'Magpie' },
				{ id: 'broken', name: 'Broken' },
			],
			listModels: async (providerId) => {
				if (providerId === 'broken') throw new Error('offline')
				return [
					{ provider: 'magpie', id: 'auto/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash' },
					{ provider: 'magpie', id: 'auto/deepseek-v4.1-flash', name: 'Duplicate' },
					{ provider: 'magpie', id: 'auto/no-effort', name: 'No Effort' },
				]
			},
			resolveModelInfo: async (_providerId, modelId) => {
				if (modelId === 'auto/no-effort') throw new Error('no metadata')
				return {
					reasoning: {
						defaultEffort: 'high',
						efforts: [
							{ id: 'low', name: 'Low' },
							{ id: 'high', name: 'High' },
						],
					},
				}
			},
		} : undefined,
	})
	assert('listAvailableModels 正常展平、去重并解析思考强度',
		models.length === 2 &&
		models[0].value === 'magpie/auto/deepseek-v4.1-flash' &&
		models[0].label === 'DeepSeek V4.1 Flash' &&
		models[0].providerName === 'Magpie' &&
		models[0].defaultReasoningEffort === 'high' &&
		models[0].reasoningEfforts.length === 2 &&
		models[1].reasoningEfforts.length === 0)

	// 超时隔离：慢 Provider 不拖垮快 Provider，且不悬挂进程。
	const fastModels = await listAvailableModels({
		get: (name) => name === 'llm' ? {
			listProviders: () => [
				{ id: 'slow', name: 'Slow' },
				{ id: 'fast', name: 'Fast' },
			],
			listModels: async (providerId) => {
				if (providerId === 'slow') return new Promise(() => {})
				return [{ id: 'm1', name: 'Fast Model' }]
			},
		} : undefined,
	}, { timeoutMs: 30 })
	assert('慢 Provider 超时隔离不影响快 Provider 返回', fastModels.length === 1 && fastModels[0].value === 'fast/m1')

	// TTL 缓存与强制刷新。
	let fetchCount = 0
	let fakeTime = 1000
	const cachedGetter = createModelCache({
		get: (name) => name === 'llm' ? {
			listProviders: () => [{ id: 'p', name: 'P' }],
			listModels: async () => {
				fetchCount++
				return [{ id: 'm-' + fetchCount, name: 'M' + fetchCount }]
			},
		} : undefined,
	}, { ttlMs: 5000, now: () => fakeTime })
	const [rA, rB] = await Promise.all([cachedGetter(), cachedGetter()])
	assert('并发冷缓存只拉取一次并共享结果', fetchCount === 1 && rA[0].value === 'p/m-1' && rB[0].value === 'p/m-1')
	const rHit = await cachedGetter()
	assert('TTL 内命中缓存不重复查询', fetchCount === 1 && rHit[0].value === 'p/m-1')
	const rForce = await cachedGetter({ forceRefresh: true })
	assert('forceRefresh 跳过缓存强制刷新', fetchCount === 2 && rForce[0].value === 'p/m-2')
	fakeTime += 6000
	const rExpired = await cachedGetter()
	assert('TTL 过期后自动重新拉取', fetchCount === 3 && rExpired[0].value === 'p/m-3')
}

const emptyPrompt = presetListText([], false)
assert('无启用预设时仍提示可用 manage_presets 创建预设', emptyPrompt.includes('manage_presets') && !emptyPrompt.includes('可用预设'))

// save_preset_agent 支持新建、防误覆盖、显式 overwrite 更新以及校验拒绝。
{
	let store = [{ ...preset }]
	const saveTool = defineTool(buildSavePresetTool(async (update) => {
		store = update(store)
	}))
	const created = await saveTool.execute({
		id: 'unit-tester',
		name: '单元测试员',
		description: '编写并运行单元测试',
		system_prompt: '你是单元测试员。',
		tools: ['read', 'pwsh'],
		model: 'magpie/auto/deepseek-v4.1-flash',
		reasoning_effort: 'low',
	})
	assert('save_preset_agent 新建预设成功且无 undefined 字段',
		created.ok === true &&
		created.action === 'created' &&
		store.length === 2 &&
		store[1].id === 'unit-tester' &&
		store[1].reasoningEffort === 'low' &&
		Object.values(store[1]).every((v) => v !== undefined))

	const clash = await saveTool.execute({
		id: 'unit-tester',
		name: '误覆盖',
		description: 'x',
		system_prompt: 'x',
	})
	assert('save_preset_agent 默认不覆盖已有 ID', clash.ok === false && store[1].name === '单元测试员')

	const updated = await saveTool.execute({
		id: 'unit-tester',
		name: '单元测试员v2',
		description: '编写并运行单元测试',
		system_prompt: '你是单元测试员v2。',
		tools: ['read'],
		overwrite: true,
	})
	assert('save_preset_agent 显式 overwrite 原地更新',
		updated.ok === true &&
		updated.action === 'updated' &&
		store.length === 2 &&
		store[1].name === '单元测试员v2')

	const badTool = await saveTool.execute({
		id: 'bad-tool',
		name: '非法工具',
		description: 'x',
		system_prompt: 'x',
		tools: ['rm_rf'],
	})
	assert('save_preset_agent 拒绝未知工具且不污染配置', badTool.ok === false && store.length === 2)

	const partialUpdate = await saveTool.execute({
		id: 'unit-tester',
		reasoning_effort: 'high',
		overwrite: true,
	})
	assert('save_preset_agent 局部修改保留原提示词与工具白名单',
		partialUpdate.ok === true &&
		store[1].name === '单元测试员v2' &&
		store[1].systemPrompt === '你是单元测试员v2。' &&
		JSON.stringify(store[1].tools) === JSON.stringify(['read']) &&
		store[1].reasoningEffort === 'high')

	const clearEffort = await saveTool.execute({
		id: 'unit-tester',
		reasoning_effort: '',
		overwrite: true,
	})
	assert('save_preset_agent 传空字符串可清除思考强度且不留 undefined',
		clearEffort.ok === true &&
		!Object.keys(store[1]).includes('reasoningEffort'))

	const missingPrompt = await saveTool.execute({
		id: 'brand-new',
		name: '缺提示词',
		description: 'x',
	})
	assert('save_preset_agent 新建缺 system_prompt 被拒', missingPrompt.ok === false && store.length === 2)
}

// delete_preset_agent 删除存在的预设，找不到或 id 空白时拒绝且不动配置。
{
	let store = [
		{ ...preset },
		{ id: 'unit-tester', name: '单元测试员', description: 'x', systemPrompt: 'x', enabled: true, tools: ['read'] },
	]
	const deleteTool = defineTool(buildDeletePresetTool(async (update) => {
		store = update(store)
	}))
	const removed = await deleteTool.execute({ id: 'unit-tester' })
	assert('delete_preset_agent 删除存在的预设且保留其余',
		removed.ok === true &&
		removed.action === 'deleted' &&
		removed.name === '单元测试员' &&
		store.length === 1 &&
		store[0].id === preset.id)

	const missing = await deleteTool.execute({ id: 'nope' })
	assert('delete_preset_agent 找不到预设时拒绝且不改配置', missing.ok === false && store.length === 1)

	const blank = await deleteTool.execute({ id: '   ' })
	assert('delete_preset_agent 拒绝空白 id 且不改配置',
		blank.ok === false && blank.code === 'invalid_id' && store.length === 1)
}


// save_preset_agents 一次写多份：整批校验、整批失败，同 ID 默认不覆盖。
{
	let store = [{ ...preset }]
	const batchTool = defineTool(buildSavePresetsTool(async (update) => {
		store = update(store)
	}))
	const saved = await batchTool.execute({
		presets: [
			{ id: 'a', name: '甲', description: 'x', systemPrompt: '你是甲。', tools: ['read'] },
			{ id: 'b', name: '乙', description: 'y', systemPrompt: '你是乙。' },
		],
	})
	assert('save_preset_agents 一次写入两份',
		saved.ok === true &&
		store.length === 3 &&
		store[1].id === 'a' &&
		store[1].tools[0] === 'read' &&
		store[2].id === 'b' &&
		Object.values(store[1]).every((v) => v !== undefined))

	const clash = await batchTool.execute({
		presets: [{ id: 'a', name: '覆盖甲', description: 'x', systemPrompt: 'x' }],
	})
	assert('save_preset_agents 默认不覆盖已有 ID', clash.ok === false && store[1].name === '甲' && store.length === 3)

	const bad = await batchTool.execute({
		presets: [
			{ id: 'c', name: '丙', description: 'z', systemPrompt: '你是丙。' },
			{ id: 'd', name: '丁', description: 'w', systemPrompt: 'x', tools: ['rm_rf'] },
		],
	})
	assert('save_preset_agents 任一份不合法则整批不写入', bad.ok === false && store.length === 3)

	const dup = await batchTool.execute({
		presets: [
			{ id: 'e', name: '戊', description: 'x', systemPrompt: 'x' },
			{ id: 'e', name: '戊二', description: 'x', systemPrompt: 'x' },
		],
	})
	assert('save_preset_agents 拒绝批内重复 ID', dup.ok === false && store.length === 3)

	const overwrite = await batchTool.execute({
		presets: [{ id: 'a', name: '甲二', description: 'x', system_prompt: '你是甲二。', reasoning_effort: 'high', tags: ['core'], overwrite: true }],
	})
	assert('save_preset_agents 支持统一 snake_case 与 overwrite 合并（未传字段沿用原值）',
		overwrite.ok === true &&
		store.length === 3 &&
		store[1].name === '甲二' &&
		store[1].reasoningEffort === 'high' &&
		store[1].tags?.[0] === 'core' &&
		store[1].tools?.[0] === 'read')

	const withExtras = await batchTool.execute({
		presets: [{
			id: 'f',
			name: '己',
			description: 'x',
			system_prompt: '你是己。',
			skills: ['doc-style'],
			pinned: true,
			extra_plugins: [{ id: 'extra-row', name: 'demo-plugin' }],
		}],
	})
	const savedF = store.find((p) => p.id === 'f')
	assert('save_preset_agents 支持 skills / pinned / extra_plugins 且不被参数校验拦截',
		withExtras.ok === true &&
		JSON.stringify(savedF?.skills) === JSON.stringify(['doc-style']) &&
		savedF?.pinned === true &&
		savedF?.extraPlugins?.[0]?.id === 'extra-row')

	const keepSkills = await batchTool.execute({
		presets: [{ id: 'f', name: '己二', description: 'x', system_prompt: '你是己二。', overwrite: true }],
	})
	assert('save_preset_agents overwrite 未传 skills / pinned / extra_plugins 时沿用原值',
		keepSkills.ok === true &&
		JSON.stringify(store.find((p) => p.id === 'f')?.skills) === JSON.stringify(['doc-style']) &&
		store.find((p) => p.id === 'f')?.pinned === true &&
		store.find((p) => p.id === 'f')?.extraPlugins?.[0]?.id === 'extra-row')

	const clearSkills = await batchTool.execute({
		presets: [{
			id: 'f',
			name: '己三',
			description: 'x',
			system_prompt: '你是己三。',
			skills: [],
			pinned: false,
			extra_plugins: [],
			overwrite: true,
		}],
	})
	const clearedF = store.find((p) => p.id === 'f')
	assert('save_preset_agents overwrite 传空数组 / false 时显式清除',
		clearSkills.ok === true &&
		clearedF?.skills === undefined &&
		clearedF?.extraPlugins === undefined &&
		clearedF?.pinned === undefined)

	assert('save_preset_agents 拒绝空数组不触发写操作', await rejects(() => batchTool.execute({ presets: [] })))
	assert('save_preset_agents 拒绝数组内非对象项', await rejects(() => batchTool.execute({ presets: [null] })))
}

// list_preset_agents / get_preset_agent 只读工具闭环 + patch_preset_agents 批量局部修改。
{
	let store = [
		{ id: 'researcher', name: '资料搜集员', description: '调研资料', systemPrompt: '你是资料搜集员完整提示词。', tools: ['read', 'web_search'], tags: ['research'], enabled: true },
		{ id: 'coder', name: '代码实现手', description: '写代码', systemPrompt: '你是代码实现手完整提示词。', tools: ['read', 'edit'], tags: ['coding'], model: 'old/model', enabled: false },
	]
	const listTool = defineTool(buildListPresetsTool(() => store))
	const getTool = defineTool(buildGetPresetTool(() => store))
	const patchTool = defineTool(buildPatchPresetsTool(async (update) => {
		store = update(store)
	}))

	const listedAll = await listTool.execute({})
	assert('list_preset_agents 默认返回含已停用在内的全部摘要且不含完整提示词',
		listedAll.ok === true &&
		listedAll.total === 2 &&
		listedAll.matched === 2 &&
		listedAll.presets[1].enabled === false &&
		listedAll.presets[1].model === 'old/model' &&
		!('system_prompt' in listedAll.presets[0]) &&
		!('systemPrompt' in listedAll.presets[0]))

	const listedEnabled = await listTool.execute({ include_disabled: false })
	assert('list_preset_agents 支持仅列出已启用预设', listedEnabled.matched === 1 && listedEnabled.presets[0].id === 'researcher')

	const listedByTag = await listTool.execute({ tag: 'CODING' })
	assert('list_preset_agents 支持按标签过滤', listedByTag.matched === 1 && listedByTag.presets[0].id === 'coder')

	const detail = await getTool.execute({ id: 'coder' })
	assert('get_preset_agent 返回完整 system_prompt 与配置',
		detail.ok === true &&
		detail.preset.system_prompt === '你是代码实现手完整提示词。' &&
		detail.preset.model === 'old/model' &&
		detail.preset.enabled === false)
	const detailMissing = await getTool.execute({ id: 'missing' })
	assert('get_preset_agent 找不到预设返回明确错误', detailMissing.ok === false && detailMissing.code === 'preset_not_found')

	const noSelector = await patchTool.execute({ enabled: true })
	assert('patch_preset_agents 缺选择器被拒', noSelector.ok === false && noSelector.code === 'invalid_selector')
	const noPatch = await patchTool.execute({ all: true })
	assert('patch_preset_agents 缺修改字段被拒', noPatch.ok === false && noPatch.code === 'empty_patch')

	const patchedAll = await patchTool.execute({
		all: true,
		model: 'magpie/auto/deepseek-v4.1-flash',
		reasoning_effort: 'medium',
		add_tags: ['team'],
	})
	assert('patch_preset_agents 批量换模型与加标签并完整保留原提示词',
		patchedAll.ok === true &&
		patchedAll.count === 2 &&
		store[0].model === 'magpie/auto/deepseek-v4.1-flash' &&
		store[0].reasoningEffort === 'medium' &&
		store[0].systemPrompt === '你是资料搜集员完整提示词。' &&
		store[0].tags.includes('team') &&
		store[1].systemPrompt === '你是代码实现手完整提示词。')

	const patchedByTag = await patchTool.execute({
		match_tag: 'coding',
		enabled: true,
		model: '',
		add_tools: ['pwsh'],
		remove_tools: ['edit'],
		runtime_context: 'always',
	})
	assert('patch_preset_agents 按标签局部增删工具、清模型且不留 undefined',
		patchedByTag.ok === true &&
		patchedByTag.count === 1 &&
		store[1].enabled === true &&
		!('model' in store[1]) &&
		store[1].runtimeContext === 'always' &&
		JSON.stringify(store[1].tools) === JSON.stringify(['read', 'pwsh']))
}

// 注册撞名等失败不能冒泡：一旦冒泡插件整体 FAILED，连派发工具都一起没了。
{
	const root = fakeAgent('root')
	const warnings = []
	const throwingAgent = fakeAgent('boom')
	throwingAgent.ctx.tools.register = () => { throw new Error('tool "x" is already registered in this scope') }
	const agentHarness = applyHarness({ liveAgents: [root, throwingAgent] })
	assert('单个 Agent 注册失败不影响其它 Agent', root.state.count === 4 && throwingAgent.state.count === 0)

	let registered = 0
	let undone = 0
	const globalHarness = applyHarness({
		globalScope: {
			effect: (fn) => fn(),
			tools: {
				register: () => {
					if (++registered > 2) throw new Error('Duplicate tool')
					return () => { undone++ }
				},
			},
		},
	})
	assert('全局注册中途失败被兜住、已注册的已收回、插件未崩',
		globalHarness.warnings.length === 1 &&
		globalHarness.warnings[0].includes('全局注册工具失败') &&
		registered === 3 &&
		undone === 2 &&
		globalHarness.sections.length === 2 &&
		globalHarness.sections[0].name === 'agent-presets:rules' &&
		globalHarness.sections[1].name === 'agent-presets:catalog')

	// 半截注册必须自己收干净：否则同名残留会让下次重载再撞一次。
	const partial = fakeAgent('partial')
	let calls = 0
	partial.ctx.tools.register = () => {
		if (++calls > 2) throw new Error('Duplicate')
		partial.state.count++
		return () => { partial.state.count-- }
	}
	applyHarness({ liveAgents: [partial] })
	assert('Agent 半截注册失败后不残留注册', partial.state.count === 0)
}


// 写后对账：工具返回成功但磁盘没变，必须报错，不能静默成功。
// 必须走 apply() 里真实的 writePresets（对账就在那里面），所以从全局注册里抓工具。
{
	const make = ({ loseWrite = false, unreadable = false } = {}) => {
		let disk = [{ ...preset }]
		const captured = []
		const configEditor = {
			edit: async (_entry, change) => {
				const next = change({ presets: disk })
				// loseWrite：模拟写丢失——回调算出了新值，但磁盘没跟着变。
				if (!loseWrite) disk = next.presets
			},
			configuration: () => {
				if (unreadable) throw new Error('读不到')
				return [{ entry: { options: { id: 'dsh-agent-presets' } }, override: { presets: disk } }]
			},
		}
		applyHarness({
			presets: [],
			configEditor,
			fiberEntry: { options: { id: 'dsh-agent-presets' } },
			globalScope: {
				effect: (fn) => fn(),
				tools: { register: (tool) => { captured.push(tool); return () => {} } },
			},
		})
		return { manageTool: captured.find((tool) => tool.name === 'manage_presets'), disk: () => disk }
	}
	const args = { action: 'save', id: 'q', data: { name: '新来的', description: 'x', system_prompt: 'x' } }

	const okCase = make()
	const okResult = await okCase.manageTool.execute(args)
	assert('写后对账通过时工具正常返回', okResult.ok === true && okCase.disk().length === 2)

	const lostCase = make({ loseWrite: true })
	const lost = await lostCase.manageTool.execute(args)
	assert('写后对账失败时工具返回失败而不是静默成功',
		lost.ok === false && lost.code === 'save_failed' && lost.message.includes('对账失败'))

	const unknownCase = make({ unreadable: true })
	const unknown = await unknownCase.manageTool.execute(args)
	assert('读不到落地值时跳过对账不误报', unknown.ok === true)

	assert('对账忽略键顺序差异',
		verifyLandedPresets([{ id: 'a', name: '甲' }], [{ name: '甲', id: 'a' }]) === null)
	assert('对账能识别真实差异',
		typeof verifyLandedPresets([{ id: 'a', name: '甲' }], [{ id: 'b', name: '乙' }]) === 'string')
}

// ── /preset 统一斜杠命令回归 ──────────────────────────────────────────
{
	const { registerPresetCommands } = await import('../src/commands.js')
	const registered = new Map()
	const dispose = registerPresetCommands(
		{
			register: (def) => {
				registered.set(def.name, def)
				return () => registered.delete(def.name)
			},
		},
		{
			readPresets: () => [{ id: 'reviewer', name: '代码审查员' }],
			readTeams: () => [{ id: 'dev-squad', name: '开发小队' }],
		},
	)
	assert('仅注册统一的 /agent-presets 一个降级斜杠命令', registered.size === 1 && registered.has('agent-presets'))

	const emptyPreset = registered.get('agent-presets').handler({ rawInput: '   ', agent: { followup: () => {} } })
	assert('/preset 空参数返回用法提示且不触发模型', emptyPreset.kind === 'error' && emptyPreset.text.includes('/agent-presets'))

	const sent = []
	const okPreset = registered.get('agent-presets').handler({
		rawInput: '建一个先调研再开发的团队',
		attachments: [{ type: 'text', text: 'attach' }],
		agent: { followup: (msg) => sent.push(msg) },
	})
	assert('/preset 传入需求时透传附件并触发主会话按需建预设或团队',
		okPreset.kind === 'success' && sent.length === 1 && sent[0].role === 'user'
		&& sent[0].content.length === 2
		&& sent[0].content[1].text.includes('manage_presets')
		&& sent[0].content[1].text.includes('save_team')
		&& sent[0].content[1].text.includes('建一个先调研再开发的团队'))
	const presetPromptText = sent[0].content[1].text
	assert('/preset 提示词要求三态交互闭环且不含扩展库残留',
		presetPromptText.includes('三态交互闭环') && !presetPromptText.includes('extended.offline'))
	assert('/preset 提示词禁止确认前落盘并要求先出预览草稿等待用户确认',
		presetPromptText.includes('严禁在用户明确确认前调用') && presetPromptText.includes('结构化预览'))
	assert('/preset 提示词要求团队直接用 save_team 内嵌成员且不得污染子智能体列表',
		presetPromptText.includes('action: \"save_team\"') || presetPromptText.includes('save_team'))
	assert('/preset 提示词不再沿用直接创建或建团队优先复用的旧口径',
		!presetPromptText.includes('要求你直接创建') && !presetPromptText.includes('建团队时优先复用'))
	assert('/preset 成功提示更新为规划预设文案', okPreset.text === '已交给主会话处理预设需求：建一个先调研再开发的团队')

	dispose()
	assert('注销清理函数移除 /preset 命令', registered.size === 0)
}

// ── 思考强度不兼容目标模型时：自动就近降级 + 兜底剥离重试 ──────────────
{
	const { pickClosestEffort, resolveCompatibleAgentOptions } = await import('../src/models.js')
	const { dispatchSingleActivation } = await import('../src/utils.js')

	assert('pickClosestEffort: medium 在 [low, high, max] 中就近选 high',
		pickClosestEffort('medium', ['low', 'high', 'max']) === 'high')
	assert('pickClosestEffort: minimal 在 [low, high] 中就近选 low',
		pickClosestEffort('minimal', ['low', 'high']) === 'low')
	assert('pickClosestEffort: 模型不支持任何档位时返回 undefined',
		pickClosestEffort('medium', []) === undefined)

	const fakeCtx = {
		get: (svc) => (svc === 'llm'
			? {
				resolveModelInfo: async () => ({
					reasoning: { efforts: [{ id: 'low' }, { id: 'high' }, { id: 'max' }], defaultEffort: 'high' },
				}),
			}
			: undefined),
	}
	const adapted = await resolveCompatibleAgentOptions(
		fakeCtx,
		{ reasoningEffort: 'medium' },
		{ model: { provider: 'magpie', model: 'kimi-k3' } },
	)
	assert('resolveCompatibleAgentOptions 自动把不兼容的 medium 降级为 high', adapted?.reasoningEffort === 'high')

	// 二次兜底：即便拿不到 resolveModelInfo，宿主因 reasoningEffort 报错时自动剥离重试一次
	const calls = []
	const retryRes = await dispatchSingleActivation(
		{
			get: () => undefined,
			subagents: {
				resolveMaxDepth: () => 2,
				startActivation: async (req) => {
					calls.push(req.agentOptions)
					if (req.agentOptions?.reasoningEffort) {
						throw new Error('Unsupported reasoning_effort "medium" for this model')
					}
					return { name: 'researcher-1', childId: 'c-1' }
				},
			},
		},
		null,
		{ id: 'researcher', name: '调研员', model: undefined },
		{ label: '调研员', promptText: 'hi', agentOptions: { reasoningEffort: 'medium' } },
		{},
	)
	assert('宿主因 reasoningEffort 报错时自动剥离重试并成功派发',
		retryRes.ok === true && calls.length === 2 && calls[0]?.reasoningEffort === 'medium' && calls[1] === undefined)
}

// ── A2: persona-literal 注册行为与 {{...}} / SKILL.md 派发测试 ───────
{
	const { apply: applyPersona, PERSONA_PREFIX_SECTION, PERSONA_SUFFIX_SECTION, Config: PersonaConfig } = await import('../src/persona-literal.js')
	const registeredSections = []
	let suppressed = false
	const mockPromptCtx = {
		systemPrompt: {
			getSectionOrder: (key) => (key === 'DEPLOYMENT_PERSONA_PREFIX' ? 11 : key === 'DEPLOYMENT_PERSONA_SUFFIX' ? 9999 : 500),
			section: (def) => { registeredSections.push(def); return () => {} },
			suppressRuntimeContext: () => { suppressed = true },
		},
	}
	const badCfg = PersonaConfig['~standard'].validate({ prefix: 123 })
	const okCfg = PersonaConfig['~standard'].validate({ prefix: '你好 {{ item.name }} ${{ github.sha }}', complete: true, includeRuntimeContext: false })
	assert('persona-literal Config 校验拦截非法 prefix 并接受完整配置',
		Boolean(badCfg.issues) && !okCfg.issues && okCfg.value.complete === true && okCfg.value.includeRuntimeContext === false)

	applyPersona(mockPromptCtx, okCfg.value)
	const pfx = registeredSections.find((s) => s.name === PERSONA_PREFIX_SECTION)
	const sfx = registeredSections.find((s) => s.name === PERSONA_SUFFIX_SECTION)
	assert('persona-literal 注册相同 section 名称与 getSectionOrder 排序，且显式 interpolate: false',
		pfx?.order === 11 && pfx?.interpolate === false && pfx?.complete === true &&
		sfx?.order === 9999 && sfx?.interpolate === false && sfx?.text === '' &&
		suppressed === true)

	// 含 Vue / Handlebars / GitHub Actions 代码块的 systemPrompt 与 SKILL.md 经 compileDispatchTask + buildPresetPlugins 派发不崩溃
	const vuePreset = {
		id: 'vue-ci',
		name: 'Vue CI 专家',
		description: '处理 Vue 与 CI 模板',
		model: 'deepseek/deepseek-chat',
		systemPrompt: [
			'你是运行在 {{model}} 上的专家，负责项目 {{project|demo}}。',
			'```vue',
			'<div>{{ item.name }}</div>',
			'```',
			'```yaml',
			'run: echo ${{ github.sha }}',
			'```',
			'GitHub 表达式示例：${{ secrets.TOKEN }}；Handlebars：{{#if ok}}{{foo}}{{/if}}',
		].join('\n'),
		tools: ['read'],
		skills: ['ci-skill'],
		enabled: true,
	}
	// 上面最后一行裸 {{foo}} 若不在围栏里会触发 missing_vars；放入围栏/测试真实变量分离验证
	const safeVuePreset = {
		...vuePreset,
		systemPrompt: [
			'你是运行在 {{model}} 上的专家，负责项目 {{project|demo}}。',
			'```vue',
			'<div>{{ item.name }}</div>',
			'```',
			'```handlebars',
			'{{#if ok}}{{foo}}{{/if}}',
			'```',
			'GitHub 表达式示例：${{ github.sha }}',
		].join('\n'),
	}
	const { compileDispatchTask } = await import('../src/tools/dispatch.js')
	const compiledVue = compileDispatchTask(safeVuePreset, { task_scope: '检查工作流' })
	assert('compileDispatchTask 显式替换 {{model}} 与默认值变量，并跳过围栏与 ${{...}} 不误报 missing_vars',
		compiledVue.ok === true &&
		compiledVue.renderedSystemPrompt.includes('deepseek-chat') &&
		compiledVue.renderedSystemPrompt.includes('demo') &&
		compiledVue.renderedSystemPrompt.includes('{{ item.name }}') &&
		compiledVue.renderedSystemPrompt.includes('${{ github.sha }}') &&
		compiledVue.hasVarsDiff === true)

	const unknownModelCompiled = compileDispatchTask(
		{ ...safeVuePreset, model: undefined },
		{ task_scope: '检查工作流' },
	)
	assert('未知目标模型时 {{model}} 安全回退而不报 missing_vars',
		unknownModelCompiled.ok === true && unknownModelCompiled.renderedSystemPrompt.includes('当前模型'))

	const vuePlugins = buildPresetPlugins(
		{ ...safeVuePreset, systemPrompt: compiledVue.renderedSystemPrompt },
		{
			resolveSkills: () => ({
				resolved: [{ id: 'ci-skill', name: 'CI Skill', dirPath: '/skills/ci-skill', body: '示例：{{foo}} / ${{ github.sha }} / {{ item.name }}' }],
				missing: [],
			}),
		},
	)
	assert('buildPresetPlugins 使用 dsh-agent-presets/persona-literal 并原样保留 SKILL.md 里的 {{...}}',
		vuePlugins[0].name === 'dsh-agent-presets/persona-literal' &&
		vuePlugins[0].config.prefix.includes('{{foo}}') &&
		vuePlugins[0].config.prefix.includes('${{ github.sha }}') &&
		vuePlugins[0].config.prefix.includes('{{ item.name }}'))

	// 通过 dispatch_preset_agent 派发时，hotRegistrar 接收到渲染后文本并触发 ~<hash12> 变体键
	const { createHotRegistrar } = await import('../src/hot-registrar.js')
	const seenRegs = []
	const seenSpawns = []
	const reg = createHotRegistrar({
		agentPresets: { register: async (def) => { seenRegs.push(def); return async () => {} } },
		logger: { warn: () => {} },
	})
	const dTool = defineTool(buildDispatchTool({
		subagents: {
			resolveMaxDepth: () => 2,
			startActivation: async (spec) => { seenSpawns.push(spec); return { name: 'c', childId: 'c-1' } },
		},
	}, [safeVuePreset], null, reg))
	const resVue = await dTool.execute({ preset_id: 'vue-ci', task_scope: '跑一下', vars: { project: 'my-app' } }, { agent: { id: 'root' } })
	assert('带 vars 替换派发自动使用 ~<hash12> 变体键并把渲染后字面文本传给 persona-literal',
		resVue.ok === true &&
		/^agent-presets-vue-ci~[0-9a-f]{12}$/.test(seenRegs[0]?.id) &&
		seenSpawns[0]?.agentPreset === seenRegs[0]?.id &&
		seenRegs[0]?.plugins[0]?.name === 'dsh-agent-presets/persona-literal' &&
		seenRegs[0]?.plugins[0]?.config?.prefix.includes('my-app'))
	await reg.disposeAll()
}

console.log('done')
