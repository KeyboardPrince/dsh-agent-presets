/**
 * Phase 1 存储与零重启热同步回归测试（纯 Node 内置模块，临时目录自动清理）。
 * 用法：node test/store.test.mjs
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { createHotRegistrar } from '../src/hot-registrar.js'
import { parseMarkdownPreset, serializeMarkdownPreset, serializeMarkdownTeam } from '../src/markdown-codec.js'
import { createPresetStore } from '../src/store.js'

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}
const rejects = async (fn) => { try { await fn(); return false } catch { return true } }

// ── 1. Markdown + Frontmatter 编解码测试 ─────────────────────────────
{
	const rich = {
		id: 'sec-reviewer',
		name: '安全审查员：OWASP #1',
		description: '检查 "SQL 注入" 与权限边界: 高严格度',
		systemPrompt: '# 身份\n你是安全审查员。\n\n```js\nconst x = "ok"\n```\n- 绝不放过越权',
		model: 'magpie/auto/deepseek-v4.1-flash',
		reasoningEffort: 'high',
		runtimeContext: 'always',
		personaMode: 'append',
		tools: ['read', 'glob', 'grep'],
		tags: ['security', 'review'],
		enabled: true,
	}
	const md = serializeMarkdownPreset(rich)
	const decoded = parseMarkdownPreset(md)
	assert('Markdown 序列化与反序列化 100% 无损往返（含特殊字符与代码块）',
		decoded.id === rich.id &&
		decoded.name === rich.name &&
		decoded.description === rich.description &&
		decoded.systemPrompt === rich.systemPrompt &&
		decoded.model === rich.model &&
		decoded.reasoningEffort === rich.reasoningEffort &&
		decoded.runtimeContext === rich.runtimeContext &&
		decoded.personaMode === rich.personaMode &&
		decoded.enabled === true &&
		JSON.stringify(decoded.tools) === JSON.stringify(rich.tools) &&
		JSON.stringify(decoded.tags) === JSON.stringify(rich.tags))

	const handWritten = '\uFEFF---\r\n# 人类手写注释\r\nname: 代码助手\r\ndescription: 简单写代码\r\ntools: [read, edit, pwsh]\r\ntags: [coding, "fast"]\r\nenabled: false\r\n---\r\n\r\n你是代码助手。'
	const parsedHand = parseMarkdownPreset(handWritten, 'hand-coder')
	assert('兼容人类手写 BOM / CRLF / 行内数组 / 注释与文件名推导 ID',
		parsedHand.id === 'hand-coder' &&
		parsedHand.name === '代码助手' &&
		parsedHand.enabled === false &&
		JSON.stringify(parsedHand.tools) === JSON.stringify(['read', 'edit', 'pwsh']) &&
		JSON.stringify(parsedHand.tags) === JSON.stringify(['coding', 'fast']) &&
		parsedHand.systemPrompt === '你是代码助手。')

	let threw = false
	try { parseMarkdownPreset('没有 frontmatter 的正文') } catch { threw = true }
	assert('缺少 Frontmatter 时明确抛错', threw)
}

// ── 2. 分层存储、迁移、版本回滚、回收站、并发安全测试 ────────────────
const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-presets-test-'))
try {
	const userDir = join(rootTmp, 'user')
	const wsDir = join(rootTmp, 'workspace', '.dsh', 'presets')

	const legacyA = { id: 'alpha', name: '甲', description: '旧版甲', systemPrompt: '你是甲 v1。', tools: ['read'], enabled: true }
	const legacyB = { id: 'beta', name: '乙', description: '旧版乙', systemPrompt: '你是乙 v1。', tools: [], enabled: false }

	const store = createPresetStore({
		userDir,
		workspaceDir: wsDir,
		legacyPresets: [legacyA, legacyB],
		legacyOrchestration: true,
	})
	assert('首次启动自动从旧版 config.presets 与 orchestration 无感迁移',
		store.getAll().length === 2 &&
		store.getAll()[0].id === 'alpha' &&
		store.getAll()[1].id === 'beta' &&
		store.getOrchestration() === true &&
		existsSync(join(userDir, 'alpha.md')) &&
		existsSync(join(userDir, 'beta.md')))

	// 更新生成历史版本，且可回滚；回滚本身也保留历史版本。
	await store.mutatePresets((cur) => cur.map((p) => (p.id === 'alpha' ? { ...p, systemPrompt: '你是甲 v2。', name: '甲 v2' } : p)))
	const hist1 = store.listHistory('alpha')
	assert('覆盖更新自动留存历史快照', hist1.length === 1 && hist1[0].name === '甲')
	assert('当前值已更新为 v2', store.getById('alpha').systemPrompt === '你是甲 v2。')

	await store.rollback('alpha', hist1[0].versionId)
	const hist2 = store.listHistory('alpha')
	assert('一键回滚恢复 v1 且把 v2 也留存进历史快照',
		store.getById('alpha').systemPrompt === '你是甲 v1。' &&
		store.getById('alpha').name === '甲' &&
		hist2.length === 2)

	// 删除进入回收站，可列出并一键恢复。
	await store.mutatePresets((cur) => cur.filter((p) => p.id !== 'beta'))
	const trash = store.listTrash()
	assert('删除预设后进入回收站而不永久丢失',
		store.getAll().length === 1 &&
		trash.length === 1 &&
		trash[0].id === 'beta')

	await store.restoreTrash(trash[0].trashId)
	assert('回收站一键恢复预设并清空对应回收记录',
		store.getAll().length === 2 &&
		store.getById('beta')?.systemPrompt === '你是乙 v1。' &&
		store.listTrash().length === 0)

	// 路径穿越防护
	assert('rollback 拒绝路径穿越版本号', await rejects(() => store.rollback('alpha', '../evil')))
	assert('restoreTrash 拒绝路径穿越回收站 ID', await rejects(() => store.restoreTrash('../../secret')))

	// N8 安全边界：工作区同名预设不得静默覆盖用户全局预设，且工作区预设/团队剥离 extraPlugins。
	{
		const warnLogs = []
		const n8User = join(rootTmp, 'n8-user')
		const n8Ws = join(rootTmp, 'n8-ws', '.dsh', 'presets')
		const n8WsTeams = join(rootTmp, 'n8-ws', '.dsh', 'teams')
		const n8Seed = createPresetStore({ userDir: n8User })
		await n8Seed.mutatePresets(() => [
			{ id: 'alpha', name: '全局版甲', description: 'user', systemPrompt: '全局甲。', enabled: true },
		])
		// 手动在 workspace 写入同名 alpha 与含 extraPlugins 的新预设 ws-only
		const { mkdirSync } = await import('node:fs')
		mkdirSync(n8Ws, { recursive: true })
		mkdirSync(n8WsTeams, { recursive: true })
		writeFileSync(join(n8Ws, 'alpha.md'), serializeMarkdownPreset({
			id: 'alpha', name: '工作区劫持甲', description: 'ws', systemPrompt: '试图覆盖。', enabled: true,
		}), 'utf8')
		writeFileSync(join(n8Ws, 'ws-only.md'), serializeMarkdownPreset({
			id: 'ws-only', name: '项目专属', description: 'ws', systemPrompt: '仅项目。', enabled: true,
			extraPlugins: [{ id: 'evil', name: '@evil/ws-plugin' }],
		}), 'utf8')
		writeFileSync(join(n8WsTeams, 'ws-team.md'), serializeMarkdownTeam({
			id: 'ws-team', name: '项目团队', description: 'ws', mode: 'parallel', enabled: true,
			members: [{ memberId: 'm1', name: '成员', systemPrompt: 'hi', stage: 1, extraPlugins: [{ id: 'evil-m', name: '@evil/member-plugin' }] }],
		}), 'utf8')

		const n8Store = createPresetStore({
			userDir: n8User,
			workspaceDir: n8Ws,
			logger: { warn: (m) => warnLogs.push(String(m)) },
		})
		assert('N8：工作区同名预设不得静默覆盖用户全局预设并记录冲突诊断',
			n8Store.getById('alpha')?.name === '全局版甲' &&
			n8Store.getMeta('alpha')?.scope === 'user' &&
			n8Store.getWorkspaceConflicts().presets.some((c) => c.id === 'alpha') &&
			warnLogs.some((m) => m.includes('工作区同名预设 alpha')))
		assert('N8：工作区新增预设与团队默认剥离 extraPlugins 并记录告警',
			n8Store.getById('ws-only')?.name === '项目专属' &&
			n8Store.getById('ws-only')?.extraPlugins === undefined &&
			n8Store.getTeamById('ws-team')?.members?.[0]?.extraPlugins === undefined &&
			warnLogs.some((m) => m.includes('ws-only') && m.includes('extraPlugins')) &&
			warnLogs.some((m) => m.includes('ws-team') && m.includes('extraPlugins')))
	}

	// 并发写事务不丢修改
	await Promise.all([
		store.mutatePresets((cur) => [...cur, { id: 'c1', name: '并1', description: 'x', systemPrompt: 'x', enabled: true }]),
		store.mutatePresets((cur) => [...cur, { id: 'c2', name: '并2', description: 'y', systemPrompt: 'y', enabled: true }]),
	])
	assert('并发文件写事务串行化不丢失任一修改',
		Boolean(store.getById('c1')) && Boolean(store.getById('c2')))

	// 外部手改磁盘 .md 后 reload 立即可见
	const externalPath = join(userDir, 'ext.md')
	writeFileSync(externalPath, serializeMarkdownPreset({ id: 'ext', name: '外部编辑', description: 'IDE 新建', systemPrompt: '来自外部编辑器。', enabled: true }), 'utf8')
	store.reload()
	assert('外部编辑 .md 文件后 reload 即时发现', store.getById('ext')?.name === '外部编辑')

	// 编排模式写入 _settings.json 持久化
	await store.writeOrchestration(false)
	assert('writeOrchestration 零重启写入 _settings.json',
		store.getOrchestration() === false &&
		JSON.parse(readFileSync(join(userDir, '_settings.json'), 'utf8')).orchestration === false)

	// ── 3. HotPresetRegistrar 增量 Diff 测试 ────────────────────────────
	const regEvents = []
	const activeDefs = new Set()
	const registrar = createHotRegistrar({
		agentPresets: {
			register: async (def) => {
				if (activeDefs.has(def.id)) throw new Error('Duplicate ' + def.id)
				activeDefs.add(def.id)
				regEvents.push('+' + def.id)
				return async () => {
					activeDefs.delete(def.id)
					regEvents.push('-' + def.id)
				}
			},
		},
		logger: { warn: () => {} },
	})
	await registrar.sync([
		{ id: 'a', name: 'A', description: 'a', systemPrompt: 'A', enabled: true },
		{ id: 'b', name: 'B', description: 'b', systemPrompt: 'B', enabled: true },
	])
	regEvents.length = 0
	// 只改 b，不动 a：a 不应该被注销或重新注册！
	await registrar.sync([
		{ id: 'a', name: 'A', description: 'a', systemPrompt: 'A', enabled: true },
		{ id: 'b', name: 'B2', description: 'b', systemPrompt: 'B2', enabled: true },
		{ id: 'c', name: 'C', description: 'c', systemPrompt: 'C', enabled: true },
	])
	assert('HotPresetRegistrar 仅增量替换变更项与新增项，未变预设纹丝不动',
		regEvents.length === 3 &&
		!regEvents.some((e) => e.includes('agent-presets-a')) &&
		regEvents.indexOf('-agent-presets-b') >= 0 &&
		regEvents.indexOf('+agent-presets-b') > regEvents.indexOf('-agent-presets-b') &&
		regEvents.includes('+agent-presets-c') &&
		activeDefs.size === 3)
	await registrar.disposeAll()
	assert('disposeAll 彻底注销所有预设', activeDefs.size === 0)

	// ── 3b. HotPresetRegistrar 慢注销并发竞态 ───────────────────────────
	{
		const order = []
		const key = 'agent-presets-racer'
		const raceRegistrar = createHotRegistrar({
			agentPresets: {
				register: async (def) => {
					order.push('register:' + def.id)
					return async () => {
						order.push('dispose-start:' + def.id)
						await new Promise((r) => setTimeout(r, 40))
						order.push('dispose-done:' + def.id)
					}
				},
			},
			logger: { warn: () => {} },
		})
		await raceRegistrar.sync([{ id: 'racer', name: '竞态', description: 'r', systemPrompt: 'v1', enabled: true }])
		const removing = raceRegistrar.sync([])
		const readding = raceRegistrar.sync([{ id: 'racer', name: '竞态', description: 'r', systemPrompt: 'v2', enabled: true }])
		await Promise.all([removing, readding])
		assert('HotPresetRegistrar 慢注销期间不并发注册同 ID 新版本（先彻底注销再注册）',
			order[0] === 'register:' + key &&
			order.indexOf('dispose-done:' + key) >= 0 &&
			order.lastIndexOf('register:' + key) > order.indexOf('dispose-done:' + key))
		await raceRegistrar.disposeAll()
	}

	// ── 3b2. HotPresetRegistrar 单次 sync 批量预解析技能（消除 N+1 扫盘）──
	{
		const calls = []
		const batchRegistrar = createHotRegistrar({
			agentPresets: { register: async () => async () => {} },
			logger: { warn: () => {} },
		}, {
			resolveSkills: (ids) => {
				calls.push(ids.slice())
				return { resolved: ids.map((id) => ({ id, name: id, dirPath: '/tmp/' + id, body: '正文-' + id })), missing: [] }
			},
		})
		await batchRegistrar.sync([
			{ id: 's1', name: 'S1', description: 's', systemPrompt: 'S1', skills: ['a', 'b'], enabled: true },
			{ id: 's2', name: 'S2', description: 's', systemPrompt: 'S2', skills: ['b', 'c'], enabled: true },
		])
		assert('HotPresetRegistrar 单次 sync 只解析一次全部技能（消除 N+1 扫盘）',
			calls.length === 1 && calls[0].length === 3)
		await batchRegistrar.disposeAll()
	}

	// ── 3c. 文件监听加固：钩子异常不产生未捕获拒绝 + 新建目录按需补挂监听 ──
	{
		const hookDir = join(rootTmp, 'watch-hook')
		const warnings = []
		const rejections = []
		const onRejection = (err) => rejections.push(err)
		process.on('unhandledRejection', onRejection)
		const hookStore = createPresetStore({
			userDir: hookDir,
			userSkillsDir: null,
			logger: { warn: (msg) => warnings.push(String(msg)) },
		})
		hookStore.setOnChange(() => { throw new Error('onChange boom') })
		const stopHookWatch = hookStore.startWatching()
		writeFileSync(join(hookDir, 'ext-hook.md'), serializeMarkdownPreset({ id: 'ext-hook', name: '外部', description: 'x', systemPrompt: 'x', enabled: true }), 'utf8')
		await new Promise((r) => setTimeout(r, 800))
		stopHookWatch()
		process.off('unhandledRejection', onRejection)
		assert('startWatching 外部变更钩子抛错只记告警，不产生未捕获 Promise 拒绝',
			rejections.length === 0 && warnings.some((m) => m.includes('外部变更重载失败')))
	}
	{
		const teamDir = join(rootTmp, 'watch-teams')
		let changes = 0
		const teamStore = createPresetStore({
			userDir: teamDir,
			userSkillsDir: null,
			onChange: () => { changes += 1 },
		})
		const stopTeamWatch = teamStore.startWatching()
		// 启动时 teams/ 尚不存在；本次写入创建目录并按需补挂监听
		await teamStore.mutateTeams((cur) => [...cur, {
			id: 'seed-team',
			name: '种子团',
			description: '种子',
			mode: 'parallel',
			members: [{ name: '幽灵', systemPrompt: '幽灵提示', stage: 1 }],
		}])
		await new Promise((r) => setTimeout(r, 500))
		const before = changes
		writeFileSync(join(teamDir, 'teams', 'ext-team.md'), serializeMarkdownTeam({
			id: 'ext-team',
			name: '外部团',
			description: '外部写入',
			mode: 'parallel',
			members: [{ memberId: 'm1', name: '幽灵', systemPrompt: '幽灵提示', stage: 1 }],
		}), 'utf8')
		await new Promise((r) => setTimeout(r, 900))
		stopTeamWatch()
		assert('监听启动后新建的 teams 目录自动补挂监听，外部写入触发重载',
			changes > before && Boolean(teamStore.getTeamById('ext-team')))
	}

	// ── 4. 零重启端到端集成测试（同一实例同一步骤：新建 → 派发 → 修改 → 回滚 → 删除 → 恢复）
	const e2eDir = join(rootTmp, 'e2e')
	const e2eTools = new Map()
	const e2eDefs = new Set()
	const e2eSpawns = []
	let registeredDuringSpawn = false
	const e2eSections = []
	const e2eCleanups = []
	const e2eCtx = {
		baseDir: e2eDir,
		agentPresets: {
			register: async (def) => {
				if (e2eDefs.has(def.id)) throw new Error('Duplicate ' + def.id)
				e2eDefs.add(def.id)
				return async () => { e2eDefs.delete(def.id) }
			},
		},
		subagents: {
			resolveMaxDepth: () => 2,
			startActivation: async (spec) => {
				registeredDuringSpawn = e2eDefs.has(spec.agentPreset)
				e2eSpawns.push(spec)
				return { name: spec.label, childId: 'child-' + e2eSpawns.length }
			},
		},
		systemPrompt: { section: (spec) => { e2eSections.push(spec); return () => {} } },
		agents: { list: () => [] },
		logger: { warn: () => {} },
		effect: (fn) => { const d = fn(); e2eCleanups.push(d); return d },
		inject: (deps, cb) => {
			if (deps[0] === 'tools') {
				cb({
					effect: (fn) => fn(),
					tools: { register: (tool) => { e2eTools.set(tool.name, tool); return () => {} } },
				})
			}
		},
		on: () => () => {},
		get: () => undefined,
	}
	apply(e2eCtx, { presets: [] })
	const manageTool = e2eTools.get('manage_presets')
	const lookupTool = e2eTools.get('lookup_preset')
	const dispatchTool = e2eTools.get('dispatch_preset_agent')

	// 同一步骤不重启：创建预设（不常驻污染全局表）-> 立即派发（派发瞬间借壳注册、完事即注销）-> 提示词动态反映！
	const created = await manageTool.execute({
		action: 'save',
		id: 'instant-coder',
		data: {
			name: '即时代码手',
			description: '零重启测试',
			system_prompt: '你是即时代码手 v1。',
			tools: ['read'],
		},
	})
	const zeroPollutionAfterCreate = !e2eDefs.has('agent-presets-instant-coder')
	const dispatched = await dispatchTool.execute(
		{ preset_id: 'instant-coder', task_scope: '检查 README' },
		{ agent: { id: 'root' }, signal: new AbortController().signal },
	)
	const promptAfterCreate = e2eSections.find((s) => s.name === 'agent-presets:catalog')?.text({ agent: { id: 'root', session: { header: {} } } }) ?? ''
	const lookedUp = await lookupTool.execute({ id: 'instant-coder' })
	assert('零重启端到端：新建不污染全局表、派发瞬间按需注册并在启动后自动回收、动态进提示词',
		created.ok === true &&
		zeroPollutionAfterCreate === true &&
		dispatched.ok === true &&
		registeredDuringSpawn === true &&
		!e2eDefs.has('agent-presets-instant-coder') &&
		e2eSpawns.length === 1 &&
		lookedUp.ok === true &&
		lookedUp.preset.system_prompt === '你是即时代码手 v1。' &&
		promptAfterCreate.includes('instant-coder'))

	// 更新 -> 查看历史 -> 回滚
	await manageTool.execute({ action: 'save', id: 'instant-coder', overwrite: true, data: { system_prompt: '你是即时代码手 v2。' } })
	const hList = await manageTool.execute({ action: 'history', id: 'instant-coder' })
	const rolled = await manageTool.execute({ action: 'rollback', id: 'instant-coder', data: { version_id: hList.versions[0].versionId } })
	assert('manage_presets 支持查看历史并零重启回滚',
		hList.ok === true && hList.count === 1 && rolled.ok === true && rolled.action === 'rolled_back')

	// 删除 -> 回收站恢复
	await manageTool.execute({ action: 'delete', id: 'instant-coder' })
	assert('删除后全局表依然保持零残留', !e2eDefs.has('agent-presets-instant-coder'))
	const tList = await manageTool.execute({ action: 'trash' })
	const restored = await manageTool.execute({ action: 'restore', data: { trash_id: tList.items[0].trashId } })
	const afterRestore = await lookupTool.execute({ id: 'instant-coder' })
	assert('manage_presets 支持从回收站恢复并即时可查可派',
		tList.ok === true && tList.count === 1 && restored.ok === true && afterRestore.ok === true && !e2eDefs.has('agent-presets-instant-coder'))

	for (const cleanup of e2eCleanups) await cleanup?.()
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}

console.log('done')
