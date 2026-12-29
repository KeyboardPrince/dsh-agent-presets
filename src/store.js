/**
 * 分层 Markdown 热重载预设存储（PresetStore）。
 *
 * 把预设数据从 `cordis.patch.yml` 解耦为独立的 `<id>.md` 文件：
 * - 两层覆盖：Workspace 级（`<workspace>/.dsh/presets/*.md`）> Profile/User 级（`<storageDir>/*.md`）
 * - 零重启增量热写：串行互斥锁 + 异步原子写盘（tmp + rename）+ 内存权威索引原位更新
 * - 派生冷启动缓存：`userDir/.index.cache.json` 按 `(mtimeNs, size)` 逐文件核验，未变文件零读盘解析，损坏自动自愈
 * - 无痛迁移：首次启动自动将旧版 `cordis.patch.yml` 中的 presets 导出为 `.md`（不覆盖已有文件）
 * - 安全可撤回：覆盖前自动写入 `.history/<id>/<ts>.md`（保留最近 20 版）；删除移入 `.trash/` 支持恢复
 * - 外部改动热同步：防抖 `fs.watch` 监听磁盘编辑或 Git pull，按 `(mtimeNs, size)` 增量刷新并精准通知热注册器
 *
 * @module dsh-agent-presets/store
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, watch as fsWatch, writeFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { validateTemplateSourceUrl } from './cloud-starters.js'
import { DEFAULT_COMPACTION_THRESHOLD_RATIO, validateCompactionThresholdRatio, validatePreset } from './config.js'
import { parseMarkdownPreset, parseMarkdownTeam, serializeMarkdownPreset, serializeMarkdownTeam } from './markdown-codec.js'
import { createSkillsIndex, resolveSkillDirs } from './skills.js'
import { buildPresetTeamRefsMap, convertWorkflowToTeam, findTeamsReferencingPreset, migrateLegacyTeamMembers, validateTeam } from './teams.js'

const MAX_HISTORY_PER_PRESET = 20
const MAX_TRASH_ITEMS = 50
const ORDER_FILE = '_order.json'
const TEAMS_ORDER_FILE = '_teams_order.json'
const SETTINGS_FILE = '_settings.json'
const INDEX_CACHE_FILE = '.index.cache.json'
const INDEX_CACHE_VERSION = 2
const MIGRATED_MARKER = '.migrated.json'
const TEAMS_MIGRATED_MARKER = '.teams-migrated.json'
const LEGACY_WORKFLOWS_FILE = '_workflows.json'
const TEAMS_SUBDIR = 'teams'
const HISTORY_DIR = '.history'
const TRASH_DIR = '.trash'
const TEAM_TRASH_PREFIX = 'team__'

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/
const ID_PATTERN = /^[a-z][a-z0-9-]*$/

/**
 * 异步原子写盘（tmp + rename），Windows 上对瞬态 EPERM/EBUSY 自动短暂让出重试。
 * 不阻塞事件循环，且省去同进程页缓存读回，崩溃原子性完全等价。
 */
async function atomicWrite(filePath, content) {
	const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
	await writeFile(tmp, content, 'utf8')
	try {
		let renamed = false
		let lastErr
		for (let i = 0; i < 4; i++) {
			try {
				await rename(tmp, filePath)
				renamed = true
				break
			} catch (err) {
				lastErr = err
				if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') throw err
				await new Promise((r) => setTimeout(r, 15 * (i + 1)))
			}
		}
		if (!renamed) throw lastErr
	} catch (err) {
		try { await unlink(tmp) } catch { /* ignore */ }
		throw err
	}
}

/**
 * 同步版原子写盘，仅供 `createPresetStore` 启动期的一次性旧版迁移使用：
 * 迁移必须在实例创建返回前同步完成，无法等待异步重试。
 */
function atomicWriteSync(filePath, content) {
	const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
	writeFileSync(tmp, content, 'utf8')
	try {
		let renamed = false
		let lastErr
		for (let i = 0; i < 4; i++) {
			try {
				renameSync(tmp, filePath)
				renamed = true
				break
			} catch (err) {
				lastErr = err
				if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') throw err
				const until = Date.now() + 15 * (i + 1)
				while (Date.now() < until) { /* wait */ }
			}
		}
		if (!renamed) throw lastErr
	} catch (err) {
		try { unlinkSync(tmp) } catch { /* ignore */ }
		throw err
	}
}

function ensureDir(dirPath) {
	if (!existsSync(dirPath)) mkdirSync(dirPath, { recursive: true })
}

async function ensureDirAsync(dirPath) {
	if (!existsSync(dirPath)) await mkdir(dirPath, { recursive: true })
}

function formatTimestamp(date = new Date()) {
	const pad = (n, len = 2) => String(n).padStart(len, '0')
	return [
		date.getUTCFullYear(),
		pad(date.getUTCMonth() + 1),
		pad(date.getUTCDate()),
		'T',
		pad(date.getUTCHours()),
		pad(date.getUTCMinutes()),
		pad(date.getUTCSeconds()),
		pad(date.getUTCMilliseconds(), 3),
		'Z',
	].join('')
}

function readJsonSafe(filePath, fallback) {
	if (!existsSync(filePath)) return fallback
	try {
		return JSON.parse(readFileSync(filePath, 'utf8'))
	} catch {
		return fallback
	}
}

function isFileEntry(dirPath, entry) {
	if (entry.isFile()) return true
	if (entry.isDirectory()) return false
	try {
		return statSync(join(dirPath, entry.name)).isFile()
	} catch {
		return false
	}
}

function statMeta(st) {
	const mtimeNs = String(st.mtimeNs)
	const size = Number(st.size)
	const updatedAt = new Date(Number(st.mtimeNs / 1_000_000n)).toISOString()
	return { mtimeNs, size, updatedAt }
}

function arraysEqual(a, b) {
	if (a === b) return true
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return false
	}
	return true
}

function clonePresetShallow(p) {
	const copy = { ...p }
	if (Array.isArray(p.tools)) copy.tools = p.tools.slice()
	if (Array.isArray(p.tags)) copy.tags = p.tags.slice()
	if (Array.isArray(p.mcp)) copy.mcp = p.mcp.slice()
	if (Array.isArray(p.skills)) copy.skills = p.skills.slice()
	if (Array.isArray(p.extraPlugins)) copy.extraPlugins = p.extraPlugins.map((r) => (r && typeof r === 'object' ? { ...r, ...(r.config ? { config: structuredClone(r.config) } : {}) } : r))
	return copy
}

function cloneTeamShallow(t) {
	return {
		...t,
		members: Array.isArray(t.members) ? t.members.map((m) => ({
			...m,
			...(Array.isArray(m.tools) ? { tools: m.tools.slice() } : {}),
			...(Array.isArray(m.skills) ? { skills: m.skills.slice() } : {}),
			...(Array.isArray(m.mcp) ? { mcp: m.mcp.slice() } : {}),
			...(Array.isArray(m.writeScopes) ? { writeScopes: m.writeScopes.slice() } : {}),
			...(Array.isArray(m.extraPlugins) ? { extraPlugins: m.extraPlugins.map((r) => (r && typeof r === 'object' ? { ...r, ...(r.config ? { config: structuredClone(r.config) } : {}) } : r)) } : {}),
		})) : [],
	}
}

/** 快速判断草稿对象是否与已校验的旧预设逐字段严格相等（零序列化跳过未改项）。 */
function presetsEqual(a, b) {
	if (a === b) return true
	if (!a || !b || typeof a !== 'object' || Array.isArray(a)) return false
	const keysA = Object.keys(a)
	const keysB = Object.keys(b)
	if (keysA.length !== keysB.length) return false
	for (let i = 0; i < keysA.length; i++) {
		const k = keysA[i]
		if (!Object.hasOwn(b, k)) return false
		const va = a[k]
		const vb = b[k]
		if (va === vb) continue
		if (Array.isArray(va) && Array.isArray(vb)) {
			if (k === 'extraPlugins') {
				if (JSON.stringify(va) !== JSON.stringify(vb)) return false
			} else if (!arraysEqual(va, vb)) {
				return false
			}
			continue
		}
		return false
	}
	return true
}

function valueDeepEqual(a, b) {
	if (a === b) return true
	if (Array.isArray(a) && Array.isArray(b)) {
		return a.length === b.length && a.every((item, i) => valueDeepEqual(item, b[i]))
	}
	if (a && b && typeof a === 'object' && typeof b === 'object') {
		return JSON.stringify(a) === JSON.stringify(b)
	}
	return false
}

const TEAM_MEMBER_COMPARE_KEYS = [
	'memberId', 'name', 'description', 'systemPrompt', 'tools', 'model', 'reasoningEffort',
	'skills', 'skillsMode', 'mcp', 'mcpMode', 'runtimeContext', 'personaMode', 'compaction', 'timeContext',
	'subagentControl', 'loadProjectInstructions', 'timeoutMs', 'enabled', 'extraPlugins',
	'stage', 'alias', 'roleInTeam', 'writeScopes', 'sourcePresetId', 'sourcePresetHash', 'degraded',
]

function teamsEqual(a, b) {
	if (a === b) return true
	if (!a || !b || typeof a !== 'object' || Array.isArray(a)) return false
	const keys = new Set([...Object.keys(a), ...Object.keys(b)])
	for (const k of keys) {
		const va = a[k]
		const vb = b[k]
		if (va === undefined && vb === undefined) continue
		if (k === 'members' && Array.isArray(va) && Array.isArray(vb)) {
			if (va.length !== vb.length) return false
			for (let j = 0; j < va.length; j++) {
				const ma = va[j]
				const mb = vb[j]
				if (ma === mb) continue
				if (!ma || !mb || typeof ma !== 'object' || typeof mb !== 'object') return false
				for (const mk of TEAM_MEMBER_COMPARE_KEYS) {
					if (!valueDeepEqual(ma[mk], mb[mk])) return false
				}
				const extraA = Object.keys(ma).filter((x) => !TEAM_MEMBER_COMPARE_KEYS.includes(x))
				const extraB = Object.keys(mb).filter((x) => !TEAM_MEMBER_COMPARE_KEYS.includes(x))
				if (extraA.length !== extraB.length || extraA.some((x) => !valueDeepEqual(ma[x], mb[x]))) return false
			}
			continue
		}
		if (!valueDeepEqual(va, vb)) return false
	}
	return true
}

function countHistoryFilesSync(baseDir, id) {
	if (!baseDir || !ID_PATTERN.test(id)) return 0
	const dir = join(baseDir, HISTORY_DIR, id)
	if (!existsSync(dir)) return 0
	try {
		const files = readdirSync(dir)
		let count = 0
		for (let i = 0; i < files.length; i++) {
			if (files[i].endsWith('.md')) count++
		}
		return count
	} catch {
		return 0
	}
}

function countTrashDirSync(baseDir) {
	if (!baseDir) return 0
	const tDir = join(baseDir, TRASH_DIR)
	if (!existsSync(tDir)) return 0
	try {
		const files = readdirSync(tDir)
		let count = 0
		for (let i = 0; i < files.length; i++) {
			if (files[i].endsWith('.md')) count++
		}
		return count
	} catch {
		return 0
	}
}

/**
 * 创建分层 Markdown 热存储实例。
 *
 * @param options
 * @param options.userDir - Profile / User 级预设目录（必填）。
 * @param options.workspaceDir - 可选 Workspace 级预设目录（如 `<workspace>/.dsh/presets`）。
 * @param options.legacyPresets - 旧版 `cordis.patch.yml` 中的 presets（首次自动迁移）。
 * @param options.legacyOrchestration - 旧版 `cordis.patch.yml` 中的 orchestration 布尔值。
 * @param options.logger - 可选日志对象。
 * @param options.onChange - 数据变化（内部写入或外部文件变动）时的同步钩子。
 */
export function createPresetStore(options) {
	const userDir = resolve(options.userDir)
	const workspaceDir = options.workspaceDir && resolve(options.workspaceDir) !== userDir
		? resolve(options.workspaceDir)
		: null
	const userTeamsDir = join(userDir, TEAMS_SUBDIR)
	const workspaceTeamsDir = workspaceDir ? join(dirname(workspaceDir), TEAMS_SUBDIR) : null
	const skillDirs = resolveSkillDirs({
		workspaceDir,
		workspaceSkillsDir: options.workspaceSkillsDir,
		userSkillsDir: options.userSkillsDir,
	})
	const skillsIndex = createSkillsIndex(skillDirs)
	const logger = options.logger
	let onChangeHook = typeof options.onChange === 'function' ? options.onChange : null

	const indexCachePath = join(userDir, INDEX_CACHE_FILE)
	/** 按文件路径缓存已解析条目（mtimeNs + size 精确校验，零误判）。 */
	const fileCache = new Map()
	/** 冷启动磁盘索引表（命中后移入 fileCache）。 */
	let diskIndexFiles = {}
	let indexCacheDirty = false
	let indexCacheTimer = null

	let presets = []
	let enabledPresetsCache = []
	let presetById = new Map()
	/** @type {Map<string, { scope: 'user' | 'workspace', overridesUser: boolean, filePath: string, updatedAt: string, historyDir: string, id: string }>} */
	let metaMap = new Map()
	let userEntries = new Map()
	let workspaceEntries = new Map()
	let orderIds = []

	let teams = []
	let enabledTeamsCache = []
	let teamById = new Map()
	let teamMetaMap = new Map()
	let userTeamEntries = new Map()
	let workspaceTeamEntries = new Map()
	let teamOrderIds = []
	let presetTeamRefsCache = null

	/** 惰性按需统计的历史计数缓存（启动期零遍历 .history 目录）。 */
	const historyCountCache = new Map()
	/** 回收站条目数缓存（null 表示待通过 readdirSync 懒计算）。 */
	let trashCountCache = null

	let orchestration = false
	const DEFAULT_PREFS = {
		defaultScope: 'user',
		defaultModel: '',
		defaultReasoningEffort: '',
		showUsageStats: true,
		projectScopedRecent: true,
		templateSourceUrl: '',
		compactionEnabled: true,
		compactionThresholdRatio: DEFAULT_COMPACTION_THRESHOLD_RATIO,
		timeContextEnabled: false,
		keepPresetsRegisteredOnStartup: false,
	}
	let prefs = { ...DEFAULT_PREFS }
	let workspaceConflicts = []
	let workspaceTeamConflicts = []
	let version = 0
	let writeChain = Promise.resolve()

	const watchers = []
	let watchDebounceTimer = null
	let watchingActive = false
	let diskDirty = false
	let pendingSkillsDirty = false
	const watchedDirs = new Set()

	ensureDir(userDir)
	loadDiskIndexCache()
	migrateLegacyIfNeeded()
	migrateLegacyWorkflowsIfNeeded()
	loadFromDisk()

	function loadDiskIndexCache() {
		const raw = readJsonSafe(indexCachePath, null)
		if (raw && raw.v === INDEX_CACHE_VERSION && raw.files && typeof raw.files === 'object') {
			diskIndexFiles = raw.files
		} else {
			diskIndexFiles = {}
		}
	}

	function buildIndexCachePayload() {
		const files = {}
		for (const [fp, item] of fileCache.entries()) {
			files[fp] = {
				mtimeNs: item.mtimeNs,
				size: item.size,
				updatedAt: item.updatedAt,
				kind: item.kind,
				value: item.value,
			}
		}
		return JSON.stringify({ v: INDEX_CACHE_VERSION, files })
	}

	function flushIndexCacheSync() {
		if (indexCacheTimer) {
			clearTimeout(indexCacheTimer)
			indexCacheTimer = null
		}
		if (!indexCacheDirty) return
		indexCacheDirty = false
		try {
			atomicWriteSync(indexCachePath, buildIndexCachePayload())
		} catch { /* 派生缓存写失败不影响真源 */ }
	}

	function scheduleSaveIndexCache() {
		if (!indexCacheDirty) return
		if (indexCacheTimer) clearTimeout(indexCacheTimer)
		indexCacheTimer = setTimeout(() => {
			indexCacheTimer = null
			if (!indexCacheDirty) return
			indexCacheDirty = false
			atomicWrite(indexCachePath, buildIndexCachePayload()).catch(() => { /* 派生缓存写失败不影响真源 */ })
		}, 400)
		indexCacheTimer.unref?.()
	}

	function getHistoryCacheKey(baseDir, id) {
		return `${baseDir}\0${id}`
	}

	function getHistoryCountCached(baseDir, id) {
		const key = getHistoryCacheKey(baseDir, id)
		const cached = historyCountCache.get(key)
		if (cached !== undefined) return cached
		const count = countHistoryFilesSync(baseDir, id)
		historyCountCache.set(key, count)
		return count
	}

	function invalidateHistoryCount(baseDir, id) {
		historyCountCache.delete(getHistoryCacheKey(baseDir, id))
	}

	function countTrash() {
		if (trashCountCache !== null && (!watchingActive || !diskDirty)) {
			return trashCountCache
		}
		let total = countTrashDirSync(userDir)
		if (workspaceDir) total += countTrashDirSync(workspaceDir)
		trashCountCache = total
		return total
	}

	async function writeSnapshot(baseDir, id, rawContent) {
		const dir = join(baseDir, HISTORY_DIR, id)
		await ensureDirAsync(dir)
		const seq = Math.random().toString(36).slice(2, 6)
		const versionId = `${formatTimestamp()}-${seq}`
		await atomicWrite(join(dir, `${versionId}.md`), rawContent)
		const key = getHistoryCacheKey(baseDir, id)
		const prevCount = historyCountCache.get(key)
		const estimated = prevCount !== undefined ? prevCount + 1 : MAX_HISTORY_PER_PRESET + 1
		if (estimated > MAX_HISTORY_PER_PRESET) {
			try {
				const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort()
				if (files.length > MAX_HISTORY_PER_PRESET) {
					const obsolete = files.slice(0, files.length - MAX_HISTORY_PER_PRESET)
					await Promise.all(obsolete.map((file) => unlink(join(dir, file)).catch(() => {})))
					historyCountCache.set(key, MAX_HISTORY_PER_PRESET)
				} else {
					historyCountCache.set(key, files.length)
				}
			} catch {
				historyCountCache.delete(key)
			}
		} else {
			historyCountCache.set(key, estimated)
		}
		return versionId
	}

	async function writeTrashEntry(baseDir, id, rawContent, prefix = '') {
		const dir = join(baseDir, TRASH_DIR)
		await ensureDirAsync(dir)
		const seq = Math.random().toString(36).slice(2, 6)
		const trashId = `${prefix}${id}__${formatTimestamp()}-${seq}`
		await atomicWrite(join(dir, `${trashId}.md`), rawContent)
		if (trashCountCache !== null) trashCountCache += 1
		try {
			const mdFiles = (await readdir(dir)).filter((f) => f.endsWith('.md'))
			if (mdFiles.length > MAX_TRASH_ITEMS) {
				const withMtime = await Promise.all(mdFiles.map(async (f) => {
					const st = await stat(join(dir, f))
					return { name: f, mtime: st.mtimeMs }
				}))
				withMtime.sort((a, b) => a.mtime - b.mtime)
				const obsolete = withMtime.slice(0, withMtime.length - MAX_TRASH_ITEMS)
				await Promise.all(obsolete.map((item) => unlink(join(dir, item.name)).catch(() => {})))
				trashCountCache = null
			}
		} catch {
			trashCountCache = null
		}
		return trashId
	}

	/** 增量扫描单个预设目录：按 (mtimeNs, size) 命中内存/冷启缓存，未变文件零读盘解析。 */
	function scanPresetDir(dirPath, { isWorkspace = false } = {}) {
		const map = new Map()
		if (!dirPath || !existsSync(dirPath)) return map
		let entries
		try {
			entries = readdirSync(dirPath, { withFileTypes: true })
		} catch (error) {
			logger?.warn?.(`agent-presets: 读取目录 ${dirPath} 失败：${String(error?.message ?? error)}`)
			return map
		}
		const sanitizeWorkspacePreset = (preset, fullPath) => {
			if (!isWorkspace || !Array.isArray(preset?.extraPlugins) || preset.extraPlugins.length === 0) return preset
			logger?.warn?.(`agent-presets: 工作区预设 ${preset.id}（${fullPath}）含 extraPlugins，已出于安全边界默认剥离。`)
			const copy = { ...preset }
			delete copy.extraPlugins
			return copy
		}
		for (let i = 0; i < entries.length; i++) {
			const entry = entries[i]
			if (!isFileEntry(dirPath, entry)) continue
			const name = entry.name
			if (!name.endsWith('.md') || name.startsWith('.') || name.startsWith('_')) continue
			const fallbackId = name.slice(0, -3)
			const fullPath = join(dirPath, name)
			let st
			try {
				st = statSync(fullPath, { bigint: true })
			} catch {
				continue
			}
			const sm = statMeta(st)
			const memHit = fileCache.get(fullPath)
			if (memHit && memHit.kind === 'preset' && memHit.mtimeNs === sm.mtimeNs && memHit.size === sm.size) {
				const safeVal = sanitizeWorkspacePreset(memHit.value, fullPath)
				map.set(safeVal.id, {
					preset: safeVal,
					serialized: memHit.serialized,
					filePath: fullPath,
					updatedAt: memHit.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				continue
			}
			const diskHit = diskIndexFiles[fullPath]
			if (diskHit && diskHit.kind === 'preset' && diskHit.mtimeNs === sm.mtimeNs && diskHit.size === sm.size && diskHit.value?.id) {
				const safeVal = sanitizeWorkspacePreset(diskHit.value, fullPath)
				const cachedEntry = {
					kind: 'preset',
					value: safeVal,
					serialized: null,
					filePath: fullPath,
					updatedAt: diskHit.updatedAt || sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				}
				fileCache.set(fullPath, cachedEntry)
				map.set(safeVal.id, {
					preset: safeVal,
					serialized: null,
					filePath: fullPath,
					updatedAt: cachedEntry.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				continue
			}
			try {
				const rawText = readFileSync(fullPath, 'utf8')
				const parsed = parseMarkdownPreset(rawText, fallbackId)
				const validated = validatePreset(parsed, new Set())
				if (validated.issues) {
					logger?.warn?.(`agent-presets: 跳过非法预设文件 ${fullPath}：${validated.issues.map((item) => item.message).join('；')}`)
					continue
				}
				const safeVal = sanitizeWorkspacePreset(validated.value, fullPath)
				const cachedEntry = {
					kind: 'preset',
					value: safeVal,
					serialized: rawText,
					filePath: fullPath,
					updatedAt: sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				}
				fileCache.set(fullPath, cachedEntry)
				indexCacheDirty = true
				map.set(safeVal.id, {
					preset: safeVal,
					serialized: rawText,
					filePath: fullPath,
					updatedAt: sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
			} catch (error) {
				logger?.warn?.(`agent-presets: 解析预设文件 ${fullPath} 失败：${String(error?.message ?? error)}`)
			}
		}
		return map
	}

	function buildPresetSnapshotMap() {
		const map = new Map()
		for (const [id, entry] of userEntries.entries()) map.set(id, entry.preset)
		for (const [id, entry] of workspaceEntries.entries()) map.set(id, entry.preset)
		return map
	}

	/** 增量扫描单个团队目录：按 (mtimeNs, size) 命中内存/冷启缓存，未变文件零读盘解析。 */
	function scanTeamDir(dirPath, { isWorkspace = false } = {}) {
		const map = new Map()
		if (!dirPath || !existsSync(dirPath)) return map
		let entries
		try {
			entries = readdirSync(dirPath, { withFileTypes: true })
		} catch (error) {
			logger?.warn?.(`agent-presets: 读取团队目录 ${dirPath} 失败：${String(error?.message ?? error)}`)
			return map
		}
		const sanitizeWorkspaceTeam = (team, fullPath) => {
			if (!isWorkspace || !Array.isArray(team?.members)) return team
			let stripped = false
			const members = team.members.map((m) => {
				if (!Array.isArray(m?.extraPlugins) || m.extraPlugins.length === 0) return m
				stripped = true
				const copy = { ...m }
				delete copy.extraPlugins
				return copy
			})
			if (!stripped) return team
			logger?.warn?.(`agent-presets: 工作区团队 ${team.id}（${fullPath}）成员含 extraPlugins，已出于安全边界默认剥离。`)
			return { ...team, members }
		}
		for (let i = 0; i < entries.length; i++) {
			const entry = entries[i]
			if (!isFileEntry(dirPath, entry)) continue
			const name = entry.name
			if (!name.endsWith('.md') || name.startsWith('.') || name.startsWith('_')) continue
			const fallbackId = name.slice(0, -3)
			const fullPath = join(dirPath, name)
			let st
			try {
				st = statSync(fullPath, { bigint: true })
			} catch {
				continue
			}
			const sm = statMeta(st)
			const memHit = fileCache.get(fullPath)
			if (memHit && memHit.kind === 'team' && memHit.mtimeNs === sm.mtimeNs && memHit.size === sm.size) {
				const safeVal = sanitizeWorkspaceTeam(memHit.value, fullPath)
				map.set(safeVal.id, {
					team: safeVal,
					serialized: memHit.serialized,
					filePath: fullPath,
					updatedAt: memHit.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				continue
			}
			const diskHit = diskIndexFiles[fullPath]
			if (diskHit && diskHit.kind === 'team' && diskHit.mtimeNs === sm.mtimeNs && diskHit.size === sm.size && diskHit.value?.id) {
				const safeVal = sanitizeWorkspaceTeam(diskHit.value, fullPath)
				const cachedEntry = {
					kind: 'team',
					value: safeVal,
					serialized: null,
					filePath: fullPath,
					updatedAt: diskHit.updatedAt || sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				}
				fileCache.set(fullPath, cachedEntry)
				map.set(safeVal.id, {
					team: safeVal,
					serialized: null,
					filePath: fullPath,
					updatedAt: cachedEntry.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				continue
			}
			try {
				const rawText = readFileSync(fullPath, 'utf8')
				const parsed = parseMarkdownTeam(rawText, fallbackId)
				const migration = migrateLegacyTeamMembers(parsed, buildPresetSnapshotMap())
				const validated = validateTeam(migration.team)
				if (validated.issues) {
					logger?.warn?.(`agent-presets: 跳过非法团队文件 ${fullPath}：${validated.issues.map((item) => item.message).join('；')}`)
					continue
				}
				let finalSm = sm
				let serialized = rawText
				if (migration.migrated) {
					serialized = serializeMarkdownTeam(validated.value)
					try {
						atomicWriteSync(fullPath, serialized)
						finalSm = statMeta(statSync(fullPath, { bigint: true }))
					} catch (error) {
						logger?.warn?.(`agent-presets: 迁移旧版团队成员写盘失败（已按迁移结果加载） ${fullPath}：${String(error?.message ?? error)}`)
					}
				}
				const safeVal = sanitizeWorkspaceTeam(validated.value, fullPath)
				const cachedEntry = {
					kind: 'team',
					value: safeVal,
					serialized,
					filePath: fullPath,
					updatedAt: finalSm.updatedAt,
					mtimeNs: finalSm.mtimeNs,
					size: finalSm.size,
				}
				fileCache.set(fullPath, cachedEntry)
				indexCacheDirty = true
				map.set(safeVal.id, {
					team: safeVal,
					serialized,
					filePath: fullPath,
					updatedAt: finalSm.updatedAt,
					mtimeNs: finalSm.mtimeNs,
					size: finalSm.size,
				})
			} catch (error) {
				logger?.warn?.(`agent-presets: 解析团队文件 ${fullPath} 失败：${String(error?.message ?? error)}`)
			}
		}
		return map
	}

	function rebuildPresetsState(savedOrder) {
		const merged = new Map()
		const nextMeta = new Map()
		const nextConflicts = []
		for (const [id, entry] of userEntries.entries()) {
			merged.set(id, entry.preset)
			nextMeta.set(id, {
				scope: 'user',
				overridesUser: false,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
				historyDir: userDir,
				id,
			})
		}
		// 安全边界（N8）：工作区 .dsh/presets 不得静默覆盖用户全局已存在的同名预设。
		for (const [id, entry] of workspaceEntries.entries()) {
			if (userEntries.has(id)) {
				nextConflicts.push({ id, workspaceFile: entry.filePath, reason: 'user_takes_precedence' })
				logger?.warn?.(`agent-presets: 检测到工作区同名预设 ${id}（${entry.filePath}），已保留用户全局预设并忽略工作区覆盖。`)
				continue
			}
			merged.set(id, entry.preset)
			nextMeta.set(id, {
				scope: 'workspace',
				overridesUser: false,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
				historyDir: workspaceDir,
				id,
			})
		}
		workspaceConflicts = nextConflicts

		const orderIndex = new Map()
		if (Array.isArray(savedOrder)) {
			for (let i = 0; i < savedOrder.length; i++) {
				const id = savedOrder[i]
				if (typeof id === 'string' && !orderIndex.has(id)) orderIndex.set(id, i)
			}
		}
		const orderedIds = [...merged.keys()].sort((a, b) => {
			const ia = orderIndex.has(a) ? orderIndex.get(a) : Number.MAX_SAFE_INTEGER
			const ib = orderIndex.has(b) ? orderIndex.get(b) : Number.MAX_SAFE_INTEGER
			if (ia !== ib) return ia - ib
			return a.localeCompare(b)
		})

		const nextPresets = orderedIds.map((id) => merged.get(id))
		const changed = nextPresets.length !== presets.length
			|| nextPresets.some((p, i) => p !== presets[i])
		presets = nextPresets
		presetById = merged
		enabledPresetsCache = presets.filter((p) => p.enabled !== false)
		metaMap = nextMeta
		orderIds = orderedIds
		return changed
	}

	function rebuildTeamsState(savedTeamOrder) {
		const mergedTeams = new Map()
		const nextTeamMeta = new Map()
		const nextTeamConflicts = []
		for (const [id, entry] of userTeamEntries.entries()) {
			mergedTeams.set(id, entry.team)
			nextTeamMeta.set(id, {
				scope: 'user',
				overridesUser: false,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
			})
		}
		for (const [id, entry] of workspaceTeamEntries.entries()) {
			if (userTeamEntries.has(id)) {
				nextTeamConflicts.push({ id, workspaceFile: entry.filePath, reason: 'user_takes_precedence' })
				logger?.warn?.(`agent-presets: 检测到工作区同名团队 ${id}（${entry.filePath}），已保留用户全局团队并忽略工作区覆盖。`)
				continue
			}
			mergedTeams.set(id, entry.team)
			nextTeamMeta.set(id, {
				scope: 'workspace',
				overridesUser: false,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
			})
		}
		workspaceTeamConflicts = nextTeamConflicts
		const teamOrderIndex = new Map()
		if (Array.isArray(savedTeamOrder)) {
			for (let i = 0; i < savedTeamOrder.length; i++) {
				const id = savedTeamOrder[i]
				if (typeof id === 'string' && !teamOrderIndex.has(id)) teamOrderIndex.set(id, i)
			}
		}
		const orderedTeamIds = [...mergedTeams.keys()].sort((a, b) => {
			const ia = teamOrderIndex.has(a) ? teamOrderIndex.get(a) : Number.MAX_SAFE_INTEGER
			const ib = teamOrderIndex.has(b) ? teamOrderIndex.get(b) : Number.MAX_SAFE_INTEGER
			if (ia !== ib) return ia - ib
			return a.localeCompare(b)
		})
		const nextTeams = orderedTeamIds.map((id) => mergedTeams.get(id))
		const changed = nextTeams.length !== teams.length
			|| nextTeams.some((t, i) => t !== teams[i])
		teams = nextTeams
		teamById = mergedTeams
		enabledTeamsCache = teams.filter((t) => t.enabled !== false)
		teamMetaMap = nextTeamMeta
		teamOrderIds = orderedTeamIds
		if (changed || presetTeamRefsCache === null) {
			presetTeamRefsCache = buildPresetTeamRefsMap(teams)
		}
		return changed
	}

	function migrateLegacyWorkflowsIfNeeded() {
		const markerPath = join(userDir, TEAMS_MIGRATED_MARKER)
		const legacyFile = join(userDir, LEGACY_WORKFLOWS_FILE)
		if (existsSync(markerPath) || !existsSync(legacyFile)) return
		const raw = readJsonSafe(legacyFile, null)
		if (!Array.isArray(raw) || raw.length === 0) return
		ensureDir(userTeamsDir)
		const presetSnapshot = new Map()
		for (const [id, entry] of scanPresetDir(userDir).entries()) presetSnapshot.set(id, entry.preset)
		if (workspaceDir) for (const [id, entry] of scanPresetDir(workspaceDir).entries()) presetSnapshot.set(id, entry.preset)
		const migratedIds = []
		for (const wf of raw) {
			const team = convertWorkflowToTeam(wf, presetSnapshot)
			if (!team) continue
			const target = join(userTeamsDir, `${team.id}.md`)
			if (!existsSync(target)) {
				try {
					atomicWriteSync(target, serializeMarkdownTeam(team))
					migratedIds.push(team.id)
				} catch (error) {
					logger?.warn?.(`agent-presets: 迁移旧版工作流 ${team.id} 写盘失败：${String(error?.message ?? error)}`)
				}
			}
		}
		try {
			atomicWriteSync(
				markerPath,
				JSON.stringify({ migratedAt: new Date().toISOString(), ids: migratedIds }, null, 2) + '\n',
			)
		} catch (error) {
			logger?.warn?.(`agent-presets: 迁移旧版工作流标记写盘失败：${String(error?.message ?? error)}`)
		}
	}

	function migrateLegacyIfNeeded() {
		const markerPath = join(userDir, MIGRATED_MARKER)
		const legacyPresets = Array.isArray(options.legacyPresets) ? options.legacyPresets : []
		if (legacyPresets.length > 0 && !existsSync(markerPath)) {
			const migratedIds = []
			for (const preset of legacyPresets) {
				if (!preset?.id || !ID_PATTERN.test(preset.id)) continue
				const target = join(userDir, `${preset.id}.md`)
				if (!existsSync(target)) {
					atomicWriteSync(target, serializeMarkdownPreset(preset))
					migratedIds.push(preset.id)
				}
			}
			const orderPath = join(userDir, ORDER_FILE)
			if (!existsSync(orderPath)) {
				atomicWriteSync(orderPath, JSON.stringify(legacyPresets.map((p) => p.id), null, 2) + '\n')
			}
			// 修复：启动迁移必须同步写 marker，避免悬空未 await 的异步 Promise 竞态。
			atomicWriteSync(
				markerPath,
				JSON.stringify({ migratedAt: new Date().toISOString(), ids: migratedIds }, null, 2) + '\n',
			)
		}
		const settingsPath = join(userDir, SETTINGS_FILE)
		if (!existsSync(settingsPath) && typeof options.legacyOrchestration === 'boolean') {
			atomicWriteSync(settingsPath, JSON.stringify({ orchestration: options.legacyOrchestration }, null, 2) + '\n')
		}
	}

	function loadFromDisk() {
		userEntries = scanPresetDir(userDir, { isWorkspace: false })
		workspaceEntries = workspaceDir ? scanPresetDir(workspaceDir, { isWorkspace: true }) : new Map()
		const savedOrder = readJsonSafe(join(userDir, ORDER_FILE), [])
		const presetsChanged = rebuildPresetsState(savedOrder)

		userTeamEntries = scanTeamDir(userTeamsDir, { isWorkspace: false })
		workspaceTeamEntries = workspaceTeamsDir ? scanTeamDir(workspaceTeamsDir, { isWorkspace: true }) : new Map()
		const savedTeamOrder = readJsonSafe(join(userDir, TEAMS_ORDER_FILE), [])
		const teamsChanged = rebuildTeamsState(savedTeamOrder)

		// 清理已从磁盘删除的文件缓存条目
		const livePaths = new Set()
		for (const e of userEntries.values()) livePaths.add(e.filePath)
		for (const e of workspaceEntries.values()) livePaths.add(e.filePath)
		for (const e of userTeamEntries.values()) livePaths.add(e.filePath)
		for (const e of workspaceTeamEntries.values()) livePaths.add(e.filePath)
		for (const fp of fileCache.keys()) {
			if (!livePaths.has(fp)) {
				fileCache.delete(fp)
				indexCacheDirty = true
			}
		}

		const prevOrch = orchestration
		const prevPrefsJson = JSON.stringify(prefs)
		const settings = readJsonSafe(join(userDir, SETTINGS_FILE), null)
		if (settings && typeof settings.orchestration === 'boolean') {
			orchestration = settings.orchestration
		} else {
			orchestration = options.legacyOrchestration === true
		}
		const rawTemplateUrl = typeof settings?.templateSourceUrl === 'string' ? settings.templateSourceUrl.trim() : ''
		let safeTemplateUrl = ''
		if (rawTemplateUrl !== '') {
			const checkedUrl = validateTemplateSourceUrl(rawTemplateUrl)
			if (checkedUrl.ok) {
				safeTemplateUrl = checkedUrl.value
			} else {
				logger?.warn?.(`agent-presets: 已忽略不安全的 templateSourceUrl（${rawTemplateUrl}）：${checkedUrl.message}`)
			}
		}
		let safeCompactionThresholdRatio = DEFAULT_COMPACTION_THRESHOLD_RATIO
		if (settings?.compactionThresholdRatio !== undefined) {
			const checkedRatio = validateCompactionThresholdRatio(settings.compactionThresholdRatio)
			if (checkedRatio.ok) {
				safeCompactionThresholdRatio = checkedRatio.value
			} else {
				logger?.warn?.(`agent-presets: 已忽略非法的 compactionThresholdRatio（${settings.compactionThresholdRatio}）：${checkedRatio.message}`)
			}
		}
		prefs = {
			defaultScope: settings?.defaultScope === 'workspace' ? 'workspace' : 'user',
			defaultModel: typeof settings?.defaultModel === 'string' ? settings.defaultModel.trim() : '',
			defaultReasoningEffort: typeof settings?.defaultReasoningEffort === 'string' ? settings.defaultReasoningEffort.trim() : '',
			showUsageStats: settings?.showUsageStats !== false,
			projectScopedRecent: settings?.projectScopedRecent !== false,
			templateSourceUrl: safeTemplateUrl,
			compactionEnabled: settings?.compactionEnabled !== false,
			compactionThresholdRatio: safeCompactionThresholdRatio,
			timeContextEnabled: settings?.timeContextEnabled === true,
			keepPresetsRegisteredOnStartup: settings?.keepPresetsRegisteredOnStartup === true,
		}
		const settingsChanged = orchestration !== prevOrch || JSON.stringify(prefs) !== prevPrefsJson

		diskDirty = false
		if (presetsChanged || teamsChanged || settingsChanged || version === 0) {
			version++
		}
		scheduleSaveIndexCache()
		return { presetsChanged, teamsChanged, settingsChanged }
	}

	/**
	 * 仅在存在外部未同步变更风险时才执行增量 stat 对账：
	 * - 已开启监听且无外部变更事件（diskDirty === false）：零系统调用直接放行；
	 * - 其余情况：执行基于 (mtimeNs, size) 的轻量增量对账，未改文件零读盘。
	 */
	function reconcileDiskIfNeeded() {
		if (watchingActive && !diskDirty) return
		loadFromDisk()
	}

	function enqueue(fn) {
		const next = writeChain.then(fn, fn)
		writeChain = next.then(() => undefined, () => undefined)
		return next
	}

	function resolveTargetDir(scope) {
		if (scope === 'workspace') {
			if (!workspaceDir) throw new Error('当前环境未配置项目级预设目录，无法保存到 workspace 作用域。')
			ensureDir(workspaceDir)
			watchDirIfNeeded(workspaceDir)
			return workspaceDir
		}
		ensureDir(userDir)
		watchDirIfNeeded(userDir)
		return userDir
	}

	function resolveTeamTargetDir(scope) {
		if (scope === 'workspace') {
			if (!workspaceTeamsDir) throw new Error('当前环境未配置项目级团队目录，无法保存到 workspace 作用域。')
			ensureDir(workspaceTeamsDir)
			watchDirIfNeeded(workspaceTeamsDir)
			return workspaceTeamsDir
		}
		ensureDir(userTeamsDir)
		watchDirIfNeeded(userTeamsDir)
		return userTeamsDir
	}

	function serializeMetaEntry(m) {
		if (!m) return undefined
		return {
			scope: m.scope,
			overridesUser: m.overridesUser,
			filePath: m.filePath,
			updatedAt: m.updatedAt,
			historyCount: getHistoryCountCached(m.historyDir, m.id),
		}
	}

	/**
	 * 串行事务更新预设清单（增量校验 + 仅落盘变更文件 + 原位更新内存索引）。
	 *
	 * @param {(current: Array<object>) => Array<object>} update - 根据当前最新清单计算下一份清单。
	 * @param {{ scopeOverrides?: Record<string, 'user' | 'workspace'>, renamedFrom?: Record<string, string> }} [writeOptions]
	 */
	function mutatePresets(update, writeOptions = {}) {
		return enqueue(async () => {
			reconcileDiskIfNeeded()
			const currentSnapshot = presets.map(clonePresetShallow)
			const prevMeta = new Map(metaMap)
			const prevById = new Map(presetById)

			const nextRaw = update(currentSnapshot)
			if (!Array.isArray(nextRaw)) {
				throw new Error('agent-presets config presets 必须是数组')
			}

			// 增量校验：与旧版本逐字段严格相同的预设直接复用原对象引用，避免 100 份全量重复校验。
			const seen = new Set()
			const nextList = []
			const issues = []
			for (let i = 0; i < nextRaw.length; i++) {
				const raw = nextRaw[i]
				const existing = raw && typeof raw === 'object' && typeof raw.id === 'string' ? prevById.get(raw.id) : undefined
				if (existing && !seen.has(existing.id) && presetsEqual(raw, existing)) {
					seen.add(existing.id)
					nextList.push(existing)
					continue
				}
				const checked = validatePreset(raw, seen)
				if (checked.issues) {
					for (const issue of checked.issues) {
						issues.push(`预设校验失败：${issue.message}`)
					}
				} else {
					nextList.push(checked.value)
				}
			}
			if (issues.length > 0) throw new Error(issues.join('；'))

			const nextById = new Map(nextList.map((p) => [p.id, p]))
			const scopeOverrides = writeOptions.scopeOverrides || {}
			const renamedFrom = writeOptions.renamedFrom || {}
			const renamedOldIds = new Set(Object.values(renamedFrom).filter(Boolean))

			const ioTasks = []

			// 1. 删除的预设：移入回收站并删除对应作用域文件
			for (const [oldId] of prevById.entries()) {
				if (nextById.has(oldId)) continue
				const oldMeta = prevMeta.get(oldId)
				const isWorkspace = oldMeta?.scope === 'workspace' && Boolean(workspaceDir)
				const dir = isWorkspace ? workspaceDir : userDir
				const entriesMap = isWorkspace ? workspaceEntries : userEntries
				const oldEntry = entriesMap.get(oldId)
				const filePath = join(dir, `${oldId}.md`)
				ioTasks.push((async () => {
					let rawBefore = oldEntry?.serialized ?? null
					if (rawBefore === null && existsSync(filePath)) {
						rawBefore = await readFile(filePath, 'utf8')
					}
					if (rawBefore !== null) {
						if (!renamedOldIds.has(oldId)) {
							await writeTrashEntry(dir, oldId, rawBefore)
						}
						try { await unlink(filePath) } catch { /* ignore */ }
					}
					entriesMap.delete(oldId)
					fileCache.delete(filePath)
					indexCacheDirty = true
				})())
			}

			// 2. 仅处理新增、内容变化或切换作用域的预设（未变项零序列化、零读盘、零写盘）
			for (let i = 0; i < nextList.length; i++) {
				const nextPreset = nextList[i]
				const oldPreset = prevById.get(nextPreset.id)
				const prevScope = prevMeta.get(nextPreset.id)?.scope
				const renamedOldId = renamedFrom[nextPreset.id]
				const targetScope = scopeOverrides[nextPreset.id]
					|| prevScope
					|| (renamedOldId ? prevMeta.get(renamedOldId)?.scope : undefined)
					|| 'user'

				const scopeChanged = Boolean(prevScope && prevScope !== targetScope)
				const contentChanged = nextPreset !== oldPreset
				if (!contentChanged && !scopeChanged) continue

				const targetDir = resolveTargetDir(targetScope)
				const targetEntries = targetScope === 'workspace' ? workspaceEntries : userEntries
				const targetPath = join(targetDir, `${nextPreset.id}.md`)
				const serialized = serializeMarkdownPreset(nextPreset)
				const existingEntry = targetEntries.get(nextPreset.id)

				ioTasks.push((async () => {
					if (scopeChanged && !scopeOverrides.__keepOldScope) {
						const oldIsWs = prevScope === 'workspace' && Boolean(workspaceDir)
						const oldDir = oldIsWs ? workspaceDir : userDir
						const oldMap = oldIsWs ? workspaceEntries : userEntries
						const oldPath = join(oldDir, `${nextPreset.id}.md`)
						const oldScopeEntry = oldMap.get(nextPreset.id)
						let oldRaw = oldScopeEntry?.serialized ?? null
						if (oldRaw === null && existsSync(oldPath)) {
							oldRaw = await readFile(oldPath, 'utf8')
						}
						if (oldRaw !== null) {
							await writeSnapshot(oldDir, nextPreset.id, oldRaw)
							try { await unlink(oldPath) } catch { /* ignore */ }
						}
						oldMap.delete(nextPreset.id)
						fileCache.delete(oldPath)
					}

					let alreadyOnDisk = existingEntry?.serialized ?? null
					if (alreadyOnDisk === null && existsSync(targetPath)) {
						alreadyOnDisk = await readFile(targetPath, 'utf8')
					}

					if (alreadyOnDisk !== serialized) {
						const ops = [atomicWrite(targetPath, serialized)]
						if (alreadyOnDisk !== null) {
							ops.push(writeSnapshot(targetDir, nextPreset.id, alreadyOnDisk))
						} else if (oldPreset && prevScope === targetScope) {
							ops.push(writeSnapshot(targetDir, nextPreset.id, serializeMarkdownPreset(oldPreset)))
						}
						await Promise.all(ops)
					}

					const st = await stat(targetPath, { bigint: true })
					const sm = statMeta(st)
					const nextEntry = {
						preset: nextPreset,
						serialized,
						filePath: targetPath,
						updatedAt: sm.updatedAt,
						mtimeNs: sm.mtimeNs,
						size: sm.size,
					}
					targetEntries.set(nextPreset.id, nextEntry)
					fileCache.set(targetPath, {
						kind: 'preset',
						value: nextPreset,
						serialized,
						filePath: targetPath,
						updatedAt: sm.updatedAt,
						mtimeNs: sm.mtimeNs,
						size: sm.size,
					})
					indexCacheDirty = true
				})())
			}

			// 3. 预设改名时自动级联更新所有团队中的成员引用（零断链）
			let teamsCascaded = false
			const renameEntries = Object.entries(renamedFrom).filter(([newId, oldId]) => newId && oldId && newId !== oldId)
			if (renameEntries.length > 0) {
				const oldToNew = new Map(renameEntries.map(([newId, oldId]) => [oldId, newId]))
				const cascadeInMap = (entriesMap) => {
					for (const [tid, entry] of entriesMap.entries()) {
						let touched = false
						const nextMembers = (entry.team.members || []).map((m) => {
							const mapped = oldToNew.get(m.presetId)
							if (!mapped) return m
							touched = true
							return { ...m, presetId: mapped }
						})
						if (!touched) continue
						teamsCascaded = true
						const updatedTeam = { ...entry.team, members: nextMembers }
						const teamMd = serializeMarkdownTeam(updatedTeam)
						ioTasks.push((async () => {
							await atomicWrite(entry.filePath, teamMd)
							const st = await stat(entry.filePath, { bigint: true })
							const sm = statMeta(st)
							entriesMap.set(tid, {
								team: updatedTeam,
								serialized: teamMd,
								filePath: entry.filePath,
								updatedAt: sm.updatedAt,
								mtimeNs: sm.mtimeNs,
								size: sm.size,
							})
							fileCache.set(entry.filePath, {
								kind: 'team',
								value: updatedTeam,
								serialized: teamMd,
								filePath: entry.filePath,
								updatedAt: sm.updatedAt,
								mtimeNs: sm.mtimeNs,
								size: sm.size,
							})
							indexCacheDirty = true
						})())
					}
				}
				cascadeInMap(userTeamEntries)
				cascadeInMap(workspaceTeamEntries)
			}

			// 4. 仅在顺序真正变化时写 _order.json
			const nextOrder = nextList.map((p) => p.id)
			if (!arraysEqual(nextOrder, orderIds)) {
				ioTasks.push(atomicWrite(join(userDir, ORDER_FILE), JSON.stringify(nextOrder, null, 2) + '\n'))
			}

			if (ioTasks.length > 0) await Promise.all(ioTasks)

			// 5. 原位刷新内存索引（彻底消除二次全量 loadFromDisk）
			rebuildPresetsState(nextOrder)
			if (teamsCascaded) rebuildTeamsState(teamOrderIds)
			diskDirty = false
			version++
			scheduleSaveIndexCache()
			await onChangeHook?.(presets, {
				presetsChanged: true,
				teamsChanged: teamsCascaded,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
			return presets
		})
	}

	/**
	 * 串行事务更新预设团队清单（增量写盘 + 回收站保护 + 原位刷新）。
	 *
	 * @param {(current: Array<object>) => Array<object>} update
	 * @param {{ scopeOverrides?: Record<string, 'user' | 'workspace'>, renamedFrom?: Record<string, string> }} [writeOptions]
	 */
	function mutateTeams(update, writeOptions = {}) {
		return enqueue(async () => {
			reconcileDiskIfNeeded()
			const currentSnapshot = teams.map(cloneTeamShallow)
			const prevMeta = new Map(teamMetaMap)
			const prevById = new Map(teamById)

			const nextRaw = update(currentSnapshot)
			if (!Array.isArray(nextRaw)) throw new Error('teams 必须是数组')

			const seen = new Set()
			const nextList = []
			for (let i = 0; i < nextRaw.length; i++) {
				const rawTeam = nextRaw[i]
				const existing = rawTeam && typeof rawTeam === 'object' && typeof rawTeam.id === 'string' ? prevById.get(rawTeam.id) : undefined
				if (existing && !seen.has(existing.id) && teamsEqual(rawTeam, existing)) {
					seen.add(existing.id)
					nextList.push(existing)
					continue
				}
				const checked = validateTeam(rawTeam, seen)
				if (checked.issues) {
					throw new Error(checked.issues.map((item) => item.message).join('；'))
				}
				nextList.push(checked.value)
			}

			const nextById = new Map(nextList.map((t) => [t.id, t]))
			const scopeOverrides = writeOptions.scopeOverrides || {}
			const renamedFrom = writeOptions.renamedFrom || {}
			const renamedOldIds = new Set(Object.values(renamedFrom).filter(Boolean))
			const ioTasks = []

			// 1. 删除的团队移入回收站
			for (const [oldId] of prevById.entries()) {
				if (nextById.has(oldId)) continue
				const oldMeta = prevMeta.get(oldId)
				const isWs = oldMeta?.scope === 'workspace' && Boolean(workspaceTeamsDir)
				const teamsDir = isWs ? workspaceTeamsDir : userTeamsDir
				const trashRoot = isWs && workspaceDir ? workspaceDir : userDir
				const entriesMap = isWs ? workspaceTeamEntries : userTeamEntries
				const oldEntry = entriesMap.get(oldId)
				const filePath = join(teamsDir, `${oldId}.md`)
				ioTasks.push((async () => {
					let rawBefore = oldEntry?.serialized ?? null
					if (rawBefore === null && existsSync(filePath)) {
						rawBefore = await readFile(filePath, 'utf8')
					}
					if (rawBefore !== null) {
						if (!renamedOldIds.has(oldId)) {
							await writeTrashEntry(trashRoot, oldId, rawBefore, TEAM_TRASH_PREFIX)
						}
						try { await unlink(filePath) } catch { /* ignore */ }
					}
					entriesMap.delete(oldId)
					fileCache.delete(filePath)
					indexCacheDirty = true
				})())
			}

			// 2. 仅写新增/修改/切换作用域的团队
			for (let i = 0; i < nextList.length; i++) {
				const nextTeam = nextList[i]
				const oldTeam = prevById.get(nextTeam.id)
				const prevScope = prevMeta.get(nextTeam.id)?.scope
				const renamedOldId = renamedFrom[nextTeam.id]
				const targetScope = scopeOverrides[nextTeam.id]
					|| prevScope
					|| (renamedOldId ? prevMeta.get(renamedOldId)?.scope : undefined)
					|| 'user'

				const scopeChanged = Boolean(prevScope && prevScope !== targetScope)
				const contentChanged = nextTeam !== oldTeam
				if (!contentChanged && !scopeChanged) continue

				const targetDir = resolveTeamTargetDir(targetScope)
				const targetEntries = targetScope === 'workspace' ? workspaceTeamEntries : userTeamEntries
				const targetPath = join(targetDir, `${nextTeam.id}.md`)
				const serialized = serializeMarkdownTeam(nextTeam)
				const existingEntry = targetEntries.get(nextTeam.id)

				ioTasks.push((async () => {
					if (scopeChanged) {
						const oldIsWs = prevScope === 'workspace' && Boolean(workspaceTeamsDir)
						const oldDir = oldIsWs ? workspaceTeamsDir : userTeamsDir
						const oldMap = oldIsWs ? workspaceTeamEntries : userTeamEntries
						const oldPath = join(oldDir, `${nextTeam.id}.md`)
						try { await unlink(oldPath) } catch { /* ignore */ }
						oldMap.delete(nextTeam.id)
						fileCache.delete(oldPath)
					}

					let alreadyOnDisk = existingEntry?.serialized ?? null
					if (alreadyOnDisk === null && existsSync(targetPath)) {
						alreadyOnDisk = await readFile(targetPath, 'utf8')
					}
					if (alreadyOnDisk !== serialized) {
						await atomicWrite(targetPath, serialized)
					}

					const st = await stat(targetPath, { bigint: true })
					const sm = statMeta(st)
					targetEntries.set(nextTeam.id, {
						team: nextTeam,
						serialized,
						filePath: targetPath,
						updatedAt: sm.updatedAt,
						mtimeNs: sm.mtimeNs,
						size: sm.size,
					})
					fileCache.set(targetPath, {
						kind: 'team',
						value: nextTeam,
						serialized,
						filePath: targetPath,
						updatedAt: sm.updatedAt,
						mtimeNs: sm.mtimeNs,
						size: sm.size,
					})
					indexCacheDirty = true
				})())
			}

			const nextTeamOrder = nextList.map((t) => t.id)
			if (!arraysEqual(nextTeamOrder, teamOrderIds)) {
				ioTasks.push(atomicWrite(join(userDir, TEAMS_ORDER_FILE), JSON.stringify(nextTeamOrder, null, 2) + '\n'))
			}

			if (ioTasks.length > 0) await Promise.all(ioTasks)

			rebuildTeamsState(nextTeamOrder)
			diskDirty = false
			version++
			scheduleSaveIndexCache()
			await onChangeHook?.(presets, {
				presetsChanged: false,
				teamsChanged: true,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
			return teams
		})
	}

	/** 写入编排开关到 `_settings.json`（零重启、不触发无关的预设重注册）。 */
	function writeOrchestration(enabled) {
		return enqueue(async () => {
			if (typeof enabled !== 'boolean') throw new Error('orchestration 必须是布尔值')
			const settingsPath = join(userDir, SETTINGS_FILE)
			const current = readJsonSafe(settingsPath, {})
			const next = { ...(current && typeof current === 'object' ? current : {}), orchestration: enabled }
			delete next.orchestrationPolicy
			delete next.customOrchestrationPrompt
			await atomicWrite(settingsPath, JSON.stringify(next, null, 2) + '\n')
			orchestration = enabled
			version++
			await onChangeHook?.(presets, {
				presetsChanged: false,
				teamsChanged: false,
				settingsChanged: true,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
		})
	}

	/** 读取完整用户设置（主动派单 + 新建默认值 + 统计与项目记忆开关）。 */
	function getSettings() {
		return { orchestration, ...prefs }
	}

	/** 批量更新用户设置到 `_settings.json`（零重启）。 */
	function writeSettings(patch) {
		return enqueue(async () => {
			if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
				throw new Error('settings 必须是对象')
			}
			const settingsPath = join(userDir, SETTINGS_FILE)
			const current = readJsonSafe(settingsPath, {})
			const base = current && typeof current === 'object' ? { ...current } : {}
			delete base.orchestrationPolicy
			delete base.customOrchestrationPrompt
			const nextOrch = typeof patch.orchestration === 'boolean' ? patch.orchestration : orchestration
			let nextTemplateSourceUrl = prefs.templateSourceUrl
			if (patch.templateSourceUrl !== undefined) {
				const checkedUrl = validateTemplateSourceUrl(patch.templateSourceUrl)
				if (!checkedUrl.ok) throw new Error(checkedUrl.message)
				nextTemplateSourceUrl = checkedUrl.value
			}
			let nextCompactionThresholdRatio = prefs.compactionThresholdRatio
			if (patch.compactionThresholdRatio !== undefined) {
				const checkedRatio = validateCompactionThresholdRatio(patch.compactionThresholdRatio)
				if (!checkedRatio.ok) throw new Error(checkedRatio.message)
				nextCompactionThresholdRatio = checkedRatio.value
			}
			const nextPrefs = {
				defaultScope: patch.defaultScope !== undefined
					? (patch.defaultScope === 'workspace' ? 'workspace' : 'user')
					: prefs.defaultScope,
				defaultModel: patch.defaultModel !== undefined
					? (typeof patch.defaultModel === 'string' ? patch.defaultModel.trim() : '')
					: prefs.defaultModel,
				defaultReasoningEffort: patch.defaultReasoningEffort !== undefined
					? (typeof patch.defaultReasoningEffort === 'string' ? patch.defaultReasoningEffort.trim() : '')
					: prefs.defaultReasoningEffort,
				showUsageStats: typeof patch.showUsageStats === 'boolean'
					? patch.showUsageStats
					: prefs.showUsageStats,
				projectScopedRecent: typeof patch.projectScopedRecent === 'boolean'
					? patch.projectScopedRecent
					: prefs.projectScopedRecent,
				templateSourceUrl: nextTemplateSourceUrl,
				compactionEnabled: typeof patch.compactionEnabled === 'boolean'
					? patch.compactionEnabled
					: prefs.compactionEnabled,
				compactionThresholdRatio: nextCompactionThresholdRatio,
				timeContextEnabled: typeof patch.timeContextEnabled === 'boolean'
					? patch.timeContextEnabled
					: prefs.timeContextEnabled,
				keepPresetsRegisteredOnStartup: typeof patch.keepPresetsRegisteredOnStartup === 'boolean'
					? patch.keepPresetsRegisteredOnStartup
					: prefs.keepPresetsRegisteredOnStartup,
			}
			const next = { ...base, orchestration: nextOrch, ...nextPrefs }
			await atomicWrite(settingsPath, JSON.stringify(next, null, 2) + '\n')
			orchestration = nextOrch
			prefs = nextPrefs
			version++
			await onChangeHook?.(presets, {
				presetsChanged: false,
				teamsChanged: false,
				settingsChanged: true,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
			return getSettings()
		})
	}

	/** 列出单个预设的历史版本快照（按最新在前）。 */
	function listHistory(id) {
		if (typeof id !== 'string' || !ID_PATTERN.test(id)) return []
		const meta = metaMap.get(id)
		const dirs = []
		if (meta?.scope === 'workspace' && workspaceDir) dirs.push({ scope: 'workspace', dir: workspaceDir })
		dirs.push({ scope: 'user', dir: userDir })
		if (workspaceDir && meta?.scope !== 'workspace') dirs.push({ scope: 'workspace', dir: workspaceDir })

		const items = []
		const seen = new Set()
		for (const { scope, dir } of dirs) {
			const hDir = join(dir, HISTORY_DIR, id)
			if (!existsSync(hDir)) continue
			let files
			try {
				files = readdirSync(hDir).filter((f) => f.endsWith('.md')).sort().reverse()
			} catch {
				continue
			}
			for (const file of files) {
				const versionId = file.slice(0, -3)
				const key = `${scope}:${versionId}`
				if (seen.has(key)) continue
				seen.add(key)
				const fullPath = join(hDir, file)
				try {
					const rawText = readFileSync(fullPath, 'utf8')
					const st = statSync(fullPath)
					const parsed = parseMarkdownPreset(rawText, id)
					items.push({
						versionId,
						scope,
						savedAt: st.mtime.toISOString(),
						name: parsed.name || id,
						description: parsed.description || '',
						model: parsed.model || '',
						tools: Array.isArray(parsed.tools) ? parsed.tools : [],
						promptLength: typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt.length : 0,
						promptPreview: typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt.slice(0, 160) : '',
					})
				} catch { /* ignore corrupted snapshot */ }
			}
		}
		return items.sort((a, b) => b.versionId.localeCompare(a.versionId))
	}

	/** 回滚单个预设到指定历史版本（回滚前会自动把当前版本存进 history，保证回滚本身也可撤回）。 */
	function rollback(id, versionId, scopeHint) {
		if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
			return Promise.reject(new Error(`非法的预设 ID：${id}`))
		}
		if (typeof versionId !== 'string' || !SAFE_SEGMENT.test(versionId)) {
			return Promise.reject(new Error(`非法的版本号：${versionId}`))
		}
		return enqueue(async () => {
			reconcileDiskIfNeeded()
			const candidates = []
			if (scopeHint === 'workspace' && workspaceDir) candidates.push({ scope: 'workspace', dir: workspaceDir })
			else if (scopeHint === 'user') candidates.push({ scope: 'user', dir: userDir })
			else {
				const curScope = metaMap.get(id)?.scope
				if (curScope === 'workspace' && workspaceDir) candidates.push({ scope: 'workspace', dir: workspaceDir })
				candidates.push({ scope: 'user', dir: userDir })
				if (workspaceDir && curScope !== 'workspace') candidates.push({ scope: 'workspace', dir: workspaceDir })
			}

			let found = null
			for (const c of candidates) {
				const snapPath = join(c.dir, HISTORY_DIR, id, `${versionId}.md`)
				if (existsSync(snapPath)) {
					found = { ...c, snapPath }
					break
				}
			}
			if (!found) {
				throw new Error(`找不到预设 ${id} 的历史版本 ${versionId}`)
			}
			const rawSnap = await readFile(found.snapPath, 'utf8')
			const parsed = parseMarkdownPreset(rawSnap, id)
			const validated = validatePreset(parsed, new Set())
			if (validated.issues) {
				throw new Error(`历史快照校验失败：${validated.issues.map((i) => i.message).join('；')}`)
			}
			const targetPath = join(found.dir, `${id}.md`)
			const targetEntries = found.scope === 'workspace' ? workspaceEntries : userEntries
			const existingEntry = targetEntries.get(id)
			let prevRaw = existingEntry?.serialized ?? null
			if (prevRaw === null && existsSync(targetPath)) {
				prevRaw = await readFile(targetPath, 'utf8')
			}
			const serialized = serializeMarkdownPreset(validated.value)
			const ops = [atomicWrite(targetPath, serialized)]
			if (prevRaw !== null) ops.push(writeSnapshot(found.dir, id, prevRaw))
			await Promise.all(ops)

			const st = await stat(targetPath, { bigint: true })
			const sm = statMeta(st)
			targetEntries.set(id, {
				preset: validated.value,
				serialized,
				filePath: targetPath,
				updatedAt: sm.updatedAt,
				mtimeNs: sm.mtimeNs,
				size: sm.size,
			})
			fileCache.set(targetPath, {
				kind: 'preset',
				value: validated.value,
				serialized,
				filePath: targetPath,
				updatedAt: sm.updatedAt,
				mtimeNs: sm.mtimeNs,
				size: sm.size,
			})
			indexCacheDirty = true
			rebuildPresetsState(orderIds)
			diskDirty = false
			version++
			scheduleSaveIndexCache()
			await onChangeHook?.(presets, {
				presetsChanged: true,
				teamsChanged: false,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
			return validated.value
		})
	}

	/** 列出回收站中可恢复的已删除预设与团队。 */
	function listTrash() {
		const dirs = [{ scope: 'user', dir: userDir }]
		if (workspaceDir) dirs.push({ scope: 'workspace', dir: workspaceDir })
		const items = []
		for (const { scope, dir } of dirs) {
			const tDir = join(dir, TRASH_DIR)
			if (!existsSync(tDir)) continue
			let files
			try {
				files = readdirSync(tDir).filter((f) => f.endsWith('.md'))
			} catch {
				continue
			}
			for (const file of files) {
				const trashId = file.slice(0, -3)
				const fullPath = join(tDir, file)
				try {
					const rawText = readFileSync(fullPath, 'utf8')
					const st = statSync(fullPath)
					const isTeam = trashId.startsWith(TEAM_TRASH_PREFIX) || /^kind:\s*team\s*$/m.test(rawText)
					if (isTeam) {
						const stripped = trashId.startsWith(TEAM_TRASH_PREFIX) ? trashId.slice(TEAM_TRASH_PREFIX.length) : trashId
						const fallbackId = stripped.split('__')[0]
						const parsed = parseMarkdownTeam(rawText, fallbackId)
						items.push({
							trashId,
							kind: 'team',
							scope,
							id: parsed.id || fallbackId,
							name: parsed.name || fallbackId,
							description: parsed.description || '',
							memberCount: Array.isArray(parsed.members) ? parsed.members.length : 0,
							deletedAt: st.mtime.toISOString(),
						})
					} else {
						const fallbackId = trashId.split('__')[0]
						const parsed = parseMarkdownPreset(rawText, fallbackId)
						items.push({
							trashId,
							kind: 'preset',
							scope,
							id: parsed.id || fallbackId,
							name: parsed.name || fallbackId,
							description: parsed.description || '',
							tools: Array.isArray(parsed.tools) ? parsed.tools : [],
							deletedAt: st.mtime.toISOString(),
						})
					}
				} catch { /* ignore */ }
			}
		}
		trashCountCache = items.length
		return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
	}

	/** 从回收站恢复已删除的预设或团队。 */
	function restoreTrash(trashId, { overwrite = false } = {}) {
		if (typeof trashId !== 'string' || !SAFE_SEGMENT.test(trashId)) {
			return Promise.reject(new Error(`非法的回收站 ID：${trashId}`))
		}
		return enqueue(async () => {
			reconcileDiskIfNeeded()
			const dirs = [{ scope: 'user', dir: userDir }]
			if (workspaceDir) dirs.push({ scope: 'workspace', dir: workspaceDir })
			let found = null
			for (const d of dirs) {
				const p = join(d.dir, TRASH_DIR, `${trashId}.md`)
				if (existsSync(p)) {
					found = { ...d, trashPath: p }
					break
				}
			}
			if (!found) throw new Error(`回收站中找不到记录：${trashId}`)
			const rawText = await readFile(found.trashPath, 'utf8')
			const isTeam = trashId.startsWith(TEAM_TRASH_PREFIX) || /^kind:\s*team\s*$/m.test(rawText)
			if (isTeam) {
				const stripped = trashId.startsWith(TEAM_TRASH_PREFIX) ? trashId.slice(TEAM_TRASH_PREFIX.length) : trashId
				const fallbackId = stripped.split('__')[0]
				const parsed = parseMarkdownTeam(rawText, fallbackId)
				const migration = migrateLegacyTeamMembers(parsed, buildPresetSnapshotMap())
				const validated = validateTeam(migration.team)
				if (validated.issues) {
					throw new Error(`回收站团队校验失败：${validated.issues.map((i) => i.message).join('；')}`)
				}
				const team = validated.value
				const targetDir = resolveTeamTargetDir(found.scope)
				const targetPath = join(targetDir, `${team.id}.md`)
				if (existsSync(targetPath) && overwrite !== true) {
					throw new Error(`预设团队 ${team.id} 已存在；如需覆盖恢复请传 overwrite: true。`)
				}
				const serialized = serializeMarkdownTeam(team)
				await atomicWrite(targetPath, serialized)
				try { await unlink(found.trashPath) } catch { /* ignore */ }
				if (trashCountCache !== null && trashCountCache > 0) trashCountCache -= 1
				const st = await stat(targetPath, { bigint: true })
				const sm = statMeta(st)
				const targetEntries = found.scope === 'workspace' ? workspaceTeamEntries : userTeamEntries
				targetEntries.set(team.id, {
					team,
					serialized,
					filePath: targetPath,
					updatedAt: sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				fileCache.set(targetPath, {
					kind: 'team',
					value: team,
					serialized,
					filePath: targetPath,
					updatedAt: sm.updatedAt,
					mtimeNs: sm.mtimeNs,
					size: sm.size,
				})
				indexCacheDirty = true
				rebuildTeamsState(teamOrderIds)
				diskDirty = false
				version++
				scheduleSaveIndexCache()
				await onChangeHook?.(presets, {
					presetsChanged: false,
					teamsChanged: true,
					skillsChanged: false,
					skillsVersion: skillsIndex.getVersion(),
				})
				return { kind: 'team', team }
			}
			const fallbackId = trashId.split('__')[0]
			const parsed = parseMarkdownPreset(rawText, fallbackId)
			const validated = validatePreset(parsed, new Set())
			if (validated.issues) {
				throw new Error(`回收站记录校验失败：${validated.issues.map((i) => i.message).join('；')}`)
			}
			const preset = validated.value
			const targetPath = join(found.dir, `${preset.id}.md`)
			if (existsSync(targetPath) && overwrite !== true) {
				throw new Error(`预设 ${preset.id} 已存在；如需覆盖恢复请传 overwrite: true。`)
			}
			const serialized = serializeMarkdownPreset(preset)
			const ops = [atomicWrite(targetPath, serialized)]
			if (existsSync(targetPath)) {
				const prevRaw = await readFile(targetPath, 'utf8')
				ops.push(writeSnapshot(found.dir, preset.id, prevRaw))
			}
			await Promise.all(ops)
			try { await unlink(found.trashPath) } catch { /* ignore */ }
			if (trashCountCache !== null && trashCountCache > 0) trashCountCache -= 1
			const st = await stat(targetPath, { bigint: true })
			const sm = statMeta(st)
			const targetEntries = found.scope === 'workspace' ? workspaceEntries : userEntries
			targetEntries.set(preset.id, {
				preset,
				serialized,
				filePath: targetPath,
				updatedAt: sm.updatedAt,
				mtimeNs: sm.mtimeNs,
				size: sm.size,
			})
			fileCache.set(targetPath, {
				kind: 'preset',
				value: preset,
				serialized,
				filePath: targetPath,
				updatedAt: sm.updatedAt,
				mtimeNs: sm.mtimeNs,
				size: sm.size,
			})
			indexCacheDirty = true
			rebuildPresetsState(orderIds)
			diskDirty = false
			version++
			scheduleSaveIndexCache()
			await onChangeHook?.(presets, {
				presetsChanged: true,
				teamsChanged: false,
				skillsChanged: false,
				skillsVersion: skillsIndex.getVersion(),
			})
			return preset
		})
	}

	/** 彻底清理回收站（指定 trashId 删单条，省略则清空全部）。 */
	function purgeTrash(trashId) {
		return enqueue(async () => {
			const dirs = [userDir]
			if (workspaceDir) dirs.push(workspaceDir)
			if (trashId !== undefined) {
				if (typeof trashId !== 'string' || !SAFE_SEGMENT.test(trashId)) {
					throw new Error(`非法的回收站 ID：${trashId}`)
				}
				let removed = false
				for (const dir of dirs) {
					const target = join(dir, TRASH_DIR, `${trashId}.md`)
					if (existsSync(target)) {
						await unlink(target)
						removed = true
					}
				}
				if (!removed) throw new Error(`回收站中找不到记录：${trashId}`)
				if (trashCountCache !== null && trashCountCache > 0) trashCountCache -= 1
				version++
				return { removed: 1 }
			}
			let count = 0
			for (const dir of dirs) {
				const tDir = join(dir, TRASH_DIR)
				if (!existsSync(tDir)) continue
				const files = (await readdir(tDir)).filter((f) => f.endsWith('.md'))
				await Promise.all(files.map((file) => rm(join(tDir, file), { force: true })))
				count += files.length
			}
			trashCountCache = 0
			version++
			return { removed: count }
		})
	}

	/** 防抖触发一次外部变更增量重载；仅当磁盘真有变更（mtimeNs/size 差异）才通知钩子。 */
	function triggerReload({ isSkills = false } = {}) {
		if (isSkills) {
			skillsIndex.markDirty()
			pendingSkillsDirty = true
		} else {
			diskDirty = true
			trashCountCache = null
		}
		if (watchDebounceTimer) clearTimeout(watchDebounceTimer)
		watchDebounceTimer = setTimeout(() => {
			watchDebounceTimer = null
			const hadSkillsChange = pendingSkillsDirty
			pendingSkillsDirty = false
			enqueue(async () => {
				const diff = loadFromDisk()
				if (diff.presetsChanged || diff.teamsChanged || diff.settingsChanged || hadSkillsChange) {
					if (hadSkillsChange) version++
					await onChangeHook?.(presets, {
						presetsChanged: diff.presetsChanged,
						teamsChanged: diff.teamsChanged,
						settingsChanged: diff.settingsChanged,
						skillsChanged: hadSkillsChange,
						skillsVersion: skillsIndex.getVersion(),
					})
				}
			}).catch((error) => {
				logger?.warn?.(`agent-presets: 外部变更重载失败（已忽略）：${String(error?.message ?? error)}`)
			})
		}, 150)
		watchDebounceTimer.unref?.()
	}

	/** 监听已启动时，按需为目录补挂 `fs.watch`（技能目录支持递归监听 SKILL.md 变更），幂等不重复挂。 */
	function watchDirIfNeeded(dir, { recursive = false, isSkills = false } = {}) {
		if (!watchingActive || !dir || watchedDirs.has(dir) || !existsSync(dir)) return
		const handleEvent = (_eventType, filename) => {
			if (filename && (filename.endsWith('.tmp') || filename.startsWith('.') || basename(filename).startsWith('.'))) return
			triggerReload({ isSkills })
		}
		try {
			let watcher
			try {
				watcher = fsWatch(dir, recursive ? { persistent: false, recursive: true } : { persistent: false }, handleEvent)
			} catch (err) {
				if (recursive && (err?.code === 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM' || err?.code === 'ENOSYS')) {
					watcher = fsWatch(dir, { persistent: false }, handleEvent)
				} else {
					throw err
				}
			}
			watcher.on?.('error', () => {})
			watchers.push(watcher)
			watchedDirs.add(dir)
		} catch (error) {
			logger?.warn?.(`agent-presets: 监听目录 ${dir} 失败（已忽略）：${String(error?.message ?? error)}`)
		}
	}

	/** 启动对外部磁盘变更（IDE 手改 / Git pull）的防抖监听，返回注销函数。 */
	function startWatching() {
		watchingActive = true
		skillsIndex.setWatching(true)
		watchDirIfNeeded(userDir)
		if (workspaceDir && existsSync(workspaceDir)) watchDirIfNeeded(workspaceDir)
		if (existsSync(userTeamsDir)) watchDirIfNeeded(userTeamsDir)
		if (workspaceTeamsDir && existsSync(workspaceTeamsDir)) watchDirIfNeeded(workspaceTeamsDir)
		if (skillDirs.workspaceSkillsDir && existsSync(skillDirs.workspaceSkillsDir)) {
			watchDirIfNeeded(skillDirs.workspaceSkillsDir, { recursive: true, isSkills: true })
		}
		if (skillDirs.userSkillsDir && existsSync(skillDirs.userSkillsDir)) {
			watchDirIfNeeded(skillDirs.userSkillsDir, { recursive: true, isSkills: true })
		}

		return () => {
			watchingActive = false
			skillsIndex.setWatching(false)
			watchedDirs.clear()
			if (watchDebounceTimer) {
				clearTimeout(watchDebounceTimer)
				watchDebounceTimer = null
			}
			flushIndexCacheSync()
			for (const w of watchers.splice(0)) {
				try { w.close() } catch { /* ignore */ }
			}
		}
	}

	return {
		mode: 'files',
		userDir,
		workspaceDir,
		userTeamsDir,
		workspaceTeamsDir,
		workspaceSkillsDir: skillDirs.workspaceSkillsDir,
		userSkillsDir: skillDirs.userSkillsDir,
		getVersion: () => version,
		getSkillsVersion: () => skillsIndex.getVersion(),
		getAll: () => presets,
		getPresetMap: () => presetById,
		getEnabled: () => enabledPresetsCache,
		getById: (id) => presetById.get(id),
		getMeta: (id) => serializeMetaEntry(metaMap.get(id)),
		getMetaMap: () => {
			const out = {}
			for (const [id, m] of metaMap.entries()) {
				out[id] = serializeMetaEntry(m)
			}
			return out
		},
		getTeams: () => teams,
		getEnabledTeams: () => enabledTeamsCache,
		getTeamById: (id) => teamById.get(id),
		getTeamMeta: (id) => teamMetaMap.get(id),
		getTeamMetaMap: () => Object.fromEntries(teamMetaMap.entries()),
		getTeamsReferencingPreset: (presetId) => findTeamsReferencingPreset(teams, presetId),
		getPresetTeamRefsMap: () => presetTeamRefsCache ?? (presetTeamRefsCache = buildPresetTeamRefsMap(teams)),
		listSkills: () => skillsIndex.list(),
		resolveSkills: (ids) => skillsIndex.resolve(ids),
		getOrchestration: () => orchestration,
		getSettings,
		getWorkspaceConflicts: () => ({
			presets: workspaceConflicts.slice(),
			teams: workspaceTeamConflicts.slice(),
		}),
		setOnChange: (fn) => { onChangeHook = fn },
		reload: () => {
			historyCountCache.clear()
			trashCountCache = null
			skillsIndex.markDirty()
			loadFromDisk()
			return presets
		},
		mutatePresets,
		mutateTeams,
		writeOrchestration,
		writeSettings,
		listHistory,
		rollback,
		countTrash,
		listTrash,
		restoreTrash,
		purgeTrash,
		flushIndexCache: flushIndexCacheSync,
		startWatching,
	}
}
