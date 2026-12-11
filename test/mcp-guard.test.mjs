/**
 * MCP 白名单硬锁回归测试：纯函数匹配 + attachMcpLock 行为（假 ctx/tools 桩）。
 * 用法：node test/mcp-guard.test.mjs
 */
import {
	allowsMcpEntry,
	attachMcpLock,
	computeDeniedMcpNames,
	getTempMcpSpec,
	isMcpToolAllowed,
	isMcpToolName,
	mcpDenyReason,
	registerTempMcpSpec,
} from '../src/mcp-guard.js'

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

/** 假 Agent 作用域：restrict 会像宿主一样再次触发 tools/change。 */
function makeCtx(names) {
	const state = {
		names: [...names],
		restricts: [],
		restrictDisposals: 0,
		guards: [],
		guardDisposals: 0,
		listeners: [],
		throwOnRestrict: false,
	}
	const fire = () => { for (const listener of [...state.listeners]) listener() }
	const tools = {
		definitions: () => state.names.map((name) => ({ name })),
		restrict: (filter) => {
			if (state.throwOnRestrict) throw new Error('tools.restrict() names unknown global tools "mcp__x__y"')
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

const NAMES = ['read', 'run_code', 'mcp__magpie__find_tools', 'mcp__magpie__call_tool', 'mcp__github__get_issue', 'mcp__my_server__do_thing']

// ── 1. 名字与条目匹配 ────────────────────────────────────────────────
assert('isMcpToolName 只认 mcp__ 前缀',
	isMcpToolName('mcp__a__b') && !isMcpToolName('read') && !isMcpToolName(undefined))

assert('服务器名条目放行该服务器全部工具',
	allowsMcpEntry('mcp__github__get_issue', 'github') &&
	allowsMcpEntry('mcp__github__list_prs', 'github') &&
	!allowsMcpEntry('mcp__magpie__find_tools', 'github'))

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

// ── 2. deny 计算 ─────────────────────────────────────────────────────
{
	const denied = computeDeniedMcpNames(NAMES, { whitelist: ['github'] })
	assert('computeDeniedMcpNames 只挑白名单外的 MCP 工具且去重',
		denied.length === 3 &&
		denied.includes('mcp__magpie__find_tools') &&
		denied.includes('mcp__magpie__call_tool') &&
		denied.includes('mcp__my_server__do_thing') &&
		!denied.includes('mcp__github__get_issue') &&
		!denied.includes('read'))

	assert('computeDeniedMcpNames 在 spec 为 null 时不上锁',
		computeDeniedMcpNames(NAMES, null).length === 0)

	assert('computeDeniedMcpNames 支持全禁',
		computeDeniedMcpNames(NAMES, { denyAll: true }).length === 4)

	assert('mcpDenyReason 带工具名与范围',
		mcpDenyReason('mcp__a__b', { whitelist: ['github'] }).includes('mcp__a__b') &&
		mcpDenyReason('mcp__a__b', { denyAll: true }).includes('禁用全部'))
}

// ── 3. Playground 临时预设的锁规格登记表 ─────────────────────────────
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
	assert('登记表封顶并淘汰最旧的 key',
		getTempMcpSpec('agent-presets-playground-cap-0') === undefined &&
		getTempMcpSpec('agent-presets-playground-cap-519')?.denyAll === true)
}

// ── 4. attachMcpLock：看不见 + 调不动 ────────────────────────────────
{
	const { ctx, state } = makeCtx(NAMES)
	const off = attachMcpLock(ctx, () => ({ whitelist: ['github'] }))
	assert('挂锁时按白名单挂上 restrict',
		state.restricts.length === 1 &&
		state.restricts[0].deny.length === 3 &&
		!state.restricts[0].deny.includes('mcp__github__get_issue'))

	const guard = state.guards[0]
	assert('guard 拒掉白名单外的 MCP 工具',
		typeof guard({ name: 'mcp__magpie__find_tools' }) === 'string')
	assert('guard 放行白名单内与非 MCP 工具',
		guard({ name: 'mcp__github__get_issue' }) === undefined &&
		guard({ name: 'read' }) === undefined)

	// 限制自身会再次触发 tools/change：不能死循环，也不能重复挂。
	assert('restrict 触发的 tools/change 不死循环、不重复挂',
		state.restricts.length === 1 && state.listeners.length === 1)

	// 后连上的 MCP 服务器：重算后补进 deny。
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

{
	const { ctx, state } = makeCtx(NAMES)
	const off = attachMcpLock(ctx, () => null)
	assert('spec 为 null 时不挂 restrict，guard 全放行',
		state.restricts.length === 0 &&
		state.guards[0]({ name: 'mcp__magpie__find_tools' }) === undefined)
	off()
}

{
	const { ctx, state } = makeCtx(NAMES)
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
	const { ctx, state } = makeCtx(NAMES)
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
	const { ctx, state } = makeCtx(NAMES)
	const off = attachMcpLock(ctx, () => ({ denyAll: true }))
	assert('全禁模式下所有 MCP 工具都被 deny 且 guard 全拒',
		state.restricts[0].deny.length === 4 &&
		typeof state.guards[0]({ name: 'mcp__github__get_issue' }) === 'string')
	off()
}
