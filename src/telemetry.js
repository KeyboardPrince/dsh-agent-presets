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

	let records = []
	load()

	function load() {
		if (!filePath || !existsSync(filePath)) {
			records = []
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
					if (item && typeof item.presetId === 'string' && isValidTs(item.ts)) parsed.push(item)
				} catch { /* skip malformed line */ }
			}
			records = parsed.slice(-maxRecords)
		} catch {
			records = []
		}
	}

	function compactOnDisk() {
		if (!filePath) return
		try {
			mkdirSync(dirname(filePath), { recursive: true })
			const body = records.map((r) => JSON.stringify(r)).join('\n') + (records.length > 0 ? '\n' : '')
			writeFileSync(filePath, body, 'utf8')
		} catch { /* ignore telemetry disk errors */ }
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
		}
		records.push(entry)
		// 滞回压缩：超过上限 20% 才整体重写一次，避免满载后每次派发都全量写盘。
		if (records.length >= Math.ceil(maxRecords * 1.2)) {
			records = records.slice(-maxRecords)
			compactOnDisk()
			return
		}
		if (filePath) {
			try {
				mkdirSync(dirname(filePath), { recursive: true })
				appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf8')
			} catch { /* ignore */ }
		}
	}

	/** 按预设 ID 聚合统计信息（含调用量、成功率、均耗、最后使用时间、僵尸判定与最近 5 条记录）。 */
	function getStatsMap(presetIds = []) {
		const currentMs = now()
		const byId = new Map()
		for (const id of presetIds) {
			byId.set(id, {
				dispatches: 0,
				successCount: 0,
				errorCount: 0,
				totalDurationMs: 0,
				lastUsedAt: null,
				lastUsedMs: 0,
				recentRuns: [],
			})
		}
		for (const item of records) {
			let bucket = byId.get(item.presetId)
			if (!bucket) {
				bucket = {
					dispatches: 0,
					successCount: 0,
					errorCount: 0,
					totalDurationMs: 0,
					lastUsedAt: null,
					lastUsedMs: 0,
					recentRuns: [],
				}
				byId.set(item.presetId, bucket)
			}
			bucket.dispatches += 1
			if (item.status === 'failed') bucket.errorCount += 1
			else bucket.successCount += 1
			bucket.totalDurationMs += item.durationMs || 0
			if (item.ts >= bucket.lastUsedMs) {
				bucket.lastUsedMs = item.ts
				bucket.lastUsedAt = new Date(item.ts).toISOString()
			}
			bucket.recentRuns.push(item)
			if (bucket.recentRuns.length > 5) bucket.recentRuns.shift()
		}

		const result = {}
		for (const [id, b] of byId.entries()) {
			const successRate = b.dispatches > 0 ? Math.round((b.successCount / b.dispatches) * 100) : null
			const avgDurationMs = b.dispatches > 0 ? Math.round(b.totalDurationMs / b.dispatches) : 0
			const stale = b.dispatches > 0 && (currentMs - b.lastUsedMs) > STALE_DAYS_MS
			result[id] = {
				dispatches: b.dispatches,
				successCount: b.successCount,
				errorCount: b.errorCount,
				successRate,
				avgDurationMs,
				lastUsedAt: b.lastUsedAt,
				stale,
				recentRuns: b.recentRuns.slice().reverse(),
			}
		}
		return result
	}

	function clear() {
		records = []
		compactOnDisk()
	}

	return {
		record,
		getStatsMap,
		getRecentRuns: (presetId, limit = 10) =>
			records.filter((r) => r.presetId === presetId).slice(-limit).reverse(),
		clear,
		count: () => records.length,
	}
}
