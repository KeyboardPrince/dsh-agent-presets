/**
 * 分层 Markdown 热重载预设存储（PresetStore）。
 *
 * 把预设数据从 `cordis.patch.yml` 解耦为独立的 `<id>.md` 文件：
 * - 两层覆盖：Workspace 级（`<workspace>/.dsh/presets/*.md`）> Profile/User 级（`<storageDir>/*.md`）
 * - 零重启热写：串行互斥锁 + 原子写盘（tmp + rename）+ 写后读回对账
 * - 无痛迁移：首次启动自动将旧版 `cordis.patch.yml` 中的 presets 导出为 `.md`（不覆盖已有文件）
 * - 安全可撤回：覆盖前自动写入 `.history/<id>/<ts>.md`（保留最近 20 版）；删除移入 `.trash/` 支持恢复
 * - 外部改动热同步：防抖 `fs.watch` 监听磁盘编辑或 Git pull，自动刷新内存并回调热注册器
 *
 * @module dsh-agent-presets/store
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, watch as fsWatch, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { validateConfig, validatePreset } from './config.js'
import { parseMarkdownPreset, parseMarkdownTeam, serializeMarkdownPreset, serializeMarkdownTeam } from './markdown-codec.js'
import { discoverSkills, resolveSkillDirs, resolveSkillsContent } from './skills.js'
import { buildPresetTeamRefsMap, convertWorkflowToTeam, findTeamsReferencingPreset, validateTeam } from './teams.js'

const MAX_HISTORY_PER_PRESET = 20
const MAX_TRASH_ITEMS = 50
const ORDER_FILE = '_order.json'
const TEAMS_ORDER_FILE = '_teams_order.json'
const SETTINGS_FILE = '_settings.json'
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
 * 原子写盘并做写后读回对账，Windows 上对瞬态 EPERM/EBUSY 自动短暂重试。
 *
 * 重试等待用定时器让出事件循环，不再同步忙等自旋占满主线程。
 */
async function atomicWriteVerified(filePath, content) {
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
				await new Promise((resolve) => setTimeout(resolve, 15 * (i + 1)))
			}
		}
		if (!renamed) throw lastErr
	} catch (err) {
		try { unlinkSync(tmp) } catch { /* ignore */ }
		throw err
	}
	const landed = readFileSync(filePath, 'utf8')
	if (landed !== content) {
		throw new Error(`写入后对账失败：磁盘文件内容与意图写入内容不一致（${basename(filePath)}）`)
	}
}

/**
 * 同步版原子写盘，仅供 `createPresetStore` 启动期的一次性迁移使用：
 * 迁移必须在实例创建返回前同步完成，无法等待异步重试。
 */
function atomicWriteVerifiedSync(filePath, content) {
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
	const landed = readFileSync(filePath, 'utf8')
	if (landed !== content) {
		throw new Error(`写入后对账失败：磁盘文件内容与意图写入内容不一致（${basename(filePath)}）`)
	}
}

function ensureDir(dirPath) {
	if (!existsSync(dirPath)) mkdirSync(dirPath, { recursive: true })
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

/** 判断目录项是否为普通文件（兼容符号链接，断链静默跳过）。 */
function isFileEntry(dirPath, entry) {
	if (entry.isFile()) return true
	if (entry.isDirectory()) return false
	try {
		return statSync(join(dirPath, entry.name)).isFile()
	} catch {
		return false
	}
}

/** 扫描单个目录中的 `.md` 预设文件，跳过隐藏/下划线文件与非法文件（记告警不崩溃）。 */
function scanPresetDir(dirPath, logger) {
	const map = new Map()
	if (!dirPath || !existsSync(dirPath)) return map
	let entries
	try {
		entries = readdirSync(dirPath, { withFileTypes: true })
	} catch (error) {
		logger?.warn?.(`agent-presets: 读取目录 ${dirPath} 失败：${String(error?.message ?? error)}`)
		return map
	}
	for (const entry of entries) {
		if (!isFileEntry(dirPath, entry)) continue
		const name = entry.name
		if (!name.endsWith('.md') || name.startsWith('.') || name.startsWith('_')) continue
		const fallbackId = name.slice(0, -3)
		const fullPath = join(dirPath, name)
		try {
			const rawText = readFileSync(fullPath, 'utf8')
			const parsed = parseMarkdownPreset(rawText, fallbackId)
			const validated = validatePreset(parsed, new Set())
			if (validated.issues) {
				logger?.warn?.(`agent-presets: 跳过非法预设文件 ${fullPath}：${validated.issues.map((i) => i.message).join('；')}`)
				continue
			}
			const stat = statSync(fullPath)
			map.set(validated.value.id, {
				preset: validated.value,
				filePath: fullPath,
				updatedAt: stat.mtime.toISOString(),
			})
		} catch (error) {
			logger?.warn?.(`agent-presets: 解析预设文件 ${fullPath} 失败：${String(error?.message ?? error)}`)
		}
	}
	return map
}

/** 扫描单个目录中的 `.md` 团队文件，跳过隐藏/下划线文件与非法文件（记告警不崩溃）。 */
function scanTeamDir(dirPath, logger) {
	const map = new Map()
	if (!dirPath || !existsSync(dirPath)) return map
	let entries
	try {
		entries = readdirSync(dirPath, { withFileTypes: true })
	} catch (error) {
		logger?.warn?.(`agent-presets: 读取团队目录 ${dirPath} 失败：${String(error?.message ?? error)}`)
		return map
	}
	for (const entry of entries) {
		if (!isFileEntry(dirPath, entry)) continue
		const name = entry.name
		if (!name.endsWith('.md') || name.startsWith('.') || name.startsWith('_')) continue
		const fallbackId = name.slice(0, -3)
		const fullPath = join(dirPath, name)
		try {
			const rawText = readFileSync(fullPath, 'utf8')
			const parsed = parseMarkdownTeam(rawText, fallbackId)
			const validated = validateTeam(parsed)
			if (validated.issues) {
				logger?.warn?.(`agent-presets: 跳过非法团队文件 ${fullPath}：${validated.issues.map((i) => i.message).join('；')}`)
				continue
			}
			const stat = statSync(fullPath)
			map.set(validated.value.id, {
				team: validated.value,
				filePath: fullPath,
				updatedAt: stat.mtime.toISOString(),
			})
		} catch (error) {
			logger?.warn?.(`agent-presets: 解析团队文件 ${fullPath} 失败：${String(error?.message ?? error)}`)
		}
	}
	return map
}

function countHistoryFiles(baseDir, id) {
	if (!baseDir || !ID_PATTERN.test(id)) return 0
	const dir = join(baseDir, HISTORY_DIR, id)
	if (!existsSync(dir)) return 0
	try {
		return readdirSync(dir).filter((f) => f.endsWith('.md')).length
	} catch {
		return 0
	}
}

async function writeSnapshot(baseDir, id, rawContent) {
	const dir = join(baseDir, HISTORY_DIR, id)
	ensureDir(dir)
	const seq = Math.random().toString(36).slice(2, 6)
	const versionId = `${formatTimestamp()}-${seq}`
	await atomicWriteVerified(join(dir, `${versionId}.md`), rawContent)
	// 仅保留最近 MAX_HISTORY_PER_PRESET 个版本
	try {
		const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort()
		if (files.length > MAX_HISTORY_PER_PRESET) {
			const obsolete = files.slice(0, files.length - MAX_HISTORY_PER_PRESET)
			for (const file of obsolete) {
				try { unlinkSync(join(dir, file)) } catch { /* ignore */ }
			}
		}
	} catch { /* ignore */ }
	return versionId
}

async function writeTrashEntry(baseDir, id, rawContent, prefix = '') {
	const dir = join(baseDir, TRASH_DIR)
	ensureDir(dir)
	const seq = Math.random().toString(36).slice(2, 6)
	const trashId = `${prefix}${id}__${formatTimestamp()}-${seq}`
	await atomicWriteVerified(join(dir, `${trashId}.md`), rawContent)
	// 仅保留最近 MAX_TRASH_ITEMS 份回收站记录
	try {
		const files = readdirSync(dir)
			.filter((f) => f.endsWith('.md'))
			.map((f) => ({ name: f, mtime: statSync(join(dir, f)).mtimeMs }))
			.sort((a, b) => a.mtime - b.mtime)
		if (files.length > MAX_TRASH_ITEMS) {
			for (const item of files.slice(0, files.length - MAX_TRASH_ITEMS)) {
				try { unlinkSync(join(dir, item.name)) } catch { /* ignore */ }
			}
		}
	} catch { /* ignore */ }
	return trashId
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
	const logger = options.logger
	let onChangeHook = typeof options.onChange === 'function' ? options.onChange : null

	let presets = []
	/** @type {Map<string, { scope: 'user' | 'workspace', overridesUser: boolean, filePath: string, updatedAt: string, historyCount: number }>} */
	let metaMap = new Map()
	let userEntries = new Map()
	let workspaceEntries = new Map()
	let teams = []
	/** @type {Map<string, { scope: 'user' | 'workspace', overridesUser: boolean, filePath: string, updatedAt: string }>} */
	let teamMetaMap = new Map()
	let userTeamEntries = new Map()
	let workspaceTeamEntries = new Map()
	let orchestration = false
	let orchestrationPolicy = 'balanced'
	let customOrchestrationPrompt = ''
	let writeChain = Promise.resolve()
	let suppressWatchUntil = 0
	const watchers = []
	let watchDebounceTimer = null
	/** 监听是否已启动（未启动时 resolveTargetDir 等不补挂监听）。 */
	let watchingActive = false
	/** @type {Set<string>} */
	const watchedDirs = new Set()

	ensureDir(userDir)
	migrateLegacyIfNeeded()
	migrateLegacyWorkflowsIfNeeded()
	loadFromDisk()

	function migrateLegacyWorkflowsIfNeeded() {
		const markerPath = join(userDir, TEAMS_MIGRATED_MARKER)
		const legacyFile = join(userDir, LEGACY_WORKFLOWS_FILE)
		if (existsSync(markerPath) || !existsSync(legacyFile)) return
		const raw = readJsonSafe(legacyFile, null)
		if (!Array.isArray(raw) || raw.length === 0) return
		ensureDir(userTeamsDir)
		const migratedIds = []
		for (const wf of raw) {
			const team = convertWorkflowToTeam(wf)
			if (!team) continue
			const target = join(userTeamsDir, `${team.id}.md`)
			if (!existsSync(target)) {
				atomicWriteVerifiedSync(target, serializeMarkdownTeam(team))
				migratedIds.push(team.id)
			}
		}
		atomicWriteVerifiedSync(
			markerPath,
			JSON.stringify({ migratedAt: new Date().toISOString(), ids: migratedIds }, null, 2) + '\n',
		)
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
					atomicWriteVerifiedSync(target, serializeMarkdownPreset(preset))
					migratedIds.push(preset.id)
				}
			}
			const orderPath = join(userDir, ORDER_FILE)
			if (!existsSync(orderPath)) {
				atomicWriteVerifiedSync(orderPath, JSON.stringify(legacyPresets.map((p) => p.id), null, 2) + '\n')
			}
			atomicWriteVerified(
				markerPath,
				JSON.stringify({ migratedAt: new Date().toISOString(), ids: migratedIds }, null, 2) + '\n',
			)
		}
		const settingsPath = join(userDir, SETTINGS_FILE)
		if (!existsSync(settingsPath) && typeof options.legacyOrchestration === 'boolean') {
			atomicWriteVerifiedSync(settingsPath, JSON.stringify({ orchestration: options.legacyOrchestration }, null, 2) + '\n')
		}
	}

	function loadFromDisk() {
		userEntries = scanPresetDir(userDir, logger)
		workspaceEntries = workspaceDir ? scanPresetDir(workspaceDir, logger) : new Map()

		const merged = new Map()
		const nextMeta = new Map()
		for (const [id, entry] of userEntries.entries()) {
			merged.set(id, entry.preset)
			nextMeta.set(id, {
				scope: 'user',
				overridesUser: false,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
				historyCount: countHistoryFiles(userDir, id),
			})
		}
		for (const [id, entry] of workspaceEntries.entries()) {
			const overridesUser = userEntries.has(id)
			merged.set(id, entry.preset)
			nextMeta.set(id, {
				scope: 'workspace',
				overridesUser,
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
				historyCount: countHistoryFiles(workspaceDir, id),
			})
		}

		// 按 _order.json 稳定排序；未记录的新文件按 ID 字母序追加在后面。
		const savedOrder = readJsonSafe(join(userDir, ORDER_FILE), [])
		const orderIndex = new Map()
		if (Array.isArray(savedOrder)) {
			savedOrder.forEach((id, idx) => {
				if (typeof id === 'string' && !orderIndex.has(id)) orderIndex.set(id, idx)
			})
		}
		const orderedIds = [...merged.keys()].sort((a, b) => {
			const ia = orderIndex.has(a) ? orderIndex.get(a) : Number.MAX_SAFE_INTEGER
			const ib = orderIndex.has(b) ? orderIndex.get(b) : Number.MAX_SAFE_INTEGER
			if (ia !== ib) return ia - ib
			return a.localeCompare(b)
		})

		presets = orderedIds.map((id) => merged.get(id))
		metaMap = nextMeta

		// 加载分层预设团队（Workspace > User）
		userTeamEntries = scanTeamDir(userTeamsDir, logger)
		workspaceTeamEntries = workspaceTeamsDir ? scanTeamDir(workspaceTeamsDir, logger) : new Map()
		const mergedTeams = new Map()
		const nextTeamMeta = new Map()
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
			mergedTeams.set(id, entry.team)
			nextTeamMeta.set(id, {
				scope: 'workspace',
				overridesUser: userTeamEntries.has(id),
				filePath: entry.filePath,
				updatedAt: entry.updatedAt,
			})
		}
		const savedTeamOrder = readJsonSafe(join(userDir, TEAMS_ORDER_FILE), [])
		const teamOrderIndex = new Map()
		if (Array.isArray(savedTeamOrder)) {
			savedTeamOrder.forEach((id, idx) => {
				if (typeof id === 'string' && !teamOrderIndex.has(id)) teamOrderIndex.set(id, idx)
			})
		}
		const orderedTeamIds = [...mergedTeams.keys()].sort((a, b) => {
			const ia = teamOrderIndex.has(a) ? teamOrderIndex.get(a) : Number.MAX_SAFE_INTEGER
			const ib = teamOrderIndex.has(b) ? teamOrderIndex.get(b) : Number.MAX_SAFE_INTEGER
			if (ia !== ib) return ia - ib
			return a.localeCompare(b)
		})
		teams = orderedTeamIds.map((id) => mergedTeams.get(id))
		teamMetaMap = nextTeamMeta

		const settings = readJsonSafe(join(userDir, SETTINGS_FILE), null)
		if (settings && typeof settings.orchestration === 'boolean') {
			orchestration = settings.orchestration
		} else {
			orchestration = options.legacyOrchestration === true
		}
		orchestrationPolicy = typeof settings?.orchestrationPolicy === 'string' && settings.orchestrationPolicy
			? settings.orchestrationPolicy
			: (options.legacyOrchestrationPolicy || 'balanced')
		customOrchestrationPrompt = typeof settings?.customOrchestrationPrompt === 'string'
			? settings.customOrchestrationPrompt
			: (options.legacyCustomOrchestrationPrompt || '')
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

	/**
	 * 串行事务更新预设清单（与旧版 `writePresets(update)` 签名兼容，额外支持 scopeMap 选项）。
	 *
	 * @param {(current: Array<object>) => Array<object>} update - 根据当前最新清单计算下一份清单。
	 * @param {{ scopeOverrides?: Record<string, 'user' | 'workspace'>, renamedFrom?: Record<string, string> }} [writeOptions]
	 */
	function mutatePresets(update, writeOptions = {}) {
		return enqueue(async () => {
			// 先刷新一次确保基于磁盘最新状态计算
			loadFromDisk()
			const currentSnapshot = presets.map((p) => structuredClone(p))
			const prevMeta = new Map(metaMap)
			const prevById = new Map(currentSnapshot.map((p) => [p.id, p]))

			const nextRaw = update(currentSnapshot)
			const validated = validateConfig({ presets: nextRaw })
			if (validated.issues) {
				throw new Error(validated.issues.map((issue) => issue.message).join('；'))
			}
			const nextList = validated.value.presets
			const nextById = new Map(nextList.map((p) => [p.id, p]))
			const scopeOverrides = writeOptions.scopeOverrides || {}
			const renamedFrom = writeOptions.renamedFrom || {}

			suppressWatchUntil = Date.now() + 400

			// 1. 识别删除的预设：写入回收站后移除对应作用域文件
			for (const [oldId, oldPreset] of prevById.entries()) {
				if (nextById.has(oldId)) continue
				const oldMeta = prevMeta.get(oldId)
				const dir = oldMeta?.scope === 'workspace' && workspaceDir ? workspaceDir : userDir
				const filePath = join(dir, `${oldId}.md`)
				if (existsSync(filePath)) {
					const rawBefore = readFileSync(filePath, 'utf8')
					// 若本次属于原地改名，把旧版本留在 history 而不是进回收站
					const isRenamed = Object.values(renamedFrom).includes(oldId)
					if (!isRenamed) {
						await writeTrashEntry(dir, oldId, rawBefore)
					}
					unlinkSync(filePath)
				}
			}

			// 2. 识别新增或内容变化的预设：旧版先存 history，再原子写盘并写后对账
			for (const nextPreset of nextList) {
				const oldPreset = prevById.get(nextPreset.id)
				const prevScope = prevMeta.get(nextPreset.id)?.scope
				const renamedOldId = renamedFrom[nextPreset.id]
				const targetScope = scopeOverrides[nextPreset.id]
					|| prevScope
					|| (renamedOldId ? prevMeta.get(renamedOldId)?.scope : undefined)
					|| 'user'
				const targetDir = resolveTargetDir(targetScope)
				const targetPath = join(targetDir, `${nextPreset.id}.md`)
				const serialized = serializeMarkdownPreset(nextPreset)

				// 如果用户把一个已存在预设切换了 scope，顺手清理旧 scope 里的原文件（保留历史）
				if (prevScope && prevScope !== targetScope && !scopeOverrides.__keepOldScope) {
					const oldDir = prevScope === 'workspace' && workspaceDir ? workspaceDir : userDir
					const oldPath = join(oldDir, `${nextPreset.id}.md`)
					if (existsSync(oldPath)) {
						await writeSnapshot(oldDir, nextPreset.id, readFileSync(oldPath, 'utf8'))
						unlinkSync(oldPath)
					}
				}

				const alreadyOnDisk = existsSync(targetPath) ? readFileSync(targetPath, 'utf8') : null
				if (alreadyOnDisk !== serialized) {
					if (alreadyOnDisk !== null) {
						await writeSnapshot(targetDir, nextPreset.id, alreadyOnDisk)
					} else if (oldPreset && prevScope === targetScope) {
						await writeSnapshot(targetDir, nextPreset.id, serializeMarkdownPreset(oldPreset))
					}
					await atomicWriteVerified(targetPath, serialized)
				}
			}

			// 3. 若发生预设改名（renamedFrom: { newId: oldId }），自动级联更新所有团队中的成员引用（零断链）
			const renameEntries = Object.entries(renamedFrom).filter(([newId, oldId]) => newId && oldId && newId !== oldId)
			if (renameEntries.length > 0) {
				const oldToNew = new Map(renameEntries.map(([newId, oldId]) => [oldId, newId]))
				const cascadeInMap = async (entriesMap) => {
					for (const entry of entriesMap.values()) {
						let touched = false
						const nextMembers = (entry.team.members || []).map((m) => {
							const mapped = oldToNew.get(m.presetId)
							if (!mapped) return m
							touched = true
							return { ...m, presetId: mapped }
						})
						if (touched) {
							await atomicWriteVerified(entry.filePath, serializeMarkdownTeam({ ...entry.team, members: nextMembers }))
						}
					}
				}
				await cascadeInMap(userTeamEntries)
				await cascadeInMap(workspaceTeamEntries)
			}

			// 4. 写顺序索引
			const nextOrder = nextList.map((p) => p.id)
			await atomicWriteVerified(join(userDir, ORDER_FILE), JSON.stringify(nextOrder, null, 2) + '\n')

			loadFromDisk()
			suppressWatchUntil = Date.now() + 250
			await onChangeHook?.(presets)
			return presets
		})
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

	/**
	 * 串行事务更新预设团队清单（原子写盘 + 回收站保护 + 热刷新）。
	 *
	 * @param {(current: Array<object>) => Array<object>} update
	 * @param {{ scopeOverrides?: Record<string, 'user' | 'workspace'>, renamedFrom?: Record<string, string> }} [writeOptions]
	 */
	function mutateTeams(update, writeOptions = {}) {
		return enqueue(async () => {
			loadFromDisk()
			const currentSnapshot = teams.map((t) => structuredClone(t))
			const prevMeta = new Map(teamMetaMap)
			const prevById = new Map(currentSnapshot.map((t) => [t.id, t]))

			const nextRaw = update(currentSnapshot)
			if (!Array.isArray(nextRaw)) throw new Error('teams 必须是数组')
			const seen = new Set()
			const nextList = []
			for (const rawTeam of nextRaw) {
				const checked = validateTeam(rawTeam, seen)
				if (checked.issues) {
					throw new Error(checked.issues.map((i) => i.message).join('；'))
				}
				nextList.push(checked.value)
			}
			const nextById = new Map(nextList.map((t) => [t.id, t]))
			const scopeOverrides = writeOptions.scopeOverrides || {}
			const renamedFrom = writeOptions.renamedFrom || {}

			suppressWatchUntil = Date.now() + 400

			// 1. 删除的团队移入回收站（加 team__ 前缀以与预设区分）
			for (const [oldId] of prevById.entries()) {
				if (nextById.has(oldId)) continue
				const oldMeta = prevMeta.get(oldId)
				const teamsDir = oldMeta?.scope === 'workspace' && workspaceTeamsDir ? workspaceTeamsDir : userTeamsDir
				const trashRoot = oldMeta?.scope === 'workspace' && workspaceDir ? workspaceDir : userDir
				const filePath = join(teamsDir, `${oldId}.md`)
				if (existsSync(filePath)) {
					const rawBefore = readFileSync(filePath, 'utf8')
					const isRenamed = Object.values(renamedFrom).includes(oldId)
					if (!isRenamed) {
						await writeTrashEntry(trashRoot, oldId, rawBefore, TEAM_TRASH_PREFIX)
					}
					unlinkSync(filePath)
				}
			}

			// 2. 新增或修改的团队原子写盘
			for (const nextTeam of nextList) {
				const prevScope = prevMeta.get(nextTeam.id)?.scope
				const renamedOldId = renamedFrom[nextTeam.id]
				const targetScope = scopeOverrides[nextTeam.id]
					|| prevScope
					|| (renamedOldId ? prevMeta.get(renamedOldId)?.scope : undefined)
					|| 'user'
				const targetDir = resolveTeamTargetDir(targetScope)
				const targetPath = join(targetDir, `${nextTeam.id}.md`)
				const serialized = serializeMarkdownTeam(nextTeam)

				if (prevScope && prevScope !== targetScope) {
					const oldDir = prevScope === 'workspace' && workspaceTeamsDir ? workspaceTeamsDir : userTeamsDir
					const oldPath = join(oldDir, `${nextTeam.id}.md`)
					if (existsSync(oldPath)) unlinkSync(oldPath)
				}

				const alreadyOnDisk = existsSync(targetPath) ? readFileSync(targetPath, 'utf8') : null
				if (alreadyOnDisk !== serialized) {
					await atomicWriteVerified(targetPath, serialized)
				}
			}

			await atomicWriteVerified(join(userDir, TEAMS_ORDER_FILE), JSON.stringify(nextList.map((t) => t.id), null, 2) + '\n')

			loadFromDisk()
			suppressWatchUntil = Date.now() + 250
			await onChangeHook?.(presets)
			return teams
		})
	}

	/** 写入编排开关及编排策略到 `_settings.json`（零重启）。 */
	function writeOrchestration(enabled, policyOptions = {}) {
		return enqueue(async () => {
			if (typeof enabled !== 'boolean') throw new Error('orchestration 必须是布尔值')
			suppressWatchUntil = Date.now() + 300
			const settingsPath = join(userDir, SETTINGS_FILE)
			const current = readJsonSafe(settingsPath, {})
			const next = { ...(current && typeof current === 'object' ? current : {}), orchestration: enabled }
			if (typeof policyOptions.policy === 'string' && policyOptions.policy !== '') {
				next.orchestrationPolicy = policyOptions.policy
			}
			if (typeof policyOptions.customPrompt === 'string') {
				next.customOrchestrationPrompt = policyOptions.customPrompt.trim()
			}
			await atomicWriteVerified(settingsPath, JSON.stringify(next, null, 2) + '\n')
			orchestration = enabled
			if (typeof next.orchestrationPolicy === 'string') orchestrationPolicy = next.orchestrationPolicy
			if (typeof next.customOrchestrationPrompt === 'string') customOrchestrationPrompt = next.customOrchestrationPrompt
			suppressWatchUntil = Date.now() + 200
			await onChangeHook?.(presets)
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
					const stat = statSync(fullPath)
					const parsed = parseMarkdownPreset(rawText, id)
					items.push({
						versionId,
						scope,
						savedAt: stat.mtime.toISOString(),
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
			loadFromDisk()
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
			const rawSnap = readFileSync(found.snapPath, 'utf8')
			const parsed = parseMarkdownPreset(rawSnap, id)
			const validated = validatePreset(parsed, new Set())
			if (validated.issues) {
				throw new Error(`历史快照校验失败：${validated.issues.map((i) => i.message).join('；')}`)
			}
			const targetPath = join(found.dir, `${id}.md`)
			suppressWatchUntil = Date.now() + 400
			if (existsSync(targetPath)) {
				await writeSnapshot(found.dir, id, readFileSync(targetPath, 'utf8'))
			}
			await atomicWriteVerified(targetPath, serializeMarkdownPreset(validated.value))
			loadFromDisk()
			suppressWatchUntil = Date.now() + 250
			await onChangeHook?.(presets)
			return validated.value
		})
	}

	/** 列出回收站中可恢复的已删除预设。 */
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
					const stat = statSync(fullPath)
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
							deletedAt: stat.mtime.toISOString(),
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
							deletedAt: stat.mtime.toISOString(),
						})
					}
				} catch { /* ignore */ }
			}
		}
		return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
	}

	/** 从回收站恢复已删除的预设。 */
	function restoreTrash(trashId, { overwrite = false } = {}) {
		if (typeof trashId !== 'string' || !SAFE_SEGMENT.test(trashId)) {
			return Promise.reject(new Error(`非法的回收站 ID：${trashId}`))
		}
		return enqueue(async () => {
			loadFromDisk()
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
			const rawText = readFileSync(found.trashPath, 'utf8')
			const isTeam = trashId.startsWith(TEAM_TRASH_PREFIX) || /^kind:\s*team\s*$/m.test(rawText)
			if (isTeam) {
				const stripped = trashId.startsWith(TEAM_TRASH_PREFIX) ? trashId.slice(TEAM_TRASH_PREFIX.length) : trashId
				const fallbackId = stripped.split('__')[0]
				const parsed = parseMarkdownTeam(rawText, fallbackId)
				const validated = validateTeam(parsed)
				if (validated.issues) {
					throw new Error(`回收站团队校验失败：${validated.issues.map((i) => i.message).join('；')}`)
				}
				const team = validated.value
				const targetDir = resolveTeamTargetDir(found.scope)
				const targetPath = join(targetDir, `${team.id}.md`)
				if (existsSync(targetPath) && overwrite !== true) {
					throw new Error(`预设团队 ${team.id} 已存在；如需覆盖恢复请传 overwrite: true。`)
				}
				suppressWatchUntil = Date.now() + 400
				await atomicWriteVerified(targetPath, serializeMarkdownTeam(team))
				try { unlinkSync(found.trashPath) } catch { /* ignore */ }
				loadFromDisk()
				suppressWatchUntil = Date.now() + 250
				await onChangeHook?.(presets)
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
			suppressWatchUntil = Date.now() + 400
			if (existsSync(targetPath)) {
				await writeSnapshot(found.dir, preset.id, readFileSync(targetPath, 'utf8'))
			}
			await atomicWriteVerified(targetPath, serializeMarkdownPreset(preset))
			try { unlinkSync(found.trashPath) } catch { /* ignore */ }
			loadFromDisk()
			suppressWatchUntil = Date.now() + 250
			await onChangeHook?.(presets)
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
						unlinkSync(target)
						removed = true
					}
				}
				if (!removed) throw new Error(`回收站中找不到记录：${trashId}`)
				return { removed: 1 }
			}
			let count = 0
			for (const dir of dirs) {
				const tDir = join(dir, TRASH_DIR)
				if (!existsSync(tDir)) continue
				for (const file of readdirSync(tDir)) {
					if (!file.endsWith('.md')) continue
					rmSync(join(tDir, file), { force: true })
					count++
				}
			}
			return { removed: count }
		})
	}

	/** 防抖触发一次外部变更重载；钩子异常只记告警，绝不产生未捕获的 Promise 拒绝。 */
	function triggerReload() {
		if (Date.now() < suppressWatchUntil) return
		if (watchDebounceTimer) clearTimeout(watchDebounceTimer)
		watchDebounceTimer = setTimeout(() => {
			watchDebounceTimer = null
			if (Date.now() < suppressWatchUntil) return
			enqueue(async () => {
				loadFromDisk()
				await onChangeHook?.(presets)
			}).catch((error) => {
				logger?.warn?.(`agent-presets: 外部变更重载失败（已忽略）：${String(error?.message ?? error)}`)
			})
		}, 150)
	}

	/** 监听已启动时，按需为目录补挂 `fs.watch`（含首次创建的新目录），幂等不重复挂。 */
	function watchDirIfNeeded(dir) {
		if (!watchingActive || !dir || watchedDirs.has(dir) || !existsSync(dir)) return
		try {
			const watcher = fsWatch(dir, { persistent: false }, (_eventType, filename) => {
				if (filename && (filename.endsWith('.tmp') || filename.startsWith('.'))) return
				triggerReload()
			})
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
		const dirsToWatch = [userDir]
		if (workspaceDir && existsSync(workspaceDir)) dirsToWatch.push(workspaceDir)
		if (existsSync(userTeamsDir)) dirsToWatch.push(userTeamsDir)
		if (workspaceTeamsDir && existsSync(workspaceTeamsDir)) dirsToWatch.push(workspaceTeamsDir)
		if (skillDirs.workspaceSkillsDir && existsSync(skillDirs.workspaceSkillsDir)) dirsToWatch.push(skillDirs.workspaceSkillsDir)
		if (skillDirs.userSkillsDir && existsSync(skillDirs.userSkillsDir)) dirsToWatch.push(skillDirs.userSkillsDir)
		for (const dir of dirsToWatch) watchDirIfNeeded(dir)

		return () => {
			watchingActive = false
			watchedDirs.clear()
			if (watchDebounceTimer) {
				clearTimeout(watchDebounceTimer)
				watchDebounceTimer = null
			}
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
		getAll: () => presets,
		getEnabled: () => presets.filter((p) => p.enabled !== false),
		getById: (id) => presets.find((p) => p.id === id),
		getMeta: (id) => metaMap.get(id),
		getMetaMap: () => Object.fromEntries(metaMap.entries()),
		getTeams: () => teams,
		getEnabledTeams: () => teams.filter((t) => t.enabled !== false),
		getTeamById: (id) => teams.find((t) => t.id === id),
		getTeamMeta: (id) => teamMetaMap.get(id),
		getTeamMetaMap: () => Object.fromEntries(teamMetaMap.entries()),
		getTeamsReferencingPreset: (presetId) => findTeamsReferencingPreset(teams, presetId),
		getPresetTeamRefsMap: () => buildPresetTeamRefsMap(teams),
		listSkills: () => discoverSkills(skillDirs),
		resolveSkills: (ids) => resolveSkillsContent(ids, skillDirs),
		getOrchestration: () => orchestration,
		getOrchestrationPolicy: () => orchestrationPolicy,
		getCustomOrchestrationPrompt: () => customOrchestrationPrompt,
		setOnChange: (fn) => { onChangeHook = fn },
		reload: () => {
			loadFromDisk()
			return presets
		},
		mutatePresets,
		mutateTeams,
		writeOrchestration,
		listHistory,
		rollback,
		listTrash,
		restoreTrash,
		purgeTrash,
		startWatching,
	}
}
