/**
 * 零重启增量预设注册器（HotPresetRegistrar）。
 *
 * 维护当前已在宿主 `agentPresets` 注册的预设集合，每次预设增删改只对真正发生
 * 变化的 preset.id 做增量注销 / 重注册，未变更的预设纹丝不动，且绝不重启插件。
 *
 * 严格遵循慢注册防竞态规则：
 * - 更新同一 ID 时，必须先等待旧注册完成并彻底注销，再注册新版本；
 * - 插件卸载时，disposeAll() 等待所有进行中的同步和注册完成并全部注销。
 *
 * @module dsh-agent-presets/hot-registrar
 */

import { buildPresetPlugins, presetKey } from './tools-map.js'
import { stableStringify } from './utils.js'

/** 生成用于宿主注册的完整定义对象与内容签名。 */
function buildDefinition(preset, resolveSkills) {
	const definition = {
		id: presetKey(preset.id),
		name: preset.name,
		description: preset.description,
		plugins: buildPresetPlugins(preset, { resolveSkills }),
	}
	return { definition, signature: stableStringify(definition) }
}

/**
 * 创建增量热同步注册器。
 *
 * @param ctx - Cordis 插件上下文（需含 `agentPresets.register` 与可选 `logger.warn`）。
 * @param options - `{ resolveSkills?: (ids: string[]) => { resolved: Array<object> } }`
 */
export function createHotRegistrar(ctx, options = {}) {
	const resolveSkills = typeof options.resolveSkills === 'function' ? options.resolveSkills : undefined
	/** @type {Map<string, { signature: string, presetRef: object, skillsVersion: number | undefined, pending: Promise<(() => unknown) | undefined> }>} */
	const active = new Map()
	let disposed = false
	/** 是否已经走过一次「首次同步注册」快速路径。 */
	let bootstrapped = false
	/** 正在执行中的增量步骤数（含排队中尚未开始的由队列顺序保证）。 */
	let pendingSteps = 0
	let queue = Promise.resolve()

	const disposeEntry = async (id, entry) => {
		if (!entry) return
		try {
			const dispose = await entry.pending
			await dispose?.()
		} catch (error) {
			ctx.logger?.warn?.(`agent-presets: 预设 ${id} 注销失败：${String(error?.message ?? error)}`)
		}
	}

	const startRegister = (id, definition) => {
		// 同步发起 register() 调用以保留原有调用时序，异步接住结果与异常。
		return (async () => {
			try {
				return await ctx.agentPresets.register(definition)
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 预设 ${id} 注册失败：${String(error?.message ?? error)}`)
				return undefined
			}
		})()
	}

	/**
	 * 把逐预设的技能解析收敛为「每次 sync 只扫一次盘」：
	 * 先用本轮全部技能 ID 一次性解析并缓存，再按预设取子集，消除 N+1 磁盘扫描。
	 *
	 * @param enabledPresets - 本轮需要注册的预设。
	 * @returns 与 `resolveSkills` 同形的解析函数；未配置解析器时返回 undefined。
	 */
	const createBatchSkillResolver = (enabledPresets) => {
		if (typeof resolveSkills !== 'function') return undefined
		let cache = null
		let prefetchFailed = false
		return (ids) => {
			const wanted = Array.isArray(ids) ? ids : []
			if (prefetchFailed) return resolveSkills(wanted)
			if (!cache) {
				const allIds = [...new Set(enabledPresets.flatMap((p) => (Array.isArray(p?.skills) ? p.skills : [])))]
				try {
					const res = resolveSkills(allIds)
					const list = Array.isArray(res?.resolved) ? res.resolved : (Array.isArray(res) ? res : [])
					cache = new Map()
					for (const item of list) {
						if (item && typeof item.id === 'string') cache.set(item.id, item)
					}
				} catch {
					// 预取失败时退化为逐预设解析，行为与旧版一致
					prefetchFailed = true
					return resolveSkills(wanted)
				}
			}
			const resolved = []
			const missing = []
			for (const id of wanted) {
				const hit = cache.get(id)
				if (hit) resolved.push(hit)
				else missing.push(id)
			}
			return { resolved, missing }
		}
	}

	/**
	 * 把宿主注册表同步到最新预设清单（按 ID 增量 Diff + 未变预设引用/技能版本短路）。
	 *
	 * @param presets - 最新完整预设数组（含停用项，内部自动过滤 enabled !== false）。
	 * @param syncOptions - 可选 `{ skillsVersion?: number }`，提供时对未变引用且同技能版本的预设零计算跳过。
	 */
	function sync(presets, syncOptions = {}) {
		const skillsVersion = syncOptions?.skillsVersion
		const enabled = (Array.isArray(presets) ? presets : []).filter((p) => p && p.enabled !== false)

		// 识别哪些预设需要重算定义：
		// - 无 skills 的预设：只要对象引用一致即严格未变；
		// - 带 skills 的预设：仅当显式传入 skillsVersion 且引用与技能版本均一致时才可跳过。
		const unchangedIds = new Set()
		const toEvaluate = []
		for (let i = 0; i < enabled.length; i++) {
			const preset = enabled[i]
			const existing = active.get(preset.id)
			const hasSkills = Array.isArray(preset.skills) && preset.skills.length > 0
			const canSkip = Boolean(
				existing &&
				existing.presetRef === preset &&
				(!hasSkills || (skillsVersion !== undefined && existing.skillsVersion === skillsVersion)),
			)
			if (canSkip) unchangedIds.add(preset.id)
			else toEvaluate.push(preset)
		}

		// 全部未变且没有需要移除的活跃项：零分配快速返回。
		if (bootstrapped && toEvaluate.length === 0 && unchangedIds.size === active.size && pendingSteps === 0) {
			return queue
		}

		// 单次同步周期内仅对需要重算的预设一次性预解析全部技能，消除逐预设重复扫盘的 N+1。
		const resolveSkillsOnce = toEvaluate.length > 0 ? createBatchSkillResolver(toEvaluate) : undefined
		const desired = new Map()
		for (let i = 0; i < enabled.length; i++) {
			const preset = enabled[i]
			if (unchangedIds.has(preset.id)) {
				const existing = active.get(preset.id)
				desired.set(preset.id, { unchanged: true, signature: existing.signature, presetRef: preset, skillsVersion })
			} else {
				const built = buildDefinition(preset, resolveSkillsOnce)
				desired.set(preset.id, { unchanged: false, definition: built.definition, signature: built.signature, presetRef: preset, skillsVersion })
			}
		}

		// 仅在「首次引导」且没有任何进行中的增量步骤时，才直接同步发起首次注册，
		// 保持与旧版 apply() 首次注册完全一致的同步占坑行为。
		if (!disposed && !bootstrapped && pendingSteps === 0 && active.size === 0 && desired.size > 0) {
			bootstrapped = true
			const initialEntries = []
			for (const [id, item] of desired.entries()) {
				const pending = startRegister(id, item.definition)
				active.set(id, { signature: item.signature, presetRef: item.presetRef, skillsVersion: item.skillsVersion, pending })
				initialEntries.push(pending)
			}
			const batch = Promise.all(initialEntries).then(() => undefined)
			queue = queue.then(() => batch, () => batch)
			return queue
		}

		const runStep = async () => {
			if (disposed) return
			// 1. 先移除已删除或已停用的预设
			const toRemove = []
			for (const [id, entry] of active.entries()) {
				if (!desired.has(id)) {
					active.delete(id)
					toRemove.push(disposeEntry(id, entry))
				}
			}
			if (toRemove.length > 0) await Promise.all(toRemove)
			if (disposed) return

			// 2. 对变更的预设先注销旧实例再注册新实例；新增的直接注册；未变的跳过。
			const tasks = []
			for (const [id, item] of desired.entries()) {
				const existing = active.get(id)
				if (existing && (item.unchanged || existing.signature === item.signature)) {
					existing.presetRef = item.presetRef
					existing.skillsVersion = item.skillsVersion
					continue
				}
				const definition = item.definition ?? buildDefinition(item.presetRef, resolveSkillsOnce).definition
				tasks.push((async () => {
					if (existing) {
						active.delete(id)
						await disposeEntry(id, existing)
					}
					if (disposed) return
					const pending = startRegister(id, definition)
					active.set(id, { signature: item.signature, presetRef: item.presetRef, skillsVersion: item.skillsVersion, pending })
					await pending
				})())
			}
			if (tasks.length > 0) await Promise.all(tasks)
		}

		const step = async () => {
			pendingSteps += 1
			try {
				await runStep()
			} finally {
				pendingSteps -= 1
			}
		}

		queue = queue.then(step, step)
		return queue
	}

	/** 按需借壳租约表：按 preset.id 维护并发引用计数，避免并发同预设派发撞名或提前注销。 */
	const leases = new Map()
	/** 主会话保活表：ownerId -> { held: Set<presetId>, disposeOwner?: () => void } */
	const ownerHolders = new Map()

	/** 内部：为指定 preset 获取一份租约（递增引用计数并等待 register 完成）。 */
	async function acquireLease(preset) {
		if (disposed) throw new Error(`预设注册器已卸载，无法派发预设 ${preset.id}`)
		const id = preset.id
		const { definition, signature } = buildDefinition(preset, resolveSkills)

		let lease
		while (true) {
			if (disposed) throw new Error(`预设注册器已卸载，无法派发预设 ${id}`)
			const existing = leases.get(id)
			if (!existing) {
				let resolveReleased
				const released = new Promise((resolve) => { resolveReleased = resolve })
				const pending = (async () => {
					return await ctx.agentPresets.register(definition)
				})()
				lease = { signature, count: 1, disposing: false, pending, done: null, released, resolveReleased }
				leases.set(id, lease)
				break
			}
			// 同签名且尚未进入释放阶段：直接复用并递增引用计数
			if (!existing.disposing && existing.signature === signature) {
				existing.count += 1
				lease = existing
				break
			}
			// 正在释放或签名已变：等待当前租约彻底释放完毕后再重试（绝不自旋）
			await existing.released
		}

		try {
			await lease.pending
			return lease
		} catch (error) {
			await releaseLease(id, lease)
			throw error
		}
	}

	/** 内部：释放一份租约，引用计数归零时真正调用宿主 disposer。 */
	async function releaseLease(id, lease) {
		if (!lease) return
		lease.count -= 1
		if (lease.count > 0) return
		lease.disposing = true
		const donePromise = (async () => {
			try {
				const dispose = await lease.pending.catch(() => undefined)
				await dispose?.()
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 临时预设 ${id} 注销失败：${String(error?.message ?? error)}`)
			} finally {
				if (leases.get(id) === lease) leases.delete(id)
				lease.resolveReleased()
			}
		})()
		lease.done = donePromise
		await donePromise
	}

	/** 释放某个主会话持有的全部按需保活租约（主会话关闭或插件卸载时调用）。 */
	async function releaseOwner(ownerId) {
		const holder = ownerHolders.get(ownerId)
		if (!holder) return
		ownerHolders.delete(ownerId)
		const items = [...holder.held.entries()]
		holder.held.clear()
		await Promise.all(items.map(([id, lease]) => releaseLease(id, lease)))
	}

	/**
	 * 按需临时注册单个预设并在回调结束后自动注销（并发安全 + 引用计数复用）。
	 *
	 * - 平时不往宿主 `agentPresets` 常驻任何条目，DSH 模式下拉框与设置页永远 0 污染；
	 * - 当传入带 `ctx.effect` 的主会话 `owner`（即 `exec.agent`）时，将该预设租约绑定到
	 *   主会话生命周期：同一会话内多次派发与 `send_message` 续聊期间始终有效，主会话关闭后自动注销；
	 * - 未传入有效 `owner` 时退化为单次调用级租约（`fn()` 返回后立刻注销）；
	 * - 宿主未提供 `agentPresets.register` 时（如极简单测桩）直接透传执行 `fn()`。
	 *
	 * @param preset - 要派发的预设对象。
	 * @param fn - 注册生效期间执行的异步回调（通常是 `subagents.startActivation`）。
	 * @param owner - 可选父级主会话 Agent（用于绑定会话级保活，保障 `send_message` 续聊）。
	 */
	async function withRegistered(preset, fn, owner) {
		if (!preset || typeof ctx?.agentPresets?.register !== 'function') {
			return fn()
		}
		const id = preset.id
		const ownerId = owner?.id
		const canBindOwner = Boolean(ownerId && typeof owner?.ctx?.effect === 'function')

		if (canBindOwner) {
			let holder = ownerHolders.get(ownerId)
			if (!holder) {
				holder = { held: new Map(), disposeOwner: null }
				ownerHolders.set(ownerId, holder)
				try {
					holder.disposeOwner = owner.ctx.effect(() => () => {
						void releaseOwner(ownerId)
					}, 'agent-presets: session preset lease')
				} catch {
					ownerHolders.delete(ownerId)
					holder = null
				}
			}
			if (holder) {
				const { signature } = buildDefinition(preset, resolveSkills)
				const prevLease = holder.held.get(id)
				if (prevLease && !prevLease.disposing && prevLease.signature === signature) {
					return await fn()
				}
				if (prevLease) {
					holder.held.delete(id)
					await releaseLease(id, prevLease)
				}
				const lease = await acquireLease(preset)
				// 若在等待注册期间主会话已关闭，立刻释放避免泄漏
				if (!ownerHolders.has(ownerId)) {
					await releaseLease(id, lease)
					throw new Error(`主会话 ${ownerId} 已关闭，取消派发预设 ${id}`)
				}
				const existingHeld = holder.held.get(id)
				if (existingHeld === lease) {
					// 同一主会话并发多次派发同预设：归还本次多余的引用计数，由 holder 统一持有一份
					await releaseLease(id, lease)
				} else {
					if (existingHeld) await releaseLease(id, existingHeld)
					holder.held.set(id, lease)
				}
				return await fn()
			}
		}

		// 无主会话生命周期可绑定：走单次调用级租约，fn 返回后立刻注销
		const lease = await acquireLease(preset)
		try {
			return await fn()
		} finally {
			await releaseLease(id, lease)
		}
	}

	/** 注销全部已注册预设，供插件卸载清理使用。 */
	async function disposeAll() {
		disposed = true
		const entries = [...active.entries()]
		active.clear()
		await Promise.all(entries.map(([id, entry]) => disposeEntry(id, entry)))
		// 清理全部主会话保活表
		const owners = [...ownerHolders.entries()]
		ownerHolders.clear()
		for (const [, holder] of owners) {
			try { holder.disposeOwner?.() } catch { /* ignore */ }
			holder.held.clear()
		}
		// 等待并清理所有进行中的按需借壳租约
		const activeLeases = [...leases.entries()]
		leases.clear()
		await Promise.all(activeLeases.map(async ([id, lease]) => {
			if (lease.done) {
				await lease.done.catch(() => {})
				return
			}
			try {
				const dispose = await lease.pending.catch(() => undefined)
				await dispose?.()
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 临时预设 ${id} 卸载注销失败：${String(error?.message ?? error)}`)
			} finally {
				lease.resolveReleased?.()
			}
		}))
		// 排空队列后再次清理（防并发 sync 在 disposer 切换间隙插入）
		await queue.catch(() => {})
		if (active.size > 0) {
			const leftover = [...active.entries()]
			active.clear()
			await Promise.all(leftover.map(([id, entry]) => disposeEntry(id, entry)))
		}
	}

	return {
		sync,
		withRegistered,
		disposeAll,
		activeIds: () => [...active.keys()],
		leaseIds: () => [...leases.keys()],
	}
}
