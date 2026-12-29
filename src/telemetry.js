/**
 * 零侵入本地遥测统计（Usage Telemetry）。
 *
 * 使用轻量 JSONL 文件记录每次预设派发与结果状态（无数据库依赖、自动滚动截断上限 1000 条），
 * 供面板展示调用次数、成功率、平均耗时、近期派发轨迹与 30 天未使用的僵尸预设标记，
 * 也供渐进式发现把最常用预设优先置入主会话常驻清单。
 *
 * @module dsh-agent-presets/telemetry
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const TELEMETRY_FILE = '_telemetry.jsonl'
const MAX_RECORDS = 1000
const STALE_DAYS_MS = 30 * 24 * 60 * 60 * 1000

/** 时间戳必须是有限数且能被 Date 解析，否则统计阶段 `toISOString()` 会抛 RangeError。 */
function isValidTs(ts) {
	return Number.isFinite(ts) && !Number.isNaN(new Date(ts).getTime())
}

/**
 * 创建本地遥测记录器。
 *
 * @param options - `{ dir?: string | null, maxRecords?: number, now?: () => number }`
 */
export function createTelemetry(options = {}) {
	const filePath = typeof options.dir === 'string' && options.dir !== ''
		? join(options.dir, TELEMETRY_FILE)
		: null
	const maxRecords = Number.isInteger(options.maxRecords) && options.maxRecords > 0 ? options.maxRecords : MAX_RECORDS
	const now = typeof options.now === 'function' ? options.now : () => Date.now()
	const asyncWrite = options.asyncWrite === true

	let records = []
	/** @type {Map<string, { dispatches: number, successCount: number, errorCount: number, totalDurationMs: number, lastUsedMs: number, lastUsedAt: string | null, recentRuns: Array<object>, settled: number, completed: number, stopReasons: Record<string, number>, effortDowngraded: number, totalRunDurationMs: number, reworkTurns: number }>} */
	let buckets = new Map()
	/** @type {Map<string, { dispatches: number, successCount: number, errorCount: number, totalDurationMs: number, lastUsedMs: number, lastUsedAt: string | null }>} */
	let teamBuckets = new Map()
	let version = 0
	let dirEnsured = false
	let pendingLines = []
	let flushScheduled = false
	let writeChain = Promise.resolve()
	let writeGeneration = 0

	function getOrCreateBucket(presetId) {
		let bucket = buckets.get(presetId)
		if (!bucket) {
			bucket = {
				dispatches: 0,
				successCount: 0,
				errorCount: 0,
				totalDurationMs: 0,
				lastUsedMs: 0,
				lastUsedAt: null,
				recentRuns: [],
				settled: 0,
				completed: 0,
				stopReasons: {},
				effortDowngraded: 0,
				totalRunDurationMs: 0,
				reworkTurns: 0,
			}
			buckets.set(presetId, bucket)
		}
		return bucket
	}

	function addToBucket(item) {
		const bucket = getOrCreateBucket(item.presetId)
		bucket.dispatches += 1
		if (item.status === 'failed') bucket.errorCount += 1
		else bucket.successCount += 1
		if (item.effortDowngraded === true) bucket.effortDowngraded += 1
		bucket.totalDurationMs += item.durationMs || 0
		if (item.ts >= bucket.lastUsedMs) {
			bucket.lastUsedMs = item.ts
			bucket.lastUsedAt = null
		}
		const runs = bucket.recentRuns
		if (runs.length < 5) {
			runs.push(item)
		} else {
			runs[0] = runs[1]
			runs[1] = runs[2]
			runs[2] = runs[3]
			runs[3] = runs[4]
			runs[4] = item
		}
	}

	function addSettlementToBucket(item) {
		const bucket = getOrCreateBucket(item.presetId)
		bucket.settled += 1
		const reason = typeof item.stopReason === 'string' && item.stopReason ? item.stopReason : 'error'
		if (reason === 'completed') bucket.completed += 1
		bucket.stopReasons[reason] = (bucket.stopReasons[reason] || 0) + 1
		if (item.effortDowngraded === true) bucket.effortDowngraded += 1
		bucket.totalRunDurationMs += item.runDurationMs || 0
		if (item.ts >= bucket.lastUsedMs) {
			bucket.lastUsedMs = item.ts
			bucket.lastUsedAt = null
		}
	}

	function addReworkToBucket(item) {
		const bucket = getOrCreateBucket(item.presetId)
		bucket.reworkTurns += 1
	}

	function addToTeamBucket(item) {
		let bucket = teamBuckets.get(item.teamId)
		if (!bucket) {
			bucket = { dispatches: 0, successCount: 0, errorCount: 0, totalDurationMs: 0, lastUsedMs: 0, lastUsedAt: null }
			teamBuckets.set(item.teamId, bucket)
		}
		bucket.dispatches += 1
		if (item.status === 'failed') bucket.errorCount += 1
		else bucket.successCount += 1
		bucket.totalDurationMs += item.durationMs || 0
		if (item.ts >= bucket.lastUsedMs) {
			bucket.lastUsedMs = item.ts
			bucket.lastUsedAt = null
		}
	}

	function rebuildBuckets() {
		buckets = new Map()
		teamBuckets = new Map()
		for (let i = 0; i < records.length; i++) {
			const r = records[i]
			if (r.kind === 'team') addToTeamBucket(r)
			else if (r.kind === 'settlement') addSettlementToBucket(r)
			else if (r.kind === 'rework') addReworkToBucket(r)
			else addToBucket(r)
		}
	}

	load()

	function load() {
		if (!filePath || !existsSync(filePath)) {
			records = []
			buckets = new Map()
			version++
			return
		}
		try {
			const raw = readFileSync(filePath, 'utf8')
			const parsed = []
			for (const line of raw.split(/\r?\n/)) {
				const trimmed = line.trim()
				if (!trimmed) continue
				try {
					const item = JSON.parse(trimmed)
					// 跳过脏时间戳行，避免统计时 new Date(...).toISOString() 抛 RangeError
					if (item && (typeof item.presetId === 'string' || (item.kind === 'team' && typeof item.teamId === 'string')) && isValidTs(item.ts)) parsed.push(item)
				} catch { /* skip malformed line */ }
			}
			records = parsed.slice(-maxRecords)
		} catch {
			records = []
		}
		rebuildBuckets()
		version++
	}

	function ensureDirOnceSync() {
		if (dirEnsured || !filePath) return
		mkdirSync(dirname(filePath), { recursive: true })
		dirEnsured = true
	}

	function flushSync() {
		if (!filePath || pendingLines.length === 0) return
		const chunk = pendingLines.join('')
		pendingLines = []
		flushScheduled = false
		try {
			ensureDirOnceSync()
			appendFileSync(filePath, chunk, 'utf8')
		} catch { /* ignore telemetry disk errors */ }
	}

	function scheduleAsyncFlush() {
		if (flushScheduled || !filePath) return
		flushScheduled = true
		const gen = writeGeneration
		queueMicrotask(() => {
			flushScheduled = false
			if (gen !== writeGeneration || pendingLines.length === 0) return
			const chunk = pendingLines.join('')
			pendingLines = []
			writeChain = writeChain.then(async () => {
				if (gen !== writeGeneration) return
				try {
					if (!dirEnsured) {
						await mkdir(dirname(filePath), { recursive: true })
						dirEnsured = true
					}
					if (gen !== writeGeneration) return
					await appendFile(filePath, chunk, 'utf8')
				} catch { /* ignore telemetry disk errors */ }
			})
		})
	}

	function compactOnDisk() {
		if (!filePath) return
		writeGeneration++
		pendingLines = []
		flushScheduled = false
		try {
			ensureDirOnceSync()
			const body = records.map((r) => JSON.stringify(r)).join('\n') + (records.length > 0 ? '\n' : '')
			writeFileSync(filePath, body, 'utf8')
		} catch { /* ignore telemetry disk errors */ }
	}

	function persistLine(entry) {
		if (!filePath) return
		const line = JSON.stringify(entry) + '\n'
		if (asyncWrite) {
			pendingLines.push(line)
			scheduleAsyncFlush()
		} else {
			try {
				ensureDirOnceSync()
				appendFileSync(filePath, line, 'utf8')
			} catch { /* ignore */ }
		}
	}

	/** 记录一条派发事件（静默容错，绝不影响主派发流程）。 */
	function record(event) {
		if (!event || typeof event.presetId !== 'string' || event.presetId === '') return
		const entry = {
			ts: isValidTs(event.ts) ? event.ts : now(),
			presetId: event.presetId,
			status: event.status === 'failed' ? 'failed' : 'ok',
			durationMs: Number.isFinite(event.durationMs) ? Math.max(0, Math.round(event.durationMs)) : 0,
			...(typeof event.label === 'string' && event.label ? { label: event.label.slice(0, 80) } : {}),
			...(typeof event.model === 'string' && event.model ? { model: event.model } : {}),
			...(typeof event.errorCode === 'string' && event.errorCode ? { errorCode: event.errorCode } : {}),
			...(typeof event.taskPreview === 'string' && event.taskPreview ? { taskPreview: event.taskPreview.slice(0, 140) } : {}),
			...(event.effortDowngraded === true ? { effortDowngraded: true } : {}),
		}
		records.push(entry)
		version++
		// 滞回压缩：超过上限 20% 才整体重写一次，避免满载后每次派发都全量写盘。
		if (records.length >= Math.ceil(maxRecords * 1.2)) {
			records = records.slice(-maxRecords)
			rebuildBuckets()
			compactOnDisk()
			return
		}
		addToBucket(entry)
		persistLine(entry)
	}

	/** 记录一次子智能体真实终态结算（B5：`activation.result` resolve/reject 后写入）。 */
	function recordSettlement(event) {
		if (!event || typeof event.presetId !== 'string' || event.presetId === '') return
		const stopReason = typeof event.stopReason === 'string' && event.stopReason.trim() !== ''
			? event.stopReason.trim().slice(0, 40)
			: 'error'
		const entry = {
			kind: 'settlement',
			ts: isValidTs(event.ts) ? event.ts : now(),
			presetId: event.presetId,
			stopReason,
			runDurationMs: Number.isFinite(event.runDurationMs) ? Math.max(0, Math.round(event.runDurationMs)) : 0,
			...(typeof event.childSessionId === 'string' && event.childSessionId ? { childSessionId: event.childSessionId.slice(0, 120) } : {}),
			...(event.effortDowngraded === true ? { effortDowngraded: true } : {}),
			...(event.timedOut === true ? { timedOut: true } : {}),
		}
		records.push(entry)
		version++
		if (records.length >= Math.ceil(maxRecords * 1.2)) {
			records = records.slice(-maxRecords)
			rebuildBuckets()
			compactOnDisk()
			return
		}
		addSettlementToBucket(entry)
		persistLine(entry)
	}

	/** 记录一次返工轮次（B5：已结束过的子会话再次触发 `subagent/end`）。 */
	function recordRework(event) {
		if (!event || typeof event.presetId !== 'string' || event.presetId === '') return
		const entry = {
			kind: 'rework',
			ts: isValidTs(event.ts) ? event.ts : now(),
			presetId: event.presetId,
			...(typeof event.childSessionId === 'string' && event.childSessionId ? { childSessionId: event.childSessionId.slice(0, 120) } : {}),
		}
		records.push(entry)
		version++
		if (records.length >= Math.ceil(maxRecords * 1.2)) {
			records = records.slice(-maxRecords)
			rebuildBuckets()
			compactOnDisk()
			return
		}
		addReworkToBucket(entry)
		persistLine(entry)
	}

	/** 记录一条团队派发事件（与预设记录共用 _telemetry.jsonl）。 */
	function recordTeamDispatch(event) {
		if (!event || typeof event.teamId !== 'string' || event.teamId === '') return
		const entry = {
			kind: 'team',
			ts: isValidTs(event.ts) ? event.ts : now(),
			teamId: event.teamId,
			status: event.status === 'failed' ? 'failed' : 'ok',
			durationMs: Number.isFinite(event.durationMs) ? Math.max(0, Math.round(event.durationMs)) : 0,
			memberCount: Number.isFinite(event.memberCount) ? Math.max(0, Math.round(event.memberCount)) : 0,
		}
		records.push(entry)
		version++
		if (records.length >= Math.ceil(maxRecords * 1.2)) {
			records = records.slice(-maxRecords)
			rebuildBuckets()
			compactOnDisk()
			return
		}
		addToTeamBucket(entry)
		if (filePath) {
			const line = JSON.stringify(entry) + '\n'
			if (asyncWrite) {
				pendingLines.push(line)
				scheduleAsyncFlush()
			} else {
				try {
					ensureDirOnceSync()
					appendFileSync(filePath, line, 'utf8')
				} catch { /* ignore */ }
			}
		}
	}

	/** 按团队 ID 汇总团队派发统计（供团队排序「最常用 / 最近使用」）。 */
	function getTeamSummary() {
		const result = {}
		for (const [teamId, b] of teamBuckets.entries()) {
			if (b.lastUsedMs > 0 && b.lastUsedAt === null) b.lastUsedAt = new Date(b.lastUsedMs).toISOString()
			result[teamId] = {
				dispatches: b.dispatches,
				successRate: b.dispatches > 0 ? Math.round((b.successCount / b.dispatches) * 100) : null,
				lastUsedAt: b.lastUsedAt,
			}
		}
		return result
	}

	/** 按预设 ID 聚合统计信息（O(预设数) 增量读表，不再每轮全扫 JSONL 记录）。 */
	function getStatsMap(presetIds = []) {
		const currentMs = now()
		const result = {}
		const formatBucket = (b) => {
			if (b.lastUsedMs > 0 && b.lastUsedAt === null) {
				b.lastUsedAt = new Date(b.lastUsedMs).toISOString()
			}
			const dispatches = b.dispatches
			const launchSuccessRate = dispatches > 0 ? Math.round((b.successCount / dispatches) * 100) : null
			const completionRate = b.settled > 0 ? Math.round((b.completed / b.settled) * 100) : null
			return {
				dispatches,
				successCount: b.successCount,
				errorCount: b.errorCount,
				successRate: launchSuccessRate,
				launchSuccessRate,
				completionRate,
				completed: b.completed,
				settled: b.settled,
				stopReasons: { ...b.stopReasons },
				effortDowngraded: b.effortDowngraded,
				avgDurationMs: dispatches > 0 ? Math.round(b.totalDurationMs / dispatches) : 0,
				avgRunDurationMs: b.settled > 0 ? Math.round(b.totalRunDurationMs / b.settled) : 0,
				reworkTurns: b.reworkTurns,
				lastUsedAt: b.lastUsedAt,
				stale: dispatches > 0 && (currentMs - b.lastUsedMs) > STALE_DAYS_MS,
				recentRuns: b.recentRuns.slice().reverse(),
			}
		}
		for (let i = 0; i < presetIds.length; i++) {
			const id = presetIds[i]
			const b = buckets.get(id)
			result[id] = b
				? formatBucket(b)
				: {
					dispatches: 0,
					successCount: 0,
					errorCount: 0,
					successRate: null,
					launchSuccessRate: null,
					completionRate: null,
					completed: 0,
					settled: 0,
					stopReasons: {},
					effortDowngraded: 0,
					avgDurationMs: 0,
					avgRunDurationMs: 0,
					reworkTurns: 0,
					lastUsedAt: null,
					stale: false,
					recentRuns: [],
				}
		}
		for (const [id, b] of buckets.entries()) {
			if (!Object.hasOwn(result, id)) {
				result[id] = formatBucket(b)
			}
		}
		return result
	}

	function clear() {
		records = []
		buckets = new Map()
		teamBuckets = new Map()
		version++
		compactOnDisk()
	}

	return {
		record,
		recordSettlement,
		recordRework,
		getStatsMap,
		getDispatchCount: (presetId) => buckets.get(presetId)?.dispatches ?? 0,
		getVersion: () => version,
		recordTeamDispatch,
		getTeamSummary,
		flushSync,
		getRecentRuns: (presetId, limit = 10) =>
			records.filter((r) => !r.kind && r.presetId === presetId).slice(-limit).reverse(),
		clear,
		count: () => records.length,
	}
}
