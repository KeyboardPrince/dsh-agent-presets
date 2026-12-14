/**
 * 静态预设体检器（Preset Linter）与 Token 估算器。
 *
 * 在编辑器实时输入与保存校验时输出非阻塞优化建议，提前发现：
 * - 提示词与工具白名单自相矛盾（如要求改代码却没给 write/edit，要求跑测试却没给终端）；
 * - 跨平台终端工具不匹配（Windows 仅选 bash 或 macOS/Linux 仅选 pwsh）；
 * - 两个启用预设的用途说明高度重叠导致主模型派发路由歧义；
 * - 提示词 Token 规模与模板变量清单。
 *
 * @module dsh-agent-presets/linter
 */

import { extractTemplateVars } from './template.js'

const EDIT_INTENT = /修改代码|修改文件|编辑代码|编辑文件|写入文件|写代码|实现功能|修复\s*bug|改代码|edit\s+files?|write\s+code|modify\s+files?|implement\s+the\s+changes?/i
const SHELL_INTENT = /运行测试|跑单测|执行命令|跑测试|终端命令|命令行|npm\s+test|pytest|cargo\s+test|run\s+tests?|execute\s+commands?|shell\s+command/i
const WEB_INTENT = /联网搜索|搜索资料|查网页|抓取网页|访问链接|竞品调研|最新文档|web\s+search|fetch\s+url|browse\s+online|search\s+the\s+web/i

/** 估算文本 Token 数（中英文混合启发式：CJK ~1.5 字/token，ASCII ~4 字符/token；charCodeAt 零单字符分配）。 */
export function estimateTokens(text) {
	if (typeof text !== 'string' || text === '') return 0
	let cjk = 0
	let other = 0
	for (let i = 0, len = text.length; i < len; i++) {
		const code = text.charCodeAt(i)
		if (code >= 0xD800 && code <= 0xDBFF && i + 1 < len) {
			other++
			i++
		} else if (
			(code >= 0x4e00 && code <= 0x9fff) ||
			(code >= 0x3400 && code <= 0x4dbf) ||
			(code >= 0x3000 && code <= 0x303f) ||
			(code >= 0xff00 && code <= 0xffef)
		) {
			cjk++
		} else {
			other++
		}
	}
	return Math.max(1, Math.ceil(cjk / 1.5 + other / 4))
}

const similarityTokensCache = new WeakMap()

function getCachedSimilarityTokens(preset) {
	const desc = preset.description || ''
	const cached = similarityTokensCache.get(preset)
	if (cached && cached.desc === desc) return cached.tokens
	const tokens = tokenizeForSimilarity(desc)
	similarityTokensCache.set(preset, { desc, tokens })
	return tokens
}

/** 切分中英文字符 2-gram + 词集合，用于计算两句用途说明的重叠度。 */
function tokenizeForSimilarity(text) {
	if (typeof text !== 'string') return new Set()
	const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
	const set = new Set()
	for (const part of cleaned.split(/\s+/)) {
		if (!part) continue
		if (/^[a-z0-9]+$/.test(part)) {
			if (part.length >= 2) set.add(part)
		} else {
			// 中文按 2-gram 切分，避免缺分词器时整句成单个词
			if (part.length === 1) set.add(part)
			for (let i = 0; i < part.length - 1; i++) {
				set.add(part.slice(i, i + 2))
			}
		}
	}
	return set
}

function jaccard(a, b) {
	if (a.size === 0 || b.size === 0) return 0
	let inter = 0
	for (const item of a) {
		if (b.has(item)) inter++
	}
	return inter / (a.size + b.size - inter)
}

/**
 * 对单个预设执行静态体检。
 *
 * @param preset - 待体检预设对象（允许编辑中的草稿）。
 * @param options - `{ allPresets?: Array<object>, platform?: string }`
 */
export function lintPreset(preset, options = {}) {
	const findings = []
	const tools = Array.isArray(preset?.tools) ? preset.tools : []
	const mcp = Array.isArray(preset?.mcp) ? preset.mcp : []
	const prompt = typeof preset?.systemPrompt === 'string' ? preset.systemPrompt : ''
	const description = typeof preset?.description === 'string' ? preset.description.trim() : ''
	const platform = options.platform || process.platform
	const has = (name) => tools.includes(name)

	// 1. 提示词与工具白名单矛盾检测
	if (EDIT_INTENT.test(prompt) && !has('write') && !has('edit')) {
		findings.push({
			code: 'missing_write_tools',
			severity: 'warn',
			message: '提示词提到了修改/编写文件，但工具白名单未勾选 write 或 edit。',
			quickFixTools: ['write', 'edit'],
		})
	}
	if (SHELL_INTENT.test(prompt) && !has('pwsh') && !has('bash')) {
		const rec = platform === 'win32' ? 'pwsh' : 'bash'
		findings.push({
			code: 'missing_shell_tool',
			severity: 'warn',
			message: `提示词提到了运行测试或执行命令，但未勾选终端工具（当前平台推荐 ${rec}）。`,
			quickFixTools: [rec],
		})
	}
	if (WEB_INTENT.test(prompt) && !has('web_search') && !has('web_fetch')) {
		findings.push({
			code: 'missing_web_tools',
			severity: 'warn',
			message: '提示词提到了联网搜集或访问网页，但未勾选 web_search 或 web_fetch。',
			quickFixTools: ['web_search', 'web_fetch'],
		})
	}

	// 2. 跨平台终端工具不匹配提醒
	if (platform === 'win32' && has('bash') && !has('pwsh')) {
		findings.push({
			code: 'platform_shell_mismatch',
			severity: 'warn',
			message: '当前为 Windows 平台，勾选了 bash 但未勾选 pwsh，子智能体可能无法执行终端命令。',
			quickFixTools: ['pwsh'],
		})
	} else if (platform && platform !== 'win32' && has('pwsh') && !has('bash')) {
		findings.push({
			code: 'platform_shell_mismatch',
			severity: 'warn',
			message: `当前为 ${platform} 平台，勾选了 pwsh 但未勾选 bash，建议补充 bash。`,
			quickFixTools: ['bash'],
		})
	}

	// 3. 用途说明质量与路由重叠检测
	if (description.length > 0 && description.length < 10) {
		findings.push({
			code: 'short_description',
			severity: 'info',
			message: '用途说明偏短，建议写清适用场景与边界，帮助主会话精准派发。',
		})
	} else if (description.length > 140) {
		findings.push({
			code: 'long_description',
			severity: 'info',
			message: `用途说明共 ${description.length} 字，会常驻主会话系统提示词；建议精简到 120 字以内。`,
		})
	}

	if (description.length >= 8 && Array.isArray(options.allPresets)) {
		const myTokens = tokenizeForSimilarity(description)
		for (const other of options.allPresets) {
			if (!other || other.id === preset?.id || other.enabled === false) continue
			const sim = jaccard(myTokens, getCachedSimilarityTokens(other))
			if (sim >= 0.55) {
				findings.push({
					code: 'description_overlap',
					severity: 'warn',
					message: `用途说明与预设「${other.name}」（${other.id}）高度相似（${Math.round(sim * 100)}%），建议写明分工边界避免主模型派错人。`,
				})
				break
			}
		}
	}

	// 4. Token 规模估算
	const promptTokens = estimateTokens(prompt)
	const catalogLine = `- ${preset?.id || 'id'}｜${preset?.name || 'name'}：${description}（工具：${tools.join(', ') || '无'}）`
	const catalogTokens = estimateTokens(catalogLine)
	if (promptTokens > 4000) {
		findings.push({
			code: 'large_prompt',
			severity: 'warn',
			message: `系统提示词约 ${promptTokens} tokens，篇幅偏长可能增加子智能体启动成本。`,
		})
	}

	// 5. 高风险权限提示
	const highRisk = []
	if (has('pwsh') || has('bash')) highRisk.push('终端执行')
	if (has('write') || has('edit')) highRisk.push('文件写入')
	if (mcp.length > 0) highRisk.push(`外部 MCP（${mcp.join(', ')}）`)

	const variables = extractTemplateVars(prompt)

	return {
		findings,
		warnings: findings.filter((f) => f.severity === 'warn'),
		promptTokens,
		catalogTokens,
		highRisk,
		variables,
	}
}
