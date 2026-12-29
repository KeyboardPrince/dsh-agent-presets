/**
 * Phase 1 Sub-batch 1 核心契约与安全护栏单测。
 *
 * 覆盖：
 * - src/skill-entry.js（单原生 Skill 契约、Cordis 无竞态切换、注册失败回退、卸载防重入）
 * - src/cloud-starters.js（SSRF/3xx/2MiB 防护、searchTemplates 与 getTemplateDetail 消歧）
 * - src/tools/unified.js（lookup_preset type:'all'/'template' 固定 schema、teams 脱敏、消歧）
 * - src/action-card.js（sourceMeta 外层白名单保留与提交剥离、statusFields 不变）
 * - src/panel.js（importStarters / importStarterTeams 强制 mcpMode:'none' 与 TOCTOU 校验）
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import {
	AGENT_PRESETS_PROVIDER_NAME,
	AGENT_PRESETS_SKILL_DESCRIPTION,
	AGENT_PRESETS_SKILL_NAME,
	registerAgentPresetsSkill,
} from '../src/skill-entry.js'
import {
	createCloudStartersManager,
	validateTemplateSourceUrl,
} from '../src/cloud-starters.js'
import { buildLookupPresetTool } from '../src/tools/unified.js'
import {
	PRESET_ACTION_CARD_STATUS_FIELDS,
	normalizePresetCardDraft,
} from '../src/action-card.js'
import { PANEL_ROUTE, registerPanel } from '../src/panel.js'

function assert(name, cond) {
	if (!cond) {
		console.error(`FAIL ${name}`)
		process.exitCode = 1
	} else {
		console.log(`PASS ${name}`)
	}
}

const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-p1-arch-'))

try {
	// ── 1. skill-entry.js 契约 ──────────────────────────────────────────────
	{
		let registeredProvider = null
		const dispose = registerAgentPresetsSkill(
			{ registerProvider: (p) => { registeredProvider = p; return () => { registeredProvider = null } } },
			{ hasActionCards: () => true },
		)
		assert('skill provider.name 严格为 dsh-agent-presets', registeredProvider?.name === AGENT_PRESETS_PROVIDER_NAME)
		const list = registeredProvider.list()
		assert('skill list() 返回单一固定候选且字段完整',
			list.length === 1 &&
			list[0].name === AGENT_PRESETS_SKILL_NAME &&
			list[0].description === AGENT_PRESETS_SKILL_DESCRIPTION &&
			list[0].source === 'bundled' &&
			list[0].rank === 600 &&
			list[0].locator === 'agent-presets' &&
			list[0].invocation?.modelInvocable === true &&
			list[0].invocation?.userInvocable === true)
		const got = registeredProvider.get('agent-presets')
		assert('skill get() 返回内容含行首或空白后的 /agent-presets 与 sourceMeta 且不含扩展库残留',
			got &&
			!Object.hasOwn(got, 'resourceBase') &&
			got.content.includes('行首或空白后的 `/agent-presets`') &&
			got.content.includes('sourceMeta') &&
			!got.content.includes('extended.offline') &&
			!got.content.includes('扩展层'))
		dispose()
		assert('skill dispose 注销 provider', registeredProvider === null)
	}

	// ── 2. index.js Cordis 无竞态状态机（skills 后到 / 注册失败 / 卸载防重入） ──
	{
		const regCmds = []
		const regProviders = []
		const cleanups = []
		const injectHandlers = new Map()
		const makeCtx = () => ({
			agentPresets: { register: async () => async () => {} },
			subagents: { resolveMaxDepth: () => 2, startActivation: async () => ({ name: 'c', childId: 'c1' }) },
			systemPrompt: { section: () => () => {} },
			agents: { list: () => [] },
			logger: { warn: () => {} },
			effect: (fn) => { const d = fn(); if (typeof d === 'function') cleanups.push(d); return d },
			on: () => () => {},
			get: () => undefined,
			inject: (deps, cb) => {
				for (const d of deps) injectHandlers.set(d, cb)
			},
		})
		const cmdScope = {
			commands: { register: (d) => { regCmds.push(d); return () => { const i = regCmds.indexOf(d); if (i >= 0) regCmds.splice(i, 1) } } },
			effect: (fn) => { const d = fn(); if (typeof d === 'function') cleanups.push(d); return d },
		}

		// Case A: commands 先挂载，skills 后挂载成功 -> 撤销 fallback
		apply(makeCtx(), { storageMode: 'config', presets: [] })
		injectHandlers.get('commands')(cmdScope)
		assert('skills 尚未注入时注册 /agent-presets 降级命令', regCmds.length === 1 && regCmds[0].name === 'agent-presets')
		const skillCleanups = []
		injectHandlers.get('skills')({
			skills: { registerProvider: (p) => { regProviders.push(p); return () => { const i = regProviders.indexOf(p); if (i >= 0) regProviders.splice(i, 1) } } },
			effect: (fn) => { const d = fn(); if (typeof d === 'function') skillCleanups.push(d); return d },
		})
		assert('skills 注册成功后自动撤销 /agent-presets 降级命令', regProviders.length === 1 && regCmds.length === 0)
		// 卸载防重入：根 disposed 后再释放 skill 不应重注册 fallback
		while (cleanups.length > 0) cleanups.pop()()
		while (skillCleanups.length > 0) skillCleanups.pop()()
		assert('卸载阶段释放 skill 不会向已销毁 commands 重注册降级命令', regCmds.length === 0 && regProviders.length === 0)

		// Case B: skills 注册抛错 -> 保留 fallback
		injectHandlers.clear()
		regCmds.length = 0
		apply(makeCtx(), { storageMode: 'config', presets: [] })
		injectHandlers.get('commands')(cmdScope)
		injectHandlers.get('skills')({
			skills: { registerProvider: () => { throw new Error('boom') } },
			effect: (fn) => fn(),
		})
		assert('skills registerProvider 抛错时保留 /agent-presets 降级命令', regCmds.length === 1 && regCmds[0].name === 'agent-presets')
	}

	// ── 3. cloud-starters.js SSRF、3xx 重定向与 2 MiB 响应体上限 ─────────────
	{
		assert('SSRF：拦截 https 私网/环回/链路本地/元数据与 .local',
			!validateTemplateSourceUrl('https://127.0.0.1/catalog.json').ok &&
			!validateTemplateSourceUrl('https://10.0.0.1/catalog.json').ok &&
			!validateTemplateSourceUrl('https://172.16.0.5/catalog.json').ok &&
			!validateTemplateSourceUrl('https://192.168.1.1/catalog.json').ok &&
			!validateTemplateSourceUrl('https://169.254.169.254/latest/meta-data').ok &&
			!validateTemplateSourceUrl('https://localhost/catalog.json').ok &&
			!validateTemplateSourceUrl('https://internal.local/catalog.json').ok &&
			validateTemplateSourceUrl('http://127.0.0.1:8080/catalog.json').ok &&
			validateTemplateSourceUrl('http://localhost:8080/catalog.json').ok)

		const redirectMgr = createCloudStartersManager({
			bundledCatalog: null,
			fetchImpl: async () => ({ status: 302, ok: false, json: async () => ({}) }),
		})
		const redirectRes = await redirectMgr.getCatalog({ forceRefresh: true })
		assert('fetchWithTimeout 拒绝 3xx 重定向并返回不可用', redirectRes.ok === false)

		const oversizedMgr = createCloudStartersManager({
			bundledCatalog: null,
			fetchImpl: async () => ({
				status: 200,
				ok: true,
				headers: new Map([['content-length', String(3 * 1024 * 1024)]]),
				text: async () => '{}',
			}),
		})
		const oversizedRes = await oversizedMgr.getCatalog({ forceRefresh: true })
		assert('fetchWithTimeout 拦截超过 2 MiB 的响应体', oversizedRes.ok === false)
	}

	// ── 4. lookup_preset type:'all'/'template' + 消歧 + panel mcpMode:'none' ──
	{
		const bundled = {
			schemaVersion: 1,
			catalogRevision: 2,
			presets: {
				zh: [{ id: 'dup-id', name: '同名预设', description: '预设版', systemPrompt: 'p', tools: ['read'], mcp: ['github'], mcpMode: 'allowlist' }],
				en: [{ id: 'dup-id', name: 'Dup Preset', description: 'preset', systemPrompt: 'p', tools: ['read'], mcp: ['github'], mcpMode: 'allowlist' }],
			},
			teams: {
				zh: [{ id: 'dup-id', name: '同名团队', description: '团队版', mode: 'parallel', members: [{ memberId: 'm1', name: 'M1', systemPrompt: 's', tools: ['read'], mcp: ['github'], mcpMode: 'allowlist' }] }],
				en: [{ id: 'dup-id', name: 'Dup Team', description: 'team', mode: 'parallel', members: [{ memberId: 'm1', name: 'M1', systemPrompt: 's', tools: ['read'], mcp: ['github'], mcpMode: 'allowlist' }] }],
			},
		}

		const mgr = createCloudStartersManager({
			cacheDir: join(tmpDir, 'cache'),
			bundledCatalog: bundled,
		})

		const ambig = await mgr.getTemplateDetail({ id: 'dup-id', lang: 'zh' })
		assert('getTemplateDetail 同名冲突返回 ambiguous_template_id 而不静默选错',
			ambig.ok === false && ambig.code === 'ambiguous_template_id' && ambig.candidates.length === 2)

		const disambig = await mgr.getTemplateDetail({ id: 'dup-id', entryType: 'team', lang: 'zh' })
		assert('getTemplateDetail 传入 entryType 后精准消歧并返回 sourceMeta',
			disambig.ok === true && disambig.entryType === 'team' && disambig.sourceMeta?.kind === 'bundled')

		const lookupTool = buildLookupPresetTool({
			readPresets: () => [{ id: 'installed-1', name: '已装1', description: 'desc', tools: ['read'] }],
			readPresetMeta: () => ({}),
			readTeams: () => [{ id: 'team-1', name: '团队1', description: 'desc', mode: 'parallel', members: [{ memberId: 'm1', name: 'M1', systemPrompt: 'SECRET_PROMPT', tools: ['read'] }] }],
			cloudStarters: mgr,
		})

		assert('lookup_preset presentCall 对 null/undefined/42 返回 undefined',
			lookupTool.presentCall(null) === undefined &&
			lookupTool.presentCall(undefined) === undefined &&
			lookupTool.presentCall(42) === undefined)

		const allRes = await lookupTool.execute({ type: 'all' })
		assert('lookup_preset type=all 返回固定 schema 且已装 teams 严禁泄漏 systemPrompt 且无 extended 字段',
			allRes.ok === true &&
			allRes.installed?.presets?.length === 1 &&
			allRes.installed?.teams?.length === 1 &&
			!Object.hasOwn(allRes.installed.teams[0], 'members') &&
			allRes.installed.teams[0].memberCount === 1 &&
			!Object.hasOwn(allRes, 'extended') &&
			typeof allRes.counts?.templates === 'number' &&
			typeof allRes.truncated?.templates === 'boolean')

		const tplSearch = await lookupTool.execute({ type: 'template', query: '同名', lang: 'zh' })
		assert('lookup_preset type=template 检索内置模板库且无 extended 字段',
			tplSearch.ok === true && tplSearch.templates.length === 2 && !Object.hasOwn(tplSearch, 'extended'))

		// ── 5. panel.js TOCTOU / mcpMode:'none' ──────────────────────────────
		let panelHandler = null
		let presets = []
		let teams = []
		registerPanel(
			{ connection: { fetch: { register: ({ fetch }) => { panelHandler = fetch; return () => {} } } } },
			{
				getPresets: () => presets,
				getTeams: () => teams,
				getOrchestration: () => false,
				cloudStarters: mgr,
				writePresets: async (updater) => { presets = updater(presets) },
				writeTeams: async (updater) => { teams = updater(teams) },
			},
		)

		const mismatchResp = await panelHandler(new Request(`http://localhost${PANEL_ROUTE}`, {
			method: 'POST',
			body: JSON.stringify({ action: 'importStarters', ids: ['dup-id'], expectedRevision: 999 }),
		}))
		assert('panel importStarters expectedRevision 不匹配整体拒绝且零写入',
			mismatchResp.status === 400 && presets.length === 0)

		const okPresetImport = await (await panelHandler(new Request(`http://localhost${PANEL_ROUTE}`, {
			method: 'POST',
			body: JSON.stringify({ action: 'importStarters', ids: ['dup-id'], expectedRevision: 2, lang: 'zh' }),
		}))).json()
		assert('panel importStarters 导入成功且强制 mcpMode=none',
			okPresetImport.ok === true && okPresetImport.imported?.includes('dup-id') && presets[0].mcpMode === 'none')

		const okTeamImport = await (await panelHandler(new Request(`http://localhost${PANEL_ROUTE}`, {
			method: 'POST',
			body: JSON.stringify({ action: 'importStarterTeams', ids: ['dup-id'], lang: 'zh' }),
		}))).json()
		assert('panel importStarterTeams 导入成功且成员强制 mcpMode=none',
			okTeamImport.ok === true && teams[0]?.members?.[0]?.mcpMode === 'none')
	}

	// ── 6. action-card sourceMeta 与 statusFields 不变 ────────────────────────
	{
		assert('action-card statusFields 保持三元组不变',
			JSON.stringify(PRESET_ACTION_CARD_STATUS_FIELDS) === JSON.stringify(['presetId', 'entryType', 'name']))
		const draft = normalizePresetCardDraft({
			candidates: [{
				kind: 'preset',
				sourceMeta: { kind: 'bundled', templateId: 'coder', evilExtra: 'dropped' },
				preset: { id: 'coder', name: '编码专家', description: 'desc', systemPrompt: 'p', tools: ['read'] },
			}],
		})
		const cand = draft.candidates[0]
		assert('action-card Host normalizePresetCardDraft 外层保留 bundled sourceMeta 白名单且不污染 preset',
			cand.sourceMeta?.kind === 'bundled' &&
			cand.sourceMeta?.templateId === 'coder' &&
			!Object.hasOwn(cand.sourceMeta, 'evilExtra') &&
			!Object.hasOwn(cand.preset, 'sourceMeta'))

		const extDropped = normalizePresetCardDraft({
			candidates: [{
				kind: 'preset',
				sourceMeta: { kind: 'extended', templateId: 'qa-smoke', division: 'testing' },
				preset: { id: 'qa-smoke', name: '冒烟测试员', description: 'desc', systemPrompt: 'p', tools: ['read'] },
			}],
		})
		assert('action-card Host normalizePresetCardDraft 丢弃已移除的 extended sourceMeta',
			extDropped.candidates[0].sourceMeta === undefined)
	}
} finally {
	rmSync(tmpDir, { recursive: true, force: true })
}
console.log('done')
