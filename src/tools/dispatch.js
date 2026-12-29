/**
 * 单个预设派发工具定义与统一的派发任务编译逻辑。
 *
 * @module
 */

import { MAX_TIMEOUT_MS } from '../config.js'
import { renderTemplate } from '../template.js'
import { dispatchSingleActivation } from '../utils.js'
import { agentOptionsOf } from '../models.js'
import { asPresetReader } from './presets.js'

/**
 * 构造 dispatch_preset_agent 工具定义。
 *
 * @param ctx - 插件上下文（借它拿 subagents 服务）。
 * @param presetsOrGetter - 全部预设或动态读取函数（含停用，报错时可提示"已停用"）。
 * @param telemetry - 可选本地遥测记录器。
 * @param registrar - 可选热注册器。
 * @param extraOptions - 可选 `{ sessionBindings?, onChildLaunched? }`。
 */
export function buildDispatchTool(ctx, presetsOrGetter, telemetry, registrar, extraOptions = {}) {
	const readPresets = asPresetReader(presetsOrGetter)
	const sessionBindings = extraOptions?.sessionBindings ?? null
	const onChildLaunched = typeof extraOptions?.onChildLaunched === 'function' ? extraOptions.onChildLaunched : null
	return {
		name: 'dispatch_preset_agent',
		description:
			'按预设派发子智能体（空白上下文，任务须自包含）。立即返回名称与 Session ID，完成后自动通知，可用 send_message 续聊。支持 task_label 区分并行任务与按次模型/思考强度覆盖。',
		parameters: {
			preset_id: {
				type: 'string',
				required: true,
				description: '预设 ID（见清单）。',
			},
			task_scope: {
				type: 'string',
				required: true,
				description: '具体任务目标、边界与验收标准（须自包含）。',
			},
			context: {
				type: 'string',
				description: '可选补充背景。',
			},
			task_label: {
				type: 'string',
				description: '可选任务显示标签（并行同预设建议传）。',
			},
			model_override: {
				type: 'string',
				description: '按次覆盖模型（provider/model）。',
			},
			reasoning_effort_override: {
				type: 'string',
				description: '按次覆盖思考强度（"" 清除预设强度）。',
			},
			files: {
				type: 'array',
				items: { type: 'string' },
				description: '重点关注的文件/目录清单。',
			},
			acceptance_criteria: {
				type: 'array',
				items: { type: 'string' },
				description: '交付前自检验收标准。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '模板变量表（仅替换预设 system_prompt 中的 {{var}}，不改 task_scope/context）。',
			},
			timeout_ms: {
				type: 'number',
				description: `可选运行超时（毫秒，1～${MAX_TIMEOUT_MS} 的正整数）。到期自动中断子智能体。`,
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		// 每次调用只启动一个独立子智能体，无共享内存状态；和官方 subagent 一样，
		// 必须声明并发安全，Host 才会让同批次多个派发真正并行，否则会被串成 barrier。
		isConcurrencySafe: () => true,
		presentCall(args) {
			if (!args || typeof args !== 'object') return undefined
			const target = (typeof args.task_label === 'string' && args.task_label.trim())
				|| (typeof args.preset_id === 'string' && args.preset_id.trim())
				|| ''
			const firstLine = typeof args.task_scope === 'string'
				? args.task_scope.replace(/\r/g, '').split('\n').map((s) => s.trim()).find(Boolean) || ''
				: ''
			const snippet = firstLine.length > 60 ? `${firstLine.slice(0, 57)}...` : firstLine
			const title = target
				? `派发子智能体 ${target}${snippet ? '：' + snippet : ''}`
				: (snippet ? `派发子智能体：${snippet}` : '派发子智能体')
			const rawInput = {}
			if (typeof args.preset_id === 'string' && args.preset_id.trim()) rawInput.preset_id = args.preset_id.trim()
			if (typeof args.task_label === 'string' && args.task_label.trim()) rawInput.task_label = args.task_label.trim()
			if (typeof args.model_override === 'string' && args.model_override.trim()) rawInput.model_override = args.model_override.trim()
			return {
				card: 'generic',
				kind: 'execute',
				title,
				...(Object.keys(rawInput).length > 0 ? { rawInput } : {}),
			}
		},
		async execute(args, exec) {
			if (args.task_scope.trim() === '') {
				return { ok: false, code: 'invalid_task', message: 'task_scope 不能只包含空白，请写清本次任务范围。' }
			}
			const preset = readPresets().find((item) => item.id === args.preset_id)
			if (!preset) {
				return { ok: false, code: 'preset_not_found', message: `没有找到预设 ${JSON.stringify(args.preset_id)}，先看清单再派发。` }
			}
			if (preset.enabled === false) {
				return { ok: false, code: 'preset_disabled', message: `预设 ${preset.id} 已停用，请在面板启用后再派发。` }
			}
			let timeoutMs
			if (args.timeout_ms !== undefined && args.timeout_ms !== null) {
				if (!Number.isInteger(args.timeout_ms) || args.timeout_ms <= 0 || args.timeout_ms > MAX_TIMEOUT_MS) {
					return { ok: false, code: 'invalid_timeout', message: `timeout_ms 必须是 1～${MAX_TIMEOUT_MS} 之间的正整数毫秒。` }
				}
				timeoutMs = args.timeout_ms
			}
			const compiled = compileDispatchTask(preset, args, { parentAgent: exec?.agent })
			if (!compiled.ok) return compiled
			const result = await dispatchSingleActivation(ctx, telemetry, preset, compiled, {
				exec,
				taskPreview: args.task_scope,
				model: args.model_override || preset.model,
				registrar,
				sessionBindings,
				onChildLaunched,
				timeoutMs,
			})
			if (!result.ok) return result
			return {
				ok: true,
				name: result.name,
				label: compiled.label,
				sessionId: result.sessionId,
				message: '子智能体已开始工作。完成后会自动收到通知；可用 send_message 按名称或 Session ID 沟通。',
			}
		},
	}
}
/** 从有效模型配置或父会话尽力解析实际模型名，供 `{{model}}` 字面替换使用。 */
function resolveTargetModelName(agentOptions, parentAgent, options) {
	if (typeof options?.modelName === 'string' && options.modelName.trim() !== '') {
		return options.modelName.trim()
	}
	if (typeof agentOptions?.model === 'string' && agentOptions.model.trim() !== '') {
		return agentOptions.model.trim()
	}
	const candidates = [
		parentAgent?.model,
		parentAgent?.options,
		parentAgent?.session?.header?.model,
		parentAgent?.session?.header,
	]
	for (const c of candidates) {
		if (c && typeof c.model === 'string' && c.model.trim() !== '') {
			return c.model.trim()
		}
		if (typeof c === 'string' && c.trim() !== '') {
			return c.trim()
		}
	}
	return '当前模型'
}

/**
 * 统一编译派发任务（预设自身模板变量替换、显式 `{{model}}` 替换、按次模型/思考强度覆盖、文件与验收标准拼接），
 * 供 dispatch_preset_agent、dispatch_preset_team、preset_workflow 与编辑器 Playground 试跑复用。
 *
 * 变量渲染只作用于 `preset.systemPrompt`；
 * 调用方本次传入的 `task_scope` / `context` 原样透传，不做替换。
 *
 * @param preset - 预设对象。
 * @param args - 派发参数。
 * @param options - 可选 `{ parentAgent?, modelName? }`。
 */
export function compileDispatchTask(preset, args, options = {}) {
	let effectiveModel = preset.model
	if (args.model_override !== undefined) {
		const trimmed = args.model_override.trim()
		if (trimmed === '') {
			effectiveModel = undefined
		} else {
			const slash = trimmed.indexOf('/')
			const provider = slash < 0 ? '' : trimmed.slice(0, slash).trim()
			const modelName = slash < 0 ? '' : trimmed.slice(slash + 1).trim()
			if (provider === '' || modelName === '') {
				return { ok: false, code: 'invalid_model', message: `model_override ${JSON.stringify(args.model_override)} 必须是 "provider/model" 格式。` }
			}
			effectiveModel = `${provider}/${modelName}`
		}
	}
	let effectiveEffort = preset.reasoningEffort
	if (args.reasoning_effort_override !== undefined) {
		const trimmed = args.reasoning_effort_override.trim()
		effectiveEffort = trimmed === '' ? undefined : trimmed
	}

	const agentOptions = agentOptionsOf(effectiveModel, effectiveEffort)
	const varsInput = args.vars && typeof args.vars === 'object' ? args.vars : {}
	const userProvidedModelVar = Object.hasOwn(varsInput, 'model')
		&& varsInput.model !== undefined
		&& varsInput.model !== null
		&& String(varsInput.model) !== ''
	const rawSystemPrompt = typeof preset.systemPrompt === 'string' ? preset.systemPrompt : ''
	// persona-literal 设置了 interpolate: false，宿主的 {{model}} 不再运行时插值；
	// 这里在 renderTemplate 阶段显式替换为目标模型名（未知时回退「当前模型」，不报 missing_vars）。
	const varsForRender = userProvidedModelVar
		? varsInput
		: { ...varsInput, model: resolveTargetModelName(agentOptions, options?.parentAgent, options) }

	// 只对预设自身的 systemPrompt 做变量渲染与必填校验；
	// 调用方本次传入的 task_scope / context 原样透传，避免误伤 Mustache / Vue / GitHub Actions
	// 等同名占位符，或静默改写用户贴进来的代码片段。
	const sysRender = renderTemplate(rawSystemPrompt, varsForRender)
	const scopeText = typeof args.task_scope === 'string' ? args.task_scope : ''
	const ctxText = typeof args.context === 'string' ? args.context : ''
	const missing = [...new Set(sysRender.missing)]
	if (missing.length > 0) {
		return {
			ok: false,
			code: 'missing_vars',
			missing,
			message: `预设 ${preset.id} 缺少必填模板变量：${missing.join(', ')}，请在 vars 中提供。`,
		}
	}

	const label = typeof args.task_label === 'string' && args.task_label.trim() !== ''
		? args.task_label.trim()
		: preset.name
	const files = Array.isArray(args.files)
		? args.files.map((f) => f.trim()).filter(Boolean)
		: []
	const criteria = Array.isArray(args.acceptance_criteria)
		? args.acceptance_criteria.map((c) => c.trim()).filter(Boolean)
		: []
	// 用户未显式传 vars.model 时，自动注入的 model 不刷进任务消息的「模板参数」清单。
	const resolvedSystemVars = Object.entries(sysRender.resolved).filter(([k]) => (k !== 'model' || userProvidedModelVar))
	const hasVarsDiff = sysRender.text !== rawSystemPrompt

	const promptParts = []
	if (resolvedSystemVars.length > 0) {
		promptParts.push(
			'# 模板参数（替换系统提示词中的 {{变量}}）',
			...resolvedSystemVars.map(([k, v]) => `- ${k} = ${v}`),
			'',
		)
	}
	promptParts.push('# 本次任务', scopeText)
	if (ctxText.trim() !== '') {
		promptParts.push('', '# 背景信息', ctxText)
	}
	if (files.length > 0) {
		promptParts.push('', '# 重点关注文件', ...files.map((f) => `- ${f}`))
	}
	if (criteria.length > 0) {
		promptParts.push('', '# 验收标准', ...criteria.map((c, idx) => `${idx + 1}. ${c}`))
	}

	return {
		ok: true,
		label,
		promptText: promptParts.join('\n'),
		agentOptions,
		resolvedVars: { ...sysRender.resolved },
		renderedSystemPrompt: sysRender.text,
		hasVarsDiff,
	}
}
