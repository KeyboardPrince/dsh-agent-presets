/**
 * Phase 3 编排剧本（Workflow DAG）、本地遥测、50+ 渐进式发现、编排策略与 Preset Pack 导入导出回归测试。
 * 用法：node test/phase3.test.mjs
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildDispatchTool, buildWorkflowTool, presetListText } from '../index.js'
import { defineTool } from '../src/define-tool.js'
import { applyImportPayload, auditPresetSecurity, exportPresetPack, inspectImportPayload, PACK_SCHEMA } from '../src/pack.js'
import { registerPanel } from '../src/panel.js'
import { discoverCapabilities, invalidateCapabilitiesCache } from '../src/capabilities.js'
import { createTelemetry } from '../src/telemetry.js'
import { buildWorkflowExecutionPlan, createWorkflowStore, validateWorkflow } from '../src/workflows.js'

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-presets-p3-'))
try {
	// ── 1. 本地 JSONL 遥测统计与 30 天僵尸识别 ──────────────────────────
	{
		let clock = Date.UTC(2026, 0, 1)
		const tDir = join(rootTmp, 'telemetry')
		const tel = createTelemetry({ dir: tDir, maxRecords: 5, now: () => clock })
		tel.record({ presetId: 'coder', status: 'ok', durationMs: 100, label: 'c1', taskPreview: '写功能' })
		tel.record({ presetId: 'coder', status: 'failed', durationMs: 200, errorCode: 'dispatch_failed' })
		tel.record({ presetId: 'old-agent', status: 'ok', durationMs: 50 })

		// 前进 35 天并给 coder 再记一条，old-agent 变成 30 天未使用僵尸
		clock += 35 * 24 * 60 * 60 * 1000
		tel.record({ presetId: 'coder', status: 'ok', durationMs: 300 })

		// 重新加载验证 JSONL 持久化
		const telReloaded = createTelemetry({ dir: tDir, maxRecords: 5, now: () => clock })
		const stats = telReloaded.getStatsMap(['coder', 'old-agent', 'never'])
		assert('遥测跨实例持久化并准确聚合调用次数、成功率、均耗与僵尸状态',
			stats.coder.dispatches === 3 &&
			stats.coder.successRate === 67 &&
			stats.coder.avgDurationMs === 200 &&
			stats.coder.stale === false &&
			stats['old-agent'].stale === true &&
			stats.never.dispatches === 0)

		// 环形上限截断
		for (let i = 0; i < 6; i++) telReloaded.record({ presetId: 'cap', status: 'ok', durationMs: 10 })
		assert('遥测超出 maxRecords 自动截断不无限膨胀', telReloaded.count() === 5)
	}

	// ── 1b. 遥测脏时间戳容错与滞回压缩 ────────────────────────────────
	{
		const dirtyDir = join(rootTmp, 'telemetry-dirty')
		mkdirSync(dirtyDir, { recursive: true })
		const goodTs = Date.UTC(2026, 0, 2)
		writeFileSync(join(dirtyDir, '_telemetry.jsonl'), [
			JSON.stringify({ ts: 1e20, presetId: 'coder', status: 'ok', durationMs: 1 }),
			JSON.stringify({ ts: null, presetId: 'coder', status: 'ok', durationMs: 1 }),
			JSON.stringify({ ts: goodTs, presetId: 'coder', status: 'ok', durationMs: 100 }),
			'{ not json',
		].join('\n') + '\n', 'utf8')
		const dirtyTel = createTelemetry({ dir: dirtyDir, maxRecords: 1000, now: () => Date.UTC(2026, 0, 3) })
		let threw = false
		let stats
		try {
			stats = dirtyTel.getStatsMap(['coder'])
		} catch {
			threw = true
		}
		assert('遥测跳过脏时间戳行，统计不抛 RangeError',
			!threw && stats.coder.dispatches === 1 && stats.coder.lastUsedAt === new Date(goodTs).toISOString())

		const hystTel = createTelemetry({ dir: join(rootTmp, 'telemetry-hysteresis'), maxRecords: 1000, now: () => Date.UTC(2026, 0, 3) })
		for (let i = 0; i < 1050; i++) hystTel.record({ presetId: 'bulk', status: 'ok', durationMs: 1 })
		assert('遥测滞回压缩：未达 1.2 倍上限前不触发全量重写', hystTel.count() === 1050)
	}

	// ── 1c. 能力发现本地扫描短 TTL 缓存 ───────────────────────────────
	{
		const fakeHome = join(rootTmp, 'dsh-home')
		const profileDir = join(fakeHome, 'profiles', 'desktop')
		mkdirSync(profileDir, { recursive: true })
		const patchPath = join(profileDir, 'cordis.patch.yml')
		const writePatch = (serverName) => writeFileSync(patchPath, [
			'plugins:',
			'  - id: mcp-' + serverName,
			'    name: "@deepseek-ai/dsh-mcp-client"',
			'    config:',
			'      serverName: ' + serverName,
			'',
		].join('\n'), 'utf8')
		writePatch('alpha')
		invalidateCapabilitiesCache()
		const first = await discoverCapabilities({}, { dshHome: fakeHome, scanLocalFiles: true })
		writePatch('beta')
		const cached = await discoverCapabilities({}, { dshHome: fakeHome, scanLocalFiles: true })
		invalidateCapabilitiesCache()
		const refreshed = await discoverCapabilities({}, { dshHome: fakeHome, scanLocalFiles: true })
		assert('能力发现本地扫描短 TTL 缓存命中，显式失效后重新读盘',
			first.mcpServers.some((s) => s.id === 'alpha') &&
			cached.mcpServers.some((s) => s.id === 'alpha') &&
			!cached.mcpServers.some((s) => s.id === 'beta') &&
			refreshed.mcpServers.some((s) => s.id === 'beta'))
	}

	// ── 2. 多智能体编排剧本（Workflow DAG）与拓扑波次规划 ───────────────
	{
		const cycle = validateWorkflow({
			id: 'bad-cycle',
			name: '成环',
			description: '非法',
			stages: [
				{ id: 'a', presets: ['coder'], dependsOn: ['b'], goal: 'A' },
				{ id: 'b', presets: ['reviewer'], dependsOn: ['a'], goal: 'B' },
			],
		})
		assert('validateWorkflow 拦截循环依赖环', Boolean(cycle.issues) && cycle.issues.some((i) => i.message.includes('环')))

		const missingDep = validateWorkflow({
			id: 'bad-dep',
			name: '缺依赖',
			description: '非法',
			stages: [{ id: 'a', presets: ['coder'], dependsOn: ['ghost'], goal: 'A' }],
		})
		assert('validateWorkflow 拦截不存在的依赖阶段', Boolean(missingDep.issues))

		const wfStore = createWorkflowStore({ dir: join(rootTmp, 'wf') })
		const savedWf = wfStore.upsert({
			id: 'feature-delivery',
			name: '标准功能交付',
			description: '架构拆解 → 实现 → 并行审查与单测',
			stages: [
				{ id: 'plan', presets: ['architect'], goal: '规划 {{module|core}} 边界' },
				{ id: 'implement', presets: ['coder'], dependsOn: ['plan'], goal: '实现功能' },
				{ id: 'verify', presets: ['reviewer', 'unit-tester'], dependsOn: ['implement'], goal: '并行验收' },
			],
		})
		assert('工作流持久化保存成功', savedWf.action === 'created' && wfStore.list().length === 1)

		const presets = [
			{ id: 'architect', name: '架构师', description: '设计', systemPrompt: '设计', enabled: true },
			{ id: 'coder', name: '实现手', description: '编码', systemPrompt: '编码', enabled: true },
			{ id: 'reviewer', name: '审查员', description: '审查', systemPrompt: '审查', enabled: true },
			{ id: 'unit-tester', name: '测试员', description: '单测', systemPrompt: '单测', enabled: true },
		]
		const plan = buildWorkflowExecutionPlan(wfStore.get('feature-delivery'), presets, '新增支付接口', { module: 'billing' })
		assert('DAG 拓扑分层生成 3 个波次且第 3 波并行扇出 2 个预设',
			plan.ok === true &&
			plan.totalWaves === 3 &&
			plan.waves[0].stages[0].stageId === 'plan' &&
			plan.waves[0].stages[0].goal.includes('billing') &&
			plan.waves[2].stages[0].dispatches.length === 2)

		// preset_workflow 工具支持 launch_first_wave 一键启动首波并记遥测
		const spawns = []
		const tel = createTelemetry()
		const wfTool = defineTool(buildWorkflowTool(
			{
				subagents: {
					resolveMaxDepth: () => 2,
					startActivation: async (spec) => {
						spawns.push(spec)
						return { name: spec.label, childId: 'wf-child-' + spawns.length }
					},
				},
			},
			wfStore,
			() => presets,
			tel,
		))
		const launched = await wfTool.execute(
			{ action: 'plan', id: 'feature-delivery', goal: '落地账单模块', launch_first_wave: true },
			{ agent: { id: 'root' }, signal: new AbortController().signal },
		)
		assert('preset_workflow 支持 launch_first_wave 立即派发第 1 波并写入遥测',
			launched.ok === true &&
			launched.launchedFirstWave?.length === 1 &&
			launched.launchedFirstWave[0].ok === true &&
			spawns.length === 1 &&
			tel.getStatsMap(['architect']).architect.dispatches === 1)

		// dispatch_preset_agent 也正确记录遥测
		const dispatchTool = defineTool(buildDispatchTool(
			{
				subagents: {
					resolveMaxDepth: () => 2,
					startActivation: async (spec) => ({ name: spec.label, childId: 'd-1' }),
				},
			},
			() => presets,
			tel,
		))
		await dispatchTool.execute({ preset_id: 'coder', task_scope: '修 bug' }, { agent: { id: 'root' }, signal: new AbortController().signal })
		assert('dispatch_preset_agent 自动记录本地遥测', tel.getStatsMap(['coder']).coder.dispatches === 1)
	}

	// ── 3. 50+ 预设两级渐进式发现与四种编排策略 ─────────────────────────
	{
		const many = Array.from({ length: 22 }, (_, i) => ({
			id: `agent-${i + 1}`,
			name: `专家${i + 1}`,
			description: `负责领域 ${i + 1} 的专精任务`,
			systemPrompt: '你是专家。',
			tools: ['read'],
			tags: [i % 2 === 0 ? 'coding' : 'research'],
			pinned: i === 18, // 第 19 个置顶，应自动提权进核心前 10！
			enabled: true,
		}))
		const prompt = presetListText(many, true, {
			orchestrationPolicy: 'strict-review',
			telemetryStats: { 'agent-20': { dispatches: 99 } },
			workflows: [{ id: 'wf-1', name: '交付流', description: '三段交付', stages: [{ id: 's1', presets: ['agent-1'] }] }],
		})
		assert('超过 15 个启用预设自动启用渐进式发现：置顶与高频预设常驻、其余折成标签索引',
			prompt.includes('渐进式发现') &&
			prompt.includes('★ agent-19') &&
			prompt.includes('agent-20｜') &&
			!prompt.includes('agent-22｜') &&
			prompt.includes('#coding(11)') &&
			prompt.includes('#research(11)'))
		assert('编排策略 strict-review 与可用编排剧本注入系统提示词',
			prompt.includes('严格门控型 Orchestrator') &&
			prompt.includes('可用多智能体编排剧本') &&
			prompt.includes('wf-1｜交付流'))

		const parallelPrompt = presetListText(many.slice(0, 3), true, { orchestrationPolicy: 'parallel-explore' })
		const customPrompt = presetListText(many.slice(0, 3), true, { orchestrationPolicy: 'custom', customOrchestrationPrompt: '我的专属编排守则XYZ' })
		assert('parallel-explore 与 custom 编排策略准确生效',
			parallelPrompt.includes('并行探索型 Orchestrator') &&
			customPrompt.includes('我的专属编排守则XYZ'))
	}

	// ── 4. Preset Pack 导入导出、模型重映射与高危权限安全审计 ────────────
	{
		const samplePresets = [
			{
				id: 'existing',
				name: '已有预设',
				description: '冲突测试',
				systemPrompt: '你是已有预设。',
				model: 'cloud/missing-model',
				tools: ['read', 'write', 'pwsh'],
				mcp: ['github'],
				enabled: true,
			},
			{
				id: 'safe-reader',
				name: '安全只读员',
				description: '只读调研',
				systemPrompt: '你是只读员。',
				tools: ['read', 'glob'],
				enabled: true,
			},
		]
		const exported = exportPresetPack(samplePresets)
		const parsedPack = JSON.parse(exported.content)
		assert('exportPresetPack 生成带 schema 的标准 JSON 预设包',
			parsedPack.schema === PACK_SCHEMA && parsedPack.presets.length === 2)

		const exportedMd = exportPresetPack([samplePresets[1]], { format: 'markdown' })
		assert('exportPresetPack 支持单份 Markdown 导出', exportedMd.format === 'markdown' && exportedMd.content.startsWith('---'))

		const secHigh = auditPresetSecurity(samplePresets[0])
		const secLow = auditPresetSecurity(samplePresets[1])
		assert('auditPresetSecurity 准确分级 high / low 权限风险', secHigh.risk === 'high' && secLow.risk === 'low')

		const inspection = inspectImportPayload(exported.content, {
			existingPresets: [{ id: 'existing', name: '本地旧版', description: '旧', systemPrompt: '旧', enabled: true }],
			availableModels: [{ value: 'local/deepseek-v4' }],
		})
		assert('inspectImportPayload 准确检出 ID 冲突、缺失模型与高危安全审计',
			inspection.conflicts.includes('existing') &&
			inspection.unavailableModels.includes('cloud/missing-model') &&
			inspection.hasHighRisk === true &&
			inspection.securityReport.length === 1)

		const applied = applyImportPayload(inspection.presets, {
			currentPresets: [{ id: 'existing', name: '本地旧版', description: '旧', systemPrompt: '旧', enabled: true }],
			conflictMode: 'rename',
			modelMap: { 'cloud/missing-model': 'local/deepseek-v4' },
			stripHighRisk: true,
		})
		const renamed = applied.presets.find((p) => p.id === 'existing-imported')
		assert('applyImportPayload 支持重名自动改名、模型重映射与安全降权剥离高危工具和 MCP',
			Boolean(renamed) &&
			renamed.model === 'local/deepseek-v4' &&
			JSON.stringify(renamed.tools) === JSON.stringify(['read']) &&
			!('mcp' in renamed))

		// Panel 路由集成测试：exportPack / inspectImport / applyImport / setPinned / saveWorkflow
		let panelPresets = [samplePresets[1]]
		let wfStore = createWorkflowStore()
		let orchState = { enabled: false, policy: 'balanced', customPrompt: '' }
		let handler
		registerPanel(
			{ connection: { fetch: { register: (r) => { handler = r.fetch; return () => {} } } } },
			{
				getPresets: () => panelPresets,
				getOrchestration: () => orchState.enabled,
				getOrchestrationPolicy: () => orchState.policy,
				getCustomOrchestrationPrompt: () => orchState.customPrompt,
				listWorkflows: () => wfStore.list(),
				saveWorkflow: (w, o) => wfStore.upsert(w, o),
				deleteWorkflow: (id) => wfStore.remove(id),
				writePresets: async (u) => { panelPresets = u(panelPresets) },
				writeOrchestration: async (en, opts) => {
					orchState = { enabled: en, policy: opts?.policy || orchState.policy, customPrompt: opts?.customPrompt ?? orchState.customPrompt }
				},
			},
		)
		const url = 'http://x/api/agent-presets/presets'
		const post = async (body) => (await handler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))).json()

		const pinRes = await post({ action: 'setPinned', id: 'safe-reader', pinned: true })
		assert('Panel POST setPinned 生效', pinRes.ok === true && panelPresets[0].pinned === true)
		const orchRes = await post({ action: 'setOrchestration', enabled: true, policy: 'custom', customPrompt: '自定义准则' })
		assert('Panel POST setOrchestration 支持保存策略与自定义 SOP', orchRes.ok === true && orchState.policy === 'custom' && orchState.customPrompt === '自定义准则')
		const expRes = await post({ action: 'exportPack', format: 'json' })
		const impRes = await post({ action: 'applyImport', content: expRes.content, conflictMode: 'rename' })
		assert('Panel POST exportPack -> applyImport 闭环通过', impRes.ok === true && panelPresets.length === 2)
	}
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}

console.log('done')
