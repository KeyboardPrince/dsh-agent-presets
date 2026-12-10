/**
 * 标准化预设包（Preset Pack）导入导出协议与安全审计器。
 *
 * 支持：
 * - 单文件 `.md`（YAML Frontmatter + Markdown 正文）与多预设 `.agent-presets.json` 预设包；
 * - 导入前预检（inspectImportPayload）：识别 ID 冲突、本机不可用的绑定模型、高危工具/MCP 权限审计；
 * - 导入落盘（applyImportPayload）：按用户选择的冲突策略（rename/skip/overwrite）、模型映射表与安全降权开关生成最终清单。
 *
 * @module dsh-agent-presets/pack
 */

import { validateConfig, validatePreset } from './config.js'
import { parseMarkdownPreset, serializeMarkdownPreset } from './markdown-codec.js'
import { validateWorkflow } from './workflows.js'

export const PACK_SCHEMA = 'dsh-agent-presets/pack@1'

const HIGH_RISK_SHELL = new Set(['pwsh', 'bash'])
const WRITE_TOOLS = new Set(['write', 'edit'])

/**
 * 导出单个预设为标准 `.md`，或导出多个预设（及可选工作流）为标准 JSON Pack。
 */
export function exportPresetPack(presets, options = {}) {
	const list = Array.isArray(presets) ? presets : []
	if (options.format === 'markdown' && list.length === 1) {
		return {
			format: 'markdown',
			filename: `${list[0].id}.md`,
			content: serializeMarkdownPreset(list[0]),
		}
	}
	const pack = {
		schema: PACK_SCHEMA,
		exportedAt: new Date().toISOString(),
		presets: list,
		...(Array.isArray(options.workflows) && options.workflows.length > 0 ? { workflows: options.workflows } : {}),
	}
	return {
		format: 'json',
		filename: 'agent-presets-pack.json',
		content: JSON.stringify(pack, null, 2) + '\n',
	}
}

/** 评估单份预设的安全风险等级，供导入前弹窗清晰展示，防止恶意包静默拿走终端/写入权限。 */
export function auditPresetSecurity(preset) {
	const tools = Array.isArray(preset?.tools) ? preset.tools : []
	const mcp = Array.isArray(preset?.mcp) ? preset.mcp : []
	const extra = Array.isArray(preset?.extraPlugins) ? preset.extraPlugins : []
	const flags = []
	const shellTools = tools.filter((t) => HIGH_RISK_SHELL.has(t))
	const writeTools = tools.filter((t) => WRITE_TOOLS.has(t))
	if (shellTools.length > 0) flags.push(`终端执行（${shellTools.join(', ')}）`)
	if (writeTools.length > 0) flags.push(`文件写入（${writeTools.join(', ')}）`)
	if (mcp.length > 0) flags.push(`外部 MCP（${mcp.join(', ')}）`)
	if (extra.length > 0) flags.push(`额外插件行（${extra.map((e) => e.name).join(', ')}）`)

	const risk = (shellTools.length > 0 || extra.length > 0)
		? 'high'
		: (writeTools.length > 0 || mcp.length > 0) ? 'medium' : 'low'
	return { risk, flags }
}

/**
 * 解析并预检待导入文本（自动识别 JSON Pack / JSON 数组 / 单对象 / Markdown `.md`）。
 *
 * @param rawText - 用户粘贴或上传的文本内容。
 * @param context - `{ existingPresets?: Array<object>, availableModels?: Array<{ value: string }> }`
 */
export function inspectImportPayload(rawText, context = {}) {
	if (typeof rawText !== 'string' || rawText.trim() === '') {
		throw new Error('导入内容不能为空。')
	}
	const trimmed = rawText.replace(/^\uFEFF/, '').trim()
	let rawPresets = []
	let rawWorkflows = []
	let detectedFormat = 'json'

	if (trimmed.startsWith('---')) {
		detectedFormat = 'markdown'
		rawPresets = [parseMarkdownPreset(trimmed)]
	} else {
		let parsed
		try {
			parsed = JSON.parse(trimmed)
		} catch (error) {
			throw new Error(`无法解析导入内容（既不是合法 JSON 也不是以 --- 开头的 Markdown 预设）：${error.message}`)
		}
		if (Array.isArray(parsed)) {
			rawPresets = parsed
		} else if (parsed && typeof parsed === 'object') {
			if (Array.isArray(parsed.presets)) {
				rawPresets = parsed.presets
				if (Array.isArray(parsed.workflows)) rawWorkflows = parsed.workflows
			} else if (typeof parsed.id === 'string' && typeof parsed.systemPrompt === 'string') {
				rawPresets = [parsed]
			} else {
				throw new Error('JSON 中未找到 presets 数组或单个合法预设对象。')
			}
		} else {
			throw new Error('导入 JSON 必须是对象或预设数组。')
		}
	}

	if (rawPresets.length === 0) {
		throw new Error('导入内容中不包含任何预设。')
	}

	const seen = new Set()
	const validPresets = []
	const issues = []
	for (let i = 0; i < rawPresets.length; i++) {
		const res = validatePreset(rawPresets[i], seen)
		if (res.issues) {
			issues.push(`第 ${i + 1} 份：${res.issues.map((x) => x.message).join('；')}`)
		} else {
			validPresets.push(res.value)
		}
	}
	if (issues.length > 0) {
		throw new Error(`导入校验失败：${issues.join(' | ')}`)
	}

	const validWorkflows = []
	for (const wf of rawWorkflows) {
		const res = validateWorkflow(wf)
		if (!res.issues) validWorkflows.push(res.value)
	}

	const existingIds = new Set((context.existingPresets || []).map((p) => p.id))
	const availableModelSet = new Set((context.availableModels || []).map((m) => m.value))
	const checkModels = availableModelSet.size > 0

	const conflicts = []
	const unavailableModelsSet = new Set()
	const securityReport = []

	for (const preset of validPresets) {
		if (existingIds.has(preset.id)) conflicts.push(preset.id)
		if (preset.model && checkModels && !availableModelSet.has(preset.model)) {
			unavailableModelsSet.add(preset.model)
		}
		const sec = auditPresetSecurity(preset)
		if (sec.risk !== 'low') {
			securityReport.push({ id: preset.id, name: preset.name, ...sec })
		}
	}

	return {
		detectedFormat,
		presets: validPresets,
		workflows: validWorkflows,
		conflicts,
		unavailableModels: [...unavailableModelsSet],
		securityReport,
		hasHighRisk: securityReport.some((s) => s.risk === 'high'),
	}
}

/**
 * 将已校验的导入预设合并进当前清单（支持冲突处理、模型重映射与高危权限剥离）。
 */
export function applyImportPayload(incomingPresets, options = {}) {
	const current = Array.isArray(options.currentPresets) ? options.currentPresets : []
	const conflictMode = options.conflictMode || 'rename' // 'rename' | 'skip' | 'overwrite'
	const modelMap = options.modelMap && typeof options.modelMap === 'object' ? options.modelMap : {}
	const stripHighRisk = options.stripHighRisk === true

	const next = current.slice()
	const idSet = new Set(next.map((p) => p.id))
	const imported = []
	const skipped = []

	for (const src of incomingPresets) {
		const item = structuredClone(src)

		// 模型重映射：传空字符串表示改为继承主模型
		if (item.model && Object.hasOwn(modelMap, item.model)) {
			const mapped = typeof modelMap[item.model] === 'string' ? modelMap[item.model].trim() : ''
			if (mapped === '') delete item.model
			else item.model = mapped
		}

		// 安全降权：按用户要求剥离终端、写入、MCP 与额外插件行
		if (stripHighRisk) {
			if (Array.isArray(item.tools)) {
				const safeTools = item.tools.filter((t) => !HIGH_RISK_SHELL.has(t) && !WRITE_TOOLS.has(t))
				if (safeTools.length > 0) item.tools = safeTools
				else delete item.tools
			}
			delete item.mcp
			delete item.extraPlugins
		}

		const existsIdx = next.findIndex((p) => p.id === item.id)
		if (existsIdx >= 0) {
			if (conflictMode === 'skip') {
				skipped.push(item.id)
				continue
			}
			if (conflictMode === 'overwrite') {
				next[existsIdx] = item
				imported.push({ id: item.id, action: 'overwritten' })
				continue
			}
			// rename
			let finalId = `${item.id}-imported`
			let seq = 2
			while (idSet.has(finalId)) {
				finalId = `${item.id}-imported-${seq++}`
			}
			item.id = finalId
			idSet.add(finalId)
			next.push(item)
			imported.push({ id: finalId, action: 'renamed', from: src.id })
			continue
		}

		idSet.add(item.id)
		next.push(item)
		imported.push({ id: item.id, action: 'created' })
	}

	const validated = validateConfig({ presets: next })
	if (validated.issues) {
		throw new Error(validated.issues.map((i) => i.message).join('；'))
	}
	return { presets: validated.value.presets, imported, skipped }
}
