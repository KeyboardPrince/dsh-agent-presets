/**
 * 预设智能体团队（Preset Teams）引擎。
 *
 * 团队成员是自包含的内嵌成员快照：成员定义（systemPrompt / tools / model 等）
 * 直接存在团队定义里，不再依赖子智能体预设表（legacy presetId 引用会在加载时迁移）。
 * - 支持「同时并行（parallel）」与「分阶段推进（staged，1/2/3 波次）」；
 * - 派发全队时自动注入极简队友边界上下文，防止多智能体重复劳动或互相覆盖文件；
 * - 提供删除前引用检查、成员健康诊断与旧版 `_workflows.json` 无损迁移。
 *
 * @module dsh-agent-presets/teams
 */

import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import {
	COMPACTION_MODES,
	KNOWN_TOOLS,
	MAX_TIMEOUT_MS,
	MCP_MODES,
	PERSONA_MODES,
	RUNTIME_CONTEXT_MODES,
	SKILLS_MODES,
} from './config.js'
import { renderTemplate } from './template.js'
import { stableStringify } from './utils.js'

const ID_PATTERN = /^[a-z][a-z0-9-]*$/
const SAFE_MEMBER_ID = /^[A-Za-z0-9._-]+$/
const HASH_PATTERN = /^[0-9a-f]{8,64}$/i
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/
const TOOL_NAME_SET = new Set(KNOWN_TOOLS)
const RUNTIME_CONTEXT_SET = new Set(RUNTIME_CONTEXT_MODES)
const PERSONA_MODE_SET = new Set(PERSONA_MODES)
const MCP_MODE_SET = new Set(MCP_MODES)
const COMPACTION_MODE_SET = new Set(COMPACTION_MODES)
const SKILLS_MODE_SET = new Set(SKILLS_MODES)

/** 视为带写或终端执行能力的工具集合（用于并行写冲突告警）。 */
export const WRITE_OR_SHELL_TOOLS = new Set(['write', 'edit', 'apply_patch', 'pwsh', 'bash'])

/** 计算源预设漂移哈希的核心配置字段清单（不包含启停状态 enabled 或置顶 pinned）。 */
export const PRESET_SOURCE_HASH_FIELDS = [
	'name', 'description', 'systemPrompt', 'tools', 'model',
	'reasoningEffort', 'skills', 'skillsMode', 'mcp', 'mcpMode',
	'runtimeContext', 'personaMode', 'compaction', 'timeContext',
	'subagentControl', 'loadProjectInstructions', 'timeoutMs', 'extraPlugins',
]

function normalizeFieldForSourceHash(value) {
	if (value === undefined || value === null || value === '') return undefined
	if (Array.isArray(value)) return value.length > 0 ? value : undefined
	return value
}

/**
 * 计算源预设核心配置的稳定短 SHA-256（前 16 位 hex），用于团队成员源漂移检测。
 *
 * @param preset - 预设对象或含核心字段的成员对象。
 * @returns 16 位小写十六进制哈希字符串。
 */
export function computePresetSourceHash(preset) {
	const core = {}
	if (preset && typeof preset === 'object') {
		for (const key of PRESET_SOURCE_HASH_FIELDS) {
			const val = normalizeFieldForSourceHash(preset[key])
			if (val !== undefined) core[key] = val
		}
	}
	return createHash('sha256').update(stableStringify(core)).digest('hex').slice(0, 16)
}

/** 比对内嵌团队成员与源预设核心字段差异，返回差异字段名数组（如 `['systemPrompt', 'tools']`）。 */
export function diffMemberWithSourcePreset(member, sourcePreset) {
	const diff = []
	for (const key of PRESET_SOURCE_HASH_FIELDS) {
		const mv = normalizeFieldForSourceHash(member?.[key])
		const sv = normalizeFieldForSourceHash(sourcePreset?.[key])
		if (stableStringify(mv) !== stableStringify(sv)) diff.push(key)
	}
	return diff
}

/** 校验并规范化咨询性写范围前缀（严禁绝对路径、`..` 段与控制字符，对齐原生 dsh-tool-agent-team 语义）。 */
export function validateWriteScopes(raw, label = 'writeScopes') {
	if (!Array.isArray(raw)) {
		return { ok: false, message: `${label} 必须是字符串数组` }
	}
	const out = []
	const seen = new Set()
	for (let i = 0; i < raw.length; i++) {
		const item = raw[i]
		if (typeof item !== 'string') {
			return { ok: false, message: `${label}[${i}] 必须是字符串` }
		}
		const trimmed = item.trim()
		if (trimmed === '') {
			return { ok: false, message: `${label} 不能包含空字符串` }
		}
		if (CONTROL_CHAR_RE.test(trimmed)) {
			return { ok: false, message: `${label}[${i}] 不能包含控制字符` }
		}
		if (isAbsolute(trimmed) || /^[A-Za-z]:/.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
			return { ok: false, message: `${label} 严禁绝对路径：${JSON.stringify(trimmed)}` }
		}
		const posix = trimmed.replace(/\\/g, '/')
		const segments = posix.split('/').filter((seg) => seg !== '' && seg !== '.')
		if (segments.some((seg) => seg === '..')) {
			return { ok: false, message: `${label} 严禁包含 ".." 路径段：${JSON.stringify(trimmed)}` }
		}
		const normalized = segments.length > 0 ? segments.join('/') : '.'
		if (!seen.has(normalized)) {
			seen.add(normalized)
			out.push(normalized)
		}
	}
	return { ok: true, value: out }
}

/** 校验可选交接参考文件清单（非空字符串数组、去空白、去重、拒绝控制字符）。 */
export function validateHandoffFiles(raw) {
	if (!Array.isArray(raw) || raw.length === 0) {
		return { ok: false, message: 'handoff_files 必须是非空字符串数组' }
	}
	const out = []
	const seen = new Set()
	for (let i = 0; i < raw.length; i++) {
		const item = raw[i]
		if (typeof item !== 'string') {
			return { ok: false, message: `handoff_files[${i}] 必须是字符串` }
		}
		if (CONTROL_CHAR_RE.test(item)) {
			return { ok: false, message: `handoff_files[${i}] 不能包含控制字符` }
		}
		const trimmed = item.trim()
		if (trimmed === '') {
			return { ok: false, message: `handoff_files[${i}] 不能为空白` }
		}
		if (!seen.has(trimmed)) {
			seen.add(trimmed)
			out.push(trimmed)
		}
	}
	return { ok: true, value: out }
}

function scopePrefixKey(raw) {
	const posix = String(raw || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
	if (!posix || posix === '.') return '.'
	const parts = posix.split('/')
	const staticParts = []
	for (const part of parts) {
		if (!part || part === '.') continue
		if (part.includes('*') || part.includes('?')) break
		staticParts.push(part.toLowerCase())
	}
	return staticParts.length > 0 ? staticParts.join('/') : '.'
}

/**
 * 判断两个咨询性 `writeScopes` 声明是否存在包含/重叠关系。
 * 任一方为空/未声明时视为覆盖整个工作区，返回重叠。
 */
export function writeScopesOverlap(scopesA, scopesB) {
	const aList = Array.isArray(scopesA) ? scopesA.filter((s) => typeof s === 'string' && s.trim() !== '') : []
	const bList = Array.isArray(scopesB) ? scopesB.filter((s) => typeof s === 'string' && s.trim() !== '') : []
	if (aList.length === 0 || bList.length === 0) {
		return { overlaps: true, reason: 'undeclared', pairs: [] }
	}
	const pairs = []
	for (const aRaw of aList) {
		const a = scopePrefixKey(aRaw)
		for (const bRaw of bList) {
			const b = scopePrefixKey(bRaw)
			if (a === '.' || b === '.' || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)) {
				pairs.push(`${aRaw} ↔ ${bRaw}`)
			}
		}
	}
	return pairs.length > 0
		? { overlaps: true, reason: 'overlap', pairs }
		: { overlaps: false, reason: 'disjoint', pairs: [] }
}

/**
 * 检测同波次内 ≥2 个带写/终端工具成员的并行写冲突（咨询性告警，非文件锁）。
 *
 * @param team - 团队定义。
 * @param options - 可选 `{ stage?: number }`；指定时仅检测该波次。
 * @returns 告警对象数组。
 */
export function detectParallelWriteConflicts(team, options = {}) {
	const members = Array.isArray(team?.members) ? team.members : []
	const staged = team?.mode === 'staged'
	const byStage = new Map()
	for (const m of members) {
		if (!m || m.enabled === false || m.degraded === true) continue
		const stage = staged ? (m.stage || 1) : 1
		if (options.stage !== undefined && stage !== Number(options.stage)) continue
		let list = byStage.get(stage)
		if (!list) {
			list = []
			byStage.set(stage, list)
		}
		list.push(m)
	}
	const conflicts = []
	const stages = [...byStage.keys()].sort((a, b) => a - b)
	for (const stage of stages) {
		const writers = byStage.get(stage).filter((m) =>
			Array.isArray(m.tools) && m.tools.some((t) => WRITE_OR_SHELL_TOOLS.has(t)))
		if (writers.length < 2) continue
		for (let i = 0; i < writers.length; i++) {
			for (let j = i + 1; j < writers.length; j++) {
				const a = writers[i]
				const b = writers[j]
				const check = writeScopesOverlap(a.writeScopes, b.writeScopes)
				if (!check.overlaps) continue
				const nameA = a.alias || a.name || a.memberId
				const nameB = b.alias || b.name || b.memberId
				const waveLabel = staged ? `阶段 ${stage}` : '并行波次'
				const detail = check.reason === 'undeclared'
					? '至少一方未声明 writeScopes'
					: `重叠路径：${check.pairs.slice(0, 3).join('、')}`
				conflicts.push({
					stage,
					reason: check.reason,
					members: [a.memberId, b.memberId],
					memberNames: [nameA, nameB],
					pairs: check.pairs,
					message: `并行写冲突告警（咨询性 writeScopes，非文件锁）：${waveLabel}中 [${nameA}] 与 [${nameB}] 同时具备写/终端权限（${detail}）。`,
				})
			}
		}
	}
	return conflicts
}

/** 允许的团队协作模式：parallel 同时并行，staged 分阶段推进。 */
export const TEAM_MODES = ['parallel', 'staged']
const TEAM_MODE_SET = new Set(TEAM_MODES)

/** 将可选的内嵌成员字段（与 validatePreset 同规则）归一化到 out。 */
function assignOptionalMemberFields(raw, out, issues, at) {
	if (raw.description !== undefined && raw.description !== null && raw.description !== '') {
		if (typeof raw.description !== 'string') issues.push({ message: `${at}的 description 必须是字符串` })
		else if (raw.description.trim() !== '') out.description = raw.description.trim()
	}

	if (raw.model !== undefined && raw.model !== null && raw.model !== '') {
		if (typeof raw.model !== 'string') {
			issues.push({ message: `${at}的 model 必须是 "provider/model" 形式的字符串` })
		} else {
			const slash = raw.model.indexOf('/')
			const provider = slash < 0 ? '' : raw.model.slice(0, slash).trim()
			const modelName = slash < 0 ? '' : raw.model.slice(slash + 1).trim()
			if (provider === '' || modelName === '') {
				issues.push({ message: `${at}的 model ${JSON.stringify(raw.model)} 必须是 "provider/model"，两段都不能为空` })
			} else {
				out.model = `${provider}/${modelName}`
			}
		}
	}

	if (raw.reasoningEffort !== undefined && raw.reasoningEffort !== null && raw.reasoningEffort !== '') {
		if (typeof raw.reasoningEffort !== 'string' || raw.reasoningEffort.trim() === '') {
			issues.push({ message: `${at}的 reasoningEffort 必须是非空字符串` })
		} else {
			out.reasoningEffort = raw.reasoningEffort.trim()
		}
	}

	if (raw.tools !== undefined && raw.tools !== null) {
		if (!Array.isArray(raw.tools) || raw.tools.some((t) => typeof t !== 'string')) {
			issues.push({ message: `${at}的 tools 必须是工具名字符串数组` })
		} else {
			const unknown = raw.tools.filter((t) => !TOOL_NAME_SET.has(t))
			if (unknown.length > 0) {
				issues.push({ message: `${at}的 tools 里有不认识的工具名：${unknown.join(', ')}；可用：${[...TOOL_NAME_SET].join(', ')}` })
			} else {
				out.tools = [...new Set(raw.tools)]
			}
		}
	}

	if (raw.runtimeContext !== undefined && raw.runtimeContext !== null && raw.runtimeContext !== '') {
		if (typeof raw.runtimeContext !== 'string' || !RUNTIME_CONTEXT_SET.has(raw.runtimeContext)) {
			issues.push({ message: `${at}的 runtimeContext 必须是 ${RUNTIME_CONTEXT_MODES.join(' / ')} 之一` })
		} else {
			out.runtimeContext = raw.runtimeContext
		}
	}

	if (raw.personaMode !== undefined && raw.personaMode !== null && raw.personaMode !== '') {
		if (typeof raw.personaMode !== 'string' || !PERSONA_MODE_SET.has(raw.personaMode)) {
			issues.push({ message: `${at}的 personaMode 必须是 ${PERSONA_MODES.join(' / ')} 之一` })
		} else {
			out.personaMode = raw.personaMode
		}
	}

	if (raw.mcp !== undefined && raw.mcp !== null) {
		if (!Array.isArray(raw.mcp) || raw.mcp.some((m) => typeof m !== 'string')) {
			issues.push({ message: `${at}的 mcp 必须是字符串数组` })
		} else {
			const normalized = []
			const mcpSeen = new Set()
			for (const item of raw.mcp) {
				const entry = item.trim()
				if (entry === '' || !/^[A-Za-z0-9._/*:-]+$/.test(entry)) {
					issues.push({ message: `${at}的 mcp 项 ${JSON.stringify(item)} 格式非法` })
					break
				}
				if (!mcpSeen.has(entry)) {
					mcpSeen.add(entry)
					normalized.push(entry)
				}
			}
			if (normalized.length > 0) out.mcp = normalized
		}
	}

	if (raw.mcpMode !== undefined && raw.mcpMode !== null && raw.mcpMode !== '') {
		if (typeof raw.mcpMode !== 'string' || !MCP_MODE_SET.has(raw.mcpMode)) {
			issues.push({ message: `${at}的 mcpMode 必须是 ${MCP_MODES.join(' / ')} 之一` })
		} else {
			out.mcpMode = raw.mcpMode
		}
	}

	if (raw.compaction !== undefined && raw.compaction !== null && raw.compaction !== '') {
		if (typeof raw.compaction !== 'string' || !COMPACTION_MODE_SET.has(raw.compaction)) {
			issues.push({ message: `${at}的 compaction 必须是 ${COMPACTION_MODES.join(' / ')} 之一` })
		} else {
			out.compaction = raw.compaction
		}
	}

	if (raw.timeContext !== undefined && raw.timeContext !== null) {
		if (typeof raw.timeContext !== 'boolean') {
			issues.push({ message: `${at}的 timeContext 必须是布尔值` })
		} else {
			out.timeContext = raw.timeContext
		}
	}

	if (raw.subagentControl !== undefined && raw.subagentControl !== null) {
		if (typeof raw.subagentControl !== 'boolean') {
			issues.push({ message: `${at}的 subagentControl 必须是布尔值` })
		} else {
			out.subagentControl = raw.subagentControl
		}
	}

	if (raw.loadProjectInstructions !== undefined && raw.loadProjectInstructions !== null && raw.loadProjectInstructions !== '') {
		if (raw.loadProjectInstructions === 'auto' || raw.loadProjectInstructions === true || raw.loadProjectInstructions === false) {
			out.loadProjectInstructions = raw.loadProjectInstructions
		} else {
			issues.push({ message: `${at}的 loadProjectInstructions 必须是 "auto" / true / false 之一` })
		}
	}

	if (raw.timeoutMs !== undefined && raw.timeoutMs !== null && raw.timeoutMs !== '') {
		const num = Number(raw.timeoutMs)
		if (!Number.isInteger(num) || num <= 0 || num > MAX_TIMEOUT_MS) {
			issues.push({ message: `${at}的 timeoutMs 必须是 1～${MAX_TIMEOUT_MS} 之间的正整数毫秒` })
		} else {
			out.timeoutMs = num
		}
	}

	if (raw.skills !== undefined && raw.skills !== null) {
		if (!Array.isArray(raw.skills) || raw.skills.some((s) => typeof s !== 'string')) {
			issues.push({ message: `${at}的 skills 必须是字符串数组` })
		} else {
			const normalized = []
			const skillSeen = new Set()
			for (const item of raw.skills) {
				const entry = item.trim()
				if (entry === '' || !/^[A-Za-z0-9._-]+$/.test(entry)) {
					issues.push({ message: `${at}的 skills 项 ${JSON.stringify(item)} 格式非法` })
					break
				}
				if (!skillSeen.has(entry)) {
					skillSeen.add(entry)
					normalized.push(entry)
				}
			}
			if (normalized.length > 0) out.skills = normalized
		}
	}

	if (raw.skillsMode !== undefined && raw.skillsMode !== null && raw.skillsMode !== '') {
		if (typeof raw.skillsMode !== 'string' || !SKILLS_MODE_SET.has(raw.skillsMode)) {
			issues.push({ message: `${at}的 skillsMode 必须是 ${SKILLS_MODES.join(' / ')} 之一` })
		} else {
			out.skillsMode = raw.skillsMode
		}
	}

	if (raw.extraPlugins !== undefined && raw.extraPlugins !== null) {
		if (!Array.isArray(raw.extraPlugins)) {
			issues.push({ message: `${at}的 extraPlugins 必须是插件行对象数组` })
		} else {
			const cleaned = []
			const rowIds = new Set()
			for (const row of raw.extraPlugins) {
				if (!row || typeof row !== 'object' || Array.isArray(row)) {
					issues.push({ message: `${at}的 extraPlugins 每一项必须是对象` })
					break
				}
				const rowId = typeof row.id === 'string' ? row.id.trim() : ''
				const rowName = typeof row.name === 'string' ? row.name.trim() : ''
				if (rowId === '' || rowName === '') {
					issues.push({ message: `${at}的 extraPlugins 每一项必须包含非空字符串 id 与 name` })
					break
				}
				if (rowIds.has(rowId)) {
					issues.push({ message: `${at}的 extraPlugins 中存在重复 id：${rowId}` })
					break
				}
				rowIds.add(rowId)
				const cleanRow = { id: rowId, name: rowName }
				if (row.config !== undefined) {
					if (!row.config || typeof row.config !== 'object' || Array.isArray(row.config)) {
						issues.push({ message: `${at}的 extraPlugins[${rowId}].config 必须是对象` })
						break
					}
					cleanRow.config = row.config
				}
				cleaned.push(cleanRow)
			}
			if (cleaned.length > 0) out.extraPlugins = cleaned
		}
	}
}

/**
 * 校验并规范化单个预设团队对象。
 *
 * @param raw - 原始团队对象（来自面板、AI 工具或磁盘 `.md`）。
 * @param seen - 可选 ID 查重集合。
 * @param options - `{ allowLegacyRef?: boolean }`；仅显式开启时接受无 systemPrompt 的旧版 presetId 引用。
 * @returns `{ value }` 或 `{ issues }`。
 */
export function validateTeam(raw, seen, options = {}) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { issues: [{ message: '预设团队必须是对象' }] }
	}
	const issues = []
	const id = typeof raw.id === 'string' ? raw.id.trim() : ''
	const name = typeof raw.name === 'string' ? raw.name.trim() : ''
	const description = typeof raw.description === 'string' ? raw.description.trim() : ''
	if (!ID_PATTERN.test(id)) {
		issues.push({ message: `团队 id ${JSON.stringify(raw.id)} 必须匹配 ${ID_PATTERN}` })
	} else if (seen instanceof Set) {
		if (seen.has(id)) issues.push({ message: `团队 id ${JSON.stringify(id)} 重复` })
		seen.add(id)
	}
	if (name === '') issues.push({ message: '团队 name 必须是非空字符串' })
	if (description === '') issues.push({ message: '团队 description 必须是非空字符串' })

	let mode = 'parallel'
	if (raw.mode !== undefined && raw.mode !== null && raw.mode !== '') {
		if (typeof raw.mode !== 'string' || !TEAM_MODE_SET.has(raw.mode)) {
			issues.push({ message: `团队 mode 必须是 ${TEAM_MODES.join(' / ')} 之一` })
		} else {
			mode = raw.mode
		}
	}

	let enabled = true
	if (raw.enabled !== undefined && raw.enabled !== null) {
		if (typeof raw.enabled !== 'boolean') issues.push({ message: '团队 enabled 必须是布尔值' })
		else enabled = raw.enabled
	}

	let notes
	if (raw.notes !== undefined && raw.notes !== null && raw.notes !== '') {
		if (typeof raw.notes !== 'string') issues.push({ message: '团队 notes 必须是字符串' })
		else if (raw.notes.trim() !== '') notes = raw.notes.trim()
	}

	if (!Array.isArray(raw.members) || raw.members.length === 0) {
		issues.push({ message: '团队至少需要包含 1 名预设子智能体成员（members）' })
		return { issues }
	}

	const members = []
	const usedMemberIds = new Set()
	for (let i = 0; i < raw.members.length; i++) {
		const m = raw.members[i]
		const at = `成员 ${i + 1}`
		if (!m || typeof m !== 'object' || Array.isArray(m)) {
			issues.push({ message: `${at}必须是对象` })
			continue
		}
		let memberId = typeof m.memberId === 'string'
			? m.memberId.trim()
			: (typeof m.member_id === 'string' ? m.member_id.trim() : '')
		if (memberId !== '' && !SAFE_MEMBER_ID.test(memberId)) {
			issues.push({ message: `${at}的 memberId ${JSON.stringify(memberId)} 格式非法` })
			continue
		}
		if (memberId === '' || usedMemberIds.has(memberId)) {
			let seq = i + 1
			memberId = `m${seq}`
			while (usedMemberIds.has(memberId)) {
				seq++
				memberId = `m${seq}`
			}
		}
		usedMemberIds.add(memberId)

		const rawAlias = typeof m.alias === 'string' ? m.alias.trim() : ''
		const rawRole = typeof m.roleInTeam === 'string'
			? m.roleInTeam.trim()
			: (typeof m.role_in_team === 'string' ? m.role_in_team.trim() : '')

		let stage = 1
		if (m.stage !== undefined && m.stage !== null && m.stage !== '') {
			const num = Number(m.stage)
			if (!Number.isInteger(num) || num < 1 || num > 20) {
				issues.push({ message: `${at}的 stage 必须是 1~20 的整数` })
				continue
			}
			stage = num
		}

		const rawPresetId = typeof m.presetId === 'string'
			? m.presetId
			: (typeof m.preset_id === 'string' ? m.preset_id : '')
		const presetId = rawPresetId.trim()
		const rawSystemPrompt = typeof m.systemPrompt === 'string'
			? m.systemPrompt
			: (typeof m.system_prompt === 'string' ? m.system_prompt : null)
		const hasSystemPrompt = typeof rawSystemPrompt === 'string' && rawSystemPrompt.trim() !== ''
		const isLegacyRef = presetId !== '' && !hasSystemPrompt

		if (isLegacyRef) {
			if (options.allowLegacyRef === true) {
				if (!ID_PATTERN.test(presetId)) {
					issues.push({ message: `${at}的 presetId ${JSON.stringify(rawPresetId)} 格式非法` })
					continue
				}
				const legacyMember = { memberId, presetId, stage: mode === 'staged' ? stage : 1 }
				if (rawAlias !== '') legacyMember.alias = rawAlias
				if (rawRole !== '') legacyMember.roleInTeam = rawRole
				members.push(legacyMember)
				continue
			}
			issues.push({ message: `${at}是旧版 presetId 引用且没有 systemPrompt；请先迁移为内嵌成员` })
			continue
		}

		const memberName = typeof m.name === 'string' ? m.name.trim() : ''
		if (memberName === '') issues.push({ message: `${at}的 name 必须是非空字符串` })

		if (rawSystemPrompt === null) {
			issues.push({ message: `${at}的 systemPrompt 必须是字符串` })
		} else if (!hasSystemPrompt && m.degraded !== true) {
			issues.push({ message: `${at}的 systemPrompt 必须是非空字符串` })
		}

		const optional = {}
		assignOptionalMemberFields(m, optional, issues, at)

		let memberEnabled = true
		if (m.enabled !== undefined && m.enabled !== null) {
			if (typeof m.enabled !== 'boolean') issues.push({ message: `${at}的 enabled 必须是布尔值` })
			else memberEnabled = m.enabled
		}

		let sourcePresetId
		if (m.sourcePresetId !== undefined && m.sourcePresetId !== null && m.sourcePresetId !== '') {
			if (typeof m.sourcePresetId !== 'string' || m.sourcePresetId.trim() === '') issues.push({ message: `${at}的 sourcePresetId 必须是非空字符串` })
			else sourcePresetId = m.sourcePresetId.trim()
		}

		let sourcePresetHash
		if (m.sourcePresetHash !== undefined && m.sourcePresetHash !== null && m.sourcePresetHash !== '') {
			if (typeof m.sourcePresetHash !== 'string' || !HASH_PATTERN.test(m.sourcePresetHash.trim())) {
				issues.push({ message: `${at}的 sourcePresetHash 必须是 8～64 位十六进制哈希字符串` })
			} else {
				sourcePresetHash = m.sourcePresetHash.trim().toLowerCase()
			}
		}

		let writeScopes
		const rawWriteScopes = m.writeScopes !== undefined ? m.writeScopes : m.write_scopes
		if (rawWriteScopes !== undefined && rawWriteScopes !== null) {
			const wsChecked = validateWriteScopes(rawWriteScopes, `${at}的 writeScopes`)
			if (!wsChecked.ok) issues.push({ message: wsChecked.message })
			else if (wsChecked.value.length > 0) writeScopes = wsChecked.value
		}

		const cleanMember = { memberId, name: memberName, systemPrompt: typeof rawSystemPrompt === 'string' ? rawSystemPrompt.trim() : '', ...optional, enabled: memberEnabled, stage: mode === 'staged' ? stage : 1 }
		if (rawAlias !== '') cleanMember.alias = rawAlias
		if (rawRole !== '') cleanMember.roleInTeam = rawRole
		if (sourcePresetId !== undefined) cleanMember.sourcePresetId = sourcePresetId
		if (sourcePresetHash !== undefined) cleanMember.sourcePresetHash = sourcePresetHash
		if (writeScopes !== undefined) cleanMember.writeScopes = writeScopes
		if (m.degraded === true && !hasSystemPrompt) cleanMember.degraded = true
		members.push(cleanMember)
	}

	if (issues.length > 0) return { issues }
	const value = { id, name, description, enabled, mode, members }
	if (notes !== undefined) value.notes = notes
	return { value }
}

/**
 * 把旧版「presetId 引用」团队成员迁移为自包含的内嵌成员快照。
 * 找不到对应预设时保留槽位并标记 degraded，保证旧团队不会因删除预设而整队炸掉。
 */
export function migrateLegacyTeamMembers(team, presetMap = new Map()) {
	if (!team || typeof team !== 'object' || !Array.isArray(team.members)) return { team, migrated: false }
	let migrated = false
	const members = team.members.map((m) => {
		if (!m || typeof m !== 'object') return m
		const presetId = typeof m.presetId === 'string' ? m.presetId : (typeof m.preset_id === 'string' ? m.preset_id : '')
		const hasSystemPrompt = typeof m.systemPrompt === 'string' && m.systemPrompt.trim() !== ''
		if (presetId === '' || hasSystemPrompt) return m
		migrated = true
		const preset = presetMap instanceof Map ? presetMap.get(presetId) : (presetMap ? presetMap[presetId] : undefined)
		const next = { ...m }
		delete next.presetId
		delete next.preset_id
		if (preset) {
			next.name = typeof preset.name === 'string' && preset.name.trim() !== '' ? preset.name : (m.alias || presetId)
			if (typeof preset.description === 'string' && preset.description !== '') next.description = preset.description
			next.systemPrompt = typeof preset.systemPrompt === 'string' ? preset.systemPrompt : ''
			next.tools = Array.isArray(preset.tools) ? preset.tools.slice() : []
			if (preset.model !== undefined) next.model = preset.model
			if (preset.reasoningEffort !== undefined) next.reasoningEffort = preset.reasoningEffort
			if (Array.isArray(preset.skills)) next.skills = preset.skills.slice()
			if (preset.skillsMode !== undefined) next.skillsMode = preset.skillsMode
			if (Array.isArray(preset.mcp)) next.mcp = preset.mcp.slice()
			if (preset.mcpMode !== undefined) next.mcpMode = preset.mcpMode
			if (preset.runtimeContext !== undefined) next.runtimeContext = preset.runtimeContext
			if (preset.personaMode !== undefined) next.personaMode = preset.personaMode
			if (preset.compaction !== undefined) next.compaction = preset.compaction
			if (preset.timeContext !== undefined) next.timeContext = preset.timeContext
			if (preset.subagentControl !== undefined) next.subagentControl = preset.subagentControl
			if (preset.loadProjectInstructions !== undefined) next.loadProjectInstructions = preset.loadProjectInstructions
			if (preset.timeoutMs !== undefined) next.timeoutMs = preset.timeoutMs
			next.enabled = preset.enabled !== false
			if (Array.isArray(preset.extraPlugins)) next.extraPlugins = structuredClone(preset.extraPlugins)
			next.sourcePresetHash = computePresetSourceHash(preset)
		} else {
			next.name = m.alias || presetId
			next.systemPrompt = ''
			next.tools = []
			next.enabled = true
			next.degraded = true
		}
		next.sourcePresetId = presetId
		return next
	})
	return { team: { ...team, members }, migrated }
}

/**
 * 诊断团队成员健康状态：内嵌成员直接看 degraded / systemPrompt / enabled。
 *
 * @param team - 团队对象。
 * @param allPresets - 当前全部子智能体预设数组（仅兼容旧版 presetId 引用）。
 */
export function diagnoseTeamHealth(team, allPresets = []) {
	const presetMap = allPresets instanceof Map
		? allPresets
		: new Map((allPresets || []).map((p) => [p.id, p]))
	const invalidSet = new Set()
	const disabledSet = new Set()
	const stageSet = new Set()
	const driftedMembers = []
	const enriched = []

	for (const m of team?.members || []) {
		const stage = team.mode === 'staged' ? (m.stage || 1) : 1
		stageSet.add(stage)
		let state = 'ok'
		const legacyRef = typeof m.presetId === 'string' && m.presetId !== '' && !(typeof m.systemPrompt === 'string' && m.systemPrompt.trim() !== '')
		if (legacyRef) {
			const preset = presetMap.get(m.presetId)
			if (!preset) {
				state = 'invalid'
				invalidSet.add(m.presetId)
			} else if (preset.enabled === false) {
				state = 'disabled'
				disabledSet.add(m.presetId)
			}
		} else if (m.degraded === true || typeof m.systemPrompt !== 'string' || m.systemPrompt.trim() === '') {
			state = 'invalid'
			invalidSet.add(m.memberId || m.name || m.alias || '(unknown)')
		} else if (m.enabled === false) {
			state = 'disabled'
			disabledSet.add(m.memberId || m.name || m.alias || '(unknown)')
		}
		const preset = legacyRef ? presetMap.get(m.presetId) : null
		const displayName = m.alias || m.name || m.sourcePresetId || m.presetId || m.memberId
		let sourceDrifted = false
		let sourceDriftFields = []
		if (!legacyRef && m.sourcePresetId && m.sourcePresetHash) {
			const src = presetMap.get(m.sourcePresetId)
			if (src && computePresetSourceHash(src) !== String(m.sourcePresetHash).toLowerCase()) {
				sourceDrifted = true
				const diff = diffMemberWithSourcePreset(m, src)
				sourceDriftFields = diff.length > 0 ? diff : ['config']
				driftedMembers.push({
					memberId: m.memberId,
					displayName,
					sourcePresetId: m.sourcePresetId,
					fields: sourceDriftFields,
				})
			}
		}
		enriched.push({
			...m,
			stage,
			state,
			displayName,
			presetName: m.name || preset?.name || null,
			presetModel: m.model || preset?.model || null,
			presetTools: Array.isArray(m.tools) ? m.tools : (Array.isArray(preset?.tools) ? preset.tools : []),
			presetSkills: Array.isArray(m.skills) ? m.skills : (Array.isArray(preset?.skills) ? preset.skills : []),
			...(sourceDrifted ? { sourceDrifted: true, sourceDriftFields } : {}),
		})
	}

	const invalidMembers = [...invalidSet]
	const disabledMembers = [...disabledSet]
	const healthy = invalidMembers.length === 0 && disabledMembers.length === 0
	return {
		healthy,
		status: healthy ? 'healthy' : 'degraded',
		invalidMembers,
		disabledMembers,
		missingPresets: invalidMembers,
		disabledPresets: disabledMembers,
		sourceDriftedCount: driftedMembers.length,
		driftedMembers,
		memberCount: enriched.length,
		stageCount: team?.mode === 'staged' ? stageSet.size : 1,
		members: enriched,
	}
}

/** 找出引用了指定预设 ID 的全部团队（仅旧版 presetId 引用；内嵌成员不建立引用）。 */
export function findTeamsReferencingPreset(teams, presetId) {
	if (!Array.isArray(teams) || typeof presetId !== 'string' || presetId === '') return []
	const refs = []
	for (const team of teams) {
		const count = (team?.members || []).filter((m) => m.presetId === presetId).length
		if (count > 0) refs.push({ id: team.id, name: team.name, count })
	}
	return refs
}

/** 构造 `presetId -> [{ id, name, count }]` 的引用映射（内嵌团队成员不再计入）。 */
export function buildPresetTeamRefsMap(teams) {
	const map = {}
	for (const team of teams || []) {
		const counts = new Map()
		for (const m of team?.members || []) {
			if (typeof m?.presetId !== 'string' || m.presetId === '') continue
			counts.set(m.presetId, (counts.get(m.presetId) ?? 0) + 1)
		}
		for (const [presetId, count] of counts.entries()) {
			if (!map[presetId]) map[presetId] = []
			map[presetId].push({ id: team.id, name: team.name, count })
		}
	}
	return map
}

/** 用内嵌成员构造一次性派发用的临时 Preset（ID 撞不进用户预设的 ID 空间）。 */
export function buildInlineTeamPreset(teamId, member) {
	const id = `__team__${teamId}__${member.memberId}`
	const preset = {
		id,
		name: member.name || member.alias || member.memberId,
		description: member.description || `团队「${teamId}」成员 ${member.name || member.memberId}`,
		systemPrompt: member.systemPrompt || '',
		enabled: member.enabled !== false,
	}
	if (member.tools !== undefined) preset.tools = member.tools
	if (member.model !== undefined) preset.model = member.model
	if (member.reasoningEffort !== undefined) preset.reasoningEffort = member.reasoningEffort
	if (member.skills !== undefined) preset.skills = member.skills
	if (member.skillsMode !== undefined) preset.skillsMode = member.skillsMode
	if (member.mcp !== undefined) preset.mcp = member.mcp
	if (member.mcpMode !== undefined) preset.mcpMode = member.mcpMode
	if (member.runtimeContext !== undefined) preset.runtimeContext = member.runtimeContext
	if (member.personaMode !== undefined) preset.personaMode = member.personaMode
	if (member.compaction !== undefined) preset.compaction = member.compaction
	if (member.timeContext !== undefined) preset.timeContext = member.timeContext
	if (member.subagentControl !== undefined) preset.subagentControl = member.subagentControl
	if (member.loadProjectInstructions !== undefined) preset.loadProjectInstructions = member.loadProjectInstructions
	if (member.timeoutMs !== undefined) preset.timeoutMs = member.timeoutMs
	if (member.extraPlugins !== undefined) preset.extraPlugins = member.extraPlugins
	return preset
}

/**
 * 将团队编译为按波次（阶段）分组的派发计划，并为每位成员注入队友边界感知上下文。
 *
 * 支持两种调用签名：`compileTeamDispatchPlan(team, options)`（新）与
 * `compileTeamDispatchPlan(team, allPresets, options)`（旧，兼容 presetId 引用）。
 */
export function compileTeamDispatchPlan(team, allPresetsOrOptions, maybeOptions = {}) {
	let allPresets = []
	let options = maybeOptions || {}
	if (Array.isArray(allPresetsOrOptions) || allPresetsOrOptions instanceof Map) {
		allPresets = allPresetsOrOptions
	} else if (allPresetsOrOptions && typeof allPresetsOrOptions === 'object') {
		options = allPresetsOrOptions
	}
	const presetMap = allPresets instanceof Map
		? allPresets
		: new Map((allPresets || []).map((p) => [p.id, p]))
	const preparedTeam = migrateLegacyTeamMembers(team, presetMap).team
	const goal = typeof options.goal === 'string' ? options.goal.trim() : ''
	const vars = options.vars && typeof options.vars === 'object' ? options.vars : {}
	const handoffSummary = typeof options.handoffSummary === 'string' ? options.handoffSummary.trim() : ''
	const handoffFilesCheck = options.handoffFiles !== undefined && options.handoffFiles !== null
		? validateHandoffFiles(options.handoffFiles)
		: { ok: true, value: [] }
	if (!handoffFilesCheck.ok) {
		return { ok: false, code: 'invalid_handoff_files', message: handoffFilesCheck.message }
	}
	const handoffFiles = handoffFilesCheck.value
	const memberTasks = options.memberTasks && typeof options.memberTasks === 'object' ? options.memberTasks : {}
	const files = Array.isArray(options.files) ? options.files : undefined
	const acceptanceCriteria = Array.isArray(options.acceptanceCriteria) ? options.acceptanceCriteria : undefined

	const health = diagnoseTeamHealth(preparedTeam, presetMap)

	// 按阶段归组波次
	const stageNumbers = preparedTeam.mode === 'staged'
		? [...new Set(health.members.map((m) => m.stage))].sort((a, b) => a - b)
		: [1]

	const requestedStage = options.stage !== undefined && options.stage !== null
		? Number(options.stage)
		: stageNumbers[0]

	if (preparedTeam.mode === 'staged' && !stageNumbers.includes(requestedStage)) {
		return {
			ok: false,
			code: 'invalid_stage',
			message: `团队「${preparedTeam.name}」不包含第 ${requestedStage} 阶段；可用阶段：${stageNumbers.join(', ')}。`,
		}
	}

	// 检查本波次（或全队）成员是否都存在且启用
	const targetMembers = preparedTeam.mode === 'staged'
		? health.members.filter((m) => m.stage === requestedStage)
		: health.members

	const invalid = targetMembers.filter((m) => m.state === 'invalid').map((m) => m.displayName || m.memberId)
	const disabled = targetMembers.filter((m) => m.state === 'disabled').map((m) => m.displayName || m.memberId)
	if (invalid.length > 0) {
		return {
			ok: false,
			code: 'team_members_unavailable',
			message: `团队「${preparedTeam.name}」当前无法派发：成员配置无效（${invalid.join(', ')}）。请先编辑或删除这些成员。`,
		}
	}
	const activeMembers = targetMembers.filter((m) => m.state !== 'disabled')
	if (disabled.length > 0 && activeMembers.length === 0) {
		return {
			ok: false,
			code: 'team_members_unavailable',
			message: `团队「${preparedTeam.name}」当前无法派发：成员已停用（${disabled.join(', ')}）。请先启用这些成员。`,
		}
	}

	// 只渲染团队自身的静态字段（notes / 成员分工）；调用方当次传入的 goal / customTask 原样透传，
	// 避免二次渲染与误伤用户文本里的同名占位符。vars 仅用于成员预设自身的 systemPrompt。
	const renderedNotes = preparedTeam.notes ? renderTemplate(preparedTeam.notes, vars).text : ''
	const totalWaves = stageNumbers.length

	// 为同一团队里重名角色补充后缀计数，防止 label 冲突
	const nameCounts = new Map()
	for (const m of health.members) {
		nameCounts.set(m.displayName, (nameCounts.get(m.displayName) ?? 0) + 1)
	}
	const nameSeen = new Map()
	const labelByMemberId = new Map()
	for (const m of health.members) {
		const count = nameCounts.get(m.displayName) || 1
		if (count > 1) {
			const idx = (nameSeen.get(m.displayName) ?? 0) + 1
			nameSeen.set(m.displayName, idx)
			labelByMemberId.set(m.memberId, `${m.displayName} #${idx}`)
		} else {
			labelByMemberId.set(m.memberId, m.displayName)
		}
	}

	const buildMemberDispatch = (m, waveIndex) => {
		const inlinePreset = buildInlineTeamPreset(preparedTeam.id, m)
		const myLabel = labelByMemberId.get(m.memberId) || m.displayName
		const teammates = health.members
			.filter((other) => other.memberId !== m.memberId)
			.map((other) => {
				const otherLabel = labelByMemberId.get(other.memberId) || other.displayName
				const stageHint = preparedTeam.mode === 'staged' ? `，阶段 ${other.stage}` : ''
				const roleHint = other.roleInTeam ? `：${other.roleInTeam}` : ''
				return `[${otherLabel}${stageHint}]${roleHint}`
			})

		const modeDesc = preparedTeam.mode === 'staged'
			? `分阶段推进 · 第 ${waveIndex + 1}/${totalWaves} 波（阶段 ${m.stage}）`
			: '同时并行协作'

		const rosterLines = [
			'【团队协作上下文】',
			`你是预设团队「${preparedTeam.name}」的成员 [${myLabel}]（${modeDesc}）。`,
		]
		if (m.roleInTeam) {
			rosterLines.push(`- 你的队内分工：${renderTemplate(m.roleInTeam, vars).text}`)
		}
		if (teammates.length > 0) {
			rosterLines.push(`- 同队其他成员：${teammates.join('；')}`)
		}
		rosterLines.push('请严守自身分工边界，避免与队友重复劳动或越界覆盖他人负责的文件。')
		rosterLines.push('最终结论直接作为本轮回复返回，勿重复用 send_message 唤醒 lead；若可见 team_task_* 工具可配合原生共享任务板认领任务。')
		if (Array.isArray(m.writeScopes) && m.writeScopes.length > 0) {
			rosterLines.push(`- 你的咨询性写范围声明（非文件锁，请尽量限于此范围）：${m.writeScopes.join(', ')}`)
		}
		if (renderedNotes) {
			rosterLines.push(`- 团队协作说明：${renderedNotes}`)
		}
		if (handoffSummary) {
			rosterLines.push('', '# 前序阶段交付摘要', handoffSummary)
		}
		if (handoffFiles.length > 0) {
			rosterLines.push(
				'',
				'# 交接参考文件（handoff_files）',
				'请直接读取以下文件获取上游产物与细节，勿依赖长文本传话：',
				...handoffFiles.map((f) => `- ${f}`),
			)
		}

		const customTask = typeof memberTasks[m.memberId] === 'string' && memberTasks[m.memberId].trim() !== ''
			? memberTasks[m.memberId].trim()
			: (typeof memberTasks[m.sourcePresetId] === 'string' && memberTasks[m.sourcePresetId].trim() !== ''
				? memberTasks[m.sourcePresetId].trim()
				: (typeof memberTasks[m.presetId] === 'string' && memberTasks[m.presetId].trim() !== ''
					? memberTasks[m.presetId].trim()
					: ''))

		const scopeParts = []
		if (goal) scopeParts.push(`团队总目标：${goal}`)
		if (customTask) scopeParts.push(`本成员具体任务：${customTask}`)
		else if (m.roleInTeam) scopeParts.push(`本成员聚焦职责：${renderTemplate(m.roleInTeam, vars).text}`)
		if (scopeParts.length === 0) {
			scopeParts.push(`按照团队「${preparedTeam.name}」分工完成你的职责。`)
		}

		return {
			memberId: m.memberId,
			preset_id: inlinePreset.id,
			presetName: inlinePreset.name,
			stage: m.stage,
			task_label: `${myLabel} · ${preparedTeam.name}`,
			task_scope: scopeParts.join('\n'),
			context: rosterLines.join('\n'),
			...(files ? { files } : {}),
			...(acceptanceCriteria ? { acceptance_criteria: acceptanceCriteria } : {}),
			...(Object.keys(vars).length > 0 ? { vars } : {}),
			inlinePreset,
		}
	}

	const waves = stageNumbers.map((stageNum, waveIndex) => {
		const waveMembers = preparedTeam.mode === 'staged'
			? health.members.filter((m) => m.stage === stageNum && m.state !== 'disabled')
			: health.members.filter((m) => m.state !== 'disabled')
		return {
			wave: waveIndex + 1,
			stage: stageNum,
			dispatches: waveMembers.map((m) => buildMemberDispatch(m, waveIndex)),
		}
	})

	const activeWaveIndex = stageNumbers.indexOf(requestedStage)
	const activeWave = waves[activeWaveIndex >= 0 ? activeWaveIndex : 0]
	const nextStages = stageNumbers.slice((activeWaveIndex >= 0 ? activeWaveIndex : 0) + 1)
	const writeConflicts = detectParallelWriteConflicts(preparedTeam, { stage: activeWave.stage })
	const warnings = writeConflicts.map((c) => c.message)

	return {
		ok: true,
		team: { id: preparedTeam.id, name: preparedTeam.name, description: preparedTeam.description, mode: preparedTeam.mode },
		totalWaves,
		currentStage: activeWave.stage,
		nextStages,
		waves,
		targetDispatches: activeWave.dispatches,
		...(handoffFiles.length > 0 ? { handoffFiles } : {}),
		...(warnings.length > 0 ? { warnings } : {}),
		...(disabled.length > 0 ? { skippedMembers: disabled } : {}),
	}
}

/**
 * 将旧版 `_workflows.json` 的 DAG 编排剧本无损转换为新版 `PresetTeam`（分阶段模式）。
 */
export function convertWorkflowToTeam(workflow, presetMap = null) {
	if (!workflow || typeof workflow !== 'object' || !Array.isArray(workflow.stages) || workflow.stages.length === 0) {
		return null
	}
	const remaining = new Map(workflow.stages.map((s) => [s.id, s]))
	const completed = new Set()
	const stageDepth = new Map()
	let waveNum = 1
	while (remaining.size > 0) {
		const ready = []
		for (const s of remaining.values()) {
			const deps = Array.isArray(s.dependsOn) ? s.dependsOn : []
			if (deps.every((d) => completed.has(d))) ready.push(s)
		}
		if (ready.length === 0) break
		for (const s of ready) {
			stageDepth.set(s.id, waveNum)
			remaining.delete(s.id)
			completed.add(s.id)
		}
		waveNum++
	}
	for (const s of remaining.values()) stageDepth.set(s.id, waveNum)

	const members = []
	let seq = 1
	for (const stage of workflow.stages) {
		const depth = stageDepth.get(stage.id) || 1
		const presets = Array.isArray(stage.presets) ? stage.presets : []
		for (const presetId of presets) {
			members.push({
				memberId: `m${seq++}`,
				presetId,
				roleInTeam: typeof stage.goal === 'string' ? stage.goal : '',
				stage: depth,
			})
		}
	}
	const distinctStages = new Set(members.map((m) => m.stage))
	const draftTeam = {
		id: workflow.id,
		name: workflow.name,
		description: workflow.description,
		enabled: workflow.enabled !== false,
		mode: distinctStages.size > 1 ? 'staged' : 'parallel',
		members,
	}
	const migrated = migrateLegacyTeamMembers(draftTeam, presetMap instanceof Map ? presetMap : new Map())
	const validated = validateTeam(migrated.team)
	return validated.issues ? null : validated.value
}

/** 缓存单行预设团队摘要（团队对象不可变替换，WeakMap 自动随 GC 回收）。 */
const teamCatalogLineCache = new WeakMap()

const memberCatalogLabel = (m) => (m.alias ? `${m.alias}(${m.name || m.sourcePresetId || m.memberId})` : (m.name || m.sourcePresetId || m.memberId))

/** 格式化主会话提示词中的单行预设团队摘要（极省 Token，直接基于团队成员计算，零 PresetMap 分配）。 */
export function formatTeamCatalogLine(team) {
	if (team && typeof team === 'object') {
		const cached = teamCatalogLineCache.get(team)
		if (cached !== undefined) return cached
	}
	const members = Array.isArray(team?.members) ? team.members : []
	let line
	if (team.mode === 'staged') {
		const byStage = new Map()
		for (let i = 0; i < members.length; i++) {
			const m = members[i]
			const stage = m.stage || 1
			let list = byStage.get(stage)
			if (!list) {
				list = []
				byStage.set(stage, list)
			}
			list.push(memberCatalogLabel(m))
		}
		const flow = [...byStage.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([stage, names]) => `阶段${stage}: ${names.join('+')}`)
			.join(' → ')
		line = `- ${team.id}｜${team.name}（${members.length}人·${byStage.size}阶段）：${team.description} [${flow}]`
	} else {
		const names = members.map(memberCatalogLabel).join(', ')
		line = `- ${team.id}｜${team.name}（${members.length}人·并行）：${team.description} [成员: ${names}]`
	}
	if (team && typeof team === 'object') teamCatalogLineCache.set(team, line)
	return line
}
