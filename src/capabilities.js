/**
 * 宿主能力动态发现（Capability Discovery）。
 *
 * 安全探测当前 DSH 宿主的运行平台、已注册工具和已接入 MCP Server 清单，
 * 让面板和 AI 工具无需硬编码即可感知宿主真实能力。
 *
 * MCP Server 多源合并（只读，不接触密钥/URL/Token 等敏感字段）：
 * 1. 可选 `ctx.get('mcp')` 服务；
 * 2. 实时 `ctx.get('configEditor').configuration()` 中的 `@deepseek-ai/dsh-mcp-client` 等 MCP 插件项；
 * 3. 全局 `ctx.get('tools')` 与活跃根 Agent 工具注册表中的 MCP 命名空间工具（支持 `mcp__<server>__<tool>`、`mcp_<server>__<tool>`、`<server>__<tool>`）；
 * 4. 真实宿主环境下只读兜底扫描 `~/.dsh/profiles/<profile>/cordis*.yml` 与 `.dsh/mcp.json`。
 *
 * @module dsh-agent-presets/capabilities
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { KNOWN_TOOLS } from './config.js'
import { safeProp } from './models.js'

function safeGet(ctx, name) {
	if (!ctx || typeof ctx.get !== 'function') return undefined
	try {
		return ctx.get(name)
	} catch {
		return undefined
	}
}

const SAFE_SERVER_ID = /^[A-Za-z0-9._-]+$/

function stripYamlQuotes(text) {
	if (typeof text !== 'string') return ''
	const s = text.trim()
	if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
		try {
			return JSON.parse(s)
		} catch {
			return s.slice(1, -1)
		}
	}
	if (s.startsWith('\'') && s.endsWith('\'') && s.length >= 2) {
		return s.slice(1, -1).replace(/''/g, '\'')
	}
	// 去除未加引号值末尾的行内注释（如 `magpie # comment`）
	const hashIdx = s.indexOf(' #')
	return (hashIdx >= 0 ? s.slice(0, hashIdx) : s).trim()
}

function isDirEntry(parentDir, entry) {
	if (entry.isDirectory()) return true
	if (entry.isFile()) return false
	try {
		return statSync(join(parentDir, entry.name)).isDirectory()
	} catch {
		return false
	}
}

/** 合并一条 MCP Server 记录到目标 Map（保留更丰富的 transport 与 toolCount）。 */
function mergeMcpServer(mcpMap, info) {
	const rawId = typeof info?.id === 'string' ? info.id.trim() : ''
	if (!rawId || !SAFE_SERVER_ID.test(rawId)) return
	const existing = mcpMap.get(rawId)
	if (existing) {
		if (!existing.name || existing.name === existing.id) {
			if (typeof info.name === 'string' && info.name.trim()) existing.name = info.name.trim()
		}
		if (!existing.transport && typeof info.transport === 'string' && info.transport.trim()) {
			existing.transport = info.transport.trim()
		}
		if (typeof info.toolCount === 'number' && info.toolCount > 0) {
			existing.toolCount = Math.max(existing.toolCount ?? 0, info.toolCount)
		}
		return
	}
	const entry = {
		id: rawId,
		name: (typeof info.name === 'string' && info.name.trim()) || rawId,
		toolCount: typeof info.toolCount === 'number' ? info.toolCount : undefined,
	}
	if (typeof info.transport === 'string' && info.transport.trim()) {
		entry.transport = info.transport.trim()
	}
	mcpMap.set(rawId, entry)
}

/**
 * 从工具名或工具对象解析 MCP Server 名称。
 * 支持：
 * - `item.serverName` / `item.mcpServer`
 * - `mcp__<server>__<tool>`（如 `mcp__magpie__context7__query-docs`）
 * - `mcp_<server>__<tool>`（如 `mcp_context7__query_docs`）
 * - `<server>__<tool>`（如 `github__list_issues`）
 */
export function extractMcpServerFromTool(item) {
	if (item && typeof item === 'object') {
		const explicit = item.serverName ?? item.mcpServer ?? item.server
		if (typeof explicit === 'string' && explicit.trim() !== '') {
			return explicit.trim()
		}
	}
	const name = typeof item === 'string' ? item : item?.name
	if (typeof name !== 'string' || !name.includes('__')) return null
	const parts = name.split('__')
	if (parts.length >= 3 && parts[0].toLowerCase() === 'mcp') {
		const srv = parts[1].trim()
		return srv && SAFE_SERVER_ID.test(srv) ? srv : null
	}
	const first = parts[0].trim()
	if (!first || first.startsWith('_')) return null
	const stripped = first.startsWith('mcp_') ? first.slice(4) : first
	if (!stripped || stripped.toLowerCase() === 'mcp') return null
	return SAFE_SERVER_ID.test(stripped) ? stripped : null
}

/** 从工具服务对象（兼容多种 Cordis / DSH 注册表接口形态）安全读取工具清单（零闭包数组分配）。 */
function collectToolsFromService(toolsService) {
	if (!toolsService || typeof toolsService !== 'object') return []
	const tryExtract = (res) => {
		if (!res) return null
		if (Array.isArray(res)) return res.length > 0 ? res : null
		if (typeof res[Symbol.iterator] === 'function') {
			const arr = [...res]
			return arr.length > 0 ? arr : null
		}
		return null
	}
	for (const method of ['list', 'all', 'definitions', 'getAll', 'values']) {
		try {
			if (typeof toolsService[method] !== 'function') continue
			const arr = tryExtract(toolsService[method]())
			if (arr) return arr
		} catch { /* try next */ }
	}
	for (const prop of ['entries', 'tools', 'map', 'registry']) {
		try {
			const val = toolsService[prop]
			if (!val) continue
			const arr = val instanceof Map ? [...val.values()] : (Array.isArray(val) ? val : null)
			if (arr && arr.length > 0) return arr
		} catch { /* try next */ }
	}
	try {
		if (typeof toolsService[Symbol.iterator] === 'function') {
			const arr = [...toolsService]
			if (arr.length > 0) return arr
		}
	} catch { /* ignore */ }
	return []
}

/** 递归检查 `configEditor.configuration()` 返回的插件条目，提取启用的 MCP Client 插件。 */
function collectMcpFromConfigRows(rows, mcpMap) {
	if (!Array.isArray(rows)) return
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		if (Array.isArray(row.insert)) {
			collectMcpFromConfigRows(row.insert, mcpMap)
			continue
		}
		const pluginName = row?.entry?.options?.name ?? row?.entry?.name ?? row?.name
		const pluginId = row?.entry?.options?.id ?? row?.entry?.id ?? row?.id
		const disabled =
			row?.entry?.options?.disabled === true ||
			row?.entry?.disabled === true ||
			row?.disabled === true ||
			row?.override?.disabled === true
		if (disabled) continue

		const cfgCandidates = [
			row?.entry?.options?.config,
			row?.entry?.config,
			row?.config,
			row?.value,
			row?.resolved,
			row?.override,
		].filter((c) => c && typeof c === 'object' && !Array.isArray(c))

		let serverName = ''
		let transport = ''
		for (const cfg of cfgCandidates) {
			if (typeof cfg.serverName === 'string' && cfg.serverName.trim()) {
				serverName = cfg.serverName.trim()
			}
			if (typeof cfg.transport === 'string' && cfg.transport.trim()) {
				transport = cfg.transport.trim()
			}
		}

		const isMcpPlugin = (typeof pluginName === 'string' && /(?:^|[-/])mcp(?:-client)?$/i.test(pluginName))
			|| (typeof pluginName === 'string' && /dsh-mcp/i.test(pluginName))
		if (isMcpPlugin || serverName) {
			const id = serverName || (typeof pluginId === 'string' ? pluginId.trim() : '')
			if (id) {
				mergeMcpServer(mcpMap, { id, name: id, transport })
			}
		}
	}
}

/**
 * 零依赖、只读解析 DSH Cordis YAML（`cordis.yml` / `cordis.patch.yml`）中的 MCP Client 插件项。
 * 仅提取 `id` / `name` / `disabled` / `config.serverName` / `config.transport`，
 * 绝不读取或透出 `url` / `headers` / `env` / `token` 等敏感字段。
 */
export function parseMcpServersFromCordisYaml(yamlText) {
	const servers = []
	const disabledPluginIds = new Set()
	if (typeof yamlText !== 'string' || yamlText.trim() === '') {
		return { servers, disabledPluginIds }
	}
	const lines = yamlText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')

	let current = null
	let inConfig = false
	let configIndent = -1

	const flush = () => {
		if (!current) return
		if (current.disabled) {
			if (current.id) disabledPluginIds.add(current.id)
		} else {
			const isMcp = /dsh-mcp|(?:^|[-/])mcp(?:-client)?$/i.test(current.name)
			if (isMcp || current.serverName) {
				const serverId = current.serverName || current.id
				if (serverId && SAFE_SERVER_ID.test(serverId)) {
					servers.push({
						id: serverId,
						pluginId: current.id || '',
						name: serverId,
						transport: current.transport || undefined,
					})
				}
			}
		}
		current = null
		inConfig = false
		configIndent = -1
	}

	const applyEntryKey = (key, rawVal, indent) => {
		if (!current) return
		if (key === 'config' && rawVal === '') {
			inConfig = true
			configIndent = indent
			return
		}
		if (inConfig && indent > configIndent) {
			if (key === 'serverName') current.serverName = stripYamlQuotes(rawVal)
			else if (key === 'transport') current.transport = stripYamlQuotes(rawVal)
			return
		}
		if (inConfig && indent <= configIndent) {
			inConfig = false
			configIndent = -1
		}
		if (key === 'id') current.id = stripYamlQuotes(rawVal)
		else if (key === 'name') current.name = stripYamlQuotes(rawVal)
		else if (key === 'disabled') current.disabled = stripYamlQuotes(rawVal).toLowerCase() === 'true'
	}

	for (const rawLine of lines) {
		const trimmed = rawLine.trim()
		if (trimmed === '' || trimmed.startsWith('#')) continue
		const indent = rawLine.length - rawLine.trimStart().length

		// `- insert:` 是 patch 包装节点，不是单个插件条目
		if (/^-\s+insert\s*:\s*$/.test(trimmed)) {
			flush()
			continue
		}

		// 新的列表条目（如 `- id: ...` 或 `    - id: ...`）
		const listMatch = rawLine.match(/^(\s*)-\s+([A-Za-z0-9_-]+)\s*:(.*)$/)
		if (listMatch) {
			const itemIndent = listMatch[1].length
			// 若当前处于 config 内部且这是更深缩进的数组项（如 models / allowedModels），忽略
			if (current && inConfig && itemIndent > configIndent) continue
			flush()
			current = { indent: itemIndent, id: '', name: '', disabled: false, serverName: '', transport: '' }
			applyEntryKey(listMatch[2], listMatch[3].trim(), itemIndent + 2)
			continue
		}

		if (!current) continue
		if (indent <= current.indent) {
			flush()
			continue
		}
		const kvMatch = rawLine.match(/^(\s*)([A-Za-z0-9_-]+)\s*:(.*)$/)
		if (!kvMatch) continue
		applyEntryKey(kvMatch[2], kvMatch[3].trim(), kvMatch[1].length)
	}
	flush()
	return { servers, disabledPluginIds }
}

/** 只读解析 `mcp.json`（`{ mcpServers: { id: { transport/type, disabled } } }`），仅提取 Server 标识。 */
export function parseMcpServersFromJson(jsonText) {
	const servers = []
	try {
		const parsed = JSON.parse(jsonText)
		const map = parsed?.mcpServers ?? parsed?.servers
		if (map && typeof map === 'object' && !Array.isArray(map)) {
			for (const [key, cfg] of Object.entries(map)) {
				if (!key || !SAFE_SERVER_ID.test(key)) continue
				if (cfg && typeof cfg === 'object' && (cfg.disabled === true || cfg.enabled === false)) continue
				const transport = typeof cfg?.transport === 'string'
					? cfg.transport.trim()
					: (typeof cfg?.type === 'string' ? cfg.type.trim() : undefined)
				servers.push({
					id: key,
					name: (typeof cfg?.name === 'string' && cfg.name.trim()) || key,
					transport,
				})
			}
		}
	} catch {
		// 忽略损坏的 JSON
	}
	return servers
}

/** 只读扫描本地 DSH profile 的 `cordis*.yml` 与 `.dsh/mcp.json` 作为兜底发现源。 */
function scanLocalMcpConfigs(mcpMap, options = {}) {
	let dshHome = typeof options.dshHome === 'string' && options.dshHome.trim() ? options.dshHome.trim() : null
	if (!dshHome) {
		try {
			const h = homedir()
			if (h) dshHome = join(h, '.dsh')
		} catch {
			dshHome = null
		}
	}

	const yamlFiles = []
	if (dshHome) {
		const profilesDir = join(dshHome, 'profiles')
		if (existsSync(profilesDir)) {
			try {
				const entries = readdirSync(profilesDir, { withFileTypes: true })
				const names = entries
					.filter((e) => !e.name.startsWith('.') && isDirEntry(profilesDir, e))
					.map((e) => e.name)
					.sort((a, b) => (a === 'desktop' ? -1 : b === 'desktop' ? 1 : a.localeCompare(b)))
				for (const name of names) {
					const base = join(profilesDir, name)
					const mainYml = join(base, 'cordis.yml')
					const patchYml = join(base, 'cordis.patch.yml')
					if (existsSync(mainYml) || existsSync(patchYml)) {
						yamlFiles.push({ mainYml, patchYml })
					}
				}
			} catch {
				// ignore
			}
		}
	}

	for (const { mainYml, patchYml } of yamlFiles) {
		let patchParsed = { servers: [], disabledPluginIds: new Set() }
		if (existsSync(patchYml)) {
			try {
				patchParsed = parseMcpServersFromCordisYaml(readFileSync(patchYml, 'utf8'))
			} catch {
				// ignore
			}
		}
		if (existsSync(mainYml)) {
			try {
				const mainParsed = parseMcpServersFromCordisYaml(readFileSync(mainYml, 'utf8'))
				for (const srv of mainParsed.servers) {
					if (srv.pluginId && patchParsed.disabledPluginIds.has(srv.pluginId)) continue
					mergeMcpServer(mcpMap, srv)
				}
			} catch {
				// ignore
			}
		}
		for (const srv of patchParsed.servers) {
			mergeMcpServer(mcpMap, srv)
		}
	}

	const jsonPaths = []
	if (dshHome) jsonPaths.push(join(dshHome, 'mcp.json'))
	if (typeof options.workspaceRoot === 'string' && options.workspaceRoot.trim()) {
		jsonPaths.push(join(options.workspaceRoot.trim(), '.dsh', 'mcp.json'))
	}
	for (const p of jsonPaths) {
		if (!existsSync(p)) continue
		try {
			for (const srv of parseMcpServersFromJson(readFileSync(p, 'utf8'))) {
				mergeMcpServer(mcpMap, srv)
			}
		} catch {
			// ignore
		}
	}
}

/** 本地配置文件扫描结果的短 TTL 缓存，避免每次面板 GET 都在主线程同步遍历所有 profile。 */
const LOCAL_SCAN_TTL_MS = 20_000
const CAPABILITIES_TTL_MS = 10_000
/** @type {{ key: string, at: number, servers: Array<object> } | null} */
let localScanCache = null
/** 按 ctx 对象缓存整体探测结果，短 TTL 内面板重复 GET 零重复枚举。 */
let ctxCapabilitiesCache = new WeakMap()

/** 显式清空本地扫描与能力探测缓存（需要立即反映磁盘改动时使用）。 */
export function invalidateCapabilitiesCache() {
	localScanCache = null
	ctxCapabilitiesCache = new WeakMap()
}

/** 带短 TTL 缓存的本地扫描：同一组扫描根在 TTL 内只读盘一次。 */
function scanLocalMcpConfigsCached(options = {}) {
	const key = `${typeof options.dshHome === 'string' ? options.dshHome : ''}|${typeof options.workspaceRoot === 'string' ? options.workspaceRoot : ''}`
	const now = Date.now()
	if (options.forceRefresh !== true && localScanCache && localScanCache.key === key && now - localScanCache.at < LOCAL_SCAN_TTL_MS) {
		return localScanCache.servers
	}
	const scanMap = new Map()
	scanLocalMcpConfigs(scanMap, options)
	const servers = [...scanMap.values()]
	localScanCache = { key, at: now, servers }
	return servers
}

/**
 * 从宿主上下文动态探测可用能力（全部可选服务安全兜底，永不抛错）。
 *
 * @param ctx - Cordis 上下文。
 * @param options - 可选探测配置（`scanLocalFiles`、`dshHome`、`workspaceRoot`）。
 */
export async function discoverCapabilities(ctx, options = {}) {
	const cacheKey = `${options.scanLocalFiles === true ? '1' : options.scanLocalFiles === false ? '0' : 'a'}|${typeof options.dshHome === 'string' ? options.dshHome : ''}|${typeof options.workspaceRoot === 'string' ? options.workspaceRoot : ''}`
	if (ctx && typeof ctx === 'object' && options.forceRefresh !== true) {
		const byKey = ctxCapabilitiesCache.get(ctx)
		const cached = byKey?.get(cacheKey)
		if (cached && (Date.now() - cached.at) < CAPABILITIES_TTL_MS) {
			return cached.value
		}
	}
	const mcpMap = new Map()

	// 1. 尝试从可选 mcp 服务读取已配置 Server 清单
	const mcpService = safeGet(ctx, 'mcp')
	if (mcpService) {
		try {
			const rawServers = typeof mcpService.listServers === 'function'
				? await mcpService.listServers()
				: typeof mcpService.getServers === 'function'
					? await mcpService.getServers()
					: (Array.isArray(mcpService.servers)
						? mcpService.servers
						: (mcpService.servers instanceof Map ? [...mcpService.servers.values()] : []))
			if (Array.isArray(rawServers)) {
				for (const server of rawServers) {
					const id = typeof server === 'string' ? server : (server?.id || server?.serverName || server?.name)
					if (typeof id !== 'string' || id.trim() === '') continue
					mergeMcpServer(mcpMap, {
						id: id.trim(),
						name: (typeof server === 'object' && (server?.label || server?.name)) || id.trim(),
						transport: typeof server === 'object' ? server?.transport : undefined,
						toolCount: typeof server?.toolCount === 'number' ? server.toolCount : undefined,
					})
				}
			}
		} catch {
			// 可选服务异常不影响其余能力
		}
	}

	// 2. 尝试从 Cordis configEditor.configuration() 读取实时生效的 @deepseek-ai/dsh-mcp-client 插件项
	const configEditor = safeGet(ctx, 'configEditor')
	if (configEditor && typeof configEditor.configuration === 'function') {
		try {
			collectMcpFromConfigRows(configEditor.configuration(), mcpMap)
		} catch {
			// ignore
		}
	}

	// 3. 尝试从全局 tools 注册表及活跃根 Agent 的 tools 归纳 MCP 命名空间工具与工具数
	const seenToolNames = new Set()
	const serverToolCounts = new Map()
	const ingestTools = (list) => {
		for (const item of list) {
			const name = typeof item === 'string' ? item : item?.name
			if (typeof name !== 'string' || name === '') continue
			if (seenToolNames.has(name)) continue
			seenToolNames.add(name)
			const serverId = extractMcpServerFromTool(item)
			if (!serverId) continue
			serverToolCounts.set(serverId, (serverToolCounts.get(serverId) ?? 0) + 1)
		}
	}

	const toolsService = safeGet(ctx, 'tools')
	if (toolsService) {
		ingestTools(collectToolsFromService(toolsService))
	}

	// 部分 DSH 工具仅镜像在根 Agent 的子作用域（agent.ctx.tools），安全补扫活跃根 Agent
	try {
		const agentsService = safeGet(ctx, 'agents') ?? safeProp(ctx, 'agents')
		const agentsList = typeof agentsService?.list === 'function' ? agentsService.list() : []
		if (Array.isArray(agentsList)) {
			let checked = 0
			for (const agent of agentsList) {
				if (checked >= 8) break
				if (!agent || agent.session?.header?.origin === 'subagent') continue
				checked++
				const agentTools = safeGet(agent.ctx, 'tools') ?? safeProp(agent.ctx, 'tools')
				if (agentTools && agentTools !== toolsService) {
					ingestTools(collectToolsFromService(agentTools))
				}
			}
		}
	} catch {
		// ignore
	}

	for (const [serverId, count] of serverToolCounts.entries()) {
		mergeMcpServer(mcpMap, { id: serverId, name: serverId, toolCount: count })
	}

	// 4. 真实 DSH 宿主环境下（或显式开启时）只读补扫本地 ~/.dsh/profiles/*/cordis*.yml 与 mcp.json
	// 注意：Cordis 严格代理禁止未 inject 直接读 ctx.root，必须走 safeProp 防护。
	const shouldScanLocal = options.scanLocalFiles === true
		|| Boolean(options.dshHome)
		|| (options.scanLocalFiles !== false && Boolean(safeProp(ctx, 'root') || safeGet(ctx, 'connection')))
	if (shouldScanLocal) {
		for (const server of scanLocalMcpConfigsCached(options)) {
			mergeMcpServer(mcpMap, server)
		}
	}

	const result = {
		platform: process.platform,
		defaultShellTool: process.platform === 'win32' ? 'pwsh' : 'bash',
		builtinTools: KNOWN_TOOLS,
		mcpServers: [...mcpMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
		discoveredToolCount: seenToolNames.size,
	}
	if (ctx && typeof ctx === 'object') {
		let byKey = ctxCapabilitiesCache.get(ctx)
		if (!byKey) {
			byKey = new Map()
			ctxCapabilitiesCache.set(ctx, byKey)
		}
		byKey.set(cacheKey, { at: Date.now(), value: result })
	}
	return result
}
