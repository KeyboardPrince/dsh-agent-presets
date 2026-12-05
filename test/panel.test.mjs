/**
 * 面板路由 + 配置校验的离线单元测试（不依赖 DSH 运行时）。
 * 用法：node test/panel.test.mjs
 */
import { registerPanel } from '../src/panel.js'
import { validateConfig, DEFAULT_PRESETS } from '../src/config.js'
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
registerPanel(
	{ connection: { fetch: { register: (r) => { modelHandler = r.fetch; return () => {} } } } },
	{
		getPresets: () => presets,
		getOrchestration: () => false,
		getAvailableModels: async () => [{ value: 'magpie/auto/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', providerId: 'magpie', providerName: 'Magpie' }],
		writePresets: async () => {},
		writeOrchestration: async () => {},
	},
)
const mg = await (await modelHandler(new Request(url))).json()
assert('GET 透传可用模型列表', Array.isArray(mg.availableModels) && mg.availableModels.length === 1 && mg.availableModels[0].value === 'magpie/auto/deepseek-v4.1-flash')
console.log('done')
