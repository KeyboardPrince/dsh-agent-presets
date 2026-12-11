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

/** 键序无关稳定序列化，用于精准比对预设注册定义是否发生变化。 */
function stableStringify(value) {
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
	if (value !== null && typeof value === 'object') {
		return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
	}
	return JSON.stringify(value)
}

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
	/** @type {Map<string, { signature: string, pending: Promise<(() => unknown) | undefined> }>} */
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
	 * 把宿主注册表同步到最新预设清单（按 ID 增量 Diff）。
	 *
	 * @param presets - 最新完整预设数组（含停用项，内部自动过滤 enabled !== false）。
	 */
	function sync(presets) {
		const enabled = (Array.isArray(presets) ? presets : []).filter((p) => p && p.enabled !== false)
		const desired = new Map()
		for (const preset of enabled) {
			desired.set(preset.id, buildDefinition(preset, resolveSkills))
		}

		// 仅在「首次引导」且没有任何进行中的增量步骤时，才直接同步发起首次注册，
		// 保持与旧版 apply() 首次注册完全一致的同步占坑行为。
		// 一旦出现过排队步骤（哪怕它正在异步注销旧实例、此时 active 恰好为空），
		// 后续一律走串行队列，避免新版本注册与旧实例注销重叠。
		if (!disposed && !bootstrapped && pendingSteps === 0 && active.size === 0 && desired.size > 0) {
			bootstrapped = true
			const initialEntries = []
			for (const [id, { definition, signature }] of desired.entries()) {
				const pending = startRegister(id, definition)
				active.set(id, { signature, pending })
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
			for (const [id, { definition, signature }] of desired.entries()) {
				const existing = active.get(id)
				if (existing && existing.signature === signature) continue
				tasks.push((async () => {
					if (existing) {
						active.delete(id)
						await disposeEntry(id, existing)
					}
					if (disposed) return
					const pending = startRegister(id, definition)
					active.set(id, { signature, pending })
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

	/** 注销全部已注册预设，供插件卸载清理使用。 */
	async function disposeAll() {
		disposed = true
		const entries = [...active.entries()]
		active.clear()
		await Promise.all(entries.map(([id, entry]) => disposeEntry(id, entry)))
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
		disposeAll,
		activeIds: () => [...active.keys()],
	}
}
