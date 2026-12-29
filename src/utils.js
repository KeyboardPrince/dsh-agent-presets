/**
 * 跨模块公共小工具：稳定序列化与统一派发辅助。
 *
 * @module dsh-agent-presets/utils
 */

import { MAX_TIMEOUT_MS } from './config.js'
import { presetKey } from './tools-map.js'
import { resolveCompatibleAgentOptions } from './models.js'

const EFFORT_ERROR_RE = /reasoning[\s_-]*effort|unsupported[\s\w]*effort|invalid[\s\w]*effort/i

/** 键序无关的稳定序列化，用于精准比对对象内容是否发生变化（避免键顺序差异造成误报）。 */
export function stableStringify(value) {
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
	if (value !== null && typeof value === 'object') {
		return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
	}
	return JSON.stringify(value)
}

function resolveEffectiveTimeoutMs(argTimeoutMs, presetTimeoutMs) {
	const raw = argTimeoutMs !== undefined && argTimeoutMs !== null ? argTimeoutMs : presetTimeoutMs
	if (!Number.isInteger(raw) || raw <= 0) return 0
	return Math.min(raw, MAX_TIMEOUT_MS)
}

/**
 * 统一的一次性子智能体派发 + 会话绑定持久化 + 真实终态遥测与运行中超时护栏。
 *
 * `dispatch_preset_agent` / `dispatch_preset_team` / `preset_workflow` 三处共用同一份样板；
 * 失败不抛错，统一返回 `{ ok: false, code: 'dispatch_failed', message }`。
 *
 * @param ctx - 插件上下文（需含 `subagents.startActivation` 与 `subagents.resolveMaxDepth`）。
 * @param telemetry - 可选遥测记录器。
 * @param preset - 被派发的预设（用于 agentPreset key、MCP 锁快照与遥测 presetId）。
 * @param compiled - `compileDispatchTask` 的成功结果（含 renderedSystemPrompt / hasVarsDiff）。
 * @param options - `{ exec?, taskPreview?, model?, registrar?, sessionBindings?, onChildLaunched?, timeoutMs?, isTeamMember? }`。
 * @returns `{ ok: true, name, sessionId }` 或 `{ ok: false, code, message }`。
 */
export async function dispatchSingleActivation(ctx, telemetry, preset, compiled, options = {}) {
	const startedAt = Date.now()
	const exec = options.exec
	const model = options.model !== undefined ? options.model : preset.model
	const registrar = options.registrar
	const sessionBindings = options.sessionBindings ?? null
	const onChildLaunched = typeof options.onChildLaunched === 'function' ? options.onChildLaunched : null
	const isTeamMember = options.isTeamMember === true
	const effectiveTimeoutMs = resolveEffectiveTimeoutMs(options.timeoutMs, preset.timeoutMs)
	const requestedEffort = compiled.agentOptions?.reasoningEffort
	const effectiveAgentOptions = await resolveCompatibleAgentOptions(ctx, compiled.agentOptions, exec?.agent)
	let effortDowngraded = Boolean(
		requestedEffort && effectiveAgentOptions?.reasoningEffort !== requestedEffort,
	)

	// 若 compileDispatchTask 对 systemPrompt 执行了真实的模板变量/模型名替换，
	// 传给 persona-literal 的必须是替换后的纯字面文本，并通知 hot-registrar 派生 ~<hash12> 变体键。
	const rawPrompt = typeof preset.systemPrompt === 'string' ? preset.systemPrompt : ''
	const hasRenderedOverride = typeof compiled?.renderedSystemPrompt === 'string' && compiled.renderedSystemPrompt !== rawPrompt
	const effectivePreset = hasRenderedOverride
		? { ...preset, systemPrompt: compiled.renderedSystemPrompt }
		: preset
	const forceVariant = compiled?.hasVarsDiff === true

	let usedKey = presetKey(preset.id)
	let usedSnapshot = null

	const startWith = (registeredKey, agentOptions) => ctx.subagents.startActivation({
		provider: 'spawn',
		label: compiled.label,
		prompt: [{ type: 'text', text: compiled.promptText }],
		parent: exec?.agent,
		signal: exec?.signal,
		delivery: 'parent',
		maxDepth: ctx.subagents.resolveMaxDepth(),
		agentPreset: registeredKey,
		agentOptions,
	})
	const runActivation = async (registeredKey, snapshot) => {
		const targetKey = typeof registeredKey === 'string' && registeredKey !== ''
			? registeredKey
			: presetKey(preset.id)
		usedKey = targetKey
		usedSnapshot = snapshot || null
		try {
			return await startWith(targetKey, effectiveAgentOptions)
		} catch (error) {
			// 二次兜底：若目标模型未暴露 resolveModelInfo 但宿主仍因 reasoningEffort 不兼容拒绝，
			// 自动剥离 reasoningEffort 重试一次，绝不让档位差异把正常派发直接打挂。
			const msg = String(error?.message ?? error)
			if (effectiveAgentOptions?.reasoningEffort && EFFORT_ERROR_RE.test(msg)) {
				effortDowngraded = true
				const fallbackOpts = { ...effectiveAgentOptions }
				delete fallbackOpts.reasoningEffort
				return await startWith(targetKey, Object.keys(fallbackOpts).length > 0 ? fallbackOpts : undefined)
			}
			throw error
		}
	}
	try {
		const activation = typeof registrar?.withRegistered === 'function'
			? await registrar.withRegistered(effectivePreset, runActivation, exec?.agent, { forceVariant, isTeamMember })
			: await runActivation(presetKey(preset.id), null)

		// B4 / M5：startActivation 返回 childId 后、工具返回成功前原子写入不可变绑定快照。
		const rootSessionId = typeof exec?.agent?.id === 'string' ? exec.agent.id : ''
		if (sessionBindings && typeof sessionBindings.record === 'function' && rootSessionId && activation?.childId && usedSnapshot?.definition?.plugins) {
			try {
				await sessionBindings.record({
					rootSessionId,
					childSessionId: activation.childId,
					definitionId: usedKey,
					presetId: preset.id,
					label: compiled.label,
					description: effectivePreset.description || '',
					plugins: usedSnapshot.definition.plugins,
					mcpSpec: usedSnapshot.mcpSpec,
				})
			} catch (err) {
				ctx?.logger?.warn?.(`agent-presets: 持久化子会话绑定快照失败（${activation.childId}）：${String(err?.message ?? err)}`)
			}
		}

		if (onChildLaunched && activation?.childId) {
			try { onChildLaunched(activation.childId, preset.id, rootSessionId) } catch { /* ignore */ }
		}

		telemetry?.record({
			presetId: preset.id,
			status: 'ok',
			durationMs: Date.now() - startedAt,
			label: compiled.label,
			model,
			taskPreview: options.taskPreview,
			...(effortDowngraded ? { effortDowngraded: true } : {}),
		})

		// B5 / M6：运行中超时护栏（同步 try/catch 调 interrupt，失效 ancestor 回退 user）与真实终态监听。
		let timedOut = false
		let timeoutTimer = null
		const clearTimer = () => {
			if (timeoutTimer !== null) {
				clearTimeout(timeoutTimer)
				timeoutTimer = null
			}
		}
		if (effectiveTimeoutMs > 0 && activation?.childId && typeof ctx?.subagents?.interrupt === 'function') {
			timeoutTimer = setTimeout(() => {
				timeoutTimer = null
				timedOut = true
				try {
					if (exec?.agent) {
						ctx.subagents.interrupt(activation.childId, { kind: 'ancestor', agent: exec.agent })
					} else {
						ctx.subagents.interrupt(activation.childId, { kind: 'user' })
					}
				} catch {
					try {
						ctx.subagents.interrupt(activation.childId, { kind: 'user' })
					} catch { /* ignore */ }
				}
			}, effectiveTimeoutMs)
			timeoutTimer.unref?.()
		}

		if (activation?.result && typeof activation.result.then === 'function') {
			const onOk = (res) => {
				clearTimer()
				const stopReason = timedOut
					? 'timeout'
					: (typeof res?.stopReason === 'string' && res.stopReason ? res.stopReason : 'completed')
				telemetry?.recordSettlement?.({
					presetId: preset.id,
					childSessionId: activation.childId,
					stopReason,
					runDurationMs: Date.now() - startedAt,
					timedOut,
				})
			}
			const onErr = () => {
				clearTimer()
				telemetry?.recordSettlement?.({
					presetId: preset.id,
					childSessionId: activation.childId,
					stopReason: timedOut ? 'timeout' : 'error',
					runDurationMs: Date.now() - startedAt,
					timedOut,
				})
			}
			// 必须显式挂 onErr 防 unhandled rejection（M6）
			void activation.result.then(onOk, onErr)
		}

		return { ok: true, name: activation.name, sessionId: activation.childId }
	} catch (error) {
		telemetry?.record({
			presetId: preset.id,
			status: 'failed',
			durationMs: Date.now() - startedAt,
			label: compiled.label,
			model,
			errorCode: 'dispatch_failed',
			taskPreview: options.taskPreview,
			...(effortDowngraded ? { effortDowngraded: true } : {}),
		})
		return { ok: false, code: 'dispatch_failed', message: String(error?.message ?? error) }
	}
}
