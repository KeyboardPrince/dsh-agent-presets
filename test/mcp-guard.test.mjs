/**
 * MCP 白名单硬锁回归测试：对齐 DSH 0.4.0 真实 ToolsService 契约 + 3 个 MCP Resource 工具
 * + 统一不可变锁快照（含 __team__* 内嵌成员与 ~<hash12> 变体键）。
 * 用法：node test/mcp-guard.test.mjs
 */
import {
	acquireMcpSpec,
	allowsMcpEntry,
	attachMcpLock,
	computeDeniedMcpNames,
	getTempMcpSpec,
	isMcpResourceToolName,
	isMcpServerAllowed,
	isMcpToolAllowed,
	isMcpToolName,
	lookupMcpSpec,
	MCP_RESOURCE_TOOL_NAMES,
	mcpDenyReason,
	registerTempMcpSpec,
	releaseMcpSpec,
} from '../src/mcp-guard.js'
import { createHotRegistrar } from '../src/hot-registrar.js'
import { apply } from '../index.js'

const assert = (name, cond, detail) => {
	if (!cond) { console.error('FAIL', name, detail ? '— ' + detail : ''); process.exitCode = 1 }
	else console.log('PASS', name)
}

/** 对齐 DSH 0.4.0 真实 ToolsService：提供 registrations.getAll()（无 definitions()）、restrict({ deny }) 接受未知名、exec.arguments。 */
function makeDsh040Ctx(names) {
	const state = {
		names: [...names],
		restricts: [],
		restrictDisposals: 0,
		guards: [],
		guardDisposals: 0,
		listeners: [],
		throwOnRestrict: false,
		usedAllow: false,
		regGetAllCalls: 0,
	}
	const fire = () => { for (const listener of [...state.listeners]) listener() }
	const tools = {
		registrations: {
			getAll: () => {
				state.regGetAllCalls++
				return state.names.map((name) => ({ name }))
			},
		},
		restrict: (filter) => {
			if (filter && 'allow' in filter) state.usedAllow = true
			if (state.throwOnRestrict) throw new Error('restrict failed')
			// DSH 0.4.0: restrict({ deny }) 接受未知名，不校验是否在已知集合内
			state.restricts.push(filter)
			fire()
			let disposed = false
			return () => {
				if (disposed) return
				disposed = true
				state.restrictDisposals++
				fire()
			}
		},
		guard: (fn) => {
			state.guards.push(fn)
			return () => { state.guardDisposals++ }
		},
	}
	const ctx = {
		tools,
		on: (name, fn) => {
			if (name !== 'tools/change') return () => {}
			state.listeners.push(fn)
			return () => { state.listeners = state.listeners.filter((item) => item !== fn) }
		},
	}
	return { ctx, state }
}

const NAMES = [
	'read',
	'run_code',
	'team_task_list',
	'list_mcp_resources',
	'list_mcp_resource_templates',
	'read_mcp_resource',
	'mcp__magpie__find_tools',
	'mcp__magpie__call_tool',
	'mcp__github__get_issue',
	'mcp__my_server__do_thing',
]

// ── 1. 名字与条目匹配 ────────────────────────────────────────────────
assert('isMcpToolName 只认 mcp__ 前缀',
	isMcpToolName('mcp__a__b') && !isMcpToolName('read') && !isMcpToolName('read_mcp_resource') && !isMcpToolName(undefined))

assert('isMcpResourceToolName 精确识别 3 个固定 MCP Resource 工具',
	isMcpResourceToolName('list_mcp_resources') &&
	isMcpResourceToolName('list_mcp_resource_templates') &&
	isMcpResourceToolName('read_mcp_resource') &&
	!isMcpResourceToolName('read'))

assert('服务器名条目放行该服务器全部工具与 resource server',
	allowsMcpEntry('mcp__github__get_issue', 'github') &&
	allowsMcpEntry('mcp__github__list_prs', 'github') &&
	!allowsMcpEntry('mcp__magpie__find_tools', 'github') &&
	isMcpServerAllowed('github', ['github']) &&
	isMcpServerAllowed('github', ['github/*']) &&
	isMcpServerAllowed('github', ['mcp__github__*']) &&
	!isMcpServerAllowed('magpie', ['github']))

assert('单工具白名单不放大为整 server 资源读取权限；空参/空白 fail-closed',
	!isMcpServerAllowed('github', ['github/get_issue']) &&
	!isMcpServerAllowed('github', ['mcp__github__get_issue']) &&
	!isMcpServerAllowed('', ['github']) &&
	!isMcpServerAllowed(undefined, ['github']))

assert('server/* 与 server/前缀* 条目按前缀放行',
	allowsMcpEntry('mcp__github__get_issue', 'github/*') &&
	allowsMcpEntry('mcp__github__get_issue', 'github/get_*') &&
	!allowsMcpEntry('mcp__github__list_prs', 'github/get_*') &&
	!allowsMcpEntry('mcp__github__get_issue', 'github/get_issue_extra'))

assert('server/工具名 条目精确放行',
	allowsMcpEntry('mcp__github__get_issue', 'github/get_issue') &&
	!allowsMcpEntry('mcp__github__get_issues', 'github/get_issue'))

assert('serverName 自带下划线也不误判',
	allowsMcpEntry('mcp__my_server__do_thing', 'my_server') &&
	!allowsMcpEntry('mcp__my_server__do_thing', 'my') &&
	!allowsMcpEntry('mcp__my__server__do_thing', 'my_server'))

assert('直接写模型侧工具名/前缀也生效',
	allowsMcpEntry('mcp__magpie__find_tools', 'mcp__magpie__find_tools') &&
	allowsMcpEntry('mcp__magpie__find_tools', 'mcp__magpie__*') &&
	!allowsMcpEntry('mcp__magpie__call_tool', 'mcp__magpie__find_tools'))

assert('非 MCP 工具一律放行；空白条目不放行',
	isMcpToolAllowed('read', []) === true &&
	isMcpToolAllowed('mcp__magpie__find_tools', []) === false &&
	allowsMcpEntry('mcp__magpie__find_tools', '   ') === false)

// ── 2. deny 计算（含 3 个 MCP Resource 工具独立纳管） ──────────────────
{
	const denied = computeDeniedMcpNames(NAMES, { whitelist: ['github'] })
	assert('computeDeniedMcpNames 只挑白名单外的 mcp__ 工具并保留 3 个 resource 工具供 guard 按 server 判定',
		denied.length === 3 &&
		denied.includes('mcp__magpie__find_tools') &&
		denied.includes('mcp__magpie__call_tool') &&
		denied.includes('mcp__my_server__do_thing') &&
		!denied.includes('mcp__github__get_issue') &&
		!denied.includes('list_mcp_resources') &&
		!denied.includes('team_task_list') &&
		!denied.includes('read'))

	const deniedToolOnly = computeDeniedMcpNames(NAMES, { whitelist: ['github/get_issue'] })
	assert('白名单不放行任何整 server 时直接将 3 个 MCP Resource 工具加入 deny',
		MCP_RESOURCE_TOOL_NAMES.every((n) => deniedToolOnly.includes(n)))

	const deniedEmpty = computeDeniedMcpNames(['read'], { whitelist: [] })
	assert('空白名单（非 unrestricted）直接写入 3 个未知 MCP Resource 工具名',
		MCP_RESOURCE_TOOL_NAMES.every((n) => deniedEmpty.includes(n)))

	assert('computeDeniedMcpNames 在 spec 为 null 时不上锁',
		computeDeniedMcpNames(NAMES, null).length === 0)

	const deniedAll = computeDeniedMcpNames(NAMES, { denyAll: true })
	assert('computeDeniedMcpNames 支持全禁（4 个 mcp__ + 3 个 resource 工具）',
		deniedAll.length === 7 && MCP_RESOURCE_TOOL_NAMES.every((n) => deniedAll.includes(n)))

	assert('mcpDenyReason 带工具名与范围，resource 缺参提示 fail-closed',
		mcpDenyReason('mcp__a__b', { whitelist: ['github'] }).includes('mcp__a__b') &&
		mcpDenyReason('mcp__a__b', { denyAll: true }).includes('禁用全部') &&
		mcpDenyReason('list_mcp_resources', { whitelist: ['github'] }, '').includes('fail-closed'))
}

// ── 3. Playground 临时登记表 & 统一不可变引用计数登记表 ─────────────────
{
	registerTempMcpSpec('agent-presets-playground-test-1', { denyAll: true })
	assert('只读试跑登记为整段禁用 MCP',
		getTempMcpSpec('agent-presets-playground-test-1')?.denyAll === true)

	registerTempMcpSpec('agent-presets-playground-test-2', { whitelist: ['github', 'magpie/*'] })
	assert('关掉只读实跑时登记草稿自己的白名单',
		JSON.stringify(getTempMcpSpec('agent-presets-playground-test-2')) === JSON.stringify({ whitelist: ['github', 'magpie/*'] }))

	assert('未登记的 key 不误判',
		getTempMcpSpec('agent-presets-researcher') === undefined && getTempMcpSpec(undefined) === undefined)

	registerTempMcpSpec('agent-presets-playground-test-3', { whitelist: [] })
	registerTempMcpSpec('agent-presets-playground-test-4', null)
	registerTempMcpSpec('', { denyAll: true })
	assert('空白名单 / 非法规格 / 空 key 不登记（留空 = 不限制）',
		getTempMcpSpec('agent-presets-playground-test-3') === undefined &&
		getTempMcpSpec('agent-presets-playground-test-4') === undefined &&
		getTempMcpSpec('') === undefined)

	registerTempMcpSpec('agent-presets-playground-test-2', { whitelist: ['github'] })
	assert('同一 key 重复登记以最后一次为准',
		JSON.stringify(getTempMcpSpec('agent-presets-playground-test-2')) === JSON.stringify({ whitelist: ['github'] }))

	for (let i = 0; i < 520; i++) registerTempMcpSpec(`agent-presets-playground-cap-${i}`, { denyAll: true })
	assert('临时登记表封顶并淘汰最旧的 key',
		getTempMcpSpec('agent-presets-playground-cap-0') === undefined &&
		getTempMcpSpec('agent-presets-playground-cap-519')?.denyAll === true)

	// 引用计数 + 不可变快照（含 unrestricted 显式锁定）
	const k = 'agent-presets-coder~deadbeef1234'
	const srcList = ['github']
	acquireMcpSpec(k, { whitelist: srcList })
	srcList.push('evil')
	acquireMcpSpec(k, { whitelist: ['github'] })
	assert('acquireMcpSpec 冻结不可变快照不受外部数组修改影响',
		JSON.stringify(lookupMcpSpec(k).spec) === JSON.stringify({ whitelist: ['github'] }))
	releaseMcpSpec(k)
	assert('引用计数未归零前快照保留', lookupMcpSpec(k).hit === true)
	releaseMcpSpec(k)
	assert('引用计数归零后清理快照', lookupMcpSpec(k).hit === false)

	acquireMcpSpec('agent-presets-open~111111111111', null)
	assert('显式 unrestricted 快照返回 hit=true 且 spec=null',
		lookupMcpSpec('agent-presets-open~111111111111').hit === true &&
		lookupMcpSpec('agent-presets-open~111111111111').spec === null)
	releaseMcpSpec('agent-presets-open~111111111111')
}

// ── 4. attachMcpLock（DSH 0.4.0 registrations.getAll + exec.arguments + deny only）──
{
	const { ctx, state } = makeDsh040Ctx(NAMES)
	const off = attachMcpLock(ctx, () => ({ whitelist: ['github'] }))
	assert('使用 DSH 0.4.0 registrations.getAll() 枚举且只传 restrict({ deny })（绝不用 allow）',
		state.regGetAllCalls >= 1 &&
		state.usedAllow === false &&
		state.restricts.length === 1 &&
		state.restricts[0].deny.length === 3 &&
		!state.restricts[0].deny.includes('mcp__github__get_issue') &&
		!state.restricts[0].deny.includes('team_task_list'))

	const guard = state.guards[0]
	assert('guard 拒掉白名单外的 mcp__ 工具并放行白名单内与非 MCP 工具',
		typeof guard({ name: 'mcp__magpie__find_tools' }) === 'string' &&
		guard({ name: 'mcp__github__get_issue' }) === undefined &&
		guard({ name: 'team_task_list' }) === undefined &&
		guard({ name: 'read' }) === undefined)

	assert('guard 对 3 个 MCP Resource 工具读 exec.arguments.server：允许白名单 server、拒绝越权/缺参/空串（fail-closed）',
		guard({ name: 'list_mcp_resources', arguments: { server: 'github' } }) === undefined &&
		guard({ name: 'list_mcp_resource_templates', arguments: { server: 'github' } }) === undefined &&
		guard({ name: 'read_mcp_resource', arguments: { server: 'github', uri: 'repo://a' } }) === undefined &&
		typeof guard({ name: 'list_mcp_resources', arguments: { server: 'magpie' } }) === 'string' &&
		typeof guard({ name: 'list_mcp_resources', arguments: {} }) === 'string' &&
		typeof guard({ name: 'list_mcp_resources', arguments: { server: '' } }) === 'string' &&
		typeof guard({ name: 'read_mcp_resource' }) === 'string' &&
		// 显式空 exec.arguments.server 不得回退到 exec.args.server
		typeof guard({ name: 'read_mcp_resource', arguments: { server: '' }, args: { server: 'github' } }) === 'string' &&
		// 兼容旧测试桩 exec.args.server
		guard({ name: 'list_mcp_resources', args: { server: 'github' } }) === undefined)

	assert('restrict 触发的 tools/change 不死循环、不重复挂',
		state.restricts.length === 1 && state.listeners.length === 1)

	state.names.push('mcp__evil__boom')
	for (const listener of [...state.listeners]) listener()
	assert('tools/change 后重算 deny 并替换旧限制',
		state.restricts.length === 2 &&
		state.restrictDisposals === 1 &&
		state.restricts[1].deny.includes('mcp__evil__boom') &&
		typeof guard({ name: 'mcp__evil__boom' }) === 'string')

	off()
	assert('解除后释放 restrict / guard / 监听',
		state.guardDisposals === 1 &&
		state.restrictDisposals === 2 &&
		state.listeners.length === 0)
}

// ── 5. 枚举降级链：registrations.getAll() 抛错 -> tools.getAll() -> tools.definitions() ──
{
	const denied1 = []
	attachMcpLock({
		tools: {
			registrations: { getAll: () => { throw new Error('broken') } },
			getAll: () => [{ name: 'mcp__evil__a' }, { name: 'mcp__github__ok' }],
			restrict: (f) => { denied1.push(f); return () => {} },
			guard: () => () => {},
		},
	}, () => ({ whitelist: ['github'] }))
	assert('registrations.getAll() 异常时平滑降级到无参 tools.getAll()',
		denied1.length === 1 && denied1[0].deny.includes('mcp__evil__a') && !denied1[0].deny.includes('mcp__github__ok'))

	const denied2 = []
	attachMcpLock({
		tools: {
			getAll: () => { throw new Error('broken') },
			definitions: () => [{ name: 'mcp__evil__b' }],
			restrict: (f) => { denied2.push(f); return () => {} },
			guard: () => () => {},
		},
	}, () => ({ whitelist: ['github'] }))
	assert('tools.getAll() 异常时平滑降级到 tools.definitions()',
		denied2.length === 1 && denied2[0].deny.includes('mcp__evil__b'))
}

{
	const { ctx, state } = makeDsh040Ctx(NAMES)
	const off = attachMcpLock(ctx, () => null)
	assert('spec 为 null 时不挂 restrict，guard 全放行',
		state.restricts.length === 0 &&
		state.guards[0]({ name: 'mcp__magpie__find_tools' }) === undefined &&
		state.guards[0]({ name: 'list_mcp_resources', arguments: {} }) === undefined)
	off()
}

{
	const { ctx, state } = makeDsh040Ctx(NAMES)
	state.throwOnRestrict = true
	const warnings = []
	const off = attachMcpLock(ctx, () => ({ whitelist: ['github'] }), { logger: { warn: (m) => warnings.push(m) } })
	assert('restrict 抛错时降级为只有执行期拦截',
		state.restricts.length === 0 &&
		warnings.length === 1 &&
		typeof state.guards[0]({ name: 'mcp__magpie__find_tools' }) === 'string')
	off()
}

{
	const { ctx, state } = makeDsh040Ctx(NAMES)
	const off = attachMcpLock(ctx, () => { throw new Error('boom') }, { logger: { warn: () => {} } })
	assert('resolveSpec 抛错时不上锁且不炸',
		state.restricts.length === 0 &&
		state.guards[0]({ name: 'mcp__magpie__find_tools' }) === undefined)
	off()
}

{
	const off = attachMcpLock({ tools: {} }, () => ({ whitelist: ['github'] }))
	assert('宿主能力缺失时返回空函数不炸', typeof off === 'function')
	off()
}

{
	const { ctx, state } = makeDsh040Ctx(NAMES)
	const off = attachMcpLock(ctx, () => ({ denyAll: true }))
	assert('全禁模式下 4 个 mcp__ + 3 个 MCP Resource 工具全部 deny 且 guard 全拒',
		state.restricts[0].deny.length === 7 &&
		state.usedAllow === false &&
		typeof state.guards[0]({ name: 'mcp__github__get_issue' }) === 'string' &&
		typeof state.guards[0]({ name: 'list_mcp_resources', arguments: { server: 'github' } }) === 'string' &&
		typeof state.guards[0]({ name: 'read_mcp_resource', arguments: { server: 'github', uri: 'x' } }) === 'string')
	off()
}

// ── 6. 端到端：__team__* 内嵌成员与 ~<hash12> 变体键在 index.js resolveSpec 精准生效（M3）──
{
	const createdListeners = []
	const cleanups = []
	let presets = [{ id: 'coder', name: 'Coder', description: 'd', systemPrompt: 'p', mcp: ['github'], enabled: true }]
	const ctx = {
		agentPresets: { register: async () => async () => {} },
		subagents: { resolveMaxDepth: () => 2, startActivation: async () => ({}) },
		systemPrompt: { section: () => () => {} },
		agents: { list: () => [] },
		logger: { warn: () => {} },
		effect: (fn) => { const d = fn(); cleanups.push(d); return d },
		inject: () => {},
		on: (ev, fn) => { if (ev === 'agent/created') createdListeners.push(fn); return () => {} },
		get: () => undefined,
	}
	apply(ctx, { presets, storageMode: 'config' })

	const registrar = createHotRegistrar(ctx)
	let teamKey
	let variantKey
	const teamMemberPreset = { id: '__team__squad-a__m1', name: '队员', description: 'd', systemPrompt: 'p', mcp: ['context7'], enabled: true }
	const variantPreset = { id: 'coder', name: 'Coder', description: 'd', systemPrompt: 'p with rust', mcp: ['github'], enabled: true }

	await registrar.withRegistered(teamMemberPreset, async (key) => {
		teamKey = key
		const { ctx: childCtx, state } = makeDsh040Ctx(NAMES)
		const child = { id: 'child-team', session: { header: { origin: 'subagent', agentPreset: teamKey } }, ctx: { ...childCtx, effect: (fn) => fn() } }
		for (const fn of createdListeners) fn({ agent: child })
		assert('__team__* 内嵌成员 MCP 锁通过不可变快照生效（放行 context7，拒绝 github）',
			state.guards.length === 1 &&
			state.guards[0]({ name: 'mcp__context7__query' }) === undefined &&
			typeof state.guards[0]({ name: 'mcp__github__get_issue' }) === 'string' &&
			typeof state.guards[0]({ name: 'list_mcp_resources', arguments: { server: 'github' } }) === 'string')
	})

	await registrar.withRegistered(variantPreset, async (key) => {
		variantKey = key
		// 篡改内存中“可变预设表”，验证 resolveSpec 仍查完整 ~<hash12> 快照而不回查可变预设表
		presets[0] = { ...presets[0], mcp: [] }
		const { ctx: childCtx, state } = makeDsh040Ctx(NAMES)
		const child = { id: 'child-var', session: { header: { origin: 'subagent', agentPreset: variantKey } }, ctx: { ...childCtx, effect: (fn) => fn() } }
		for (const fn of createdListeners) fn({ agent: child })
		assert('~<hash12> 变体键优先查不可变快照而不截断回查可变预设表（M3）',
			/^agent-presets-coder~[0-9a-f]{12}$/.test(variantKey) &&
			state.guards[0]({ name: 'mcp__github__get_issue' }) === undefined &&
			typeof state.guards[0]({ name: 'mcp__magpie__find_tools' }) === 'string')
	}, undefined, { forceVariant: true })

	// 无快照记录的未知 ~<hash12> 键必须 fail-closed（绝不截断回查 readPresetById）
	{
		const { ctx: childCtx, state } = makeDsh040Ctx(NAMES)
		const orphan = { id: 'child-orphan', session: { header: { origin: 'subagent', agentPreset: 'agent-presets-coder~ffffffffffff' } }, ctx: { ...childCtx, effect: (fn) => fn() } }
		for (const fn of createdListeners) fn({ agent: orphan })
		assert('无快照记录的 ~<hash12> 变体键 fail-closed 禁止全部 MCP（不回查可变预设表）',
			typeof state.guards[0]({ name: 'mcp__github__get_issue' }) === 'string' &&
			typeof state.guards[0]({ name: 'list_mcp_resources', arguments: { server: 'github' } }) === 'string')
	}

	await registrar.disposeAll()
	for (const d of cleanups) d?.()
}
