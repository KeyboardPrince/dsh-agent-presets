/**
 * 预设 MCP 白名单的运行时硬锁：看不见（tools.restrict({ deny })）+ 调不动（tools.guard）。
 *
 * 背景：预设 `mcp` 字段原先只在 persona 前缀里写一句「仅允许使用以下已授权的
 * MCP Server」，属于提示词层面的软约束；宿主把 MCP 工具注册成全局
 * `mcp__<serverName>__<rawName>`，同时默认挂载 3 个非 `mcp__` 前缀的
 * MCP Resource 工具（`list_mcp_resources` / `list_mcp_resource_templates` /
 * `read_mcp_resource`）。
 *
 * 这里补两层运行时硬锁，全部只用宿主公开的 ToolsService 能力，不改宿主：
 * - `ctx.tools.restrict({ deny })`：把白名单外的全局 MCP 工具（以及无授权 server
 *   时的 3 个 MCP Resource 工具）从该 Agent 的工具清单里删掉；**永远只用 deny，
 *   绝不用 allow**，避免误杀宿主动态授予的 `team_task_*` 工具；
 * - `ctx.tools.guard(fn)`：执行前最后一道判定，兜住动态连接/祖先作用域注册的
 *   MCP 工具，以及对 3 个 MCP Resource 工具按 `exec.arguments?.server` 做 fail-closed 校验。
 *
 * 匹配语义与 `src/config.js` 的 mcp 校验保持一致：条目可以是服务器名
 * （`github`）、服务器通配（`github/*`）、工具名或工具前缀（`github/get_*`），
 * 也可以直接写模型侧工具名/前缀（`mcp__github__get_*`）。
 *
 * @module dsh-agent-presets/mcp-guard
 */

/** 宿主 MCP 工具的模型侧名字前缀（`mcp__<serverName>__<rawName>`）。 */
export const MCP_TOOL_PREFIX = 'mcp__'

/** 宿主 `dsh-mcp-resources` 固定注册的 3 个非 `mcp__` 前缀 MCP Resource 工具名。 */
export const MCP_RESOURCE_TOOL_NAMES = Object.freeze([
	'list_mcp_resources',
	'list_mcp_resource_templates',
	'read_mcp_resource',
])
export const MCP_RESOURCE_TOOLS = new Set(MCP_RESOURCE_TOOL_NAMES)

/**
 * 判断一个工具名是否属于 `mcp__` 前缀的 MCP 工具。
 *
 * @param name - 模型侧工具名。
 */
export function isMcpToolName(name) {
	return typeof name === 'string' && name.startsWith(MCP_TOOL_PREFIX)
}

/**
 * 判断一个工具名是否属于固定的 3 个 MCP Resource 工具。
 *
 * @param name - 模型侧工具名。
 */
export function isMcpResourceToolName(name) {
	return typeof name === 'string' && MCP_RESOURCE_TOOLS.has(name)
}

/**
 * 单条白名单条目是否放行某个 `mcp__` 工具名。
 *
 * @param toolName - 模型侧工具名（只有 MCP 工具才会走到这里）。
 * @param entry - 白名单条目。
 */
export function allowsMcpEntry(toolName, entry) {
	if (typeof entry !== 'string') return false
	const trimmed = entry.trim()
	if (trimmed === '') return false
	// 直接写模型侧工具名 / 前缀：mcp__github__get_*
	if (trimmed.startsWith(MCP_TOOL_PREFIX)) {
		return trimmed.endsWith('*')
			? toolName.startsWith(trimmed.slice(0, -1))
			: toolName === trimmed
	}
	const slash = trimmed.indexOf('/')
	if (slash === -1) return toolName.startsWith(`${MCP_TOOL_PREFIX}${trimmed}__`)
	const server = trimmed.slice(0, slash)
	const raw = trimmed.slice(slash + 1)
	const prefix = `${MCP_TOOL_PREFIX}${server}__`
	if (!toolName.startsWith(prefix)) return false
	const rest = toolName.slice(prefix.length)
	return raw.endsWith('*') ? rest.startsWith(raw.slice(0, -1)) : rest === raw
}

/**
 * 预编译白名单匹配表（按数组引用 WeakMap 缓存，避免每次工具调用重复 trim / slice / 拼前缀）。
 *
 * @type {WeakMap<string[], { exact: Set<string>, prefixes: string[], resourceServers: Set<string>, resourceAllowAll: boolean }>}
 */
const compiledWhitelistCache = new WeakMap()

function compileWhitelist(whitelist) {
	const cached = compiledWhitelistCache.get(whitelist)
	if (cached) return cached
	const exact = new Set()
	const prefixSet = new Set()
	const resourceServers = new Set()
	let resourceAllowAll = false
	for (let i = 0; i < whitelist.length; i++) {
		const entry = whitelist[i]
		if (typeof entry !== 'string') continue
		const trimmed = entry.trim()
		if (trimmed === '') continue
		if (trimmed === '*' || trimmed === 'mcp__*' || trimmed === 'mcp__*__*') {
			resourceAllowAll = true
			prefixSet.add(MCP_TOOL_PREFIX)
			continue
		}
		if (trimmed.startsWith(MCP_TOOL_PREFIX)) {
			if (trimmed.endsWith('*')) {
				const base = trimmed.slice(0, -1)
				prefixSet.add(base)
				// 仅当形如 `mcp__<server>__*` 授权整个 server 时才放行对应 resource 工具
				if (base.endsWith('__')) {
					const srv = base.slice(MCP_TOOL_PREFIX.length, -2)
					if (srv !== '') resourceServers.add(srv)
				}
			} else {
				exact.add(trimmed)
			}
			continue
		}
		const slash = trimmed.indexOf('/')
		if (slash === -1) {
			prefixSet.add(`${MCP_TOOL_PREFIX}${trimmed}__`)
			resourceServers.add(trimmed)
			continue
		}
		const server = trimmed.slice(0, slash)
		const raw = trimmed.slice(slash + 1)
		const prefix = `${MCP_TOOL_PREFIX}${server}__`
		if (raw === '*' && server !== '') {
			prefixSet.add(prefix)
			resourceServers.add(server)
		} else if (raw.endsWith('*')) {
			prefixSet.add(prefix + raw.slice(0, -1))
		} else {
			exact.add(prefix + raw)
		}
	}
	const compiled = { exact, prefixes: [...prefixSet], resourceServers, resourceAllowAll }
	compiledWhitelistCache.set(whitelist, compiled)
	return compiled
}

function matchesCompiledWhitelist(toolName, compiled) {
	if (compiled.exact.has(toolName)) return true
	const prefixes = compiled.prefixes
	for (let i = 0; i < prefixes.length; i++) {
		if (toolName.startsWith(prefixes[i])) return true
	}
	return false
}

function allowsAnyResourceServer(compiled) {
	return Boolean(compiled && (compiled.resourceAllowAll || compiled.resourceServers.size > 0))
}

/**
 * 某个 MCP 工具是否在白名单内。非 `mcp__` 工具不在此函数内判断（resource 工具走 `isMcpServerAllowed`）。
 *
 * @param toolName - 模型侧工具名。
 * @param whitelist - 预设 mcp 白名单。
 */
export function isMcpToolAllowed(toolName, whitelist) {
	if (!isMcpToolName(toolName)) return true
	if (!Array.isArray(whitelist) || whitelist.length === 0) return false
	return matchesCompiledWhitelist(toolName, compileWhitelist(whitelist))
}

/**
 * 某个 MCP Resource 的目标 `server` 是否在白名单内（fail-closed：缺参/空串一律拒绝）。
 *
 * 仅整 server 授权条目（`github` / `github/*` / `mcp__github__*` / `*`）放行对应 server；
 * 仅授权单工具的条目（如 `github/get_issue`）不会放大为整 server 资源读取权限。
 *
 * @param serverName - `exec.arguments.server`。
 * @param whitelist - 预设 mcp 白名单。
 */
export function isMcpServerAllowed(serverName, whitelist) {
	if (typeof serverName !== 'string') return false
	const srv = serverName.trim()
	if (srv === '') return false
	if (!Array.isArray(whitelist) || whitelist.length === 0) return false
	const compiled = compileWhitelist(whitelist)
	return compiled.resourceAllowAll || compiled.resourceServers.has(srv)
}

/**
 * 计算需要从工具清单里删掉的 MCP 工具名（独立纳管 3 个 MCP Resource 工具）。
 *
 * @param names - 当前可见的工具名清单（取全局视图，避免自己挂的限制反过来影响结果）。
 * @param spec - `{ whitelist }` 或 `{ denyAll: true }`；null 表示不上锁。
 * @returns 需要 deny 的名字数组（已去重）。
 */
export function computeDeniedMcpNames(names, spec) {
	if (!spec) return []
	const list = Array.isArray(names) ? names : []
	const denyAll = spec.denyAll === true
	const compiled = !denyAll && Array.isArray(spec.whitelist) && spec.whitelist.length > 0
		? compileWhitelist(spec.whitelist)
		: null
	const denied = new Set()

	// 独立纳管 3 个固定 MCP Resource 工具：不受 `isMcpToolName` 过滤影响。
	// 当 denyAll 或白名单不放行任何 server 时直接写入 deny（DSH 0.4.0 restrict({ deny }) 接受未知名）。
	if (denyAll || !allowsAnyResourceServer(compiled)) {
		for (let i = 0; i < MCP_RESOURCE_TOOL_NAMES.length; i++) {
			denied.add(MCP_RESOURCE_TOOL_NAMES[i])
		}
	}

	for (let i = 0; i < list.length; i++) {
		const name = list[i]
		if (typeof name !== 'string' || !isMcpToolName(name)) continue
		if (denyAll) { denied.add(name); continue }
		if (!compiled || !matchesCompiledWhitelist(name, compiled)) denied.add(name)
	}
	return [...denied]
}

/**
 * 生成拒绝原因（给模型看）。
 *
 * @param toolName - 被拒的工具名。
 * @param spec - 锁规格。
 * @param server - 可选，MCP Resource 工具传入的 server 参数。
 */
export function mcpDenyReason(toolName, spec, server) {
	const scope = spec?.denyAll === true
		? '本次运行已禁用全部 MCP 工具'
		: `允许范围：${(spec?.whitelist ?? []).join(', ') || '(空)'}`
	if (isMcpResourceToolName(toolName)) {
		const detail = typeof server === 'string' && server.trim() !== ''
			? `server=${JSON.stringify(server.trim())}`
			: '缺少有效 server 参数（fail-closed 拒绝）'
		return `预设 MCP 白名单未授权该资源工具（${toolName}，${detail}）。${scope}。`
	}
	return `预设 MCP 白名单未授权该工具（${toolName}）。${scope}。`
}

// ── 统一不可变 MCP 锁规格登记表（按完整 definition.id 索引） ──────────
// 1. leasedSpecs：随 hot-registrar 租约生命周期管理（带引用计数，活跃期间永不淘汰），
//    覆盖普通预设、__team__* 内嵌成员与 ~<hash12> 派生变体键；
//    即使留空（unrestricted），也会显式记录 `{ unrestricted: true }` 冻结快照，
//    防止热编辑后旧子会话回退读取可变预设表。
// 2. tempSpecs：Playground 等一次性临时 key（无显式 release，FIFO 封顶 500 防泄漏）。
const leasedSpecs = new Map()
const tempSpecs = new Map()
const TEMP_SPEC_LIMIT = 500

function freezeMcpSpec(spec, options = {}) {
	if (!spec || typeof spec !== 'object') {
		return options.allowUnrestricted ? Object.freeze({ unrestricted: true }) : null
	}
	if (spec.unrestricted === true) {
		return options.allowUnrestricted ? Object.freeze({ unrestricted: true }) : null
	}
	if (spec.denyAll === true) {
		return Object.freeze({ denyAll: true })
	}
	if (Array.isArray(spec.whitelist)) {
		const whitelist = spec.whitelist.filter((entry) => typeof entry === 'string' && entry.trim() !== '')
		if (whitelist.length > 0) {
			return Object.freeze({ whitelist: Object.freeze([...whitelist]) })
		}
		return options.allowUnrestricted ? Object.freeze({ unrestricted: true }) : null
	}
	return options.allowUnrestricted ? Object.freeze({ unrestricted: true }) : null
}

/** 从预设对象构造不可变锁规格；兼容未设 mcpMode 的老配置（留空 = 不限制）。 */
export function buildPresetMcpSpec(preset) {
	const whitelist = Array.isArray(preset?.mcp)
		? preset.mcp.filter((entry) => typeof entry === 'string' && entry.trim() !== '')
		: []
	const mode = preset?.mcpMode
	if (mode === 'none') {
		return Object.freeze({ denyAll: true })
	}
	if (mode === 'unrestricted') {
		return Object.freeze({ unrestricted: true })
	}
	if (mode === 'allowlist') {
		if (whitelist.length > 0) {
			return Object.freeze({ whitelist: Object.freeze([...whitelist]) })
		}
		// fail-closed：显式选择仅白名单但白名单为空时禁用全部 MCP。
		return Object.freeze({ denyAll: true })
	}
	if (whitelist.length > 0) {
		return Object.freeze({ whitelist: Object.freeze([...whitelist]) })
	}
	return Object.freeze({ unrestricted: true })
}

/**
 * 为租约托管的完整 `definition.id` 登记/递增不可变 MCP 锁规格引用计数。
 *
 * @param key - 完整 `definition.id`（含 `__team__*`、`~<hash12>` 等）。
 * @param spec - `{ denyAll: true }` / `{ whitelist }` / `{ unrestricted: true }` / null。
 */
export function acquireMcpSpec(key, spec) {
	if (typeof key !== 'string' || key === '') return
	const frozen = freezeMcpSpec(spec, { allowUnrestricted: true })
	const existing = leasedSpecs.get(key)
	if (existing) {
		existing.refs += 1
		existing.spec = frozen
		return
	}
	leasedSpecs.set(key, { spec: frozen, refs: 1 })
}

/**
 * 递减租约托管 `definition.id` 的不可变 MCP 锁规格引用计数，归零时移除。
 *
 * @param key - 完整 `definition.id`。
 */
export function releaseMcpSpec(key) {
	if (typeof key !== 'string' || key === '') return
	const existing = leasedSpecs.get(key)
	if (!existing) return
	existing.refs -= 1
	if (existing.refs <= 0) leasedSpecs.delete(key)
}

/**
 * 登记某个临时预设 key 的 MCP 锁规格（Playground 等一次性键使用）。
 *
 * @param key - 注册到宿主的预设 key（Playground 临时 key）。
 * @param spec - `{ denyAll: true }` 或 `{ whitelist: string[] }`；空白名单 / 非法值不登记（留空 = 不限制）。
 */
export function registerTempMcpSpec(key, spec) {
	if (typeof key !== 'string' || key === '') return
	const normalized = freezeMcpSpec(spec, { allowUnrestricted: false })
	if (!normalized) return
	tempSpecs.delete(key)
	tempSpecs.set(key, normalized)
	while (tempSpecs.size > TEMP_SPEC_LIMIT) {
		const oldest = tempSpecs.keys().next().value
		tempSpecs.delete(oldest)
	}
}

/**
 * 查询完整 `definition.id` 对应的不可变 MCP 锁规格快照（先查租约表，再查临时表）。
 *
 * @param key - 完整 `definition.id`。
 * @returns `{ hit: false }` 或 `{ hit: true, spec: null | { denyAll: true } | { whitelist: readonly string[] } }`。
 */
export function lookupMcpSpec(key) {
	if (typeof key !== 'string' || key === '') return { hit: false }
	const leased = leasedSpecs.get(key)
	if (leased) {
		return {
			hit: true,
			spec: leased.spec?.unrestricted === true ? null : leased.spec,
		}
	}
	const temp = tempSpecs.get(key)
	if (temp) {
		return {
			hit: true,
			spec: temp.unrestricted === true ? null : temp,
		}
	}
	return { hit: false }
}

/**
 * 取某个临时/租约预设 key 登记的 MCP 锁规格（向后兼容接口）。
 *
 * @param key - 预设 key。
 * @returns 已登记且受限的规格；未登记或明确 unrestricted 返回 undefined。
 */
export function getTempMcpSpec(key) {
	const found = lookupMcpSpec(key)
	if (!found.hit || found.spec === null) return undefined
	return found.spec
}

function extractToolNames(list) {
	const out = []
	for (let i = 0; i < list.length; i++) {
		const item = list[i]
		if (typeof item === 'string') out.push(item)
		else if (typeof item?.name === 'string') out.push(item.name)
	}
	return out
}

/**
 * 按序降级枚举宿主可见工具名（全部包 try/catch）：
 * 1. `tools.registrations?.getAll?.()`（DSH 0.4.0 真实契约，返回定义对象数组）
 * 2. 无参 `tools.getAll?.()`
 * 3. `tools.definitions?.()`（兼容老版本）
 */
function readVisibleToolNames(tools) {
	if (!tools || typeof tools !== 'object') return []
	if (typeof tools.registrations?.getAll === 'function') {
		try {
			const res = tools.registrations.getAll()
			if (Array.isArray(res)) return extractToolNames(res)
		} catch { /* fallback */ }
	}
	if (typeof tools.getAll === 'function') {
		try {
			const res = tools.getAll()
			if (Array.isArray(res)) return extractToolNames(res)
		} catch { /* fallback */ }
	}
	if (typeof tools.definitions === 'function') {
		try {
			const res = tools.definitions()
			if (Array.isArray(res)) return extractToolNames(res)
		} catch { /* fallback */ }
	}
	return []
}

function readResourceServerArg(exec) {
	if (exec?.arguments && typeof exec.arguments === 'object' && 'server' in exec.arguments) {
		return exec.arguments.server
	}
	if (exec?.args && typeof exec.args === 'object' && 'server' in exec.args) {
		return exec.args.server
	}
	return undefined
}

/**
 * 给一个 Agent 作用域挂上 MCP 硬锁。
 *
 * 生命周期由调用方托管（通常包在 `agentCtx.effect` 里）；返回的函数解除
 * restrict / guard / tools/change 监听。
 *
 * @param agentCtx - Agent 自己的作用域上下文（restrict 必须在有作用域的 ctx 上调用）。
 * @param resolveSpec - 每次判定时解析锁规格：`{ whitelist }` / `{ denyAll: true }` / null（不上锁）。
 * @param options - `{ logger }`，可见性限制失败时告警。
 * @returns 解除函数；宿主能力缺失时返回空函数。
 */
export function attachMcpLock(agentCtx, resolveSpec, options = {}) {
	const tools = agentCtx?.tools
	if (typeof tools?.guard !== 'function' || typeof resolveSpec !== 'function') return () => {}
	const logger = options.logger
	let disposed = false
	let reapplying = false
	let appliedKey = null
	let disposeRestrict = null
	let warned = false

	const safeResolve = () => {
		try {
			return resolveSpec() ?? null
		} catch (error) {
			if (!warned) {
				warned = true
				logger?.warn?.(`agent-presets: 解析 MCP 锁规格失败：${String(error?.message ?? error)}`)
			}
			return null
		}
	}

	const collectDenied = (spec) => {
		try {
			const names = readVisibleToolNames(tools)
			return computeDeniedMcpNames(names, spec)
		} catch {
			return computeDeniedMcpNames([], spec)
		}
	}

	// restrict 自身会再次触发 tools/change：重入锁 + 上次结果比对，避免死循环。
	const applyVisibility = () => {
		if (disposed || reapplying) return
		const spec = safeResolve()
		if (!spec) {
			if (appliedKey === '' || appliedKey === null) {
				appliedKey = ''
				return
			}
			reapplying = true
			try {
				if (disposeRestrict) {
					try { disposeRestrict() } catch { /* ignore */ }
					disposeRestrict = null
				}
				appliedKey = ''
			} finally {
				reapplying = false
			}
			return
		}
		const deny = collectDenied(spec)
		const key = deny.length === 0 ? '' : deny.slice().sort().join('\0')
		if (key === appliedKey) return
		reapplying = true
		try {
			if (disposeRestrict) {
				try { disposeRestrict() } catch { /* ignore */ }
				disposeRestrict = null
			}
			appliedKey = null
			// 永远只传 { deny }，绝不使用 allow（M10：避免屏蔽宿主动态授予的 team_task_*）。
			if (deny.length > 0 && typeof tools.restrict === 'function') {
				disposeRestrict = tools.restrict({ deny })
			}
			appliedKey = key
		} catch (error) {
			// 名字不在该作用域的全局视图里会抛错；执行期 guard 仍然兜底，不影响安全性。
			logger?.warn?.(`agent-presets: MCP 可见性限制失败（仍保留执行期拦截）：${String(error?.message ?? error)}`)
		} finally {
			reapplying = false
		}
	}

	let offGuard = null
	let offChange = null
	try {
		offGuard = tools.guard((exec) => {
			// 先判工具名：非 MCP 且非 MCP Resource 工具零分配直接放行。
			const name = exec?.name
			const isMcp = isMcpToolName(name)
			const isResource = !isMcp && isMcpResourceToolName(name)
			if (!isMcp && !isResource) return undefined
			const spec = safeResolve()
			if (!spec) return undefined
			if (spec.denyAll === true) return mcpDenyReason(name, spec)
			if (isResource) {
				const server = readResourceServerArg(exec)
				if (typeof server !== 'string' || server.trim() === '' || !isMcpServerAllowed(server, spec.whitelist)) {
					return mcpDenyReason(name, spec, server)
				}
				return undefined
			}
			if (isMcpToolAllowed(name, spec.whitelist)) return undefined
			return mcpDenyReason(name, spec)
		})
	} catch (error) {
		logger?.warn?.(`agent-presets: 挂 MCP 执行期拦截失败：${String(error?.message ?? error)}`)
		return () => {}
	}

	try {
		offChange = typeof agentCtx.on === 'function' ? agentCtx.on('tools/change', () => { applyVisibility() }) : null
	} catch {
		offChange = null
	}

	applyVisibility()

	return () => {
		if (disposed) return
		disposed = true
		try { offChange?.() } catch { /* ignore */ }
		try { offGuard?.() } catch { /* ignore */ }
		try { disposeRestrict?.() } catch { /* ignore */ }
		disposeRestrict = null
	}
}
