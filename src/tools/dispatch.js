/**
 * 单个预设派发工具定义与统一的派发任务编译逻辑。
 *
 * @module
 */

import { renderTemplate } from '../template.js'
import { isStaticOutputContract } from '../tools-map.js'
import { dispatchSingleActivation } from '../utils.js'
import { agentOptionsOf } from '../models.js'
import { asPresetReader } from './presets.js'

/**
 * 构造 dispatch_preset_agent 工具定义。
 *
 * @param ctx - 插件上下文（借它拿 subagents 服务）。
 * @param presetsOrGetter - 全部预设或动态读取函数（含停用，报错时可提示"已停用"）。
 * @param telemetry - 可选本地遥测记录器。
 */
export function buildDispatchTool(ctx, presetsOrGetter, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'dispatch_preset_agent',
		description:
			'按预定义模板派发子智能体。只需指定预设 ID 和本次任务范围，子智能体的系统提示词、模型、工具权限由预设决定。' +
			'支持传 task_label 区分并行任务、按次覆盖 model_override / reasoning_effort_override，以及附带重点文件与验收标准。' +
			'调用立即返回子智能体名称与 Session ID，不等待执行结果；完成后会自动收到完成通知，' +
			'之后可用 send_message 继续沟通，或接入 Agent Teams 协作。子智能体是空白上下文，任务必须自包含。',
		parameters: {
			preset_id: {
				type: 'string',
				required: true,
				description: '预设 ID，见系统提示词「预定义子智能体」清单。',
			},
			task_scope: {
				type: 'string',
				required: true,
				description: '本次任务的具体范围或目标（例如要搜集的主题与边界）。子智能体看不到主会话历史，这里必须写完整。',
			},
			context: {
				type: 'string',
				description: '可选补充背景：主会话中子智能体需要知道的关键前提。省略则不传。',
			},
			task_label: {
				type: 'string',
				description: '可选自定义任务标签（如「资料搜集员 · 竞品A」），并行派发多个同预设时强烈建议传入以区分显示名。',
			},
			model_override: {
				type: 'string',
				description: '可选本次临时覆盖模型（格式 provider/model），不影响预设本身。',
			},
			reasoning_effort_override: {
				type: 'string',
				description: '可选本次临时覆盖思考强度（如 low / medium / high / max），不影响预设本身；传空字符串 "" 表示本次清除预设的思考强度。',
			},
			files: {
				type: 'array',
				items: { type: 'string' },
				description: '可选重点关注的文件或目录路径清单，帮助子智能体直达关键位置。',
			},
			acceptance_criteria: {
				type: 'array',
				items: { type: 'string' },
				description: '可选验收标准清单，子智能体交付前需逐条自检。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: '可选模板变量表（如 { "language": "TypeScript", "target_dir": "src/api" }），只用于替换预设自身的系统提示词与交付契约里的 {{var}} 占位符；本次传入的 task_scope / context 原样透传，不做替换。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		// 每次调用只启动一个独立子智能体，无共享内存状态；和官方 subagent 一样，
		// 必须声明并发安全，Host 才会让同批次多个派发真正并行，否则会被串成 barrier。
		isConcurrencySafe: () => true,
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
			const compiled = compileDispatchTask(preset, args)
			if (!compiled.ok) return compiled
			const result = await dispatchSingleActivation(ctx, telemetry, preset, compiled, {
				exec,
				taskPreview: args.task_scope,
				model: args.model_override || preset.model,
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
/**
 * 统一编译派发任务（预设自身模板变量替换、按次模型/思考强度覆盖、文件与验收标准拼接），
 * 供 dispatch_preset_agent 与编辑器 Playground 试跑复用同一套逻辑。
 *
 * 变量渲染只作用于 `preset.systemPrompt` 与 `preset.outputContract`；
 * 调用方本次传入的 `task_scope` / `context` 原样透传，不做替换。
 */
export function compileDispatchTask(preset, args) {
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

	const varsInput = args.vars && typeof args.vars === 'object' ? args.vars : {}
	// 只对预设自身模板（systemPrompt / outputContract）做变量渲染与必填校验；
	// 调用方本次传入的 task_scope / context 原样透传，避免误伤 Mustache / Vue / GitHub Actions
	// 等同名占位符，或静默改写用户贴进来的代码片段。
	const sysRender = renderTemplate(preset.systemPrompt || '', varsInput)
	const contractRender = renderTemplate(preset.outputContract || '', varsInput)
	const scopeText = typeof args.task_scope === 'string' ? args.task_scope : ''
	const ctxText = typeof args.context === 'string' ? args.context : ''
	const missing = [...new Set([...sysRender.missing, ...contractRender.missing])]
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
	const resolvedSystemVars = Object.entries(sysRender.resolved)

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
	// 静态契约已由 persona 注入，任务侧不再重复拼接；模板契约只在这里渲染后出现一次。
	if (contractRender.text.trim() !== '' && !isStaticOutputContract(preset.outputContract)) {
		promptParts.push('', '# 交付契约', contractRender.text.trim())
	}

	return {
		ok: true,
		label,
		promptText: promptParts.join('\n'),
		agentOptions: agentOptionsOf(effectiveModel, effectiveEffort),
		resolvedVars: { ...sysRender.resolved, ...contractRender.resolved },
	}
}
