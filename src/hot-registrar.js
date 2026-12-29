/**
 * 零重启增量预设注册器（HotPresetRegistrar）。
 *
 * 维护当前已在宿主 `agentPresets` 注册的预设集合与按需借壳租约：
 * - 启动时 0 注册；派发时按需挂载，绑定在主会话生命周期上保障 `send_message` 续聊；
 * - 无 `vars` 替换且无跨会话签名冲突时沿用稳态键 `agent-presets-<id>`；
 * - 存在 `vars` 真实替换或同 `id` 已有不同签名的活跃/释放中租约时，派生独立变体键
 *   `agent-presets-<id>~<hash12>`（哈希撞签名或撞释放中租约时自动加盐重算）；
 * - 全局 `leases` 与 `releaseLease` 一律按完整 `definition.id` 索引，**绝不** `await existing.released`
 *   等待跨主会话释放，彻底消除多主会话热编辑死锁；
 * - 每次注册同步向 `mcp-guard` 的不可变锁规格表登记/释放完整 `definition.id` 快照（M3）。
 *
 * @module dsh-agent-presets/hot-registrar
 */

import { createHash } from 'node:crypto'
import { acquireMcpSpec, buildPresetMcpSpec, releaseMcpSpec } from './mcp-guard.js'
import { buildPresetPlugins, presetKey } from './tools-map.js'
import { stableStringify } from './utils.js'

const DEFAULT_MAX_VARIANTS_PER_OWNER = 16

/** 生成预设内容签名（不含 definition.id，用于确定性派生 ~<hash12>）。 */
function buildContentPayload(preset, resolveSkills, runtimeOptions = {}) {
	const payload = {
		name: preset.name,
		description: preset.description,
		plugins: buildPresetPlugins(preset, {
			resolveSkills,
			dsh04: runtimeOptions.dsh04 === true,
			runtimeSettings: runtimeOptions.runtimeSettings,
			isTeamMember: runtimeOptions.isTeamMember === true,
		}),
	}
	return { payload, contentSignature: stableStringify(payload) }
}

/** 计算 `contentSignature` 的 sha256 前 12 位 hex（可选加盐解决极端碰撞）。 */
function hash12(contentSignature, salt = 0) {
	const input = salt > 0 ? `${contentSignature}#${salt}` : contentSignature
	return createHash('sha256').update(input).digest('hex').slice(0, 12)
}

/** 生成用于宿主注册的完整定义对象与内容签名。 */
function buildDefinition(preset, resolveSkills, overrideKey, runtimeOptions = {}) {
	const { payload, contentSignature } = buildContentPayload(preset, resolveSkills, runtimeOptions)
	const id = overrideKey || presetKey(preset.id)
	const definition = {
		id,
		...payload,
	}
	return { definition, signature: contentSignature }
}

/**
 * 创建增量热同步与按需借壳注册器。
 *
 * @param ctx - Cordis 插件上下文（需含 `agentPresets.register` 与可选 `logger.warn`）。
 * @param options - `{ resolveSkills?, maxVariantsPerOwner?, dsh04?, getRuntimeSettings? }`
 */
export function createHotRegistrar(ctx, options = {}) {
	const resolveSkills = typeof options.resolveSkills === 'function' ? options.resolveSkills : undefined
	const maxVariantsPerOwner = Number.isInteger(options.maxVariantsPerOwner) && options.maxVariantsPerOwner >= 0
		? options.maxVariantsPerOwner
		: DEFAULT_MAX_VARIANTS_PER_OWNER
	const readDsh04 = () => (typeof options.dsh04 === 'function' ? options.dsh04() === true : options.dsh04 === true)
	const readRuntimeSettings = () => (typeof options.getRuntimeSettings === 'function' ? options.getRuntimeSettings() : options.runtimeSettings)
	const runtimeOpts = (isTeamMember = false) => ({
		dsh04: readDsh04(),
		runtimeSettings: readRuntimeSettings(),
		isTeamMember,
	})
	/** @type {Map<string, { definitionId: string, signature: string, presetRef: object, skillsVersion: number | undefined, pending: Promise<(() => unknown) | undefined> }>} */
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
		} finally {
			if (entry.definitionId) releaseMcpSpec(entry.definitionId)
		}
	}

	const startRegister = (id, definition, mcpSpec) => {
		acquireMcpSpec(definition.id, mcpSpec)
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
	 */
	function sync(presets, syncOptions = {}) {
		const skillsVersion = syncOptions?.skillsVersion
		const enabled = (Array.isArray(presets) ? presets : []).filter((p) => p && p.enabled !== false)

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

		if (bootstrapped && toEvaluate.length === 0 && unchangedIds.size === active.size && pendingSteps === 0) {
			return queue
		}

		const resolveSkillsOnce = toEvaluate.length > 0 ? createBatchSkillResolver(toEvaluate) : undefined
		const desired = new Map()
		for (let i = 0; i < enabled.length; i++) {
			const preset = enabled[i]
			if (unchangedIds.has(preset.id)) {
				const existing = active.get(preset.id)
				desired.set(preset.id, { unchanged: true, signature: existing.signature, presetRef: preset, skillsVersion })
			} else {
				const built = buildDefinition(preset, resolveSkillsOnce, undefined, runtimeOpts(false))
				desired.set(preset.id, {
					unchanged: false,
					definition: built.definition,
					signature: built.signature,
					presetRef: preset,
					skillsVersion,
					mcpSpec: buildPresetMcpSpec(preset),
				})
			}
		}

		if (!disposed && !bootstrapped && pendingSteps === 0 && active.size === 0 && desired.size > 0) {
			bootstrapped = true
			const initialEntries = []
			for (const [id, item] of desired.entries()) {
				const pending = startRegister(id, item.definition, item.mcpSpec)
				active.set(id, {
					definitionId: item.definition.id,
					signature: item.signature,
					presetRef: item.presetRef,
					skillsVersion: item.skillsVersion,
					pending,
				})
				initialEntries.push(pending)
			}
			const batch = Promise.all(initialEntries).then(() => undefined)
			queue = queue.then(() => batch, () => batch)
			return queue
		}

		const runStep = async () => {
			if (disposed) return
			const toRemove = []
			for (const [id, entry] of active.entries()) {
				if (!desired.has(id)) {
					active.delete(id)
					toRemove.push(disposeEntry(id, entry))
				}
			}
			if (toRemove.length > 0) await Promise.all(toRemove)
			if (disposed) return

			const tasks = []
			for (const [id, item] of desired.entries()) {
				const existing = active.get(id)
				if (existing && (item.unchanged || existing.signature === item.signature)) {
					existing.presetRef = item.presetRef
					existing.skillsVersion = item.skillsVersion
					continue
				}
				const definition = item.definition ?? buildDefinition(item.presetRef, resolveSkillsOnce, undefined, runtimeOpts(false)).definition
				const mcpSpec = item.mcpSpec ?? buildPresetMcpSpec(item.presetRef)
				tasks.push((async () => {
					if (existing) {
						active.delete(id)
						await disposeEntry(id, existing)
					}
					if (disposed) return
					const pending = startRegister(id, definition, mcpSpec)
					active.set(id, {
						definitionId: definition.id,
						signature: item.signature,
						presetRef: item.presetRef,
						skillsVersion: item.skillsVersion,
						pending,
					})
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

	/**
	 * 全局租约表：按**完整 `definition.id`** 索引（稳态键 `agent-presets-<id>` 或变体键
	 * `agent-presets-<id>~<hash12>`）。多签名多键共存，彻底消除 `await existing.released` 死锁。
	 */
	const leases = new Map()
	/**
	 * 主会话保活表：
	 * `ownerId -> { held: Map<definitionId, { lease, baseId, isVariant, activeCalls, lastUsedAt }>, disposeOwner?: () => void }`
	 */
	const ownerHolders = new Map()
	/** 启动常驻表（keepPresetsRegisteredOnStartup=true 时持有，仅在 disposeAll 时释放）。 */
	const startupPinned = new Map()
	let touchSeq = 0

	/**
	 * 为指定 preset 选择最终注册键并获取租约（完全同步决策，绝不等待旧租约释放）。
	 *
	 * - 无 `forceVariant` 且稳态键空闲（或活跃且同签名）→ 沿用 `agent-presets-<id>`；
	 * - `forceVariant === true` 或稳态键已被不同签名/释放中的租约占用 → 派生
	 *   `agent-presets-<id>~<hash12>`（碰撞时递增 salt 重算）。
	 */
	function selectOrCreateLease(preset, { forceVariant = false, isTeamMember = false } = {}) {
		const baseId = presetKey(preset.id)
		const { payload, contentSignature } = buildContentPayload(preset, resolveSkills, runtimeOpts(isTeamMember))
		const mcpSpec = buildPresetMcpSpec(preset)

		const tryClaim = (candidateId) => {
			const existing = leases.get(candidateId)
			if (!existing) {
				acquireMcpSpec(candidateId, mcpSpec)
				const definition = { id: candidateId, ...payload }
				const pending = (async () => ctx.agentPresets.register(definition))()
				const lease = {
					definitionId: candidateId,
					baseId,
					signature: contentSignature,
					definition,
					mcpSpec,
					count: 1,
					disposing: false,
					pending,
					done: null,
					releasedMcp: false,
				}
				leases.set(candidateId, lease)
				return lease
			}
			if (!existing.disposing && existing.signature === contentSignature) {
				existing.count += 1
				return existing
			}
			return null
		}

		if (!forceVariant) {
			const steady = tryClaim(baseId)
			if (steady) return steady
		}

		// 派生独立变体键：若发生 sha256 前 12 位撞不同签名或撞释放中租约，则加盐重算。
		for (let salt = 0; salt < 1024; salt++) {
			const candidateId = `${baseId}~${hash12(contentSignature, salt)}`
			const claimed = tryClaim(candidateId)
			if (claimed) return claimed
		}
		throw new Error(`无法为预设 ${preset.id} 分配无冲突的变体键`)
	}

	/** 内部：为指定 preset 获取一份租约并等待宿主 register 完成。 */
	async function acquireLease(preset, regOptions) {
		if (disposed) throw new Error(`预设注册器已卸载，无法派发预设 ${preset.id}`)
		const lease = selectOrCreateLease(preset, regOptions)
		try {
			await lease.pending
			return lease
		} catch (error) {
			await releaseLease(lease.definitionId, lease)
			throw error
		}
	}

	/** 内部：按完整 `definition.id` 释放一份租约，引用计数归零时注销宿主条目并释放 MCP 快照。 */
	async function releaseLease(definitionId, lease) {
		if (!lease) return
		const key = typeof definitionId === 'string' && definitionId !== '' ? definitionId : lease.definitionId
		if (lease.count > 0) lease.count -= 1
		if (lease.count > 0) return
		if (lease.done) {
			await lease.done
			return
		}
		lease.disposing = true
		const donePromise = (async () => {
			try {
				const dispose = await lease.pending.catch(() => undefined)
				await dispose?.()
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 临时预设 ${key} 注销失败：${String(error?.message ?? error)}`)
			} finally {
				if (!lease.releasedMcp) {
					lease.releasedMcp = true
					releaseMcpSpec(key)
				}
				if (leases.get(key) === lease) leases.delete(key)
			}
		})()
		lease.done = donePromise
		await donePromise
	}

	/**
	 * 软上限清理：当单个 owner 持有的变体/已被替代租约数量超过 `maxVariantsPerOwner` 时，
	 * 仅淘汰最久未使用且 `activeCalls === 0` 的非活跃条目，绝不提前注销活跃引用的租约。
	 */
	function evictOverflowVariants(holder, protectedDefinitionId) {
		const variants = []
		for (const [defId, entry] of holder.held.entries()) {
			if (entry.isVariant) variants.push([defId, entry])
		}
		if (variants.length <= maxVariantsPerOwner) return
		const idle = variants
			.filter(([defId, entry]) => defId !== protectedDefinitionId && entry.activeCalls === 0)
			.sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt)
		let excess = variants.length - maxVariantsPerOwner
		for (const [defId, entry] of idle) {
			if (excess <= 0) break
			holder.held.delete(defId)
			excess -= 1
			void releaseLease(entry.lease.definitionId, entry.lease)
		}
	}

	/**
	 * 从不可变快照（`.session-bindings.json` 冷恢复或启动常驻）直接注册租约并登记 MCP 锁。
	 *
	 * - 若该 `definition.id` 已有活跃未释放租约，直接复用并递增引用计数；
	 * - 若传入带 `ctx.effect` 的根 `owner`，将租约绑定至根会话生命周期随关闭释放；
	 * - 若未传入 `owner`（如 `keepPresetsRegisteredOnStartup`），挂入 `startupPinned` 常驻至插件卸载。
	 *
	 * @param definition - `{ id, name, description?, plugins }`
	 * @param mcpSpec - 冻结的 MCP 锁规格
	 * @param owner - 可选根 Agent
	 */
	async function acquireSnapshot(definition, mcpSpec, owner) {
		if (disposed || !definition || typeof definition.id !== 'string' || definition.id === '' || !Array.isArray(definition.plugins)) {
			return null
		}
		if (typeof ctx?.agentPresets?.register !== 'function') return definition.id
		const defId = definition.id
		const payload = {
			name: definition.name || defId,
			description: definition.description || '',
			plugins: definition.plugins,
		}
		const contentSignature = stableStringify(payload)
		const normalizedSpec = mcpSpec && typeof mcpSpec === 'object' ? mcpSpec : { unrestricted: true }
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
			if (holder && holder.held.has(defId)) {
				const existingHeld = holder.held.get(defId)
				if (existingHeld && !existingHeld.lease.disposing) {
					existingHeld.lastUsedAt = ++touchSeq
					return defId
				}
			}
		} else if (startupPinned.has(defId)) {
			return defId
		}

		let lease = leases.get(defId)
		if (lease && !lease.disposing) {
			lease.count += 1
		} else {
			if (lease && lease.disposing) {
				// 正在释放中的同键无法原地重注，等待其释放完成后再重建快照（冷恢复场景，非热编辑死锁）。
				await (lease.done || Promise.resolve()).catch(() => {})
			}
			if (disposed) return null
			lease = leases.get(defId)
			if (lease && !lease.disposing) {
				lease.count += 1
			} else {
				const defCopy = { id: defId, ...payload }
				acquireMcpSpec(defId, normalizedSpec)
				const pending = (async () => ctx.agentPresets.register(defCopy))()
				lease = {
					definitionId: defId,
					baseId: defId.includes('~') ? defId.slice(0, defId.indexOf('~')) : defId,
					signature: contentSignature,
					definition: defCopy,
					mcpSpec: normalizedSpec,
					count: 1,
					disposing: false,
					pending,
					done: null,
					releasedMcp: false,
				}
				leases.set(defId, lease)
			}
		}

		try {
			await lease.pending
		} catch (error) {
			await releaseLease(defId, lease)
			throw error
		}

		if (canBindOwner) {
			const holder = ownerHolders.get(ownerId)
			if (!holder) {
				await releaseLease(defId, lease)
				return null
			}
			if (holder.held.has(defId)) {
				await releaseLease(defId, lease)
				return defId
			}
			holder.held.set(defId, {
				lease,
				baseId: lease.baseId,
				isVariant: defId.includes('~'),
				activeCalls: 0,
				lastUsedAt: ++touchSeq,
			})
			return defId
		}
		if (startupPinned.has(defId)) {
			await releaseLease(defId, lease)
			return defId
		}
		startupPinned.set(defId, lease)
		return defId
	}

	/** 释放某个主会话持有的全部按需保活租约（主会话关闭或插件卸载时调用）。 */
	async function releaseOwner(ownerId) {
		const holder = ownerHolders.get(ownerId)
		if (!holder) return
		ownerHolders.delete(ownerId)
		const items = [...holder.held.values()]
		holder.held.clear()
		await Promise.all(items.map((entry) => releaseLease(entry.lease.definitionId, entry.lease)))
	}

	/**
	 * 按需临时注册单个预设并在回调期间保持可用，回调接收最终注册的完整 `definition.id`。
	 *
	 * - 平时不往宿主 `agentPresets` 常驻任何条目；
	 * - 传入带 `ctx.effect` 的主会话 `owner`（即 `exec.agent`）时，租约随主会话保活以支持
	 *   `send_message` 续聊，主会话关闭时自动按 `definitionId` 注销；
	 * - 未传入有效 `owner` 时退化为单次调用级租约（`fn()` 返回后立刻注销）；
	 * - 宿主未提供 `agentPresets.register` 时直接透传 `fn(presetKey(preset.id))`。
	 *
	 * @param preset - 要派发的预设对象（已渲染 `systemPrompt`）。
	 * @param fn - 注册生效期间执行的异步回调 `(definitionId) => Promise<T>`。
	 * @param owner - 可选父级主会话 Agent。
	 * @param regOptions - 可选 `{ forceVariant?: boolean }`。
	 */
	async function withRegistered(preset, fn, owner, regOptions = {}) {
		if (!preset || typeof ctx?.agentPresets?.register !== 'function') {
			return fn(preset ? presetKey(preset.id) : undefined, null)
		}
		const baseId = presetKey(preset.id)
		const forceVariant = regOptions?.forceVariant === true
		const isTeamMember = regOptions?.isTeamMember === true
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
				const { contentSignature } = buildContentPayload(preset, resolveSkills, runtimeOpts(isTeamMember))
				// 先检查当前主会话是否已持有完全同签名且未释放的租约（优先匹配稳态键或变体键）
				let reusable = null
				if (!forceVariant) {
					const steadyEntry = holder.held.get(baseId)
					if (steadyEntry && !steadyEntry.lease.disposing && steadyEntry.lease.signature === contentSignature) {
						reusable = steadyEntry
					}
				}
				if (!reusable) {
					const preferredVariantPrefix = `${baseId}~${hash12(contentSignature, 0)}`
					const exactVariant = holder.held.get(preferredVariantPrefix)
					if (exactVariant && !exactVariant.lease.disposing && exactVariant.lease.signature === contentSignature) {
						reusable = exactVariant
					}
				}
				if (reusable) {
					reusable.activeCalls += 1
					reusable.lastUsedAt = ++touchSeq
					try {
						return await fn(reusable.lease.definitionId, {
							definition: reusable.lease.definition,
							mcpSpec: reusable.lease.mcpSpec,
						})
					} finally {
						reusable.activeCalls -= 1
						evictOverflowVariants(holder, null)
					}
				}

				const lease = await acquireLease(preset, { forceVariant, isTeamMember })
				const defId = lease.definitionId
				// 若在等待注册期间主会话已关闭，立刻释放避免泄漏
				if (!ownerHolders.has(ownerId)) {
					await releaseLease(defId, lease)
					throw new Error(`主会话 ${ownerId} 已关闭，取消派发预设 ${preset.id}`)
				}

				let entry = holder.held.get(defId)
				if (entry && entry.lease === lease) {
					// 同一主会话并发多次派发同预设：归还多余引用计数，由 holder 统一持有一份
					await releaseLease(defId, lease)
				} else {
					if (entry) {
						holder.held.delete(defId)
						await releaseLease(entry.lease.definitionId, entry.lease)
					}
					entry = {
						lease,
						baseId,
						isVariant: defId !== baseId,
						activeCalls: 0,
						lastUsedAt: ++touchSeq,
					}
					holder.held.set(defId, entry)
				}

				// 若同 baseId 下此前存在旧的非变体/旧签名租约，将其标记为可参与变体软上限淘汰，
				// 但不立即注销——确保旧子会话在未被淘汰前仍可继续 send_message 且跨会话 B 不受影响。
				for (const [heldDefId, heldEntry] of holder.held.entries()) {
					if (heldDefId !== defId && heldEntry.baseId === baseId && heldEntry.lease.signature !== contentSignature) {
						heldEntry.isVariant = true
					}
				}

				entry.activeCalls += 1
				entry.lastUsedAt = ++touchSeq
				evictOverflowVariants(holder, defId)
				try {
					return await fn(defId, {
						definition: lease.definition,
						mcpSpec: lease.mcpSpec,
					})
				} finally {
					entry.activeCalls -= 1
					evictOverflowVariants(holder, null)
				}
			}
		}

		// 无主会话生命周期可绑定：走单次调用级租约，fn 返回后立刻按完整 definition.id 注销
		const lease = await acquireLease(preset, { forceVariant, isTeamMember })
		try {
			return await fn(lease.definitionId, {
				definition: lease.definition,
				mcpSpec: lease.mcpSpec,
			})
		} finally {
			await releaseLease(lease.definitionId, lease)
		}
	}

	/** 注销全部已注册预设，供插件卸载清理使用。 */
	async function disposeAll() {
		disposed = true
		const entries = [...active.entries()]
		active.clear()
		await Promise.all(entries.map(([id, entry]) => disposeEntry(id, entry)))

		const owners = [...ownerHolders.entries()]
		ownerHolders.clear()
		for (const [, holder] of owners) {
			try { holder.disposeOwner?.() } catch { /* ignore */ }
			holder.held.clear()
		}
		startupPinned.clear()

		const activeLeases = [...leases.entries()]
		leases.clear()
		await Promise.all(activeLeases.map(async ([defId, lease]) => {
			if (lease.done) {
				await lease.done.catch(() => {})
				return
			}
			lease.disposing = true
			try {
				const dispose = await lease.pending.catch(() => undefined)
				await dispose?.()
			} catch (error) {
				ctx.logger?.warn?.(`agent-presets: 临时预设 ${defId} 卸载注销失败：${String(error?.message ?? error)}`)
			} finally {
				if (!lease.releasedMcp) {
					lease.releasedMcp = true
					releaseMcpSpec(defId)
				}
			}
		}))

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
		acquireSnapshot,
		disposeAll,
		activeIds: () => [...active.keys()],
		leaseIds: () => [...leases.keys()],
		ownerLeaseIds: (ownerId) => {
			const holder = ownerHolders.get(ownerId)
			return holder ? [...holder.held.keys()] : []
		},
		buildSnapshotPayload: (preset, isTeamMember = false) => ({
			...buildDefinition(preset, resolveSkills, undefined, runtimeOpts(isTeamMember)),
			mcpSpec: buildPresetMcpSpec(preset),
		}),
	}
}
