/**
 * 云端模板库管理器（Cloud Starter Templates）。
 *
 * 模板目录不再随 npm 包分发：按需从 GitHub Raw 主源 / jsDelivr 镜像拉取，
 * 带本地磁盘缓存（<cacheDir>/.cache/templates-catalog.json）与源切换自动失效，
 * 并提供 DSH 工具名兼容层（逻辑名 shell + 别名映射 + 未知工具优雅降级）。
 *
 * @module dsh-agent-presets/cloud-starters
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { KNOWN_TOOLS } from './config.js'

export const DEFAULT_CLOUD_URLS = [
	'https://raw.githubusercontent.com/KeyboardPrince/dsh-agent-presets/main/templates/catalog.json',
	'https://cdn.jsdelivr.net/gh/KeyboardPrince/dsh-agent-presets@main/templates/catalog.json',
]

const CACHE_REL_PATH = join('.cache', 'templates-catalog.json')
const DEFAULT_TIMEOUT_MS = 8000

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

/**
 * 创建云端模板库管理器。
 *
 * @param options - { cacheDir, getSourceUrl, fetchImpl, getPlatform, getKnownTools, timeoutMs, now }
 */
export function createCloudStartersManager(options = {}) {
	const cacheDir = typeof options.cacheDir === 'string' && options.cacheDir !== '' ? options.cacheDir : null
	const cacheFile = cacheDir ? join(cacheDir, CACHE_REL_PATH) : null
	const getSourceUrl = typeof options.getSourceUrl === 'function' ? options.getSourceUrl : () => ''
	const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : (typeof globalThis.fetch === 'function' ? globalThis.fetch : null)
	const getPlatform = typeof options.getPlatform === 'function' ? options.getPlatform : () => process.platform
	const getKnownTools = typeof options.getKnownTools === 'function' ? options.getKnownTools : () => KNOWN_TOOLS
	const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS
	const now = typeof options.now === 'function' ? options.now : () => Date.now()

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
		if (req !== 'default') return [req]
		return DEFAULT_CLOUD_URLS.slice()
	}

	function readCache(requested) {
		if (!cacheFile || !existsSync(cacheFile)) return null
		try {
			const parsed = JSON.parse(readFileSync(cacheFile, 'utf8'))
			if (!parsed || typeof parsed !== 'object' || !parsed.catalog || typeof parsed.catalog !== 'object') return null
			if (parsed.requestedSource !== requested) return null
			return parsed
		} catch { return null }
	}

	function writeCache(payload) {
		if (!cacheFile) return
		try {
			mkdirSync(dirname(cacheFile), { recursive: true })
			const tmp = cacheFile + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 8) + '.tmp'
			writeFileSync(tmp, JSON.stringify(payload), 'utf8')
			renameSync(tmp, cacheFile)
		} catch { /* 缓存写失败不影响主流程 */ }
	}

	function asMeta(payload, extra = {}) {
		return {
			syncedAt: payload.syncedAt || null,
			sourceUrl: payload.sourceUrl || '',
			fromCache: extra.fromCache === true,
			...(extra.stale ? { stale: true } : {}),
		}
	}

	async function fetchWithTimeout(url) {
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
			const response = await Promise.race([Promise.resolve().then(() => fetchImpl(url, { signal: controller.signal })), timeoutPromise])
			if (response && response.ok === false) throw new Error('HTTP ' + (response.status ?? 'error'))
			let data
			if (response && typeof response.json === 'function') data = await Promise.race([response.json(), timeoutPromise])
			else if (response && typeof response.text === 'function') data = JSON.parse(await Promise.race([response.text(), timeoutPromise]))
			else data = response
			if (!data || typeof data !== 'object' || (!data.presets && !data.teams)) throw new Error('返回内容不是合法模板目录')
			return data
		} finally {
			if (timer) clearTimeout(timer)
		}
	}

	/**
	 * 取模板目录。成功返回 { ok:true, catalog, meta, syncedAt, sourceUrl, fromCache }；
	 * 全源失败且无缓存时返回结构化错误（不抛异常）。
	 */
	async function getCatalog(opts = {}) {
		const forceRefresh = opts.forceRefresh === true
		const requested = getRequestedSource()
		const cached = readCache(requested)
		if (!forceRefresh) {
			if (lastCatalog && lastRequested === requested && lastMeta) {
				return { ok: true, catalog: lastCatalog, meta: { ...lastMeta, fromCache: true }, ...lastMeta, fromCache: true }
			}
			if (cached) {
				lastCatalog = cached.catalog
				lastRequested = requested
				lastMeta = asMeta(cached, { fromCache: true })
				return { ok: true, catalog: cached.catalog, meta: lastMeta, ...lastMeta }
			}
		}
		const attempts = []
		for (const url of getSources()) {
			try {
				const catalog = await fetchWithTimeout(url)
				const syncedAt = new Date(now()).toISOString()
				const payload = { requestedSource: requested, sourceUrl: url, syncedAt, catalog }
				writeCache(payload)
				lastCatalog = catalog
				lastRequested = requested
				lastMeta = asMeta(payload)
				return { ok: true, catalog, meta: lastMeta, ...lastMeta }
			} catch (error) {
				attempts.push({ url, error: String(error?.message ?? error) })
			}
		}
		if (cached) {
			lastCatalog = cached.catalog
			lastRequested = requested
			lastMeta = asMeta(cached, { fromCache: true, stale: true })
			return { ok: true, catalog: cached.catalog, meta: lastMeta, ...lastMeta }
		}
		const detail = attempts.map((a) => a.error).join('；')
		return {
			ok: false,
			code: 'cloud_starters_unavailable',
			error: `无法获取云端模板库（${attempts.length} 个源均失败）：${detail || '未知错误'}。请检查网络连接后点击「重试」。`,
			message: `无法获取云端模板库：${detail || '未知错误'}。请检查网络连接后点击「重试」。`,
			attempts,
			retryable: true,
		}
	}

	function currentCatalog() {
		if (lastCatalog) return lastCatalog
		const cached = readCache(getRequestedSource())
		if (cached) { lastCatalog = cached.catalog; lastMeta = asMeta(cached, { fromCache: true }); return lastCatalog }
		return null
	}

	function resolveToolOptions(catalog) {
		return { platform: getPlatform(), knownTools: getKnownTools(), toolAliases: catalog?.toolAliases || {} }
	}

	function getPresetTemplates(lang = 'zh') {
		const catalog = currentCatalog()
		const list = catalog?.presets?.[lang === 'en' ? 'en' : 'zh']
		if (!Array.isArray(list)) return []
		const toolOpts = resolveToolOptions(catalog)
		return list.map((tpl) => {
			const res = resolveCompatibleTools(tpl.tools, toolOpts)
			return { ...tpl, tools: res.tools, droppedTools: res.droppedTools }
		})
	}

	function getTeamTemplates(lang = 'zh') {
		const catalog = currentCatalog()
		const list = catalog?.teams?.[lang === 'en' ? 'en' : 'zh']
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

	return { getCatalog, getPresetTemplates, getTeamTemplates }
}
