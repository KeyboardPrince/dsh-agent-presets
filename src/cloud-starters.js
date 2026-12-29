/**
 * 混合模板库管理器（Bundled Snapshot + Cloud Refresh）。
 *
 * - 随包分发 `templates/catalog.json` 作为离线保底快照（全新安装仍为 0 预设，不自动灌入列表）；
 * - 生效目录优先级：兼容（`schemaVersion === 1`）且 `catalogRevision >= bundled.catalogRevision`
 *   的云端缓存 → 随包内置快照（防插件升级后旧缓存遮蔽新内置，M11）；
 * - 所有网络请求启用 `redirect: 'manual'`、`https:` 私网/环回/链路本地/元数据拦截与 2 MiB 响应体上限。
 *
 * @module dsh-agent-presets/cloud-starters
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KNOWN_TOOLS } from './config.js'

const BUNDLED_CATALOG_PATH = fileURLToPath(new URL('../templates/catalog.json', import.meta.url))
let bundledCatalogCache = undefined

export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024 // 2 MiB

/** 提取目录的整数修订号 `catalogRevision`（缺省或非法返回 0）。 */
export function getCatalogRevision(catalog) {
	const rev = catalog?.catalogRevision
	return Number.isInteger(rev) && rev > 0 ? rev : 0
}

/** 同步加载并缓存随包内置模板快照（`templates/catalog.json`）。 */
export function getBundledCatalog() {
	if (bundledCatalogCache !== undefined) return bundledCatalogCache
	try {
		const raw = JSON.parse(readFileSync(BUNDLED_CATALOG_PATH, 'utf8'))
		if (raw && typeof raw === 'object' && raw.schemaVersion === 1 && (raw.presets || raw.teams)) {
			bundledCatalogCache = raw
			return raw
		}
	} catch { /* ignore */ }
	bundledCatalogCache = null
	return null
}

export const DEFAULT_CLOUD_URLS = [
	'https://raw.githubusercontent.com/KeyboardPrince/dsh-agent-presets/main/templates/catalog.json',
	'https://cdn.jsdelivr.net/gh/KeyboardPrince/dsh-agent-presets@main/templates/catalog.json',
]
const DEFAULT_CLOUD_URL_SET = new Set(DEFAULT_CLOUD_URLS)

function isBlockedHttpsHost(hostname) {
	const raw = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
	if (!raw) return true
	if (raw === 'localhost' || raw.endsWith('.local')) return true
	if (raw === '::1' || raw === '::') return true
	// IPv6 ULA (fc00::/7) or link-local (fe80::/10)
	if (/^f[cd][0-9a-f]{2}:/.test(raw) || /^fe[89ab][0-9a-f]:/.test(raw)) return true
	// IPv4-mapped IPv6 (::ffff:a.b.c.d)
	const mapped = raw.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/)
	const ipv4Candidate = mapped ? mapped[1] : raw
	const m = ipv4Candidate.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
	if (m) {
		const a = Number(m[1])
		const b = Number(m[2])
		if (a === 127) return true // 127.0.0.0/8 loopback
		if (a === 10) return true // 10.0.0.0/8 private
		if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12 private
		if (a === 192 && b === 168) return true // 192.168.0.0/16 private
		if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local & cloud metadata
		if (a === 0) return true // 0.0.0.0/8
	}
	return false
}

/**
 * 校验自定义模板源 URL：
 * - 强制 `https:`，且拦截私网/环回/链路本地/元数据 IP 与 `.local` / `localhost`；
 * - 仅字面量 hostname 为 `127.0.0.1` 或 `localhost` 时放行 `http:`（本地测试通道）。
 *
 * @param raw - 原始 URL 字符串（空字符串表示使用默认内置源，视为合法）。
 * @returns `{ ok: true, value: string }` 或 `{ ok: false, message: string }`。
 */
export function validateTemplateSourceUrl(raw) {
	if (typeof raw !== 'string') {
		return { ok: false, message: 'templateSourceUrl 必须是字符串' }
	}
	const value = raw.trim()
	if (value === '') return { ok: true, value: '' }
	let parsed
	try {
		parsed = new URL(value)
	} catch {
		return { ok: false, message: 'templateSourceUrl 不是有效的 URL' }
	}
	if (parsed.protocol === 'https:') {
		if (isBlockedHttpsHost(parsed.hostname)) {
			return { ok: false, message: 'templateSourceUrl 不允许指向本地、私网或链路本地地址' }
		}
		return { ok: true, value }
	}
	if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
		return { ok: true, value }
	}
	return { ok: false, message: 'templateSourceUrl 必须使用 https://（仅本地 127.0.0.1 或 localhost 允许 http://）' }
}

/** 判断某个源 URL 是否属于插件内置官方源。 */
export function isDefaultCloudSourceUrl(url) {
	return typeof url === 'string' && DEFAULT_CLOUD_URL_SET.has(url.trim())
}

const CACHE_REL_PATH = join('.cache', 'templates-catalog.json')
const DEFAULT_TIMEOUT_MS = 8000

/** 校验语言参数。 */
export function normalizeLang(lang) {
	return lang === 'en' ? 'en' : 'zh'
}

/**
 * 把模板里的逻辑工具名解析为当前宿主可用的真实工具名。
 *
 * - 'shell' 按平台映射为 pwsh（win32）或 bash；
 * - toolAliases 做旧名 -> 新名映射；
 * - 不在 knownTools 里的名字进 droppedTools（不抛错，非阻塞警告）。
 *
 * @returns {{ tools: string[], droppedTools: string[] }}
 */
export function resolveCompatibleTools(rawTools, options = {}) {
	const list = Array.isArray(rawTools) ? rawTools : []
	const platform = options.platform || process.platform
	const known = new Set(Array.isArray(options.knownTools) ? options.knownTools : KNOWN_TOOLS)
	const aliases = options.toolAliases && typeof options.toolAliases === 'object' ? options.toolAliases : {}
	const out = []
	const dropped = []
	const add = (arr, v) => { if (!arr.includes(v)) arr.push(v) }
	for (const raw of list) {
		if (typeof raw !== 'string') continue
		const original = raw.trim()
		if (original === '') continue
		let name = Object.hasOwn(aliases, original) ? aliases[original] : original
		if (Array.isArray(name)) name = name[0]
		if (typeof name !== 'string' || name.trim() === '') { add(dropped, original); continue }
		name = name.trim()
		if (name === 'shell') name = platform === 'win32' ? 'pwsh' : 'bash'
		if (known.has(name)) add(out, name)
		else add(dropped, original)
	}
	return { tools: out, droppedTools: dropped }
}

function scoreTemplateEntry(item, queryLower, tokens) {
	if (!queryLower) return 1
	const id = String(item.id || '').toLowerCase()
	const name = String(item.name || '').toLowerCase()
	const desc = String(item.description || '').toLowerCase()
	const category = String(item.category || '').toLowerCase()
	const tags = Array.isArray(item.tags) ? item.tags.map((t) => String(t || '').toLowerCase()) : []

	let score = 0
	if (id === queryLower || name === queryLower) score += 100
	else if (id.includes(queryLower)) score += 60
	else if (name.includes(queryLower)) score += 50

	if (tags.some((t) => t === queryLower)) score += 35
	else if (tags.some((t) => t.includes(queryLower))) score += 20
	if (category && category.includes(queryLower)) score += 15
	if (desc.includes(queryLower)) score += 12

	if (tokens.length > 1) {
		let matchedTokens = 0
		const hay = [id, name, desc, category, ...tags].join(' ')
		for (const tk of tokens) {
			if (tk && hay.includes(tk)) matchedTokens++
		}
		if (matchedTokens === tokens.length) score += 25
		else if (matchedTokens > 0) score += matchedTokens * 5
	}
	return score
}

/**
 * 创建云端模板库管理器。
 *
 * @param options - { cacheDir, getSourceUrl, fetchImpl, getPlatform, getKnownTools, timeoutMs, now, bundledCatalog }
 */
export function createCloudStartersManager(options = {}) {
	const cacheDir = typeof options.cacheDir === 'string' && options.cacheDir !== '' ? options.cacheDir : null
	const cacheFile = cacheDir ? join(cacheDir, CACHE_REL_PATH) : null
	const getSourceUrl = typeof options.getSourceUrl === 'function' ? options.getSourceUrl : () => ''
	const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : (typeof globalThis.fetch === 'function' ? globalThis.fetch : null)
	const getPlatform = typeof options.getPlatform === 'function' ? options.getPlatform : () => process.platform
	const getKnownTools = typeof options.getKnownTools === 'function' ? options.getKnownTools : () => KNOWN_TOOLS
	const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS
	const maxResponseBytes = Number.isFinite(options.maxResponseBytes) && options.maxResponseBytes > 0 ? options.maxResponseBytes : MAX_RESPONSE_BYTES
	const now = typeof options.now === 'function' ? options.now : () => Date.now()
	const hasExplicitBundled = Object.hasOwn(options, 'bundledCatalog')
	const readBundled = () => (hasExplicitBundled ? options.bundledCatalog : getBundledCatalog())

	let lastCatalog = null
	let lastMeta = null
	let lastRequested = null

	function getRequestedSource() {
		try {
			const raw = getSourceUrl()
			const s = typeof raw === 'string' ? raw.trim() : ''
			return s === '' ? 'default' : s
		} catch { return 'default' }
	}

	function getSources() {
		const req = getRequestedSource()
		if (req !== 'default') {
			const checked = validateTemplateSourceUrl(req)
			return checked.ok ? [checked.value] : []
		}
		return DEFAULT_CLOUD_URLS.slice()
	}

	function writeJsonAtomic(filePath, payload) {
		if (!filePath) return
		try {
			mkdirSync(dirname(filePath), { recursive: true })
			const tmp = filePath + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 8) + '.tmp'
			writeFileSync(tmp, JSON.stringify(payload), 'utf8')
			renameSync(tmp, filePath)
		} catch { /* 缓存写失败不影响主流程 */ }
	}

	function isCacheCompatible(catalog, requested, bundledRev) {
		if (!catalog || typeof catalog !== 'object') return false
		if (catalog.schemaVersion !== 1) return false
		// 防升级后旧低版本缓存遮蔽新内置快照（M11）
		if (requested === 'default' && bundledRev > 0) {
			const cacheRev = getCatalogRevision(catalog)
			if (cacheRev < bundledRev) return false
		}
		return true
	}

	function readCache(requested, bundledRev) {
		if (!cacheFile || !existsSync(cacheFile)) return null
		try {
			const parsed = JSON.parse(readFileSync(cacheFile, 'utf8'))
			if (!parsed || typeof parsed !== 'object' || !parsed.catalog || typeof parsed.catalog !== 'object') return null
			if (parsed.requestedSource !== requested) return null
			if (!isCacheCompatible(parsed.catalog, requested, bundledRev)) return null
			return parsed
		} catch { return null }
	}

	function writeCache(payload) {
		writeJsonAtomic(cacheFile, payload)
	}

	function asMeta(payload, extra = {}) {
		const source = extra.source || payload.source || 'cloud'
		const catalogRevision = Number.isInteger(payload.catalogRevision) && payload.catalogRevision > 0
			? payload.catalogRevision
			: getCatalogRevision(payload.catalog)
		return {
			syncedAt: payload.syncedAt || null,
			sourceUrl: payload.sourceUrl || '',
			source,
			catalogRevision,
			fromCache: extra.fromCache === true,
			...(extra.stale ? { stale: true } : {}),
			...(extra.warning ? { warning: extra.warning } : {}),
			...(extra.fallbackReason ? { fallbackReason: extra.fallbackReason } : {}),
		}
	}

	async function readResponseJsonCapped(response, timeoutPromise) {
		if (response && response.headers && typeof response.headers.get === 'function') {
			const cl = response.headers.get('content-length')
			if (cl !== null && cl !== '') {
				const len = Number(cl)
				if (Number.isFinite(len) && len > maxResponseBytes) {
					throw new Error(`响应体超过上限（${maxResponseBytes} 字节）`)
				}
			}
		}

		// 流式读取优先，确保真实字节数受 maxResponseBytes 硬上限约束
		if (response && response.body && typeof response.body.getReader === 'function') {
			const reader = response.body.getReader()
			const chunks = []
			let totalBytes = 0
			try {
				while (true) {
					const step = await Promise.race([reader.read(), timeoutPromise])
					if (step.done) break
					const chunk = step.value
					if (chunk) {
						totalBytes += chunk.byteLength ?? chunk.length ?? 0
						if (totalBytes > maxResponseBytes) {
							try { await reader.cancel() } catch { /* ignore */ }
							throw new Error(`响应体超过上限（${maxResponseBytes} 字节）`)
						}
						chunks.push(chunk)
					}
				}
			} finally {
				try { reader.releaseLock?.() } catch { /* ignore */ }
			}
			const combined = new Uint8Array(totalBytes)
			let offset = 0
			for (const c of chunks) {
				combined.set(c, offset)
				offset += c.byteLength ?? c.length ?? 0
			}
			const text = new TextDecoder('utf-8').decode(combined)
			return JSON.parse(text)
		}

		if (response && typeof response.text === 'function') {
			const text = await Promise.race([response.text(), timeoutPromise])
			if (Buffer.byteLength(String(text), 'utf8') > maxResponseBytes) {
				throw new Error(`响应体超过上限（${maxResponseBytes} 字节）`)
			}
			return JSON.parse(text)
		}

		if (response && typeof response.json === 'function') {
			const data = await Promise.race([response.json(), timeoutPromise])
			const approx = Buffer.byteLength(JSON.stringify(data ?? null), 'utf8')
			if (approx > maxResponseBytes) {
				throw new Error(`响应体超过上限（${maxResponseBytes} 字节）`)
			}
			return data
		}

		const approx = Buffer.byteLength(JSON.stringify(response ?? null), 'utf8')
		if (approx > maxResponseBytes) {
			throw new Error(`响应体超过上限（${maxResponseBytes} 字节）`)
		}
		return response
	}

	async function fetchWithTimeout(url, validator) {
		const checkedUrl = validateTemplateSourceUrl(url)
		if (!checkedUrl.ok) throw new Error(checkedUrl.message)
		if (!fetchImpl) throw new Error('fetch 不可用')
		const controller = new AbortController()
		let timer = null
		const timeoutPromise = new Promise((_, reject) => {
			timer = setTimeout(() => {
				try { controller.abort() } catch { /* ignore */ }
				reject(new Error('timeout after ' + timeoutMs + 'ms'))
			}, timeoutMs)
		})
		try {
			const response = await Promise.race([
				Promise.resolve().then(() => fetchImpl(url, { signal: controller.signal, redirect: 'manual' })),
				timeoutPromise,
			])
			const status = typeof response?.status === 'number' ? response.status : 0
			if (status >= 300 && status < 400) {
				throw new Error(`拒绝重定向响应（HTTP ${status}）`)
			}
			if (response && response.ok === false) {
				throw new Error('HTTP ' + (response.status ?? 'error'))
			}
			const data = await readResponseJsonCapped(response, timeoutPromise)
			if (typeof validator === 'function') {
				validator(data)
			} else {
				if (!data || typeof data !== 'object' || (!data.presets && !data.teams)) throw new Error('返回内容不是合法模板目录')
				if (data.schemaVersion !== undefined && data.schemaVersion !== 1) throw new Error('模板目录 schemaVersion 不兼容：' + data.schemaVersion)
			}
			return data
		} finally {
			if (timer) clearTimeout(timer)
		}
	}

	/**
	 * 同步获取当前最优本地可用目录（零网络秒开）：
	 * 1. 兼容的云端内存/磁盘缓存（默认源要求 catalogRevision >= bundled.catalogRevision）；
	 * 2. 随包内置快照 `templates/catalog.json`。
	 */
	function getLocalCatalog() {
		const requested = getRequestedSource()
		const bundled = readBundled()
		const bundledRev = getCatalogRevision(bundled)

		if (lastCatalog && lastRequested === requested && lastMeta && isCacheCompatible(lastCatalog, requested, bundledRev)) {
			const rev = getCatalogRevision(lastCatalog)
			const meta = {
				...lastMeta,
				source: lastMeta.source === 'cloud' ? 'cloud-cache' : (lastMeta.source || 'cloud-cache'),
				catalogRevision: rev,
				fromCache: true,
			}
			return { ok: true, catalog: lastCatalog, meta, ...meta }
		}

		const cached = readCache(requested, bundledRev)
		if (cached) {
			const rev = getCatalogRevision(cached.catalog)
			const meta = asMeta(cached, { source: 'cloud-cache', fromCache: true })
			lastCatalog = cached.catalog
			lastRequested = requested
			lastMeta = meta
			return { ok: true, catalog: cached.catalog, meta, ...meta }
		}

		if (bundled) {
			const meta = {
				syncedAt: null,
				sourceUrl: '',
				source: 'bundled',
				catalogRevision: bundledRev,
				fromCache: true,
			}
			return { ok: true, catalog: bundled, meta, ...meta }
		}

		return {
			ok: false,
			code: 'cloud_starters_unavailable',
			error: '当前没有可用的本地或云端模板目录，请检查网络连接后点击「刷新云端模板」。',
			message: '当前没有可用的本地或云端模板目录，请检查网络连接后点击「刷新云端模板」。',
			retryable: true,
		}
	}

	/**
	 * 供导入接口使用的生效目录读取与 TOCTOU 版本校验（M12）。
	 *
	 * @param expectedRevision - 前端列表展示时的 catalogRevision（可选；传入时若漂移则拒绝导入）。
	 */
	function getEffectiveCatalog(expectedRevision) {
		const local = getLocalCatalog()
		if (!local.ok) return local
		if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== '') {
			const expected = Number(expectedRevision)
			const current = getCatalogRevision(local.catalog)
			if (!Number.isFinite(expected) || expected !== current) {
				return {
					ok: false,
					code: 'catalog_revision_mismatch',
					expectedRevision: expected,
					currentRevision: current,
					message: `模板目录版本已变更（当前 r${current}，请求 r${expected}），请刷新模板库后重新选择。`,
				}
			}
		}
		return local
	}

	/**
	 * 获取模板目录：
	 * - 默认 `forceRefresh: false` 走 `getLocalCatalog()` 零网络秒返；
	 * - `forceRefresh: true` 拉取云端，成功写缓存并返回 `source: 'cloud'`；
	 *   全部源失败时优雅回退 `getLocalCatalog()` 并附 `stale: true` 与 `warning`/`fallbackReason`。
	 */
	async function getCatalog(opts = {}) {
		const forceRefresh = opts.forceRefresh === true
		if (!forceRefresh) {
			return getLocalCatalog()
		}
		const requested = getRequestedSource()
		const attempts = []
		for (const url of getSources()) {
			try {
				const catalog = await fetchWithTimeout(url)
				const syncedAt = new Date(now()).toISOString()
				const catalogRevision = getCatalogRevision(catalog)
				const payload = { requestedSource: requested, sourceUrl: url, syncedAt, catalogRevision, catalog }
				writeCache(payload)
				const meta = asMeta(payload, { source: 'cloud', fromCache: false })
				lastCatalog = catalog
				lastRequested = requested
				lastMeta = meta
				return { ok: true, catalog, meta, ...meta }
			} catch (error) {
				attempts.push({ url, error: String(error?.message ?? error) })
			}
		}
		const detail = attempts.map((a) => a.error).join('；')
		const fallback = getLocalCatalog()
		if (fallback.ok) {
			const warning = fallback.meta.source === 'bundled'
				? `云端检查更新失败，已回退内置模板库（${detail || '网络不可用'}）。`
				: `云端检查更新失败，已保留本地缓存模板（${detail || '网络不可用'}）。`
			const meta = {
				...fallback.meta,
				stale: true,
				warning,
				fallbackReason: detail || 'offline',
			}
			return { ok: true, catalog: fallback.catalog, meta, ...meta, attempts }
		}
		return {
			ok: false,
			code: 'cloud_starters_unavailable',
			error: `无法获取云端模板库（${attempts.length} 个源均失败）：${detail || '未知错误'}。请检查网络连接后点击「重试」。`,
			message: `无法获取云端模板库：${detail || '未知错误'}。请检查网络连接后点击「重试」。`,
			attempts,
			retryable: true,
		}
	}

	function currentCatalog(catalogOverride) {
		if (catalogOverride && typeof catalogOverride === 'object') return catalogOverride
		const local = getLocalCatalog()
		return local.ok ? local.catalog : null
	}

	function resolveToolOptions(catalog) {
		return { platform: getPlatform(), knownTools: getKnownTools(), toolAliases: catalog?.toolAliases || {} }
	}

	function getPresetTemplates(lang = 'zh', catalogOverride) {
		const catalog = currentCatalog(catalogOverride)
		const list = catalog?.presets?.[normalizeLang(lang)]
		if (!Array.isArray(list)) return []
		const toolOpts = resolveToolOptions(catalog)
		return list.map((tpl) => {
			const res = resolveCompatibleTools(tpl.tools, toolOpts)
			return { ...tpl, tools: res.tools, droppedTools: res.droppedTools }
		})
	}

	function getTeamTemplates(lang = 'zh', catalogOverride) {
		const catalog = currentCatalog(catalogOverride)
		const list = catalog?.teams?.[normalizeLang(lang)]
		if (!Array.isArray(list)) return []
		const toolOpts = resolveToolOptions(catalog)
		return list.map((tpl) => ({
			...tpl,
			members: Array.isArray(tpl.members) ? tpl.members.map((m) => {
				const res = resolveCompatibleTools(m.tools, toolOpts)
				return { ...m, tools: res.tools, droppedTools: res.droppedTools }
			}) : [],
		}))
	}

	/**
	 * 检索内置模板库（24 预设 + 8 团队），支持双语打分与过滤。
	 */
	function searchTemplates(opts = {}) {
		const lang = normalizeLang(opts.lang)
		const query = typeof opts.query === 'string' ? opts.query.trim() : ''
		const queryLower = query.toLowerCase()
		const tokens = queryLower ? queryLower.split(/\s+/).filter(Boolean) : []
		const entryType = opts.entryType === 'preset' || opts.entryType === 'team' ? opts.entryType : 'all'
		const category = typeof opts.category === 'string' ? opts.category.trim().toLowerCase() : ''
		const tag = typeof opts.tag === 'string' ? opts.tag.trim().toLowerCase() : ''
		const rawLimit = Number.isFinite(Number(opts.limit)) ? Math.floor(Number(opts.limit)) : 12
		const limit = Math.max(1, Math.min(30, rawLimit))

		const pool = []
		if (entryType === 'all' || entryType === 'preset') {
			for (const p of getPresetTemplates(lang)) {
				pool.push({
					id: p.id,
					entryType: 'preset',
					name: p.name,
					description: p.description,
					category: p.category || '',
					tags: Array.isArray(p.tags) ? p.tags : [],
					tools: Array.isArray(p.tools) ? p.tools : [],
				})
			}
		}
		if (entryType === 'all' || entryType === 'team') {
			for (const tm of getTeamTemplates(lang)) {
				pool.push({
					id: tm.id,
					entryType: 'team',
					name: tm.name,
					description: tm.description,
					category: tm.category || '',
					mode: tm.mode,
					memberCount: Array.isArray(tm.members) ? tm.members.length : 0,
					tags: Array.isArray(tm.tags) ? tm.tags : [],
				})
			}
		}

		const scored = []
		for (const item of pool) {
			if (category && String(item.category || '').toLowerCase() !== category) continue
			if (tag && !(Array.isArray(item.tags) && item.tags.some((t) => String(t).toLowerCase() === tag))) continue
			const score = scoreTemplateEntry(item, queryLower, tokens)
			if (score > 0) scored.push({ item, score })
		}

		scored.sort((a, b) => {
			if (b.score !== a.score) return b.score - a.score
			return String(a.item.id).localeCompare(String(b.item.id))
		})

		const total = scored.length
		const templates = scored.slice(0, limit).map(({ item }) => item)

		return {
			ok: true,
			templates,
			total,
			truncated: total > templates.length,
		}
	}

	/**
	 * 获取单个模板完整详情（支持 `entryType` 消歧，同名冲突返回 `ambiguous_template_id`）。
	 */
	async function getTemplateDetail(opts = {}) {
		const id = typeof opts.id === 'string' ? opts.id.trim() : ''
		if (!id) {
			return { ok: false, code: 'invalid_id', message: '缺少模板 id' }
		}
		const lang = normalizeLang(opts.lang)
		const entryType = opts.entryType === 'preset' || opts.entryType === 'team' ? opts.entryType : undefined

		const bundledMatches = []
		if (!entryType || entryType === 'preset') {
			const preset = getPresetTemplates(lang).find((p) => p.id === id)
			if (preset) bundledMatches.push({ entryType: 'preset', template: preset })
		}
		if (!entryType || entryType === 'team') {
			const team = getTeamTemplates(lang).find((t) => t.id === id)
			if (team) bundledMatches.push({ entryType: 'team', template: team })
		}

		if (bundledMatches.length > 1) {
			return {
				ok: false,
				code: 'ambiguous_template_id',
				message: `模板 ID "${id}" 同时存在于 preset 与 team，请传 entryType 指定。`,
				candidates: bundledMatches.map((m) => ({ id: m.template.id, entryType: m.entryType, name: m.template.name })),
			}
		}
		if (bundledMatches.length === 1) {
			const hit = bundledMatches[0]
			return {
				ok: true,
				entryType: hit.entryType,
				template: hit.template,
				sourceMeta: {
					kind: 'bundled',
					templateId: hit.template.id,
				},
			}
		}

		return { ok: false, code: 'template_not_found', message: `未找到模板：${id}` }
	}

	return {
		getCatalog,
		getLocalCatalog,
		getEffectiveCatalog,
		getBundledCatalog,
		getPresetTemplates,
		getTeamTemplates,
		searchTemplates,
		getTemplateDetail,
	}
}
