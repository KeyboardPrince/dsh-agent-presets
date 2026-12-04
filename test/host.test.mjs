/** Host 端回归测试：不启动 DSH，用内存服务复现真实调用路径。 */
import { apply, buildDispatchTool, buildSavePresetTool, listAvailableModels, presetListText } from '../index.js'
import { defineTool } from '../src/define-tool.js'
import { buildPresetPlugins } from '../src/tools-map.js'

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
}

function fakeAgent(id, origin) {
	const state = { count: 0 }
	const ctx = {
		tools: { register: () => { state.count++; return () => { state.count-- } } },
		effect: (fn) => fn(),
	}
	return { id, session: { header: origin ? { origin } : {} }, ctx, state }
}

function applyHarness({ presets = [], liveAgents = [], register, agentTeams, orchestration = false } = {}) {
	const cleanups = []
	const warnings = []
	const sections = []
	let created
	const ctx = {
		agentPresets: { register: register ?? (async () => async () => {}) },
		subagents: { resolveMaxDepth: () => 1, startActivation: async () => { throw new Error('unused') } },
		systemPrompt: { section: (spec) => { sections.push(spec); return () => {} } },
		agents: { list: () => liveAgents },
		logger: { warn: (message) => warnings.push(message) },
		effect: (fn) => { const dispose = fn(); cleanups.push(dispose); return dispose },
		inject: () => {},
		on: (_event, listener) => { created = listener; return () => {} },
		get: (name) => (name === 'agentTeams' ? agentTeams : undefined),
	}
	apply(ctx, { presets, orchestration })
	return { cleanups, warnings, sections, created: (agent) => created({ agent }) }
}

// 重启后先补挂现有根 Agent；子 Agent 永远不因镜像突破自己的工具白名单。
{
	const root = fakeAgent('root')
	const child = fakeAgent('child', 'subagent')
	const harness = applyHarness({ liveAgents: [root, child] })
	assert('apply 立即补挂现有根 Agent', root.state.count === 2)
	assert('现有子 Agent 不挂派发与创建工具', child.state.count === 0)
	harness.created(root)
	harness.created(child)
	assert('重复 created 不重复注册', root.state.count === 2 && child.state.count === 0)
	const newRoot = fakeAgent('new-root')
	harness.created(newRoot)
	assert('未来根 Agent 正常注册', newRoot.state.count === 2)
}

// 模拟官方注册表：先占 ID，activation 完成后再给 disposer。
// 旧清理必须可等待，否则同 ID reload 会 Duplicate，随后旧 disposer 又把记录删掉。
{
	const definitions = new Set()
	let release
	const gate = new Promise((resolve) => { release = resolve })
	let first = true
	const register = (definition) => {
		if (definitions.has(definition.id)) return Promise.reject(new Error('Duplicate agent preset: ' + definition.id))
		definitions.add(definition.id)
		const ready = first ? gate : Promise.resolve()
		first = false
		return ready.then(() => async () => { definitions.delete(definition.id) })
	}
	const old = applyHarness({ presets: [preset], register })
	const unloading = old.cleanups[0]()
	release()
	await unloading
	const current = applyHarness({ presets: [preset], register })
	await flush()
	assert('慢注册后同 ID 重载不 Duplicate', !current.warnings.some((line) => line.includes('Duplicate')))
	assert('慢注册重载后预设仍存在', definitions.has('agent-foundry-p'))
}

const orchestratedPrompt = presetListText([preset], true)
assert('编排提示词要求并行派发与验收', orchestratedPrompt.includes('编排模式（已启用）') && orchestratedPrompt.includes('并行调用') && orchestratedPrompt.includes('验收'))
assert('关闭编排时不注入编排约束', !presetListText([preset], false).includes('编排模式（已启用）'))
assert('点名预设时要求直接派发', presetListText([preset], false).includes('点名') && presetListText([preset], false).includes('不要自己代劳'))
assert('主会话清单不含完整执行提示词', !orchestratedPrompt.includes('你是测试员'))

const teamPrompt = presetListText([preset], true, { teamMode: true })
assert('协同团队编排提示词包含协同标题与任务板/续派指引',
	teamPrompt.includes('编排模式（已启用｜协同智能体团队）') &&
	teamPrompt.includes('team_task_*') &&
	teamPrompt.includes('send_message') &&
	!teamPrompt.includes('你是测试员'))
assert('普通编排提示词不含团队任务板且包含续派指引',
	!orchestratedPrompt.includes('team_task_*') &&
	orchestratedPrompt.includes('send_message'))

const toolsListPrompt = presetListText([
	{ ...preset, id: 'p-tools', tools: ['read', 'web_search'] },
	{ ...preset, id: 'p-none', tools: [] },
], false)
assert('主会话清单正确展示预设工具权限',
	toolsListPrompt.includes('（工具：read, web_search）') &&
	toolsListPrompt.includes('（工具：无（纯推理））'))

// apply() 通过可选 agentTeams 服务动态切换协同提示词，且异常时安全降级；子智能体不注入清单和编排文案。
{
	const root = fakeAgent('root')
	const child = fakeAgent('child', 'subagent')
	const onHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: (agent) => agent?.id === 'root' || agent?.id === 'child' },
	})
	const onText = onHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 开启时注入协同智能体团队编排文案', onText.includes('编排模式（已启用｜协同智能体团队）'))
	const childText = onHarness.sections[0]?.text({ agent: child }) ?? ''
	assert('子智能体不注入预设清单与编排提示词', childText === '')

	const offHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: () => false },
	})
	const offText = offHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 关闭时注入普通编排文案', offText.includes('## 编排模式（已启用）') && !offText.includes('协同智能体团队'))

	const errHarness = applyHarness({
		presets: [preset],
		orchestration: true,
		agentTeams: { isEnabled: () => { throw new Error('UNAUTHORIZED') } },
	})
	const errText = errHarness.sections[0]?.text({ agent: root }) ?? ''
	assert('agentTeams 抛错时安全降级为普通编排文案', errText.includes('## 编排模式（已启用）') && !errText.includes('协同智能体团队'))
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
}

const emptyPrompt = presetListText([], false)
assert('无启用预设时仍提示可用 save_preset_agent 创建预设', emptyPrompt.includes('save_preset_agent') && !emptyPrompt.includes('可用预设'))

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

console.log('done')
