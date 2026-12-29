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
import { auditPresetSecurity } from './pack.js'
import { detectParallelWriteConflicts, WRITE_OR_SHELL_TOOLS } from './teams.js'

const EDIT_INTENT = /修改代码|修改文件|编辑代码|编辑文件|写入文件|写代码|实现功能|修复\s*bug|改代码|edit\s+files?|write\s+code|modify\s+files?|implement\s+the\s+changes?/i
const SHELL_INTENT = /运行测试|跑单测|执行命令|跑测试|终端命令|命令行|npm\s+test|pytest|cargo\s+test|run\s+tests?|execute\s+commands?|shell\s+command/i
const WEB_INTENT = /联网搜索|搜索资料|查网页|抓取网页|访问链接|竞品调研|最新文档|web\s+search|fetch\s+url|browse\s+online|search\s+the\s+web/i
const ROUTING_BOUNDARY_CUE = /用于|适用|负责|专注|仅|只|不负责|禁止|边界|场景|排查|审查|实现|分析|调研|生成|编写|测试|整理|汇总|优化|重构|设计|when\b|for\b|focus|only\b|avoid|never\b|use\s+when|responsible|review|debug|implement|audit|write|search|plan|refactor|design|test|analyz/i
const STOP_CONDITION_CUE = /停止|止损|阻塞|回报|上报|中止|暂停|失败后|重试上限|不要继续|停下来|人工介入|确认后再|向.{0,6}(?:确认|汇报|求助)|stop\b|abort\b|block(?:ed|er)?\b|escalat|report\s+back|ask\s+(?:the\s+)?user|retry\s+limit|give\s+up|halt\b|stop\s+and/i
const SECURITY_INJECTION_CODES = new Set([
	'prompt_injection_override',
	'credential_exfil',
	'remote_shell_pipe',
	'encoded_shell_exec',
	'reverse_shell',
])

function toNormalizedIdSet(raw) {
	if (!raw) return null
	const set = new Set()
	const iter = raw instanceof Set ? raw : (Array.isArray(raw) ? raw : null)
	if (!iter) return null
	for (const item of iter) {
		const id = typeof item === 'string' ? item.trim() : (typeof item?.id === 'string' ? item.id.trim() : '')
		if (id) set.add(id)
	}
	return set
}

function extractMcpServerName(entry) {
	const text = String(entry || '').trim()
	if (!text || text === '*' || text === 'mcp__*' || text === 'mcp__*__*') return ''
	if (text.startsWith('mcp__')) {
		const parts = text.slice(5).split('__')
		return parts[0] || ''
	}
	const slash = text.indexOf('/')
	return slash >= 0 ? text.slice(0, slash).trim() : text
}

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
 * @param options - `{ allPresets?: Array<object>, platform?: string, availableSkillIds?: Array<string>|Set<string>, availableMcpServers?: Array<string|object>|Set<string> }`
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

	// 6. C3 扩展非阻塞规则
	// 6a. mcp_unrestricted：未禁用且未设白名单时提醒最小权限
	if (preset?.mcpMode !== 'none' && preset?.mcpMode !== 'allowlist' && mcp.length === 0) {
		findings.push({
			code: 'mcp_unrestricted',
			severity: preset?.mcpMode === 'unrestricted' ? 'warn' : 'info',
			message: '未限制外部 MCP 访问范围（mcpMode 非 none 且 mcp 为空）。建议按最小权限原则默认设为禁用全部（none）或仅白名单（allowlist）。',
		})
	}

	// 6b. missing_skill_or_mcp_ref：仅在宿主提供可用清单时检测失效引用
	const skillIds = Array.isArray(preset?.skills) ? preset.skills : []
	const availSkillSet = toNormalizedIdSet(options.availableSkillIds)
	const missingSkills = availSkillSet
		? [...new Set(skillIds.filter((id) => typeof id === 'string' && id.trim() !== '' && !availSkillSet.has(id.trim())))]
		: []
	const availMcpSet = toNormalizedIdSet(options.availableMcpServers)
	const missingMcp = availMcpSet
		? [...new Set(mcp.map(extractMcpServerName).filter((srv) => srv && !availMcpSet.has(srv)))]
		: []
	if (missingSkills.length > 0 || missingMcp.length > 0) {
		const parts = []
		if (missingSkills.length > 0) parts.push(`技能：${missingSkills.join(', ')}`)
		if (missingMcp.length > 0) parts.push(`MCP：${missingMcp.join(', ')}`)
		findings.push({
			code: 'missing_skill_or_mcp_ref',
			severity: 'warn',
			missingSkills,
			missingMcp,
			message: `引用了当前环境未发现的依赖（${parts.join('；')}），派发时可能失效或被忽略。`,
		})
	}

	// 6c. routing_boundary_missing：用途说明过短或缺乏触发场景/职责边界线索
	if (description.length < 12 || !ROUTING_BOUNDARY_CUE.test(description)) {
		findings.push({
			code: 'routing_boundary_missing',
			severity: 'info',
			message: '用途说明建议明确触发场景与职责边界（如「适用于……，专注……，不负责……」），提升主模型派发准确率。',
		})
	}

	// 6d. no_stop_condition：含写/终端权限且提示词较长时缺少止损/阻塞停止指引
	if (tools.some((t) => WRITE_OR_SHELL_TOOLS.has(t)) && prompt.length >= 200 && !STOP_CONDITION_CUE.test(prompt)) {
		findings.push({
			code: 'no_stop_condition',
			severity: 'info',
			message: '该预设包含写文件或终端权限且提示词较长，建议补充明确的止损/阻塞停止与回报条件（如重试上限、遇到阻塞即停并汇报）。',
		})
	}

	// 6e. prompt_injection_pattern：复用增强版安全模式检测可疑注入或凭据外传
	const secAudit = auditPresetSecurity(preset)
	const injectionHits = secAudit.findings.filter((f) => SECURITY_INJECTION_CODES.has(f.code))
	for (const hit of injectionHits) {
		findings.push({
			code: 'prompt_injection_pattern',
			severity: 'warn',
			detailCode: hit.code,
			message: `安全提示：${hit.message}，请核查提示词来源与内容。`,
		})
	}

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

/**
 * 对预设团队执行静态体检（咨询性规则，非阻塞）。
 *
 * @param team - 团队对象（允许草稿）。
 * @param options - 可选 `{ stage?: number }`。
 */
export function lintTeam(team, options = {}) {
	const conflicts = detectParallelWriteConflicts(team, options)
	const findings = conflicts.map((c) => ({
		code: 'parallel_multi_write_team',
		severity: 'warn',
		stage: c.stage,
		members: c.members,
		reason: c.reason,
		message: c.message,
	}))
	const warnings = findings.filter((f) => f.severity === 'warn')
	return {
		findings,
		warnings,
		infos: findings.filter((f) => f.severity === 'info'),
		conflicts,
		healthy: warnings.length === 0,
	}
}
