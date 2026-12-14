/**
 * 预设 MCP 白名单的运行时硬锁：看不见（tools.restrict）+ 调不动（tools.guard）。
 *
 * 背景：预设 `mcp` 字段原先只在 persona 前缀里写一句「仅允许使用以下已授权的
 * MCP Server」，属于提示词层面的软约束；宿主把 MCP 工具注册成全局
 * `mcp__<serverName>__<rawName>`，子智能体照样看得见、也调得动。
 *
 * 这里补两层运行时硬锁，全部只用宿主公开的 ToolsService 能力，不改宿主：
 * - `ctx.tools.restrict({ deny })`：把白名单外的全局 MCP 工具从该 Agent 的
 *   工具清单里删掉（模型看不见，也不会浪费 token 去试）；
 * - `ctx.tools.guard(fn)`：执行前最后一道判定，兜住「限制挂上之后才连上的
 *   MCP 服务器」「祖先作用域里注册的 MCP 工具」这类 restrict 覆盖不到的名字。
 *
 * 匹配语义与 `src/config.js` 的 mcp 校验保持一致：条目可以是服务器名
 * （`github`）、服务器通配（`github/*`）、工具名或工具前缀（`github/get_*`），
 * 也可以直接写模型侧工具名/前缀（`mcp__github__get_*`）。一律正向匹配前缀，
 * 不反推 serverName，因此 serverName 自带下划线也不会有歧义。
 *
 * @module dsh-agent-presets/mcp-guard
 */

/** 宿主 MCP 工具的模型侧名字前缀（`mcp__<serverName>__<rawName>`）。 */
export const MCP_TOOL_PREFIX = 'mcp__'

/**
 * 判断一个工具名是否属于 MCP 工具。
 *
 * @param name - 模型侧工具名。
 */
export function isMcpToolName(name) {
	return typeof name === 'string' && name.startsWith(MCP_TOOL_PREFIX)
}

/**
 * 单条白名单条目是否放行某个工具名。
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
 * @type {WeakMap<string[], { exact: Set<string>, prefixes: string[] }>}
 */
const compiledWhitelistCache = new WeakMap()

function compileWhitelist(whitelist) {
	const cached = compiledWhitelistCache.get(whitelist)
	if (cached) return cached
	const exact = new Set()
	const prefixSet = new Set()
	for (let i = 0; i < whitelist.length; i++) {
		const entry = whitelist[i]
		if (typeof entry !== 'string') continue
		const trimmed = entry.trim()
		if (trimmed === '') continue
		if (trimmed.startsWith(MCP_TOOL_PREFIX)) {
			if (trimmed.endsWith('*')) prefixSet.add(trimmed.slice(0, -1))
			else exact.add(trimmed)
			continue
		}
		const slash = trimmed.indexOf('/')
		if (slash === -1) {
			prefixSet.add(`${MCP_TOOL_PREFIX}${trimmed}__`)
			continue
		}
		const server = trimmed.slice(0, slash)
		const raw = trimmed.slice(slash + 1)
		const prefix = `${MCP_TOOL_PREFIX}${server}__`
		if (raw.endsWith('*')) prefixSet.add(prefix + raw.slice(0, -1))
		else exact.add(prefix + raw)
	}
	const compiled = { exact, prefixes: [...prefixSet] }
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

/**
 * 某个 MCP 工具是否在白名单内。非 MCP 工具一律放行（本模块只管 MCP）。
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
 * 计算需要从工具清单里删掉的 MCP 工具名。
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
 */
export function mcpDenyReason(toolName, spec) {
	const scope = spec?.denyAll === true
		? '本次运行已禁用全部 MCP 工具'
		: `允许范围：${(spec?.whitelist ?? []).join(', ') || '(空)'}`
	return `预设 MCP 白名单未授权该工具（${toolName}）。${scope}。`
}

// ── Playground 试跑的临时预设：进程内锁规格登记表 ─────────────────────
// 临时预设 key 不落在预设存储里，agent/created 时查不到它的 mcp 字段；这里用
// 一张进程内小表登记「这个 key 该用什么锁规格」：只读试跑整段禁用 MCP，关掉
// 只读实跑则沿用草稿自己的白名单（否则提示词声称禁止、运行时却没拦）。
const tempSpecs = new Map()
const TEMP_SPEC_LIMIT = 500

/**
 * 登记某个临时预设 key 的 MCP 锁规格。
 *
 * @param key - 注册到宿主的预设 key（Playground 临时 key）。
 * @param spec - `{ denyAll: true }` 或 `{ whitelist: string[] }`；空白名单 / 非法值不登记（留空 = 不限制）。
 */
export function registerTempMcpSpec(key, spec) {
	if (typeof key !== 'string' || key === '') return
	if (!spec || typeof spec !== 'object') return
	let normalized = null
	if (spec.denyAll === true) {
		normalized = { denyAll: true }
	} else if (Array.isArray(spec.whitelist)) {
		const whitelist = spec.whitelist.filter((entry) => typeof entry === 'string')
		if (whitelist.length > 0) normalized = { whitelist }
	}
	if (!normalized) return
	tempSpecs.delete(key)
	tempSpecs.set(key, normalized)
	// 试跑是一次性的，key 永不复用；封顶防长期运行无限增长（Map 保插入序，淘汰最旧的）。
	while (tempSpecs.size > TEMP_SPEC_LIMIT) {
		const oldest = tempSpecs.keys().next().value
		tempSpecs.delete(oldest)
	}
}

/**
 * 取某个临时预设 key 登记的 MCP 锁规格。
 *
 * @param key - 预设 key。
 * @returns 已登记的规格；未登记返回 undefined，调用方继续按常规预设解析。
 */
export function getTempMcpSpec(key) {
	return typeof key === 'string' ? tempSpecs.get(key) : undefined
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

	const collectDeniedFromDefinitions = (spec) => {
		try {
			const definitions = typeof tools.definitions === 'function' ? tools.definitions() : null
			if (!definitions) return []
			const denyAll = spec.denyAll === true
			const compiled = !denyAll && Array.isArray(spec.whitelist) && spec.whitelist.length > 0
				? compileWhitelist(spec.whitelist)
				: null
			const denied = new Set()
			for (const definition of definitions) {
				const name = definition?.name
				if (typeof name !== 'string' || !isMcpToolName(name)) continue
				if (denyAll || !compiled || !matchesCompiledWhitelist(name, compiled)) {
					denied.add(name)
				}
			}
			return denied.size > 0 ? [...denied] : []
		} catch {
			return []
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
		const deny = collectDeniedFromDefinitions(spec)
		const key = deny.length === 0 ? '' : deny.slice().sort().join('\0')
		if (key === appliedKey) return
		reapplying = true
		try {
			if (disposeRestrict) {
				try { disposeRestrict() } catch { /* ignore */ }
				disposeRestrict = null
			}
			appliedKey = null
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
			// 先判工具名前缀：90%+ 非 MCP 内置工具零分配直接放行，不再查询预设与白名单。
			const name = exec?.name
			if (!isMcpToolName(name)) return undefined
			const spec = safeResolve()
			if (!spec) return undefined
			if (spec.denyAll !== true && isMcpToolAllowed(name, spec.whitelist)) return undefined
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
