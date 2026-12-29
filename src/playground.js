/**
 * 编辑器内置 Playground 试跑（编译预览 + 可选实跑）。
 *
 * @module
 */

import { validatePreset } from './config.js'
import { lintPreset } from './linter.js'
import { buildPresetPlugins } from './tools-map.js'
import { compileDispatchTask } from './tools/dispatch.js'
import { registerTempMcpSpec } from './mcp-guard.js'

/**
 * 编辑器内置 Playground 试跑：
 * - 默认 `live: false`：零 Token 消耗输出编译后的精确执行计划（plugins / agentOptions / 渲染后 prompt / 体检结果）；
 * - 可选 `live: true`：注册一次性临时预设并调用原生 subagents 试跑（默认 readOnly 自动剥离写文件与终端工具保障安全）。
 *
 * @param options - `{ resolveSkills?: (ids: string[]) => { resolved: Array<object> } }`，技能正文解析器；缺省则不注入技能正文。
 */
export async function runPresetPlayground(ctx, req, allPresets = [], options = {}) {
	const validated = validatePreset(req.preset, new Set())
	if (validated.issues) {
		throw new Error(validated.issues.map((i) => i.message).join('；'))
	}
	const draft = validated.value
	const taskScope = typeof req.taskScope === 'string' && req.taskScope.trim() !== ''
		? req.taskScope.trim()
		: '请简要说明你的职责、可用工具范围，并按你的输出格式给出一份示例交付。'
	// 只读沙箱：除剥离写文件/终端工具外，同步清空 extraPlugins（任意插件行会逃逸沙箱）
	// 与 mcp（避免试跑提示词声称拥有实际未授权的外部工具）。
	const effectiveDraft = req.readOnly !== false
		? {
			...draft,
			tools: (draft.tools ?? []).filter((t) => !['write', 'edit', 'pwsh', 'bash'].includes(t)),
			extraPlugins: undefined,
			mcp: undefined,
		}
		: draft
	const agents = typeof ctx?.agents?.list === 'function' ? ctx.agents.list() : []
	const rootAgent = agents.find((a) => a && a.session?.header?.origin !== 'subagent')
	const compiled = compileDispatchTask(effectiveDraft, {
		task_scope: taskScope,
		context: req.context,
		vars: req.vars,
		task_label: `${draft.name}（Playground 试跑）`,
	}, { parentAgent: rootAgent })
	if (!compiled.ok) throw new Error(compiled.message)
	const renderedDraft = typeof compiled.renderedSystemPrompt === 'string' && compiled.renderedSystemPrompt !== (effectiveDraft.systemPrompt ?? '')
		? { ...effectiveDraft, systemPrompt: compiled.renderedSystemPrompt }
		: effectiveDraft
	const plugins = buildPresetPlugins(renderedDraft, {
		resolveSkills: options.resolveSkills,
		dsh04: options.dsh04 === true,
		runtimeSettings: options.runtimeSettings,
	})
	const lint = lintPreset(draft, { allPresets })
	const preview = {
		label: compiled.label,
		readOnlySandbox: req.readOnly !== false,
		effectiveTools: effectiveDraft.tools ?? [],
		agentOptions: compiled.agentOptions ?? null,
		promptText: compiled.promptText,
		plugins,
		lint,
	}

	if (req.live !== true) {
		return { mode: 'preview', preview }
	}
	if (!rootAgent || typeof ctx?.subagents?.startActivation !== 'function' || typeof ctx?.agentPresets?.register !== 'function') {
		return {
			mode: 'preview',
			preview,
			notice: '当前没有活跃的主会话，已降级为编译预览；打开任意主会话后即可发起实跑。',
		}
	}

	const tempKey = `agent-presets-playground-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
	// 临时预设 key 不在预设存储里，index.js 的 MCP 硬锁查不到它的 mcp 字段，
	// 所以用进程内登记表补上锁规格：只读试跑整段禁用 MCP（免得「只读沙箱」还能
	// 调到带副作用的外部工具）；关掉只读实跑时沿用草稿自己的白名单，免得提示词
	// 声称「未列入的外部工具禁止调用」而运行时其实没拦。
	const mcpSpec = req.readOnly !== false
		? { denyAll: true }
		: (Array.isArray(effectiveDraft.mcp) && effectiveDraft.mcp.length > 0
			? { whitelist: [...effectiveDraft.mcp] }
			: null)
	if (mcpSpec) registerTempMcpSpec(tempKey, mcpSpec)
	let disposeTemp
	try {
		disposeTemp = await ctx.agentPresets.register({
			id: tempKey,
			name: compiled.label,
			description: draft.description,
			plugins,
		})
		const activation = await ctx.subagents.startActivation({
			provider: 'spawn',
			label: compiled.label,
			prompt: [{ type: 'text', text: compiled.promptText }],
			parent: rootAgent,
			delivery: 'parent',
			maxDepth: ctx.subagents.resolveMaxDepth(),
			agentPreset: tempKey,
			agentOptions: compiled.agentOptions,
		})
		return {
			mode: 'live',
			name: activation.name,
			sessionId: activation.childId,
			preview,
			message: `已启动沙箱试跑子智能体「${activation.name}」（Session: ${activation.childId}），结果将自动回到当前主会话。`,
		}
	} finally {
		if (disposeTemp) {
			try { await disposeTemp() } catch { /* ignore */ }
		}
	}
}
