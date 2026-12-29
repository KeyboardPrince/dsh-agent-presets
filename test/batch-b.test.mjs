/**
 * 批次 B（B1 + B4 + B5）综合回归与单元测试：
 * - B1：DSH 0.4.0 宿主判定、分层默认挂载矩阵、compaction 阈值与整组卸载、时间感知解耦、全局设置校验与签名演化、字段 roundtrip
 * - B4：session-bindings 原子落盘/双控 LRU/不可变快照、冷恢复去重挂根 ctx.effect、keepPresetsRegisteredOnStartup、mcpMode 最小权限
 * - B5：真实终态遥测（completionRate/launchSuccessRate/stopReasons/effortDowngraded/reworkTurns）、reject 安全处理、timeoutMs 同步 interrupt 回退
 *
 * 用法：node test/batch-b.test.mjs
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { validateCompactionThresholdRatio, validatePreset } from '../src/config.js'
import { createHotRegistrar } from '../src/hot-registrar.js'
import { parseMarkdownPreset, serializeMarkdownPreset } from '../src/markdown-codec.js'
import { buildPresetMcpSpec, lookupMcpSpec } from '../src/mcp-guard.js'
import { registerPanel } from '../src/panel.js'
import { createSessionBindings } from '../src/session-bindings.js'
import { createPresetStore } from '../src/store.js'
import { compileTeamDispatchPlan } from '../src/teams.js'
import { createTelemetry } from '../src/telemetry.js'
import { buildPresetPlugins, isDsh04Host } from '../src/tools-map.js'
import { buildDispatchTool } from '../src/tools/dispatch.js'
import { defineTool } from '../src/define-tool.js'
import { dispatchSingleActivation } from '../src/utils.js'

const assert = (name, cond, detail) => {
	if (!cond) { console.error('FAIL', name, detail ? '— ' + detail : ''); process.exitCode = 1 }
	else console.log('PASS', name)
}

const flush = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-batch-b-'))

try {
	// ── B1.1 宿主版本纯探测 isDsh04Host ─────────────────────────────────────
	assert('isDsh04Host 识别 0.4.0-rc.1 / 0.4.0 / 0.5.0 为 true',
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.4.0-rc.1' } : undefined) }) === true &&
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.4.0' } : undefined) }) === true &&
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.5.0-alpha.1' } : undefined) }) === true)
	assert('isDsh04Host 拒绝 0.2.2-rc.5 / 0.3.9 / 0.4.0-alpha.1',
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.2.2-rc.5' } : undefined) }) === false &&
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.3.9' } : undefined) }) === false &&
		isDsh04Host({ get: (k) => (k === 'profileContext' ? { runtimeVersion: '0.4.0-alpha.1' } : undefined) }) === false)
	assert('isDsh04Host 无 runtimeVersion 时支持 actionCards / tools.registrations.getAll 探测',
		isDsh04Host({ get: (k) => (k === 'actionCards' ? {} : undefined) }) === true &&
		isDsh04Host({ get: () => undefined, tools: { registrations: { getAll: () => [] } } }) === true &&
		isDsh04Host({ get: () => undefined }) === false)

	// ── B1.2 validateCompactionThresholdRatio & 字段往返 ────────────────────
	assert('validateCompactionThresholdRatio 严格限制 0.50～0.90',
		validateCompactionThresholdRatio(0.5).ok === true &&
		validateCompactionThresholdRatio(0.9).ok === true &&
		validateCompactionThresholdRatio(0.75).value === 0.75 &&
		validateCompactionThresholdRatio(0.49).ok === false &&
		validateCompactionThresholdRatio(0.95).ok === false &&
		validateCompactionThresholdRatio(NaN).ok === false &&
		validateCompactionThresholdRatio('0.8').ok === false)

	{
		const rich = {
			id: 'rt-agent',
			name: '运行策略测试',
			description: '验证全部新增字段',
			systemPrompt: '你是测试员。',
			tools: ['read', 'edit'],
			mcpMode: 'allowlist',
			mcp: ['github'],
			compaction: 'off',
			timeContext: true,
			subagentControl: true,
			loadProjectInstructions: false,
			timeoutMs: 120000,
			enabled: true,
		}
		const checked = validatePreset(rich, new Set())
		assert('validatePreset 接受全部 B1/B4/B5 新增可选字段', !checked.issues &&
			checked.value.mcpMode === 'allowlist' &&
			checked.value.compaction === 'off' &&
			checked.value.timeContext === true &&
			checked.value.subagentControl === true &&
			checked.value.loadProjectInstructions === false &&
			checked.value.timeoutMs === 120000)

		const parsed = parseMarkdownPreset(serializeMarkdownPreset(checked.value))
		const roundtrip = validatePreset(parsed, new Set())
		assert('Markdown Frontmatter 无损往返全部 B1/B4/B5 字段', !roundtrip.issues &&
			roundtrip.value.mcpMode === 'allowlist' &&
			roundtrip.value.compaction === 'off' &&
			roundtrip.value.timeContext === true &&
			roundtrip.value.subagentControl === true &&
			roundtrip.value.loadProjectInstructions === false &&
			roundtrip.value.timeoutMs === 120000)

		const badTimeout = validatePreset({ ...rich, timeoutMs: 3600001 }, new Set())
		assert('validatePreset 拒绝超过 3600000 的 timeoutMs', Boolean(badTimeout.issues))
	}

	// ── B1.3 tools-map.js 分层默认挂载矩阵 ──────────────────────────────────
	{
		const coderPreset = { id: 'coder', name: 'Coder', description: 'd', systemPrompt: 's', tools: ['read', 'edit', 'pwsh'], enabled: true }
		const legacyRows = buildPresetPlugins(coderPreset, { dsh04: false })
		const legacyFs = legacyRows.find((r) => r.id === 'tool-fs')
		assert('dsh04=false 时不挂 0.4.0 新行，但显式传递 applyPatch: has("edit")',
			legacyFs?.config?.applyPatch === true &&
			!legacyRows.some((r) => r.id === 'compaction' || r.id === 'tool-jobs' || r.id === 'tool-subagent-control' || r.id === 'agent-instructions' || r.id === 'time-context'))

		const dsh04Rows = buildPresetPlugins(coderPreset, {
			dsh04: true,
			runtimeSettings: { compactionEnabled: true, compactionThresholdRatio: 0.75, timeContextEnabled: false },
		})
		const compGroup = dsh04Rows.find((r) => r.id === 'compaction')
		const compBasic = compGroup?.config?.find((r) => r.id === 'compaction-basic')
		const pruner = compGroup?.config?.find((r) => r.id === 'tool-result-pruner')
		assert('dsh04=true 正确挂载 compaction 隔离组且不含 headroomTokens',
			compGroup?.name === 'cordis:group' &&
			compGroup?.group === true &&
			compGroup?.isolate?.compaction === true &&
			compGroup?.isolate?.toolResultPruner === true &&
			compBasic?.config?.auto === true &&
			compBasic?.config?.thresholdRatio === 0.75 &&
			!Object.hasOwn(compBasic?.config || {}, 'headroomTokens') &&
			Object.keys(compBasic?.config || {}).length === 2 &&
			pruner?.config?.thresholdChars === 8192 &&
			pruner?.config?.headChars === 4096 &&
			pruner?.config?.tailChars === 1024)
		assert('dsh04=true 正确挂载 tool-jobs 与 agent-instructions，solo 默认不挂 tool-subagent-control / time-context，且严禁挂 tool-agent-team',
			dsh04Rows.find((r) => r.id === 'tool-jobs')?.config?.maxConsecutiveWakes === 6 &&
			dsh04Rows.find((r) => r.id === 'agent-instructions')?.config?.maxBytes === 32768 &&
			!dsh04Rows.some((r) => r.id === 'tool-subagent-control') &&
			!dsh04Rows.some((r) => r.id === 'time-context') &&
			!dsh04Rows.some((r) => r.name === '@deepseek-ai/dsh-tool-agent-team'))

		const offRows = buildPresetPlugins(coderPreset, {
			dsh04: true,
			runtimeSettings: { compactionEnabled: false, compactionThresholdRatio: 0.75, timeContextEnabled: true },
		})
		assert('全局关闭压缩时整组不挂载 compaction（含 pruner）；开启时间感知时挂 dsh-time-context 传 {}',
			!offRows.some((r) => r.id === 'compaction') &&
			JSON.stringify(offRows.find((r) => r.id === 'time-context')?.config) === '{}')

		const teamRows = buildPresetPlugins({ id: '__team__sq__m1', name: 'M', description: 'd', systemPrompt: 's', tools: [] }, { dsh04: true })
		assert('团队派发默认挂 tool-subagent-control（interrupt: false）且纯推理 auto 不挂 agent-instructions',
			teamRows.find((r) => r.id === 'tool-subagent-control')?.config?.interrupt === false &&
			!teamRows.some((r) => r.id === 'agent-instructions') &&
			!teamRows.some((r) => r.id === 'tool-jobs'))

		const overrideRows = buildPresetPlugins({
			id: '__team__sq__m2', name: 'M2', description: 'd', systemPrompt: 's', tools: [],
			subagentControl: false, loadProjectInstructions: true, compaction: 'off', timeContext: true,
		}, {
			dsh04: true,
			runtimeSettings: { compactionEnabled: true, compactionThresholdRatio: 0.9, timeContextEnabled: false },
		})
		assert('预设/成员级覆盖字段精准覆盖全局与团队默认策略',
			!overrideRows.some((r) => r.id === 'tool-subagent-control') &&
			!overrideRows.some((r) => r.id === 'compaction') &&
			overrideRows.some((r) => r.id === 'agent-instructions') &&
			overrideRows.some((r) => r.id === 'time-context'))

		const plan = compileTeamDispatchPlan({
			id: 'hint-team', name: 'Hint', description: 'd', mode: 'parallel',
			members: [{ memberId: 'm1', name: 'A', systemPrompt: 'a', stage: 1 }],
		}, { goal: 'test' })
		assert('团队派发提示词含勿重复 send_message 与 team_task_* 提示',
			plan.ok && plan.targetDispatches[0].context.includes('勿重复用 send_message') && plan.targetDispatches[0].context.includes('team_task_*'))
	}

	// ── B1.4 store.js / panel.js 新全局设置同步与校验 + M9 签名自然演化 ─────
	{
		const sDir = join(rootTmp, 'b1-settings')
		const st = createPresetStore({ userDir: sDir })
		let badRatioThrown = false
		try { await st.writeSettings({ compactionThresholdRatio: 0.95 }) } catch { badRatioThrown = true }
		assert('store.writeSettings 拒绝超出 [0.50, 0.90] 的阈值 0.95', badRatioThrown)
		const saved = await st.writeSettings({
			compactionEnabled: false,
			compactionThresholdRatio: 0.7,
			timeContextEnabled: true,
			keepPresetsRegisteredOnStartup: true,
		})
		assert('store.writeSettings 持久化全部 4 项新设置',
			saved.compactionEnabled === false &&
			saved.compactionThresholdRatio === 0.7 &&
			saved.timeContextEnabled === true &&
			saved.keepPresetsRegisteredOnStartup === true)

		let h
		registerPanel(
			{ connection: { fetch: { register: (r) => { h = r.fetch; return () => {} } } } },
			{
				getPresets: () => [],
				getOrchestration: () => false,
				getSettings: () => st.getSettings(),
				writeSettings: (p) => st.writeSettings(p),
				writePresets: async () => {},
			},
		)
		const badPanelRes = await h(new Request('http://local/api/agent-presets/presets', {
			method: 'POST', body: JSON.stringify({ action: 'updateSettings', settings: { compactionThresholdRatio: 0.3 } }),
		}))
		assert('panel updateSettings 拒绝超出范围的 compactionThresholdRatio', badPanelRes.status === 400)
		const okPanelRes = await (await h(new Request('http://local/api/agent-presets/presets', {
			method: 'POST', body: JSON.stringify({ action: 'updateSettings', settings: { compactionThresholdRatio: 0.85, compactionEnabled: true } }),
		}))).json()
		assert('panel updateSettings 校验并更新新全局设置',
			okPanelRes.ok === true && okPanelRes.settings.compactionThresholdRatio === 0.85 && okPanelRes.settings.compactionEnabled === true)

		// M9：修改全局压缩阈值后 signature 自然演化并派生 ~<hash12> 新键，旧租约不销毁
		let runtimeSettings = { compactionEnabled: true, compactionThresholdRatio: 0.9, timeContextEnabled: false }
		const activeDefs = new Map()
		const reg = createHotRegistrar({
			agentPresets: {
				register: async (def) => {
					activeDefs.set(def.id, def)
					return async () => { activeDefs.delete(def.id) }
				},
			},
		}, { dsh04: true, getRuntimeSettings: () => runtimeSettings })
		let ownerCleanup = null
		const owner = { id: 'root-m9', ctx: { effect: (fn) => { ownerCleanup = fn(); return ownerCleanup } } }
		const p = { id: 'm9-p', name: 'M9', description: 'd', systemPrompt: 's', tools: ['read'] }
		const key1 = await reg.withRegistered(p, async (k) => k, owner)
		runtimeSettings = { compactionEnabled: true, compactionThresholdRatio: 0.65, timeContextEnabled: true }
		const key2 = await reg.withRegistered(p, async (k) => k, owner)
		assert('M9：全局压缩/时间设置改变自然派生新 ~<hash12> 键且旧租约仍在线',
			key1 === 'agent-presets-m9-p' &&
			/^agent-presets-m9-p~[0-9a-f]{12}$/.test(key2) &&
			activeDefs.has(key1) && activeDefs.has(key2) &&
			activeDefs.get(key2).plugins.some((r) => r.id === 'time-context'))
		await ownerCleanup?.()
		await reg.disposeAll()
	}

	// ── B4.1 session-bindings 原子落盘、双控 LRU 与不可变快照 ───────────────
	{
		const bDir = join(rootTmp, 'bindings-lru')
		const bindings = createSessionBindings({ dir: bDir, maxRoots: 2, maxChildrenPerRoot: 2, maxBytes: 4096 })
		const srcPlugins = [{ id: 'persona', name: 'dsh-agent-presets/persona-literal', config: { prefix: 'v1' } }]
		await bindings.record({
			rootSessionId: 'r1', childSessionId: 'c1', definitionId: 'agent-presets-p~111111111111',
			presetId: 'p', label: 'P1', plugins: srcPlugins, mcpSpec: { denyAll: true }, updatedAt: 1,
		})
		srcPlugins[0].config.prefix = 'MUTATED'
		await bindings.record({
			rootSessionId: 'r1', childSessionId: 'c2', definitionId: 'agent-presets-__team__t__m1',
			presetId: '__team__t__m1', label: 'TM1', plugins: [{ id: 'persona', config: { prefix: 'tm1' } }], mcpSpec: { whitelist: ['gh'] }, updatedAt: 2,
		})
		await bindings.record({
			rootSessionId: 'r1', childSessionId: 'c3', definitionId: 'agent-presets-p~333333333333',
			presetId: 'p', label: 'P3', plugins: [{ id: 'persona', config: { prefix: 'v3' } }], mcpSpec: { unrestricted: true }, updatedAt: 3,
		})
		await bindings.record({ rootSessionId: 'r2', childSessionId: 'c4', definitionId: 'agent-presets-a', presetId: 'a', label: 'A', plugins: [], mcpSpec: { denyAll: true }, updatedAt: 4 })
		await bindings.record({ rootSessionId: 'r3', childSessionId: 'c5', definitionId: 'agent-presets-b', presetId: 'b', label: 'B', plugins: [], mcpSpec: { denyAll: true }, updatedAt: 5 })

		assert('session-bindings 原子落盘并执行 maxRoots=2 与 maxChildrenPerRoot=2 双控 LRU',
			existsSync(join(bDir, '.session-bindings.json')) &&
			bindings.size().roots === 2 &&
			bindings.getByChild('c1') === null &&
			bindings.getByChild('c4') !== null &&
			bindings.getByChild('c5') !== null)

		const bReload = createSessionBindings({ dir: bDir })
		assert('session-bindings 重载后数据一致且快照不可变',
			bReload.listAll().length === 2 && bReload.getByChild('c4')?.mcpSpec?.denyAll === true)

		const bImm = createSessionBindings({ dir: join(rootTmp, 'bindings-imm') })
		const orig = [{ id: 'p', config: { text: 'frozen' } }]
		await bImm.record({ rootSessionId: 'rx', childSessionId: 'cx', definitionId: 'agent-presets-px', presetId: 'px', label: 'PX', plugins: orig, mcpSpec: { denyAll: true }, updatedAt: 10 })
		orig[0].config.text = 'changed'
		assert('session-bindings 快照固化不受原对象外部修改影响', bImm.getByChild('cx')?.plugins?.[0]?.config?.text === 'frozen')
	}

	// ── B4.2 mcpMode 策略 ───────────────────────────────────────────────────
	assert('buildPresetMcpSpec 严格落实 none / allowlist(fail-closed) / unrestricted / 兼容默认',
		buildPresetMcpSpec({ mcpMode: 'none', mcp: ['github'] }).denyAll === true &&
		buildPresetMcpSpec({ mcpMode: 'allowlist', mcp: [] }).denyAll === true &&
		buildPresetMcpSpec({ mcpMode: 'allowlist', mcp: ['github'] }).whitelist?.[0] === 'github' &&
		buildPresetMcpSpec({ mcpMode: 'unrestricted', mcp: ['github'] }).unrestricted === true &&
		buildPresetMcpSpec({}).unrestricted === true &&
		buildPresetMcpSpec({ mcp: ['ctx7'] }).whitelist?.[0] === 'ctx7')

	// ── B4.3 冷恢复 + keepPresetsRegisteredOnStartup (M4/M5) ─────────────────
	{
		const dir = join(rootTmp, 'cold-recovery')
		const st = createPresetStore({ userDir: dir })
		await st.mutatePresets(() => [{ id: 'solo', name: 'Solo', description: 'd', systemPrompt: 'solo', mcpMode: 'none', enabled: true }])
		await st.writeSettings({ keepPresetsRegisteredOnStartup: true })
		const preBindings = createSessionBindings({ dir })
		await preBindings.record({
			rootSessionId: 'root-recover',
			childSessionId: 'child-var',
			definitionId: 'agent-presets-solo~abcdef123456',
			presetId: 'solo',
			label: 'Solo Var',
			plugins: [{ id: 'persona', name: 'dsh-agent-presets/persona-literal', config: { prefix: 'frozen var' } }],
			mcpSpec: { denyAll: true },
			updatedAt: Date.now(),
		})
		await preBindings.record({
			rootSessionId: 'root-recover',
			childSessionId: 'child-tm',
			definitionId: 'agent-presets-__team__sq__m1',
			presetId: '__team__sq__m1',
			label: 'Team Member',
			plugins: [{ id: 'persona', name: 'dsh-agent-presets/persona-literal', config: { prefix: 'frozen team' } }],
			mcpSpec: { whitelist: ['github'] },
			updatedAt: Date.now(),
		})

		const regs = new Map()
		const cleanups = []
		const createdListeners = []
		apply({
			baseDir: dir,
			agentPresets: { register: async (def) => { regs.set(def.id, def); return async () => { regs.delete(def.id) } } },
			subagents: { resolveMaxDepth: () => 2, startActivation: async () => ({ name: 'c', childId: 'c1' }) },
			systemPrompt: { section: () => () => {} },
			agents: { list: () => [] },
			logger: { warn: () => {} },
			effect: (fn) => { const d = fn(); cleanups.push(d); return d },
			inject: () => {},
			on: (ev, fn) => { if (ev === 'agent/created') createdListeners.push(fn); return () => {} },
			get: () => undefined,
		}, { storageMode: 'files', storageDir: dir })
		await flush(60)
		assert('M4：keepPresetsRegisteredOnStartup=true 启动同步复苏启用预设、变体与 __team__ 快照及 MCP 锁',
			regs.has('agent-presets-solo') &&
			regs.has('agent-presets-solo~abcdef123456') &&
			regs.has('agent-presets-__team__sq__m1') &&
			lookupMcpSpec('agent-presets-solo~abcdef123456').spec?.denyAll === true &&
			lookupMcpSpec('agent-presets-__team__sq__m1').spec?.whitelist?.[0] === 'github')
		for (const d of cleanups) await d?.()
	}

	{
		// 默认关闭 keepPresetsRegisteredOnStartup 时，启动 0 注册，仅在根会话 agent/created 按需复苏绑定快照
		const dir = join(rootTmp, 'lazy-recovery')
		const st = createPresetStore({ userDir: dir })
		await st.mutatePresets(() => [{ id: 'p-lazy', name: 'Lazy', description: 'd', systemPrompt: 's', enabled: true }])
		const preBindings = createSessionBindings({ dir })
		await preBindings.record({
			rootSessionId: 'root-lazy',
			childSessionId: 'child-lazy',
			definitionId: 'agent-presets-p-lazy~123456abcdef',
			presetId: 'p-lazy',
			label: 'Lazy Var',
			plugins: [{ id: 'persona', name: 'dsh-agent-presets/persona-literal', config: { prefix: 'lazy snap' } }],
			mcpSpec: { denyAll: true },
			updatedAt: Date.now(),
		})
		const regs = new Map()
		const cleanups = []
		const createdListeners = []
		const endListeners = []
		const rootAgent = {
			id: 'root-lazy',
			session: { header: {} },
			ctx: {
				tools: { register: () => () => {} },
				on: (ev, fn) => { if (ev === 'subagent/end') endListeners.push(fn); return () => {} },
				effect: (fn) => { const d = fn(); cleanups.push(d); return d },
			},
		}
		apply({
			baseDir: dir,
			agentPresets: { register: async (def) => { regs.set(def.id, def); return async () => { regs.delete(def.id) } } },
			subagents: { resolveMaxDepth: () => 2, startActivation: async () => ({ name: 'c', childId: 'c1' }) },
			systemPrompt: { section: () => () => {} },
			agents: { list: () => [] },
			logger: { warn: () => {} },
			effect: (fn) => { const d = fn(); cleanups.push(d); return d },
			inject: () => {},
			on: (ev, fn) => { if (ev === 'agent/created') createdListeners.push(fn); return () => {} },
			get: () => undefined,
		}, { storageMode: 'files', storageDir: dir })
		await flush(30)
		assert('默认 keepPresetsRegisteredOnStartup=false 启动期 0 注册', regs.size === 0)
		for (const fn of createdListeners) fn({ agent: rootAgent })
		await flush(60)
		assert('根会话 agent/created 按需复苏持久化变体快照且挂根 ctx.effect',
			regs.has('agent-presets-p-lazy~123456abcdef') && lookupMcpSpec('agent-presets-p-lazy~123456abcdef').spec?.denyAll === true)
		// B5: subagent/end 读 info.id（不读 childId），二次触发累计 reworkTurns
		for (const fn of endListeners) fn({ id: 'child-lazy' })
		for (const fn of endListeners) fn({ id: 'child-lazy' })
		await flush(30)
		const telReloaded = createTelemetry({ dir })
		assert('subagent/end 读 info.id 并在二次触发时累计 reworkTurns',
			telReloaded.getStatsMap(['p-lazy'])['p-lazy'].reworkTurns === 1)
		for (const d of cleanups) await d?.()
	}

	// ── B5：真实终态遥测、reject 无 unhandledRejection、timeoutMs 同步 interrupt 回退 ──
	{
		const telDir = join(rootTmp, 'b5-telemetry')
		const tel = createTelemetry({ dir: telDir })
		const rejections = []
		const onRej = (e) => rejections.push(e)
		process.on('unhandledRejection', onRej)

		// 1. completed 与 max-tokens 分开计真实完成率（区别于启动率 launchSuccessRate）
		let resolve1; let reject2; let resolve3; let resolve4
		const calls = []
		const interruptCalls = []
		const ctx = {
			subagents: {
				resolveMaxDepth: () => 2,
				startActivation: async () => {
					calls.push(calls.length + 1)
					if (calls.length === 1) return { name: 'c1', childId: 'cid-1', result: new Promise((res) => { resolve1 = res }) }
					if (calls.length === 2) return { name: 'c2', childId: 'cid-2', result: new Promise((_, rej) => { reject2 = rej }) }
					if (calls.length === 3) return { name: 'c3', childId: 'cid-3', result: new Promise((res) => { resolve3 = res }) }
					return { name: 'c4', childId: 'cid-4', result: new Promise((res) => { resolve4 = res }) }
				},
				interrupt: (childId, auth) => {
					interruptCalls.push({ childId, auth })
					if (auth.kind === 'ancestor') throw Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' })
					if (childId === 'cid-3' && resolve3) resolve3({ stopReason: 'aborted' })
				},
			},
			get: () => undefined,
		}
		const bindings = createSessionBindings({ dir: telDir })
		const reg = createHotRegistrar({ agentPresets: { register: async () => async () => {} } })
		const p = { id: 'tel-p', name: 'Tel', description: 'd', systemPrompt: 's', enabled: true }
		const compiled = { label: 'Tel', promptText: 'go', agentOptions: { reasoningEffort: 'high' }, renderedSystemPrompt: 's', hasVarsDiff: false }

		await dispatchSingleActivation(ctx, tel, p, compiled, { exec: { agent: { id: 'root-t' } }, registrar: reg, sessionBindings: bindings })
		await dispatchSingleActivation(ctx, tel, p, compiled, { exec: { agent: { id: 'root-t' } }, registrar: reg, sessionBindings: bindings })
		assert('dispatchSingleActivation 在返回成功前已原子写入 session-bindings',
			bindings.getByChild('cid-1')?.presetId === 'tel-p' && bindings.getByChild('cid-2')?.presetId === 'tel-p')

		resolve1({ stopReason: 'completed' })
		reject2(new Error('child crashed'))
		await flush(40)

		// 3. timeoutMs 触发同步 interrupt({kind:'ancestor'}) 抛 UNAUTHORIZED 后回退 {kind:'user'}
		await dispatchSingleActivation(ctx, tel, p, compiled, {
			exec: { agent: { id: 'root-t' } }, registrar: reg, timeoutMs: 30,
		})
		await flush(80)

		// 4. 提前 settle 必须 clearTimeout，不触发 interrupt
		await dispatchSingleActivation(ctx, tel, p, compiled, {
			exec: { agent: { id: 'root-t' } }, registrar: reg, timeoutMs: 60,
		})
		resolve4({ stopReason: 'max-tokens' })
		await flush(100)
		process.off('unhandledRejection', onRej)

		const stats = tel.getStatsMap(['tel-p'])['tel-p']
		assert('B5：activation.result reject 不产生 unhandledRejection', rejections.length === 0)
		assert('B5：区分 launchSuccessRate 与基于 completed 的 completionRate',
			stats.dispatches === 4 &&
			stats.launchSuccessRate === 100 &&
			stats.settled === 4 &&
			stats.completed === 1 &&
			stats.completionRate === 25 &&
			stats.stopReasons.completed === 1 &&
			stats.stopReasons.error === 1 &&
			stats.stopReasons.timeout === 1 &&
			stats.stopReasons['max-tokens'] === 1)
		assert('B5：timeoutMs 到点同步捕获 UNAUTHORIZED 并回退 { kind: "user" }，提前 settle 清除定时器不中断',
			interruptCalls.length === 2 &&
			interruptCalls[0].childId === 'cid-3' &&
			interruptCalls[0].auth.kind === 'ancestor' &&
			interruptCalls[1].childId === 'cid-3' &&
			interruptCalls[1].auth.kind === 'user')

		// 重载 _telemetry.jsonl 后新字段完全恢复
		const telReload = createTelemetry({ dir: telDir })
		const statsReload = telReload.getStatsMap(['tel-p'])['tel-p']
		assert('B5：settlement 记录持久化并在重启重载后一致恢复',
			statsReload.settled === 4 && statsReload.completed === 1 && statsReload.completionRate === 25 && statsReload.stopReasons['max-tokens'] === 1)

		// dispatch_preset_agent 校验非法 timeout_ms
		const dTool = defineTool(buildDispatchTool(ctx, [p], tel, reg))
		const badT = await dTool.execute({ preset_id: 'tel-p', task_scope: 'hi', timeout_ms: 0 }, { agent: { id: 'root-t' } })
		assert('dispatch_preset_agent 拒绝非法 timeout_ms', badT.ok === false && badT.code === 'invalid_timeout')
		await reg.disposeAll()
	}
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}
console.log('done')
