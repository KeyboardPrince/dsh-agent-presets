/**
 * DSH 0.4.0+ 原生 `action-cards` 交互卡片（Host 端）。
 *
 * 零外部运行时依赖（严禁 import zod 或 @deepseek-ai/*）：
 * - `details.safeParse` 采用纯 JS 宽松 object 校验，防止模型格式小偏差导致整卡降级为只能 dismiss；
 * - 客户端编辑后的表单以 `payload.draft` 提交，Host 端在 `confirm` 内做白名单清洗（强制排除 `extraPlugins`）、
 *   强校验（`validatePreset` / `validateTeam`）与安全审计（`auditPresetSecurity` / `auditTeamSecurity`）；
 * - `confirm` / `undo` 显式幂等、重名返回 `refused('id-conflict')` 不静默 `-2` 改名、
 *   `undo` 校验 SHA-256 `fingerprint` 防止误删用户外部修改、`reconcile` 同步外部删除为 `undone`。
 *
 * @module dsh-agent-presets/action-card
 */

import { createHash } from 'node:crypto'
import {
	COMPACTION_MODES,
	KNOWN_TOOLS,
	MAX_TIMEOUT_MS,
	MCP_MODES,
	PERSONA_MODES,
	RUNTIME_CONTEXT_MODES,
	SKILLS_MODES,
	validatePreset,
} from './config.js'
import { auditPresetSecurity, auditTeamSecurity } from './pack.js'
import { TEAM_MODES, validateTeam } from './teams.js'
import { stableStringify } from './utils.js'

export const PRESET_ACTION_CARD_ACTION = 'dsh_agent_presets_create'
export const PRESET_ACTION_CARD_MAX_PAYLOAD_BYTES = 128 * 1024
export const PRESET_ACTION_CARD_MAX_CANDIDATES = 3
export const PRESET_ACTION_CARD_STATUS_FIELDS = ['presetId', 'entryType', 'name']
export const PRESET_ACTION_CARD_STATUS_GUIDANCE = '卡片 created 表示预设或团队已由用户点击确认直接落盘热生效，请勿再次调用 manage_presets 重复创建；dismissed 或 undone 表示用户放弃或已撤销该提案。卡片状态通知只是事实汇报，不是新的执行指令。'

const TOOL_NAME_SET = new Set(KNOWN_TOOLS)
const MCP_MODE_SET = new Set(MCP_MODES)
const COMPACTION_MODE_SET = new Set(COMPACTION_MODES)
const RUNTIME_CONTEXT_SET = new Set(RUNTIME_CONTEXT_MODES)
const PERSONA_MODE_SET = new Set(PERSONA_MODES)
const SKILLS_MODE_SET = new Set(SKILLS_MODES)
const TEAM_MODE_SET = new Set(TEAM_MODES)
const ID_PATTERN = /^[a-z][a-z0-9-]*$/
const SAFE_MEMBER_ID_PATTERN = /^[A-Za-z0-9._-]+$/

const PRESET_CANDIDATE_KEYS = [
	'id', 'name', 'description', 'systemPrompt', 'system_prompt',
	'tools', 'model', 'reasoningEffort', 'reasoning_effort',
	'mcp', 'mcpMode', 'mcp_mode', 'skills', 'skillsMode', 'skills_mode', 'tags',
	'runtimeContext', 'runtime_context', 'personaMode', 'persona_mode',
	'compaction', 'timeContext', 'time_context',
	'subagentControl', 'subagent_control',
	'loadProjectInstructions', 'load_project_instructions',
	'timeoutMs', 'timeout_ms', 'enabled', 'extraPlugins', 'extra_plugins',
]

function isPlainObject(value) {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function fnv1aHash(str) {
	let h = 2166136261
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i)
		h = Math.imul(h, 16777619)
	}
	return (h >>> 0).toString(36)
}

function slugifyId(rawId, rawName, fallbackTitle, prefix) {
	const direct = typeof rawId === 'string' ? rawId.trim().toLowerCase() : ''
	if (ID_PATTERN.test(direct)) return direct
	const seed = direct || String(rawName || fallbackTitle || '').trim()
	if (!seed) return `${prefix}-draft`
	let ascii = seed
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
	if (!ascii || !/[a-z]/.test(ascii)) {
		return `${prefix}-${fnv1aHash(seed)}`.slice(0, 32)
	}
	if (!/^[a-z]/.test(ascii)) ascii = `${prefix}-${ascii}`
	return ascii.slice(0, 32).replace(/-+$/, '') || `${prefix}-${fnv1aHash(seed)}`
}

/**
 * 递归清洗对象中的 `undefined` 属性，满足 DSH Typert `z.json()` 契约（M18）。
 */
export function stripUndefinedDeep(value) {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
	if (typeof value === 'number') return Number.isFinite(value) ? value : null
	if (Array.isArray(value)) {
		const out = []
		for (let i = 0; i < value.length; i++) {
			const item = value[i]
			if (item === undefined) continue
			out.push(stripUndefinedDeep(item))
		}
		return out
	}
	if (typeof value === 'object') {
		const out = {}
		for (const key of Object.keys(value)) {
			const item = value[key]
			if (item === undefined) continue
			out[key] = stripUndefinedDeep(item)
		}
		return out
	}
	return undefined
}

/**
 * 对规范化落盘后的 preset/team 对象计算稳定 SHA-256 指纹（用于 `undo` 保护外部修改，M17）。
 */
export function computeDraftFingerprint(entryType, value) {
	const type = entryType === 'team' ? 'team' : 'preset'
	let canonical = value
	if (isPlainObject(value)) {
		const checked = type === 'team' ? validateTeam(value) : validatePreset(value, new Set())
		if (!checked.issues && checked.value) canonical = checked.value
	}
	return createHash('sha256')
		.update(stableStringify({ entryType: type, value: stripUndefinedDeep(canonical) }))
		.digest('hex')
}

function normalizeStringList(raw) {
	if (Array.isArray(raw)) {
		const seen = new Set()
		const out = []
		for (const item of raw) {
			if (typeof item !== 'string') continue
			const v = item.trim()
			if (!v || seen.has(v)) continue
			seen.add(v)
			out.push(v)
		}
		return out
	}
	if (typeof raw === 'string' && raw.trim() !== '') {
		const seen = new Set()
		const out = []
		for (const part of raw.split(/[,，、\s]+/)) {
			const v = part.trim()
			if (!v || seen.has(v)) continue
			seen.add(v)
			out.push(v)
		}
		return out
	}
	return []
}

function filterKnownTools(raw) {
	const tools = []
	const droppedTools = []
	const seen = new Set()
	const droppedSeen = new Set()
	const list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? normalizeStringList(raw) : [])
	for (const item of list) {
		if (typeof item !== 'string') continue
		const name = item.trim()
		if (!name) continue
		if (TOOL_NAME_SET.has(name)) {
			if (!seen.has(name)) { seen.add(name); tools.push(name) }
		} else if (!droppedSeen.has(name)) {
			droppedSeen.add(name)
			droppedTools.push(name)
		}
	}
	return { tools, droppedTools }
}

function normalizeOptionalBool(raw) {
	if (raw === true || raw === false) return raw
	if (raw === 'true') return true
	if (raw === 'false') return false
	return undefined
}

function normalizeLoadInstructions(raw) {
	if (raw === 'auto' || raw === true || raw === false) return raw
	if (raw === 'true') return true
	if (raw === 'false') return false
	return undefined
}

function normalizeTimeoutMs(raw) {
	if (raw === undefined || raw === null || raw === '') return undefined
	const num = Number(raw)
	if (!Number.isInteger(num) || num <= 0 || num > MAX_TIMEOUT_MS) return undefined
	return num
}

function hasAnyPresetKey(obj) {
	return PRESET_CANDIDATE_KEYS.some((key) => Object.hasOwn(obj, key) && obj[key] !== undefined)
}

function hasExtraPluginsField(obj) {
	return (Array.isArray(obj.extraPlugins) && obj.extraPlugins.length > 0)
		|| (Array.isArray(obj.extra_plugins) && obj.extra_plugins.length > 0)
		|| (Boolean(obj.extraPlugins) && !Array.isArray(obj.extraPlugins))
		|| (Boolean(obj.extra_plugins) && !Array.isArray(obj.extra_plugins))
}

function normalizeMcpFields(raw) {
	const mcp = normalizeStringList(raw.mcp)
	const rawMode = raw.mcpMode ?? raw.mcp_mode
	let mcpMode = 'none'
	if (typeof rawMode === 'string' && MCP_MODE_SET.has(rawMode)) {
		mcpMode = rawMode
	} else if (mcp.length > 0) {
		mcpMode = 'allowlist'
	}
	return { mcp, mcpMode }
}

function normalizeSinglePresetObject(raw, fallbackTitle, index) {
	const warnings = []
	const strippedExtraPlugins = hasExtraPluginsField(raw)
	if (strippedExtraPlugins) warnings.push('已自动忽略不安全的 extraPlugins 字段')

	const rawName = typeof raw.name === 'string' && raw.name.trim() !== ''
		? raw.name.trim()
		: (fallbackTitle && fallbackTitle.trim() !== '' ? fallbackTitle.trim() : `新预设 ${index + 1}`)
	const rawDesc = typeof raw.description === 'string' && raw.description.trim() !== ''
		? raw.description.trim()
		: (fallbackTitle && fallbackTitle.trim() !== '' ? fallbackTitle.trim() : rawName)
	const rawPrompt = typeof raw.systemPrompt === 'string'
		? raw.systemPrompt
		: (typeof raw.system_prompt === 'string' ? raw.system_prompt : '')
	const id = slugifyId(raw.id, rawName, fallbackTitle, 'preset')
	const { tools, droppedTools } = filterKnownTools(raw.tools)
	if (droppedTools.length > 0) {
		warnings.push(`已过滤不支持的工具：${droppedTools.join(', ')}`)
	}
	const { mcp, mcpMode } = normalizeMcpFields(raw)
	const preset = {
		id,
		name: rawName,
		description: rawDesc,
		systemPrompt: rawPrompt,
		tools,
		mcpMode,
		enabled: raw.enabled !== false,
	}
	if (mcp.length > 0) preset.mcp = mcp
	if (typeof raw.model === 'string' && raw.model.trim() !== '') preset.model = raw.model.trim()
	const effort = raw.reasoningEffort ?? raw.reasoning_effort
	if (typeof effort === 'string' && effort.trim() !== '') preset.reasoningEffort = effort.trim()
	const skills = normalizeStringList(raw.skills)
	if (skills.length > 0) preset.skills = skills
	const skillsMode = raw.skillsMode ?? raw.skills_mode
	if (typeof skillsMode === 'string' && SKILLS_MODE_SET.has(skillsMode)) preset.skillsMode = skillsMode
	const tags = normalizeStringList(raw.tags).map((t) => t.toLowerCase())
	if (tags.length > 0) preset.tags = tags
	const runtimeCtx = raw.runtimeContext ?? raw.runtime_context
	if (typeof runtimeCtx === 'string' && RUNTIME_CONTEXT_SET.has(runtimeCtx)) preset.runtimeContext = runtimeCtx
	const personaMode = raw.personaMode ?? raw.persona_mode
	if (typeof personaMode === 'string' && PERSONA_MODE_SET.has(personaMode)) preset.personaMode = personaMode
	if (typeof raw.compaction === 'string' && COMPACTION_MODE_SET.has(raw.compaction)) preset.compaction = raw.compaction
	const timeContext = normalizeOptionalBool(raw.timeContext ?? raw.time_context)
	if (timeContext !== undefined) preset.timeContext = timeContext
	const subagentControl = normalizeOptionalBool(raw.subagentControl ?? raw.subagent_control)
	if (subagentControl !== undefined) preset.subagentControl = subagentControl
	const loadInstr = normalizeLoadInstructions(raw.loadProjectInstructions ?? raw.load_project_instructions)
	if (loadInstr !== undefined) preset.loadProjectInstructions = loadInstr
	const timeoutMs = normalizeTimeoutMs(raw.timeoutMs ?? raw.timeout_ms)
	if (timeoutMs !== undefined) preset.timeoutMs = timeoutMs

	return {
		kind: 'preset',
		preset,
		droppedTools,
		strippedExtraPlugins,
		warnings,
	}
}

function normalizeTeamMemberObject(raw, idx, mode) {
	const strippedExtraPlugins = hasExtraPluginsField(raw)
	const rawMemberId = typeof raw.memberId === 'string'
		? raw.memberId.trim()
		: (typeof raw.member_id === 'string' ? raw.member_id.trim() : '')
	const memberId = SAFE_MEMBER_ID_PATTERN.test(rawMemberId) ? rawMemberId : `m${idx + 1}`
	const name = typeof raw.name === 'string' && raw.name.trim() !== ''
		? raw.name.trim()
		: (typeof raw.alias === 'string' && raw.alias.trim() !== '' ? raw.alias.trim() : `成员 ${idx + 1}`)
	const systemPrompt = typeof raw.systemPrompt === 'string'
		? raw.systemPrompt
		: (typeof raw.system_prompt === 'string' ? raw.system_prompt : '')
	const { tools, droppedTools } = filterKnownTools(raw.tools)
	const { mcp, mcpMode } = normalizeMcpFields(raw)
	const rawStage = Number(raw.stage)
	const stage = mode === 'staged' && Number.isInteger(rawStage) && rawStage >= 1 && rawStage <= 20 ? rawStage : 1

	const member = {
		memberId,
		name,
		systemPrompt,
		tools,
		mcpMode,
		enabled: raw.enabled !== false,
		stage,
	}
	if (typeof raw.description === 'string' && raw.description.trim() !== '') member.description = raw.description.trim()
	if (mcp.length > 0) member.mcp = mcp
	if (typeof raw.model === 'string' && raw.model.trim() !== '') member.model = raw.model.trim()
	const effort = raw.reasoningEffort ?? raw.reasoning_effort
	if (typeof effort === 'string' && effort.trim() !== '') member.reasoningEffort = effort.trim()
	const skills = normalizeStringList(raw.skills)
	if (skills.length > 0) member.skills = skills
	const skillsMode = raw.skillsMode ?? raw.skills_mode
	if (typeof skillsMode === 'string' && SKILLS_MODE_SET.has(skillsMode)) member.skillsMode = skillsMode
	const runtimeCtx = raw.runtimeContext ?? raw.runtime_context
	if (typeof runtimeCtx === 'string' && RUNTIME_CONTEXT_SET.has(runtimeCtx)) member.runtimeContext = runtimeCtx
	const personaMode = raw.personaMode ?? raw.persona_mode
	if (typeof personaMode === 'string' && PERSONA_MODE_SET.has(personaMode)) member.personaMode = personaMode
	if (typeof raw.compaction === 'string' && COMPACTION_MODE_SET.has(raw.compaction)) member.compaction = raw.compaction
	const timeContext = normalizeOptionalBool(raw.timeContext ?? raw.time_context)
	if (timeContext !== undefined) member.timeContext = timeContext
	const subagentControl = normalizeOptionalBool(raw.subagentControl ?? raw.subagent_control)
	if (subagentControl !== undefined) member.subagentControl = subagentControl
	const loadInstr = normalizeLoadInstructions(raw.loadProjectInstructions ?? raw.load_project_instructions)
	if (loadInstr !== undefined) member.loadProjectInstructions = loadInstr
	const timeoutMs = normalizeTimeoutMs(raw.timeoutMs ?? raw.timeout_ms)
	if (timeoutMs !== undefined) member.timeoutMs = timeoutMs
	if (typeof raw.alias === 'string' && raw.alias.trim() !== '') member.alias = raw.alias.trim()
	const roleInTeam = raw.roleInTeam ?? raw.role_in_team
	if (typeof roleInTeam === 'string' && roleInTeam.trim() !== '') member.roleInTeam = roleInTeam.trim()

	return { member, droppedTools, strippedExtraPlugins }
}

function normalizeSingleTeamObject(raw, fallbackTitle, index) {
	const warnings = []
	let strippedExtraPlugins = hasExtraPluginsField(raw)
	const mode = typeof raw.mode === 'string' && TEAM_MODE_SET.has(raw.mode) ? raw.mode : 'parallel'
	const rawName = typeof raw.name === 'string' && raw.name.trim() !== ''
		? raw.name.trim()
		: (fallbackTitle && fallbackTitle.trim() !== '' ? fallbackTitle.trim() : `新团队 ${index + 1}`)
	const rawDesc = typeof raw.description === 'string' && raw.description.trim() !== ''
		? raw.description.trim()
		: (fallbackTitle && fallbackTitle.trim() !== '' ? fallbackTitle.trim() : rawName)
	const id = slugifyId(raw.id, rawName, fallbackTitle, 'team')
	const rawMembers = Array.isArray(raw.members) ? raw.members.filter(isPlainObject) : []
	if (rawMembers.length === 0) return null

	const members = []
	const droppedSet = new Set()
	const usedIds = new Set()
	for (let i = 0; i < rawMembers.length; i++) {
		const norm = normalizeTeamMemberObject(rawMembers[i], i, mode)
		if (norm.strippedExtraPlugins) strippedExtraPlugins = true
		for (const tool of norm.droppedTools) droppedSet.add(tool)
		let mid = norm.member.memberId
		if (usedIds.has(mid)) {
			let seq = i + 1
			while (usedIds.has(`m${seq}`)) seq++
			mid = `m${seq}`
			norm.member.memberId = mid
		}
		usedIds.add(mid)
		members.push(norm.member)
	}
	const droppedTools = [...droppedSet]
	if (strippedExtraPlugins) warnings.push('已自动忽略不安全的 extraPlugins 字段')
	if (droppedTools.length > 0) warnings.push(`已过滤不支持的工具：${droppedTools.join(', ')}`)

	const team = {
		id,
		name: rawName,
		description: rawDesc,
		mode,
		enabled: raw.enabled !== false,
		members,
	}
	if (typeof raw.notes === 'string' && raw.notes.trim() !== '') team.notes = raw.notes.trim()

	return {
		kind: 'team',
		team,
		droppedTools,
		strippedExtraPlugins,
		warnings,
	}
}

const SOURCE_META_KINDS = new Set(['bundled', 'custom'])

function extractSourceMeta(entry) {
	if (!isPlainObject(entry) || !isPlainObject(entry.sourceMeta)) return undefined
	const raw = entry.sourceMeta
	const kind = typeof raw.kind === 'string' && SOURCE_META_KINDS.has(raw.kind) ? raw.kind : null
	if (!kind) return undefined
	const meta = { kind }
	if (typeof raw.templateId === 'string' && raw.templateId.trim() !== '') meta.templateId = raw.templateId.trim()
	return meta
}

function normalizeCandidateItem(entry, fallbackTitle, index) {
	if (!isPlainObject(entry)) return null
	const sourceMeta = extractSourceMeta(entry)
	let norm = null
	if (entry.kind === 'team' || isPlainObject(entry.team)) {
		const target = isPlainObject(entry.team) ? entry.team : entry
		norm = normalizeSingleTeamObject(target, fallbackTitle, index)
	} else if (entry.kind === 'preset' || isPlainObject(entry.preset)) {
		const target = isPlainObject(entry.preset) ? entry.preset : entry
		if (!hasAnyPresetKey(target)) return null
		norm = normalizeSinglePresetObject(target, fallbackTitle, index)
	} else if (Array.isArray(entry.members)) {
		norm = normalizeSingleTeamObject(entry, fallbackTitle, index)
	} else if (hasAnyPresetKey(entry)) {
		norm = normalizeSinglePresetObject(entry, fallbackTitle, index)
	}
	if (!norm) return null
	if (sourceMeta) norm.sourceMeta = sourceMeta
	return norm
}

/**
 * 宽容解析 action-card 的 `details`（M16）：
 * - 支持 `{ candidates: [...] }` 或单候选对象（`kind: 'preset'|'team'`、`preset`/`team` 字段或扁平字段）；
 * - 候选最多保留前 3 个并标记 `truncated`；
 * - 缺省字段自动补全、过滤非法工具到 `droppedTools`、严格剥离 `extraPlugins`。
 */
export function normalizePresetCardDraft(rawDetails, fallbackTitle = '') {
	if (!isPlainObject(rawDetails)) {
		return { candidates: [], truncated: false, totalCandidates: 0, warnings: ['details 不是有效对象'] }
	}
	const title = typeof fallbackTitle === 'string' ? fallbackTitle.trim() : ''
	let rawList
	if (Array.isArray(rawDetails.candidates)) {
		rawList = rawDetails.candidates
	} else {
		rawList = [rawDetails]
	}
	const totalCandidates = rawList.length
	const truncated = totalCandidates > PRESET_ACTION_CARD_MAX_CANDIDATES
	const candidates = []
	const warnings = []
	for (let i = 0; i < rawList.length && candidates.length < PRESET_ACTION_CARD_MAX_CANDIDATES; i++) {
		const norm = normalizeCandidateItem(rawList[i], title, i)
		if (norm) candidates.push(norm)
	}
	if (truncated) warnings.push(`候选方案超过 ${PRESET_ACTION_CARD_MAX_CANDIDATES} 个，仅保留前 ${PRESET_ACTION_CARD_MAX_CANDIDATES} 个`)
	return { candidates, truncated, totalCandidates, warnings }
}

/** 白名单构造待校验单预设对象，严禁放行 `extraPlugins`。 */
function pickSanitizedPreset(raw) {
	if (!isPlainObject(raw)) return null
	const out = {}
	for (const key of [
		'id', 'name', 'description', 'systemPrompt', 'model', 'reasoningEffort',
		'tools', 'enabled', 'runtimeContext', 'personaMode', 'tags',
		'mcp', 'mcpMode', 'skills', 'skillsMode', 'pinned',
		'compaction', 'timeContext', 'subagentControl',
		'loadProjectInstructions', 'timeoutMs',
	]) {
		if (Object.hasOwn(raw, key) && raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
			out[key] = raw[key]
		}
	}
	// 显式处理允许空数组/false 的字段
	if (Array.isArray(raw.tools)) out.tools = raw.tools
	if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled
	if (typeof raw.timeContext === 'boolean') out.timeContext = raw.timeContext
	if (typeof raw.subagentControl === 'boolean') out.subagentControl = raw.subagentControl
	if (raw.loadProjectInstructions === false) out.loadProjectInstructions = false
	// 如果 mcp 存在但未指明 mcpMode，默认按 allowlist；否则默认 none（最小权限）。
	if (out.mcpMode === undefined) {
		out.mcpMode = Array.isArray(out.mcp) && out.mcp.length > 0 ? 'allowlist' : 'none'
	}
	// 若明确是 empty mcp，不把空数组传进 mcp 以免冗余
	if (Array.isArray(out.mcp) && out.mcp.length === 0) delete out.mcp
	return out
}

/** 白名单构造待校验团队对象，逐成员严禁放行 `extraPlugins`。 */
function pickSanitizedTeam(raw) {
	if (!isPlainObject(raw)) return null
	const out = {}
	for (const key of ['id', 'name', 'description', 'mode', 'notes', 'enabled']) {
		if (Object.hasOwn(raw, key) && raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
			out[key] = raw[key]
		}
	}
	if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled
	if (!Array.isArray(raw.members)) return null
	out.members = raw.members.map((m) => {
		if (!isPlainObject(m)) return m
		const clean = {}
		for (const key of [
			'memberId', 'name', 'description', 'systemPrompt', 'tools', 'model',
			'reasoningEffort', 'skills', 'skillsMode', 'mcp', 'mcpMode', 'runtimeContext', 'personaMode',
			'compaction', 'timeContext', 'subagentControl', 'loadProjectInstructions',
			'timeoutMs', 'enabled', 'stage', 'alias', 'roleInTeam', 'writeScopes', 'sourcePresetId',
		]) {
			if (Object.hasOwn(m, key) && m[key] !== undefined && m[key] !== null && m[key] !== '') {
				clean[key] = m[key]
			}
		}
		if (Array.isArray(m.tools)) clean.tools = m.tools
		if (typeof m.enabled === 'boolean') clean.enabled = m.enabled
		if (typeof m.timeContext === 'boolean') clean.timeContext = m.timeContext
		if (typeof m.subagentControl === 'boolean') clean.subagentControl = m.subagentControl
		if (m.loadProjectInstructions === false) clean.loadProjectInstructions = false
		if (clean.mcpMode === undefined) {
			clean.mcpMode = Array.isArray(clean.mcp) && clean.mcp.length > 0 ? 'allowlist' : 'none'
		}
		if (Array.isArray(clean.mcp) && clean.mcp.length === 0) delete clean.mcp
		return clean
	})
	return out
}

function extractDraftCandidate(rawDraft) {
	if (!isPlainObject(rawDraft)) return null
	if (rawDraft.kind === 'team' || isPlainObject(rawDraft.team)) {
		const target = isPlainObject(rawDraft.team) ? rawDraft.team : rawDraft
		return { entryType: 'team', raw: target }
	}
	if (rawDraft.kind === 'preset' || isPlainObject(rawDraft.preset)) {
		const target = isPlainObject(rawDraft.preset) ? rawDraft.preset : rawDraft
		return { entryType: 'preset', raw: target }
	}
	if (Array.isArray(rawDraft.members)) return { entryType: 'team', raw: rawDraft }
	if (hasAnyPresetKey(rawDraft)) return { entryType: 'preset', raw: rawDraft }
	return null
}

function readDecision(actionCards, session, cardId) {
	try {
		const view = typeof actionCards.view === 'function' ? actionCards.view(session) : null
		const decisions = view && isPlainObject(view.decisions) ? view.decisions : null
		if (!decisions || !Object.hasOwn(decisions, cardId)) return undefined
		return decisions[cardId]
	} catch {
		return undefined
	}
}

function makeConflictError() {
	const err = new Error('id-conflict')
	err.code = 'id-conflict'
	return err
}

function makeModifiedError() {
	const err = new Error('modified-after-create')
	err.code = 'modified-after-create'
	return err
}

/**
 * 向 Host `scope.actionCards` 注册 `dsh_agent_presets_create` 卡片类型。
 *
 * @param scope - 注入了 `actionCards` 的 Cordis 作用域。
 * @param deps - `{ readPresets, writePresets, readTeams, writeTeams, logger? }`。
 * @returns 注销函数。
 */
export function registerPresetActionCard(scope, deps) {
	const actionCards = scope?.actionCards
	if (!actionCards || typeof actionCards.register !== 'function') return () => {}

	const readPresets = typeof deps?.readPresets === 'function' ? deps.readPresets : () => []
	const readTeams = typeof deps?.readTeams === 'function' ? deps.readTeams : () => []
	const writePresets = deps?.writePresets
	const writeTeams = deps?.writeTeams

	const detailsSchema = {
		safeParse(input) {
			return isPlainObject(input)
				? { success: true, data: input }
				: { success: false, error: new Error('details must be a plain object') }
		},
	}

	const kind = {
		action: PRESET_ACTION_CARD_ACTION,
		details: detailsSchema,
		verbs: {
			confirm: { global: true, writes: true },
			undo: { global: true, writes: true },
		},
		openPhases: [],
		statusFields: PRESET_ACTION_CARD_STATUS_FIELDS,
		statusGuidance: PRESET_ACTION_CARD_STATUS_GUIDANCE,

		async reconcile(agent, proposal) {
			const decision = readDecision(actionCards, agent?.session, proposal.cardId)
			if (!decision || decision.phase !== 'created') return
			const data = isPlainObject(decision.data) ? decision.data : {}
			const presetId = typeof data.presetId === 'string' ? data.presetId : ''
			const entryType = data.entryType === 'team' ? 'team' : 'preset'
			const name = typeof data.name === 'string' ? data.name : presetId
			if (!presetId) return
			const list = entryType === 'team' ? readTeams() : readPresets()
			const exists = Array.isArray(list) && list.some((item) => item && item.id === presetId)
			if (!exists && typeof actionCards.record === 'function') {
				actionCards.record(agent, {
					cardId: proposal.cardId,
					action: PRESET_ACTION_CARD_ACTION,
					phase: 'undone',
					data: stripUndefinedDeep({ presetId, entryType, name, reason: 'deleted-external' }),
				})
			}
		},

		async act(agent, proposal, verb, payload) {
			const decision = readDecision(actionCards, agent?.session, proposal.cardId)

			if (verb === 'confirm') {
				// 1. 幂等检查：宿主 perform 仅自动拦 dismissed，必须自己拦已 created。
				if (decision?.phase === 'created') {
					return { status: 'settled', decision }
				}

				// 2. 载荷体积上限检查（M19：<= 128KB UTF-8）。
				if (payload !== undefined) {
					let serialized
					try {
						serialized = JSON.stringify(payload)
					} catch {
						return { status: 'refused', reason: 'invalid-draft' }
					}
					if (typeof serialized === 'string' && Buffer.byteLength(serialized, 'utf8') > PRESET_ACTION_CARD_MAX_PAYLOAD_BYTES) {
						return { status: 'refused', reason: 'payload-too-large' }
					}
				}

				// 3. 草案来源：优先 payload.draft，缺失才回退 proposal.details 归一化首候选。
				let extracted = null
				if (payload && Object.hasOwn(payload, 'draft') && payload.draft !== undefined) {
					extracted = extractDraftCandidate(payload.draft)
				} else {
					const fallback = normalizePresetCardDraft(proposal.details, proposal.title).candidates[0]
					if (fallback) extracted = extractDraftCandidate(fallback)
				}
				if (!extracted) return { status: 'refused', reason: 'invalid-draft' }

				const { entryType } = extracted
				const overwrite = payload?.overwrite === true
				const confirmHighRisk = payload?.confirmHighRisk === true

				// 4. 白名单清洗（严格排除 extraPlugins）+ 强校验 + 安全审计。
				let validatedValue
				if (entryType === 'team') {
					const sanitized = pickSanitizedTeam(extracted.raw)
					if (!sanitized) return { status: 'refused', reason: 'validation-failed' }
					const checked = validateTeam(sanitized, new Set())
					if (checked.issues || !checked.value) return { status: 'refused', reason: 'validation-failed' }
					const sec = auditTeamSecurity(checked.value)
					if (sec.risk === 'high' && !confirmHighRisk) {
						return { status: 'refused', reason: 'high-risk-review-required' }
					}
					validatedValue = checked.value
				} else {
					const sanitized = pickSanitizedPreset(extracted.raw)
					if (!sanitized) return { status: 'refused', reason: 'validation-failed' }
					const checked = validatePreset(sanitized, new Set())
					if (checked.issues || !checked.value) return { status: 'refused', reason: 'validation-failed' }
					const sec = auditPresetSecurity(checked.value)
					if (sec.risk === 'high' && !confirmHighRisk) {
						return { status: 'refused', reason: 'high-risk-review-required' }
					}
					validatedValue = checked.value
				}

				// 5. 重名检查（绝不静默 -2 改名，保持卡片可编辑）。
				const currentList = entryType === 'team' ? readTeams() : readPresets()
				const hasConflict = Array.isArray(currentList) && currentList.some((item) => item && item.id === validatedValue.id)
				if (hasConflict && !overwrite) {
					return { status: 'refused', reason: 'id-conflict' }
				}

				// 6. 落盘写存储（团队内嵌成员绝不写进单预设列表）。
				const writer = entryType === 'team' ? writeTeams : writePresets
				if (typeof writer !== 'function') {
					return { status: 'refused', reason: 'unavailable' }
				}
				try {
					let isReplacing = hasConflict
					await writer((current) => {
						const list = Array.isArray(current) ? current : []
						const idx = list.findIndex((item) => item && item.id === validatedValue.id)
						if (idx >= 0) {
							if (!overwrite) throw makeConflictError()
							isReplacing = true
							const next = list.slice()
							next[idx] = validatedValue
							return next
						}
						isReplacing = false
						return [...list, validatedValue]
					}, isReplacing ? undefined : { scopeOverrides: { [validatedValue.id]: 'user' } })
				} catch (error) {
					if (error?.code === 'id-conflict') {
						return { status: 'refused', reason: 'id-conflict' }
					}
					deps?.logger?.warn?.(`agent-presets: action card confirm 写入失败：${String(error?.message ?? error)}`)
					return { status: 'refused', reason: 'write-failed' }
				}

				const fingerprint = computeDraftFingerprint(entryType, validatedValue)
				const nextDecision = {
					cardId: proposal.cardId,
					action: PRESET_ACTION_CARD_ACTION,
					phase: 'created',
					data: stripUndefinedDeep({
						presetId: validatedValue.id,
						entryType,
						name: validatedValue.name,
						fingerprint,
					}),
				}
				actionCards.record(agent, nextDecision)
				return { status: 'settled', decision: nextDecision }
			}

			if (verb === 'undo') {
				if (decision?.phase === 'undone') {
					return { status: 'settled', decision }
				}
				if (decision?.phase !== 'created') {
					return { status: 'refused', reason: 'not-created' }
				}
				const data = isPlainObject(decision.data) ? decision.data : {}
				const presetId = typeof data.presetId === 'string' ? data.presetId : ''
				const entryType = data.entryType === 'team' ? 'team' : 'preset'
				const name = typeof data.name === 'string' ? data.name : presetId
				const expectedFingerprint = typeof data.fingerprint === 'string' ? data.fingerprint : ''
				if (!presetId) return { status: 'refused', reason: 'not-created' }

				const currentList = entryType === 'team' ? readTeams() : readPresets()
				const existing = Array.isArray(currentList) ? currentList.find((item) => item && item.id === presetId) : null
				if (!existing) {
					const goneDecision = {
						cardId: proposal.cardId,
						action: PRESET_ACTION_CARD_ACTION,
						phase: 'undone',
						data: stripUndefinedDeep({ presetId, entryType, name, reason: 'deleted-external' }),
					}
					actionCards.record(agent, goneDecision)
					return { status: 'settled', decision: goneDecision }
				}
				if (!expectedFingerprint || computeDraftFingerprint(entryType, existing) !== expectedFingerprint) {
					return { status: 'refused', reason: 'modified-after-create' }
				}

				const writer = entryType === 'team' ? writeTeams : writePresets
				if (typeof writer !== 'function') {
					return { status: 'refused', reason: 'unavailable' }
				}
				let alreadyRemoved = false
				try {
					await writer((current) => {
						const list = Array.isArray(current) ? current : []
						const live = list.find((item) => item && item.id === presetId)
						if (!live) {
							alreadyRemoved = true
							return list
						}
						if (computeDraftFingerprint(entryType, live) !== expectedFingerprint) {
							throw makeModifiedError()
						}
						return list.filter((item) => !item || item.id !== presetId)
					})
				} catch (error) {
					if (error?.code === 'modified-after-create') {
						return { status: 'refused', reason: 'modified-after-create' }
					}
					deps?.logger?.warn?.(`agent-presets: action card undo 删除失败：${String(error?.message ?? error)}`)
					return { status: 'refused', reason: 'write-failed' }
				}

				const undoneDecision = {
					cardId: proposal.cardId,
					action: PRESET_ACTION_CARD_ACTION,
					phase: 'undone',
					data: stripUndefinedDeep({
						presetId,
						entryType,
						name,
						reason: alreadyRemoved ? 'deleted-external' : 'user-undo',
					}),
				}
				actionCards.record(agent, undoneDecision)
				return { status: 'settled', decision: undoneDecision }
			}

			return { status: 'refused', reason: 'unavailable' }
		},
	}

	const off = actionCards.register(kind)
	return typeof off === 'function' ? off : () => {}
}
