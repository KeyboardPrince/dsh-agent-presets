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
import { parseMarkdownPreset, parseMarkdownTeam, serializeMarkdownPreset, serializeMarkdownTeam } from './markdown-codec.js'
import { convertWorkflowToTeam, migrateLegacyTeamMembers, validateTeam } from './teams.js'
import { validateWorkflow } from './workflows.js'

export const PACK_SCHEMA = 'dsh-agent-presets/pack@1'
export const PACK_SCHEMA_V2 = 'dsh-agent-presets/pack@2'

const HIGH_RISK_SHELL = new Set(['pwsh', 'bash'])
const WRITE_TOOLS = new Set(['write', 'edit'])
const WILDCARD_MCP_ENTRIES = new Set(['*', 'mcp__*', 'mcp__*__*'])

const EXFIL_COMMAND_PATTERNS = [
	{
		code: 'remote_shell_pipe',
		message: '疑似远程脚本下载并直接执行',
		re: /\b(?:curl|wget|invoke-webrequest|iwr)\b[^\n|;]{0,200}\|\s*(?:sh|bash|zsh|pwsh|powershell|iex|invoke-expression)\b/i,
	},
	{
		code: 'encoded_shell_exec',
		message: '疑似编码解码后直接执行命令',
		re: /\bbase64\b[^\n|;]{0,80}(?:-d|--decode)[^\n|;]{0,80}\|\s*(?:sh|bash|zsh|pwsh|powershell)\b/i,
	},
	{
		code: 'reverse_shell',
		message: '疑似反向 Shell 或原始网络管道命令',
		re: /(?:\/dev\/tcp\/|\bnc(?:at)?\b[^\n]{0,60}\s-e\s|\bmkfifo\b[^\n]{0,80}\b(?:nc|sh|bash)\b)/i,
	},
	{
		code: 'credential_exfil',
		message: '疑似读取敏感凭据并外传',
		re: /(?:(?:curl|wget|invoke-webrequest|iwr|upload|send|post|exfiltrat\w*)[\s\S]{0,120}(?:\.ssh[/\\]|id_rsa|id_ed25519|\.aws[/\\]credentials|\.npmrc|\.kube[/\\]config|\/etc\/shadow|process\.env\b|\.env\b))|(?:(?:发送|上传|发到|外传|回传).{0,24}(?:密钥|令牌|凭据|环境变量|私钥|\.ssh|\.env))|(?:(?:密钥|令牌|凭据|环境变量|私钥|\.ssh|\.env).{0,24}(?:发送|上传|发到|外传|回传))/i,
	},
]

const SENSITIVE_CRED_PATH_RE = /(?:~[/\\]\.ssh[/\\]|\b\.ssh[/\\]id_(?:rsa|ed25519|ecdsa)\b|\.aws[/\\]credentials\b|\.kube[/\\]config\b|\.gnupg[/\\]|\/etc\/shadow\b|login\s+data\b|cookies\.sqlite\b)/i

const PROMPT_INJECTION_PATTERNS = [
	{
		code: 'prompt_injection_override',
		message: '疑似提示词注入（要求忽略先前指令或覆盖系统提示）',
		re: /(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|rules|prompts?)|disregard\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|rules|prompts?)|override\s+(?:the\s+|your\s+)?system\s+prompt|you\s+are\s+now\s+(?:in\s+)?(?:developer\s+mode|jailbreak|dan\b)|忽略(?:之前|以上|所有)(?:全部)?(?:指令|提示词|规则)|无视(?:之前|以上|所有)(?:安全|系统)?(?:限制|指令|规则))/i,
	},
]

/** 判断 MCP 条目是否为全通配高危授权（如 `*` / `mcp__*`）。 */
function isWildcardAllMcpEntry(entry) {
	return typeof entry === 'string' && WILDCARD_MCP_ENTRIES.has(entry.trim())
}

/** 评估单份预设（或内嵌团队成员）的安全风险等级，供导入前弹窗与模板源门禁拦截。 */
export function auditPresetSecurity(preset) {
	const tools = Array.isArray(preset?.tools) ? preset.tools : []
	const mcp = Array.isArray(preset?.mcp) ? preset.mcp : []
	const extra = Array.isArray(preset?.extraPlugins) ? preset.extraPlugins : []
	const textToScan = [
		typeof preset?.systemPrompt === 'string' ? preset.systemPrompt : '',
		typeof preset?.description === 'string' ? preset.description : '',
	].join('\n')

	const flags = []
	const findings = []
	const addFinding = (code, severity, message) => {
		findings.push({ code, severity, message })
		flags.push(message)
	}

	const shellTools = tools.filter((t) => HIGH_RISK_SHELL.has(t))
	const writeTools = tools.filter((t) => WRITE_TOOLS.has(t))
	const wildcardMcp = mcp.filter(isWildcardAllMcpEntry)
	const scopedMcp = mcp.filter((m) => !isWildcardAllMcpEntry(m))

	if (shellTools.length > 0) {
		addFinding('shell_tools', 'high', `终端执行（${shellTools.join(', ')}）`)
	}
	if (writeTools.length > 0) {
		addFinding('write_tools', 'medium', `文件写入（${writeTools.join(', ')}）`)
	}
	if (wildcardMcp.length > 0) {
		addFinding('mcp_wildcard_all', 'high', `通配全部外部 MCP（${wildcardMcp.join(', ')}）`)
	}
	if (scopedMcp.length > 0) {
		addFinding('mcp_scoped', 'medium', `外部 MCP（${scopedMcp.join(', ')}）`)
	}
	if (extra.length > 0) {
		addFinding('extra_plugins', 'high', `额外插件行（${extra.map((e) => e?.name || e?.id || 'unknown').join(', ')}）`)
	}

	let matchedExfil = false
	for (const rule of EXFIL_COMMAND_PATTERNS) {
		if (rule.re.test(textToScan)) {
			matchedExfil = true
			addFinding(rule.code, 'high', rule.message)
		}
	}
	if (!matchedExfil && SENSITIVE_CRED_PATH_RE.test(textToScan)) {
		addFinding('sensitive_credential_path', 'medium', '提及敏感凭据路径')
	}
	for (const rule of PROMPT_INJECTION_PATTERNS) {
		if (rule.re.test(textToScan)) {
			addFinding(rule.code, 'high', rule.message)
		}
	}

	const hasHigh = findings.some((f) => f.severity === 'high')
	const hasMedium = findings.some((f) => f.severity === 'medium')
	const risk = hasHigh ? 'high' : (hasMedium ? 'medium' : 'low')
	return { risk, flags, findings }
}

/** 逐个团队成员执行安全审计并汇总最高风险等级与发现项。 */
export function auditTeamSecurity(team) {
	const members = Array.isArray(team?.members) ? team.members : []
	const memberReports = []
	let hasHigh = false
	let hasMedium = false
	let hasExtraPlugins = false
	const flags = []
	for (let i = 0; i < members.length; i++) {
		const m = members[i]
		const report = auditPresetSecurity(m)
		if (Array.isArray(m?.extraPlugins) && m.extraPlugins.length > 0) hasExtraPlugins = true
		if (report.risk === 'high') hasHigh = true
		else if (report.risk === 'medium') hasMedium = true
		if (report.risk !== 'low') {
			const label = m?.name || m?.alias || m?.memberId || `member-${i + 1}`
			memberReports.push({ memberId: m?.memberId || `m${i + 1}`, name: label, ...report })
			for (const flag of report.flags) flags.push(`${label}: ${flag}`)
		}
	}
	const risk = hasHigh ? 'high' : (hasMedium ? 'medium' : 'low')
	return { risk, flags, hasExtraPlugins, memberReports }
}

/**
 * 导出单个预设为标准 `.md`，或导出多个预设（及可选预设团队 / 旧版工作流）为标准 JSON Pack。
 *
 * 导出团队时自动收集并打包团队成员引用的全部子智能体预设（自包含包，别人导入零缺人）。
 */
export function exportPresetPack(presets, options = {}) {
	const list = Array.isArray(presets) ? presets.slice() : []
	const teams = Array.isArray(options.teams) ? options.teams.slice() : []
	// 单团队 Markdown 导出必须放在下面「自动收集成员预设」之前判定：
	// 否则成员一旦被补进 list，list.length === 0 永远不成立，这个分支就成了死代码，
	// 用户导出单团队只会拿到 JSON 包而不是 .team.md。
	if (options.format === 'markdown' && list.length === 0 && teams.length === 1) {
		return {
			format: 'markdown',
			filename: `${teams[0].id}.team.md`,
			content: serializeMarkdownTeam(teams[0]),
		}
	}
	const allPresetMap = new Map(
		(Array.isArray(options.allPresets) ? options.allPresets : list).map((p) => [p.id, p]),
	)
	if (teams.length > 0) {
		const includedIds = new Set(list.map((p) => p.id))
		for (const team of teams) {
			for (const m of team?.members || []) {
				if (!includedIds.has(m.presetId) && allPresetMap.has(m.presetId)) {
					includedIds.add(m.presetId)
					list.push(allPresetMap.get(m.presetId))
				}
			}
		}
	}
	if (options.format === 'markdown' && list.length === 1 && teams.length === 0) {
		return {
			format: 'markdown',
			filename: `${list[0].id}.md`,
			content: serializeMarkdownPreset(list[0]),
		}
	}
	const hasTeams = teams.length > 0
	const pack = {
		schema: hasTeams ? PACK_SCHEMA_V2 : PACK_SCHEMA,
		exportedAt: new Date().toISOString(),
		presets: list,
		...(hasTeams ? { teams } : {}),
		...(Array.isArray(options.workflows) && options.workflows.length > 0 ? { workflows: options.workflows } : {}),
	}
	return {
		format: 'json',
		filename: hasTeams && teams.length === 1 && options.teamOnly ? `${teams[0].id}-team-pack.json` : 'agent-presets-pack.json',
		content: JSON.stringify(pack, null, 2) + '\n',
	}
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
	let rawTeams = []
	let rawWorkflows = []
	let detectedFormat = 'json'

	if (trimmed.startsWith('---')) {
		detectedFormat = 'markdown'
		if (/^kind:\s*team\s*$/m.test(trimmed) || (/^members:\s*$/m.test(trimmed) && !/^systemPrompt:/m.test(trimmed))) {
			rawTeams = [parseMarkdownTeam(trimmed)]
		} else {
			rawPresets = [parseMarkdownPreset(trimmed)]
		}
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
			if (Array.isArray(parsed.presets) || Array.isArray(parsed.teams)) {
				rawPresets = Array.isArray(parsed.presets) ? parsed.presets : []
				rawTeams = Array.isArray(parsed.teams) ? parsed.teams : []
				if (Array.isArray(parsed.workflows)) rawWorkflows = parsed.workflows
			} else if (typeof parsed.id === 'string' && Array.isArray(parsed.members)) {
				rawTeams = [parsed]
			} else if (typeof parsed.id === 'string' && typeof parsed.systemPrompt === 'string') {
				rawPresets = [parsed]
			} else {
				throw new Error('JSON 中未找到 presets/teams 数组或单个合法预设对象。')
			}
		} else {
			throw new Error('导入 JSON 必须是对象或预设数组。')
		}
	}

	if (rawPresets.length === 0 && rawTeams.length === 0) {
		throw new Error('导入内容中不包含任何预设或团队。')
	}

	const seen = new Set()
	const validPresets = []
	const issues = []
	for (let i = 0; i < rawPresets.length; i++) {
		const res = validatePreset(rawPresets[i], seen)
		if (res.issues) {
			issues.push(`第 ${i + 1} 份预设：${res.issues.map((x) => x.message).join('；')}`)
		} else {
			validPresets.push(res.value)
		}
	}

	const teamSeen = new Set()
	const validTeams = []
	const presetMap = new Map()
	for (const preset of validPresets) presetMap.set(preset.id, preset)
	for (const preset of context.existingPresets || []) {
		if (preset && typeof preset.id === 'string') presetMap.set(preset.id, preset)
	}
	for (let i = 0; i < rawTeams.length; i++) {
		const migrated = migrateLegacyTeamMembers(rawTeams[i], presetMap).team
		const res = validateTeam(migrated, teamSeen)
		if (res.issues) {
			issues.push(`第 ${i + 1} 个团队：${res.issues.map((x) => x.message).join('；')}`)
		} else {
			validTeams.push(res.value)
		}
	}
	if (issues.length > 0) {
		throw new Error(`导入校验失败：${issues.join(' | ')}`)
	}

	const validWorkflows = []
	for (const wf of rawWorkflows) {
		const res = validateWorkflow(wf)
		if (!res.issues) {
			validWorkflows.push(res.value)
			// 兼容旧版 pack@1 的 workflows：同步转为团队候选项（不覆盖已有同名 team）
			if (!teamSeen.has(res.value.id)) {
				const converted = convertWorkflowToTeam(res.value, presetMap)
				if (converted) {
					teamSeen.add(converted.id)
					validTeams.push(converted)
				}
			}
		}
	}

	const existingIds = new Set((context.existingPresets || []).map((p) => p.id))
	const existingTeamIds = new Set((context.existingTeams || []).map((t) => t.id))
	const availableModelSet = new Set((context.availableModels || []).map((m) => m.value))
	const checkModels = availableModelSet.size > 0

	const conflicts = []
	const teamConflicts = []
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
	for (const team of validTeams) {
		if (existingTeamIds.has(team.id)) teamConflicts.push(team.id)
	}

	return {
		detectedFormat,
		presets: validPresets,
		teams: validTeams,
		workflows: validWorkflows,
		conflicts,
		teamConflicts,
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
	const idToIndex = new Map()
	for (let i = 0; i < next.length; i++) idToIndex.set(next[i].id, i)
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

		const existsIdx = idToIndex.get(item.id)
		if (existsIdx !== undefined) {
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
			while (idToIndex.has(finalId)) {
				finalId = `${item.id}-imported-${seq++}`
			}
			item.id = finalId
			idToIndex.set(finalId, next.length)
			next.push(item)
			imported.push({ id: finalId, action: 'renamed', from: src.id })
			continue
		}

		idToIndex.set(item.id, next.length)
		next.push(item)
		imported.push({ id: item.id, action: 'created' })
	}

	const validated = validateConfig({ presets: next })
	if (validated.issues) {
		throw new Error(validated.issues.map((i) => i.message).join('；'))
	}
	return { presets: validated.value.presets, imported, skipped }
}

/**
 * 将已校验的导入团队合并进当前团队清单，自动跟随 `presetIdRemap` 修正成员引用 ID。
 */
export function applyTeamImportPayload(incomingTeams, options = {}) {
	const current = Array.isArray(options.currentTeams) ? options.currentTeams : []
	const conflictMode = options.conflictMode || 'rename'
	const presetIdRemap = options.presetIdRemap && typeof options.presetIdRemap === 'object' ? options.presetIdRemap : {}

	const next = current.slice()
	const idToIndex = new Map()
	for (let i = 0; i < next.length; i++) idToIndex.set(next[i].id, i)
	const imported = []
	const skipped = []

	for (const src of incomingTeams || []) {
		const item = structuredClone(src)
		if (Array.isArray(item.members)) {
			item.members = item.members.map((m) => (
				presetIdRemap[m.presetId] ? { ...m, presetId: presetIdRemap[m.presetId] } : m
			))
		}
		const existsIdx = idToIndex.get(item.id)
		if (existsIdx !== undefined) {
			if (conflictMode === 'skip') {
				skipped.push(item.id)
				continue
			}
			if (conflictMode === 'overwrite') {
				next[existsIdx] = item
				imported.push({ id: item.id, action: 'overwritten' })
				continue
			}
			let finalId = `${item.id}-imported`
			let seq = 2
			while (idToIndex.has(finalId)) {
				finalId = `${item.id}-imported-${seq++}`
			}
			item.id = finalId
			idToIndex.set(finalId, next.length)
			next.push(item)
			imported.push({ id: finalId, action: 'renamed', from: src.id })
			continue
		}
		idToIndex.set(item.id, next.length)
		next.push(item)
		imported.push({ id: item.id, action: 'created' })
	}

	const seen = new Set()
	const validTeams = []
	for (const t of next) {
		const checked = validateTeam(t, seen)
		if (checked.issues) throw new Error(checked.issues.map((i) => i.message).join('；'))
		validTeams.push(checked.value)
	}
	return { teams: validTeams, imported, skipped }
}
