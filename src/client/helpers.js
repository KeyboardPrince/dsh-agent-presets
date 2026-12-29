function getToolGroups() {
	return [
		{ label: t('groupFs'), tools: ['read', 'read_image', 'write', 'edit'] },
		{ label: t('groupSearch'), tools: ['glob', 'grep'] },
		{ label: t('groupWeb'), tools: ['web_search', 'web_fetch'] },
		{ label: t('groupShell'), tools: ['pwsh', 'bash'] },
		{ label: t('groupTodo'), tools: ['todo_write'] },
	]
}

function formatToolChipLabel(tool) {
	return tool === 'edit' ? t('toolEditLabel') : tool
}

function triBoolToDraft(val) {
	return val === true ? 'true' : (val === false ? 'false' : '')
}

function draftToTriBool(val) {
	return val === 'true' ? true : (val === 'false' ? false : undefined)
}

function inferPresetMcpMode(preset) {
	if (preset && (preset.mcpMode === 'none' || preset.mcpMode === 'allowlist' || preset.mcpMode === 'unrestricted')) {
		return preset.mcpMode
	}
	return Array.isArray(preset && preset.mcp) && preset.mcp.length > 0 ? 'allowlist' : 'unrestricted'
}

/** 空白子智能体草稿（新建默认 mcpMode='none' 引导最小权限）。 */
function blankDraft(existingIds) {
	const taken = new Set(existingIds || [])
	let id
	do {
		id = 'p-' + Math.random().toString(36).slice(2, 8)
	} while (taken.has(id))
	return {
		id, name: '', description: '', systemPrompt: '',
		model: '', reasoningEffort: '',
		mcpMode: 'none', mcpText: '', skills: [], skillsMode: 'inline',
		tools: ['read', 'glob', 'grep'], enabled: true, isNew: true,
		compaction: '', timeContext: '', subagentControl: '',
		loadProjectInstructions: '', timeoutMs: '',
		_legacy: {},
	}
}

/** 已有预设转编辑草稿（无损暂存界面已隐藏的旧字段，保存时不丢数据）。 */
function presetToDraft(preset, meta) {
	const legacy = {}
	if (preset.runtimeContext) legacy.runtimeContext = preset.runtimeContext
	if (preset.personaMode) legacy.personaMode = preset.personaMode
	if (Array.isArray(preset.tags) && preset.tags.length > 0) legacy.tags = preset.tags.slice()
	if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) legacy.extraPlugins = preset.extraPlugins
	if (preset.pinned === true) legacy.pinned = true
	return {
		id: preset.id,
		name: preset.name || '',
		description: preset.description || '',
		systemPrompt: preset.systemPrompt || '',
		model: preset.model || '',
		reasoningEffort: preset.reasoningEffort || '',
		mcpMode: inferPresetMcpMode(preset),
		mcpText: Array.isArray(preset.mcp) ? preset.mcp.join(', ') : '',
		skills: Array.isArray(preset.skills) ? preset.skills.slice() : [],
		skillsMode: preset.skillsMode === 'progressive' ? 'progressive' : 'inline',
		tools: Array.isArray(preset.tools) ? preset.tools.slice() : [],
		enabled: preset.enabled !== false,
		compaction: preset.compaction === 'auto' || preset.compaction === 'off' ? preset.compaction : '',
		timeContext: triBoolToDraft(preset.timeContext),
		subagentControl: triBoolToDraft(preset.subagentControl),
		loadProjectInstructions: preset.loadProjectInstructions === true
			? 'true'
			: (preset.loadProjectInstructions === false
				? 'false'
				: (preset.loadProjectInstructions === 'auto' ? 'auto' : '')),
		timeoutMs: Number.isInteger(preset.timeoutMs) && preset.timeoutMs > 0 ? String(preset.timeoutMs) : '',
		isNew: false,
		_legacy: legacy,
	}
}

/** 克隆已有预设为新草稿。 */
function clonePresetToDraft(preset, existingIds, meta) {
	const taken = new Set(existingIds || [])
	let nextId = preset.id + '-copy'
	let seq = 2
	while (taken.has(nextId)) nextId = preset.id + '-copy-' + seq++
	const base = presetToDraft(preset, meta)
	return {
		...base,
		id: nextId,
		name: preset.name + (getLang() === 'en' ? ' (Copy)' : ' 副本'),
		isNew: true,
	}
}

/** 空白预设团队草稿。 */
function blankTeamDraft(existingTeamIds) {
	const taken = new Set(existingTeamIds || [])
	let id
	do {
		id = 'team-' + Math.random().toString(36).slice(2, 6)
	} while (taken.has(id))
	return {
		id,
		name: '',
		description: '',
		mode: 'parallel',
		notes: '',
		enabled: true,
		members: [],
		isNew: true,
	}
}

function teamMemberToDraft(m) {
	return {
		memberId: m.memberId || '',
		name: m.name || '',
		description: m.description || '',
		systemPrompt: m.systemPrompt || '',
		tools: Array.isArray(m.tools) ? m.tools.slice() : [],
		model: m.model || '',
		reasoningEffort: m.reasoningEffort || '',
		skills: Array.isArray(m.skills) ? m.skills.slice() : [],
		skillsMode: m.skillsMode === 'progressive' ? 'progressive' : 'inline',
		mcp: Array.isArray(m.mcp) ? m.mcp.slice() : [],
		mcpMode: m.mcpMode === 'none' || m.mcpMode === 'allowlist' || m.mcpMode === 'unrestricted' ? m.mcpMode : '',
		runtimeContext: m.runtimeContext || '',
		personaMode: m.personaMode || '',
		compaction: m.compaction === 'auto' || m.compaction === 'off' ? m.compaction : '',
		timeContext: triBoolToDraft(m.timeContext),
		subagentControl: triBoolToDraft(m.subagentControl),
		loadProjectInstructions: m.loadProjectInstructions === true
			? 'true'
			: (m.loadProjectInstructions === false
				? 'false'
				: (m.loadProjectInstructions === 'auto' ? 'auto' : '')),
		timeoutMs: Number.isInteger(m.timeoutMs) && m.timeoutMs > 0 ? String(m.timeoutMs) : '',
		enabled: m.enabled !== false,
		extraPlugins: Array.isArray(m.extraPlugins) ? m.extraPlugins : [],
		sourcePresetId: m.sourcePresetId || m.presetId || '',
		sourcePresetHash: m.sourcePresetHash || '',
		writeScopesText: Array.isArray(m.writeScopes) ? m.writeScopes.join(', ') : '',
		degraded: m.degraded === true,
		alias: m.alias || '',
		roleInTeam: m.roleInTeam || '',
		stage: m.stage || 1,
	}
}

function teamToDraft(team) {
	return {
		id: team.id,
		name: team.name || '',
		description: team.description || '',
		mode: team.mode === 'staged' ? 'staged' : 'parallel',
		notes: team.notes || '',
		enabled: team.enabled !== false,
		members: Array.isArray(team.members) ? team.members.map(teamMemberToDraft) : [],
		isNew: false,
	}
}

/** 克隆已有团队为新草稿（team id 自动避撞）。 */
function cloneTeamToDraft(team, existingTeamIds) {
	const taken = new Set(existingTeamIds || [])
	let nextId = team.id + '-copy'
	let seq = 2
	while (taken.has(nextId)) nextId = team.id + '-copy-' + seq++
	const base = teamToDraft(team)
	return {
		...base,
		id: nextId,
		name: (team.name || '') + (getLang() === 'en' ? ' (Copy)' : ' 副本'),
		isNew: true,
	}
}

function deleteStageFromDraft(draft, stage, activeStage, stageCount) {
	const nextCount = Math.max(1, stageCount - 1)
	return {
		draft: {
			...draft,
			members: (draft.members || []).map((m) => ((m.stage || 1) > stage ? { ...m, stage: (m.stage || 1) - 1 } : m)),
		},
		activeStage: Math.min(activeStage, Math.max(1, nextCount)),
	}
}

function fnv1aHash(str) {
	let h = 2166136261
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i)
		h = Math.imul(h, 16777619)
	}
	return (h >>> 0).toString(36)
}

/** 从名称确定性推导合法 slug ID：ASCII 词转 kebab-case；纯 CJK 用 FNV-1a 短 hash（打字不跳变），并自动避撞。 */
function autoSlugifyName(name, existingIds, prefix) {
	const taken = new Set(existingIds || [])
	const raw = String(name == null ? '' : name).trim()
	if (raw === '') return ''
	const p = typeof prefix === 'string' && prefix !== '' ? prefix : 'agent'
	let ascii = raw.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
	let base
	if (ascii === '' || !/[a-z]/.test(ascii)) {
		base = p + '-' + fnv1aHash(raw)
	} else {
		if (!/^[a-z]/.test(ascii)) ascii = p + '-' + ascii
		base = ascii
	}
	base = base.slice(0, 32).replace(/-+$/, '')
	let candidate = base
	let seq = 2
	while (taken.has(candidate)) candidate = base.slice(0, 28) + '-' + seq++
	return candidate
}

/** 从名称推导合法 slug ID。 */
function slugifyName(name, existingIds, prefix) {
	const taken = new Set(existingIds || [])
	let base = String(name || '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
	if (!base || !/^[a-z]/.test(base)) base = (prefix || 'agent') + '-' + (base || Math.random().toString(36).slice(2, 6))
	let candidate = base.slice(0, 32).replace(/-+$/, '')
	let seq = 2
	while (taken.has(candidate)) {
		candidate = base.slice(0, 28) + '-' + seq++
	}
	return candidate
}

function parseWriteScopesText(text) {
	if (typeof text !== 'string') return []
	const seen = new Set()
	const result = []
	for (const part of text.split(/[,，、\r\n]+/)) {
		const item = part.trim()
		if (!item || seen.has(item)) continue
		seen.add(item)
		result.push(item)
	}
	return result
}

function parseMcpText(text) {
	if (typeof text !== 'string') return []
	const seen = new Set()
	const result = []
	for (const part of text.split(/[,，、\s]+/)) {
		const item = part.trim()
		if (!item || seen.has(item)) continue
		seen.add(item)
		result.push(item)
	}
	return result
}

function sameOrderedStrings(a, b) {
	const len = a.length
	if (len !== b.length) return false
	for (let i = 0; i < len; i++) {
		if (a[i] !== b[i]) return false
	}
	return true
}

function sameUnorderedStrings(a, b) {
	const listA = a || []
	const listB = b || []
	const len = listA.length
	if (len !== listB.length) return false
	if (len === 0) return true
	let orderedMatch = true
	for (let i = 0; i < len; i++) {
		if (listA[i] !== listB[i]) { orderedMatch = false; break }
	}
	if (orderedMatch) return true
	const counts = new Map()
	for (let i = 0; i < len; i++) counts.set(listA[i], (counts.get(listA[i]) || 0) + 1)
	for (let i = 0; i < len; i++) {
		const prev = counts.get(listB[i])
		if (!prev) return false
		if (prev === 1) counts.delete(listB[i])
		else counts.set(listB[i], prev - 1)
	}
	return counts.size === 0
}

function isDraftDirty(draft, initial) {
	if (!draft || !initial) return false
	if (draft.id !== initial.id) return true
	if (draft.name !== initial.name) return true
	if (draft.description !== initial.description) return true
	if (draft.systemPrompt !== initial.systemPrompt) return true
	if ((draft.model || '') !== (initial.model || '')) return true
	if ((draft.reasoningEffort || '') !== (initial.reasoningEffort || '')) return true
	if ((draft.mcpMode || '') !== (initial.mcpMode || '')) return true
	if ((draft.compaction || '') !== (initial.compaction || '')) return true
	if ((draft.timeContext || '') !== (initial.timeContext || '')) return true
	if ((draft.subagentControl || '') !== (initial.subagentControl || '')) return true
	if ((draft.loadProjectInstructions || '') !== (initial.loadProjectInstructions || '')) return true
	if (String(draft.timeoutMs || '') !== String(initial.timeoutMs || '')) return true
	if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
	if ((draft.mcpText || '') !== (initial.mcpText || '')
		&& !sameOrderedStrings(parseMcpText(draft.mcpText || ''), parseMcpText(initial.mcpText || ''))) return true
	if (!sameUnorderedStrings(draft.skills, initial.skills)) return true
	if ((draft.skillsMode || 'inline') !== (initial.skillsMode || 'inline')) return true
	return !sameUnorderedStrings(draft.tools, initial.tools)
}

function isTeamDraftDirty(draft, initial) {
	if (!draft || !initial) return false
	if (draft.id !== initial.id) return true
	if (draft.name !== initial.name) return true
	if (draft.description !== initial.description) return true
	if (draft.mode !== initial.mode) return true
	if ((draft.notes || '') !== (initial.notes || '')) return true
	if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
	const a = draft.members || []
	const b = initial.members || []
	if (a.length !== b.length) return true
	for (let i = 0; i < a.length; i++) {
		if (!a[i] || !b[i]) return true
		if (JSON.stringify(teamMemberToDraft(a[i])) !== JSON.stringify(teamMemberToDraft(b[i]))) return true
	}
	return false
}

function buildModelMap(availableModels) {
	const map = new Map()
	if (Array.isArray(availableModels)) {
		for (let i = 0; i < availableModels.length; i++) {
			const m = availableModels[i]
			if (m && m.value) map.set(m.value, m)
		}
	}
	return map
}

function groupTools(knownTools) {
	const knownSet = new Set(knownTools)
	const grouped = []
	const assigned = new Set()
	for (const g of getToolGroups()) {
		const list = g.tools.filter((tool) => knownSet.has(tool))
		if (list.length > 0) {
			grouped.push({ label: g.label, tools: list })
			list.forEach((tool) => assigned.add(tool))
		}
	}
	const rest = knownTools.filter((tool) => !assigned.has(tool))
	if (rest.length > 0) grouped.push({ label: t('groupOther'), tools: rest })
	return grouped
}

function groupModelsByProvider(models) {
	const groups = []
	const byProvider = new Map()
	for (const m of models || []) {
		const key = m.providerName || m.providerId || 'Default'
		let list = byProvider.get(key)
		if (!list) {
			list = []
			byProvider.set(key, list)
			groups.push({ providerName: key, models: list })
		}
		list.push(m)
	}
	return groups
}

function collectUnionEfforts(availableModels) {
	const seen = new Set()
	const list = []
	for (const m of availableModels || []) {
		for (const e of m.reasoningEfforts || []) {
			if (!e || !e.id || seen.has(e.id)) continue
			seen.add(e.id)
			list.push({ id: e.id, name: e.name || e.id })
		}
	}
	if (list.length > 0) return list
	return [
		{ id: 'low', name: 'low' },
		{ id: 'medium', name: 'medium' },
		{ id: 'high', name: 'high' },
		{ id: 'max', name: 'max' },
	]
}

/** 识别子智能体能力原型，供前导视觉标使用（pure / readonly / coding / mcp）。 */
function detectPresetArchetype(preset) {
	const tools = Array.isArray(preset.tools) ? preset.tools : []
	const mcp = Array.isArray(preset.mcp) ? preset.mcp : []
	if (tools.some((x) => x === 'write' || x === 'edit' || x === 'pwsh' || x === 'bash')) return 'coding'
	if (mcp.length > 0) return 'mcp'
	if (tools.length > 0) return 'readonly'
	return 'pure'
}

/** 生成子智能体纯排版单行元数据（用 · 分隔，彻底告别胶囊风暴）。 */
function formatPresetMetaLine(preset, availableModels, meta) {
	const parts = []
	const matchedModel = preset.model
		? (availableModels instanceof Map
			? (availableModels.get(preset.model) || null)
			: (availableModels || []).find((m) => m.value === preset.model))
		: null
	const modelLabel = matchedModel ? matchedModel.label : (preset.model || t('inheritMainModel'))
	if (preset.reasoningEffort) {
		const eff = matchedModel && matchedModel.reasoningEfforts
			? matchedModel.reasoningEfforts.find((e) => e.id === preset.reasoningEffort)
			: null
		parts.push(modelLabel + ' (' + t('effortPrefix') + (eff ? eff.name : preset.reasoningEffort) + ')')
	} else {
		parts.push(modelLabel)
	}
	const tools = Array.isArray(preset.tools) ? preset.tools : []
	parts.push(tools.length > 0 ? t('toolsCountMeta', { n: tools.length }) : t('pureReasoningMeta'))
	if (Array.isArray(preset.skills) && preset.skills.length > 0) {
		parts.push(t('skillsCountMeta', { n: preset.skills.length }))
	}
	if (Array.isArray(preset.mcp) && preset.mcp.length > 0) {
		parts.push(t('mcpCountMeta', { n: preset.mcp.length }))
	}
	if (meta && meta.scope === 'workspace') {
		parts.push(meta.overridesUser ? t('workspaceOverrideMeta') : t('workspaceMeta'))
	}
	return parts.join(' · ')
}

/** 生成预设团队纯排版流程摘要（并行：A + B + C；分阶段：阶段1: A → 阶段2: B + C）。 */
function formatTeamFlowLine(team, presets, health, meta) {
	let members
	if (health && Array.isArray(health.members)) {
		members = health.members
	} else {
		members = (team.members || []).map((m) => ({
			...m,
			displayName: m.alias || m.name || m.sourcePresetId || m.memberId,
		}))
	}
	const parts = []
	if (team.mode === 'staged') {
		const byStage = new Map()
		for (const m of members) {
			const st = m.stage || 1
			if (!byStage.has(st)) byStage.set(st, [])
			byStage.get(st).push(m.displayName)
		}
		const stages = [...byStage.entries()].sort((a, b) => a[0] - b[0])
		parts.push(t('teamModeTagStaged', { s: stages.length, n: members.length }))
		parts.push(stages.map(([st, names]) => t('teamStageTitle', { n: st }) + ': ' + names.join(' + ')).join(' → '))
	} else {
		parts.push(t('teamModeTagParallel', { n: members.length }))
		parts.push(members.map((m) => m.displayName).join(' + '))
	}
	if (meta && meta.scope === 'workspace') {
		parts.push(meta.overridesUser ? t('workspaceOverrideMeta') : t('workspaceMeta'))
	}
	return parts.join(' · ')
}

/** 模板库界面偏好：跨弹窗开关、跨重启保留；localStorage 不可用时静默降级为内存态。 */
const STARTER_PREF_KEY = 'dsh-agent-presets:starter-prefs'

function readStarterPrefs() {
	try {
		if (typeof window === 'undefined' || !window.localStorage) return {}
		const raw = window.localStorage.getItem(STARTER_PREF_KEY)
		const parsed = raw ? JSON.parse(raw) : null
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
	} catch {
		return {}
	}
}

function writeStarterPrefs(next) {
	try {
		if (typeof window === 'undefined' || !window.localStorage) return false
		window.localStorage.setItem(STARTER_PREF_KEY, JSON.stringify(next))
		return true
	} catch {
		return false
	}
}

function collectEffortIds(efforts) {
	if (!Array.isArray(efforts) || efforts.length === 0) return []
	const out = []
	const seen = new Set()
	for (const e of efforts) {
		const id = typeof e === 'string' ? e : (e && typeof e.id === 'string' ? e.id : '')
		if (!id || seen.has(id)) continue
		seen.add(id)
		out.push(id)
	}
	return out
}

function formatModelSub(m) {
	if (!m) return ''
	const ids = collectEffortIds(m.reasoningEfforts)
	const tag = ids.length > 0 ? t('modelEffortsTag', { list: ids.join('/') }) : t('modelEffortsNoneTag')
	return m.value + ' · ' + tag
}

function formatEffortHint(selectedModel, unionEfforts) {
	if (selectedModel) {
		const ids = collectEffortIds(selectedModel.reasoningEfforts)
		if (ids.length === 0) return t('fieldEffortNone')
		if (selectedModel.defaultReasoningEffort) {
			return t('fieldEffortSupportedDef', { list: ids.join(' / '), def: selectedModel.defaultReasoningEffort })
		}
		return t('fieldEffortSupported', { list: ids.join(' / ') })
	}
	const uIds = collectEffortIds(unionEfforts)
	if (uIds.length > 0) return t('fieldEffortInheritHint', { list: uIds.join(' / ') })
	return t('fieldEffortHint')
}

async function copyText(text) {
	if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
		try {
			await navigator.clipboard.writeText(text)
			return true
		} catch { /* fallback below */ }
	}
	try {
		if (typeof document !== 'undefined') {
			const ta = document.createElement('textarea')
			ta.value = text
			ta.style.position = 'fixed'
			ta.style.opacity = '0'
			document.body.appendChild(ta)
			ta.select()
			document.execCommand('copy')
			document.body.removeChild(ta)
			return true
		}
	} catch { /* ignore */ }
	return false
}
