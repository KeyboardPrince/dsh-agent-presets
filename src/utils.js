/**
 * 跨模块公共小工具：稳定序列化与统一派发辅助。
 *
 * @module dsh-agent-presets/utils
 */

import { presetKey } from './tools-map.js'

/** 键序无关的稳定序列化，用于精准比对对象内容是否发生变化（避免键顺序差异造成误报）。 */
export function stableStringify(value) {
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
	if (value !== null && typeof value === 'object') {
		return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
	}
	return JSON.stringify(value)
}

/**
 * 统一的一次性子智能体派发 + 遥测记录。
 *
 * `dispatch_preset_agent` / `dispatch_preset_team` / `preset_workflow` 三处共用同一份样板，
 * 避免三处各自漂移；失败不抛错，统一返回 `{ ok: false, code: 'dispatch_failed', message }`。
 *
 * @param ctx - 插件上下文（需含 `subagents.startActivation` 与 `subagents.resolveMaxDepth`）。
 * @param telemetry - 可选遥测记录器。
 * @param preset - 被派发的预设（用于 agentPreset key 与遥测 presetId）。
 * @param compiled - `compileDispatchTask` 的成功结果。
 * @param options - `{ exec?, taskPreview?, model? }`（exec 可缺省，parent / signal 走可选链）。
 * @returns `{ ok: true, name, sessionId }` 或 `{ ok: false, code, message }`。
 */
export async function dispatchSingleActivation(ctx, telemetry, preset, compiled, options = {}) {
	const startedAt = Date.now()
	const exec = options.exec
	const model = options.model !== undefined ? options.model : preset.model
	const registrar = options.registrar
	const runActivation = () => ctx.subagents.startActivation({
		provider: 'spawn',
		label: compiled.label,
		prompt: [{ type: 'text', text: compiled.promptText }],
		parent: exec?.agent,
		signal: exec?.signal,
		delivery: 'parent',
		maxDepth: ctx.subagents.resolveMaxDepth(),
		agentPreset: presetKey(preset.id),
		agentOptions: compiled.agentOptions,
	})
	try {
		const activation = typeof registrar?.withRegistered === 'function'
			? await registrar.withRegistered(preset, runActivation, exec?.agent)
			: await runActivation()
		telemetry?.record({
			presetId: preset.id,
			status: 'ok',
			durationMs: Date.now() - startedAt,
			label: compiled.label,
			model,
			taskPreview: options.taskPreview,
		})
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
		})
		return { ok: false, code: 'dispatch_failed', message: String(error?.message ?? error) }
	}
}
