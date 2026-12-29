/**
 * 子智能体冷恢复会话绑定表（Session Bindings）。
 *
 * 持久化 `<userDir>/.session-bindings.json`：
 * - 固化派发瞬间的完整不可变定义快照（`definitionId` / `label` / `plugins` / `mcpSpec`），
 *   不受后续原预设删改、技能文件修改或全局设置变更影响（M5）；
 * - 原子写盘（tmp + rename + Windows EPERM/EBUSY 短退避重试）；
 * - 双控 LRU 裁剪：`maxRoots = 64`、每根 `maxChildrenPerRoot = 32`、总文件体积上限 `maxBytes = 2 MiB`。
 *
 * @module dsh-agent-presets/session-bindings
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const BINDINGS_FILE = '.session-bindings.json'
const BINDINGS_VERSION = 1
const DEFAULT_MAX_ROOTS = 64
const DEFAULT_MAX_CHILDREN_PER_ROOT = 32
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024

/** 深拷贝 JSON 安全值，避免外部可变引用污染已固化快照。 */
function cloneSnapshot(value) {
	if (value === undefined) return undefined
	try {
		return structuredClone(value)
	} catch {
		return JSON.parse(JSON.stringify(value))
	}
}

async function atomicWrite(filePath, content) {
	await mkdir(dirname(filePath), { recursive: true })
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

/** 规范化单条绑定快照记录。 */
function normalizeBinding(raw, fallbackTs) {
	if (!raw || typeof raw !== 'object') return null
	const rootSessionId = typeof raw.rootSessionId === 'string' ? raw.rootSessionId.trim() : ''
	const childSessionId = typeof raw.childSessionId === 'string' ? raw.childSessionId.trim() : ''
	const definitionId = typeof raw.definitionId === 'string' ? raw.definitionId.trim() : ''
	const presetId = typeof raw.presetId === 'string' ? raw.presetId.trim() : ''
	if (!rootSessionId || !childSessionId || !definitionId || !presetId) return null
	if (!Array.isArray(raw.plugins)) return null
	const label = typeof raw.label === 'string' && raw.label.trim() !== '' ? raw.label.trim() : presetId
	const description = typeof raw.description === 'string' ? raw.description : ''
	const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : fallbackTs
	return {
		rootSessionId,
		childSessionId,
		definitionId,
		presetId,
		label,
		...(description ? { description } : {}),
		plugins: cloneSnapshot(raw.plugins),
		mcpSpec: raw.mcpSpec && typeof raw.mcpSpec === 'object' ? cloneSnapshot(raw.mcpSpec) : { unrestricted: true },
		updatedAt,
	}
}

/**
 * 创建会话绑定表管理器。
 *
 * @param options - `{ dir?: string | null, maxRoots?, maxChildrenPerRoot?, maxBytes?, now?, logger? }`
 */
export function createSessionBindings(options = {}) {
	const dir = typeof options.dir === 'string' && options.dir.trim() !== '' ? options.dir.trim() : null
	const filePath = dir ? join(dir, BINDINGS_FILE) : null
	const maxRoots = Number.isInteger(options.maxRoots) && options.maxRoots > 0 ? options.maxRoots : DEFAULT_MAX_ROOTS
	const maxChildrenPerRoot = Number.isInteger(options.maxChildrenPerRoot) && options.maxChildrenPerRoot > 0
		? options.maxChildrenPerRoot
		: DEFAULT_MAX_CHILDREN_PER_ROOT
	const maxBytes = Number.isInteger(options.maxBytes) && options.maxBytes > 128 ? options.maxBytes : DEFAULT_MAX_BYTES
	const now = typeof options.now === 'function' ? options.now : () => Date.now()
	const logger = options.logger

	/** @type {Map<string, { updatedAt: number, children: Map<string, object> }>} */
	const roots = new Map()
	/** @type {Map<string, string>} childSessionId -> rootSessionId */
	const childIndex = new Map()
	let writeChain = Promise.resolve()

	function loadSync() {
		if (!filePath || !existsSync(filePath)) return
		try {
			const raw = JSON.parse(readFileSync(filePath, 'utf8'))
			if (!raw || typeof raw !== 'object' || !raw.roots || typeof raw.roots !== 'object') return
			for (const [rootId, bucket] of Object.entries(raw.roots)) {
				const list = Array.isArray(bucket?.children) ? bucket.children : (Array.isArray(bucket) ? bucket : [])
				const children = new Map()
				let latest = 0
				for (const item of list) {
					const norm = normalizeBinding({ ...item, rootSessionId: item?.rootSessionId || rootId }, 0)
					if (!norm) continue
					children.set(norm.childSessionId, norm)
					childIndex.set(norm.childSessionId, norm.rootSessionId)
					if (norm.updatedAt > latest) latest = norm.updatedAt
				}
				if (children.size > 0) {
					roots.set(rootId, {
						updatedAt: Number.isFinite(bucket?.updatedAt) ? bucket.updatedAt : latest,
						children,
					})
				}
			}
			pruneInMemory()
		} catch (error) {
			logger?.warn?.(`agent-presets: 读取 .session-bindings.json 失败（将从空表重建）：${String(error?.message ?? error)}`)
			roots.clear()
			childIndex.clear()
		}
	}

	function deleteOldestChildInRoot(rootId, bucket) {
		let oldestKey = null
		let oldestTs = Infinity
		for (const [cid, item] of bucket.children.entries()) {
			if (item.updatedAt <= oldestTs) {
				oldestTs = item.updatedAt
				oldestKey = cid
			}
		}
		if (oldestKey === null) return false
		bucket.children.delete(oldestKey)
		if (childIndex.get(oldestKey) === rootId) childIndex.delete(oldestKey)
		if (bucket.children.size === 0) {
			roots.delete(rootId)
		}
		return true
	}

	function deleteOldestChildGlobally() {
		let targetRoot = null
		let targetChild = null
		let oldestTs = Infinity
		for (const [rootId, bucket] of roots.entries()) {
			for (const [cid, item] of bucket.children.entries()) {
				if (item.updatedAt < oldestTs) {
					oldestTs = item.updatedAt
					targetRoot = rootId
					targetChild = cid
				}
			}
		}
		if (targetRoot === null || targetChild === null) return false
		const bucket = roots.get(targetRoot)
		bucket.children.delete(targetChild)
		if (childIndex.get(targetChild) === targetRoot) childIndex.delete(targetChild)
		if (bucket.children.size === 0) roots.delete(targetRoot)
		return true
	}

	function serializePayload() {
		const obj = {}
		for (const [rootId, bucket] of roots.entries()) {
			obj[rootId] = {
				updatedAt: bucket.updatedAt,
				children: [...bucket.children.values()],
			}
		}
		return JSON.stringify({ version: BINDINGS_VERSION, roots: obj })
	}

	function pruneInMemory() {
		// 1. 每根子会话数上限
		for (const [rootId, bucket] of [...roots.entries()]) {
			while (bucket.children.size > maxChildrenPerRoot) {
				if (!deleteOldestChildInRoot(rootId, bucket)) break
			}
		}
		// 2. 根会话数上限（按根最近更新时间淘汰）
		if (roots.size > maxRoots) {
			const sorted = [...roots.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)
			let excess = roots.size - maxRoots
			for (const [rootId, bucket] of sorted) {
				if (excess <= 0) break
				for (const cid of bucket.children.keys()) {
					if (childIndex.get(cid) === rootId) childIndex.delete(cid)
				}
				roots.delete(rootId)
				excess -= 1
			}
		}
		// 3. 总字节上限（按最旧子绑定逐条裁剪）
		let encoded = serializePayload()
		while (Buffer.byteLength(encoded, 'utf8') > maxBytes && roots.size > 0) {
			if (!deleteOldestChildGlobally()) break
			encoded = serializePayload()
		}
		return encoded
	}

	function enqueuePersist() {
		if (!filePath) return Promise.resolve()
		const payload = pruneInMemory()
		const task = writeChain.then(async () => {
			if (!existsSync(dirname(filePath))) {
				try { mkdirSync(dirname(filePath), { recursive: true }) } catch { /* handled by atomicWrite */ }
			}
			await atomicWrite(filePath, payload)
		})
		writeChain = task.then(() => undefined, () => undefined)
		return task
	}

	loadSync()

	/**
	 * 写入或更新一条子会话不可变快照绑定并原子落盘。
	 *
	 * @param raw - `{ rootSessionId, childSessionId, definitionId, presetId, label, description?, plugins, mcpSpec, updatedAt? }`
	 */
	async function record(raw) {
		const norm = normalizeBinding(raw, now())
		if (!norm) return null
		// 如果同一 childSessionId 曾挂在其它 root 下，先移除旧索引
		const prevRootId = childIndex.get(norm.childSessionId)
		if (prevRootId && prevRootId !== norm.rootSessionId) {
			const prevBucket = roots.get(prevRootId)
			if (prevBucket) {
				prevBucket.children.delete(norm.childSessionId)
				if (prevBucket.children.size === 0) roots.delete(prevRootId)
			}
		}
		let bucket = roots.get(norm.rootSessionId)
		if (!bucket) {
			bucket = { updatedAt: norm.updatedAt, children: new Map() }
			roots.set(norm.rootSessionId, bucket)
		}
		bucket.children.set(norm.childSessionId, norm)
		if (norm.updatedAt >= bucket.updatedAt) bucket.updatedAt = norm.updatedAt
		childIndex.set(norm.childSessionId, norm.rootSessionId)
		pruneInMemory()
		await enqueuePersist()
		return cloneSnapshot(norm)
	}

	function listByRoot(rootSessionId) {
		if (typeof rootSessionId !== 'string' || rootSessionId === '') return []
		const bucket = roots.get(rootSessionId)
		if (!bucket) return []
		return [...bucket.children.values()].map(cloneSnapshot)
	}

	function listAll() {
		const out = []
		for (const bucket of roots.values()) {
			for (const item of bucket.children.values()) {
				out.push(cloneSnapshot(item))
			}
		}
		return out
	}

	function getByChild(childSessionId) {
		if (typeof childSessionId !== 'string' || childSessionId === '') return null
		const rootId = childIndex.get(childSessionId)
		if (!rootId) return null
		const found = roots.get(rootId)?.children.get(childSessionId)
		return found ? cloneSnapshot(found) : null
	}

	function size() {
		let childrenCount = 0
		for (const bucket of roots.values()) childrenCount += bucket.children.size
		return { roots: roots.size, children: childrenCount }
	}

	return {
		filePath,
		record,
		listByRoot,
		listAll,
		getByChild,
		flush: () => writeChain,
		size,
	}
}
