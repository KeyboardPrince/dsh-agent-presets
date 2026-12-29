/**
 * DSH 0.4.0+ 对话内原生 `action-cards` 交互面板（Client 端）。
 *
 * 严格遵循零打包 / 零 JSX / 零外部依赖约束：
 * - 纯 `React.createElement`（外层提供 `h` 与 React hooks）；
 * - 独立提供同构纯 JS `normalizeCardDraftForClient` 与 `stripUndefinedForJson`；
 * - 样式依赖 `useStyle()` 注入，保证未打开管理面板时主对话内卡片也完整styled。
 */

const PRESET_ACTION_CARD_ACTION = 'dsh_agent_presets_create'
const ACTION_CARD_LOCALE_NS = 'agentPresetsCard'
const ACTION_CARD_MAX_CANDIDATES = 3
const ACTION_CARD_KNOWN_TOOLS = [
	'read', 'read_image', 'write', 'edit',
	'glob', 'grep',
	'web_search', 'web_fetch',
	'pwsh', 'bash',
	'todo_write',
]
const ACTION_CARD_TOOL_SET = new Set(ACTION_CARD_KNOWN_TOOLS)
const ACTION_CARD_HIGH_TOOLS = new Set(['pwsh', 'bash'])
const ACTION_CARD_WRITE_TOOLS = new Set(['write', 'edit'])
const ACTION_CARD_WILDCARD_MCP = new Set(['*', 'mcp__*', 'mcp__*__*'])
const ACTION_CARD_ID_RE = /^[a-z][a-z0-9-]*$/
const ACTION_CARD_MEMBER_ID_RE = /^[A-Za-z0-9._-]+$/
const ACTION_CARD_MAX_TIMEOUT_MS = 3600000
const ACTION_CARD_PRESET_KEYS = [
	'id', 'name', 'description', 'systemPrompt', 'system_prompt',
	'tools', 'model', 'reasoningEffort', 'reasoning_effort',
	'mcp', 'mcpMode', 'mcp_mode', 'skills', 'skillsMode', 'skills_mode', 'tags',
	'runtimeContext', 'runtime_context', 'personaMode', 'persona_mode',
	'compaction', 'timeContext', 'time_context',
	'subagentControl', 'subagent_control',
	'loadProjectInstructions', 'load_project_instructions',
	'timeoutMs', 'timeout_ms', 'enabled', 'extraPlugins', 'extra_plugins',
]

const ACTION_CARD_LOCALE_DICTS = {
	zh: {
		candidateLabel: '候选方案',
		candidateN: '方案 {n}',
		truncatedWarn: '提案包含超过 {max} 个候选方案，当前仅展示前 {max} 个。',
		strippedExtraPluginsWarn: '出于安全考虑，已忽略提案中的 extraPlugins 字段。',
		droppedToolsWarn: '已过滤当前不支持的工具：{tools}',
		badDataTitle: '无法解析提案内容',
		badDataDesc: '模型输出的卡片数据缺少可识别的预设或团队结构，请查看原始 JSON 或先忽略后重试。',
		rawJsonSummary: '查看原始 details JSON',
		copyJson: '复制 JSON',
		copiedJson: '已复制',
		dismiss: '暂不需要',
		confirm: '确认创建',
		confirmImport: '确认导入并保存',
		confirming: '创建中…',
		sourceBundled: '内置精选',
		sourceCustom: '按需新建',
		undo: '撤销创建',
		undoing: '撤销中…',
		typePreset: '子智能体预设',
		typeTeam: '预设团队',
		createdTitle: '已创建并热生效',
		dismissedStatus: '已忽略此提案。',
		undoneStatus: '已撤销创建（已移入回收站）。',
		undoneExternalStatus: '对应预设或团队已在面板中被删除，卡片已同步为已撤销。',
		fieldName: '名称',
		fieldId: 'ID',
		fieldDesc: '一句话用途',
		fieldModel: '模型（留空继承主模型）',
		fieldModelPh: '例如 provider/model，留空继承',
		fieldModelPick: '选择已发现模型',
		fieldEffort: '思考强度',
		fieldEffortDefault: '跟随默认',
		fieldTools: '工具权限',
		toolEditLabel: 'edit / apply_patch',
		riskHigh: '高危',
		riskWrite: '写入',
		fieldMcpMode: 'MCP 权限',
		mcpNone: '禁用全部',
		mcpAllowlist: '仅白名单',
		mcpUnrestricted: '不限制',
		fieldMcpList: 'MCP 白名单（逗号分隔）',
		fieldCompaction: '自动压缩',
		fieldTimeContext: '时间感知',
		optGlobal: '跟随全局',
		optOn: '开启',
		optOff: '关闭',
		promptSummary: '查看 / 编辑系统提示词（{n} 字）',
		teamModeLabel: '协作模式',
		teamParallel: '同时并行',
		teamStaged: '分阶段',
		teamNotesLabel: '协作说明（可选）',
		teamMembersTitle: '内嵌成员（{n} 名）',
		memberNameLabel: '成员名称',
		memberRoleLabel: '队内分工',
		memberStageLabel: '阶段',
		memberPromptSummary: '查看 / 编辑成员提示词（{n} 字）',
		slugify: '生成 ID',
		idConflictMsg: '目标 ID 已存在。请直接修改上方 ID 后重试，或勾选下方选项覆盖已有同名项。',
		overwriteLabel: '覆盖已有同名项',
		highRiskWarn: '该草案包含终端执行或全通配 MCP 等高危权限，请确认风险后再创建。',
		highRiskServerMsg: '安全审计检测到高危风险（可能涉及终端命令、通配 MCP、凭据外传或提示注入特征）。确认无误后请勾选下方复选框重试。',
		confirmHighRiskLabel: '我已核查内容与权限，确认仍要创建',
		errValidation: '字段校验未通过，请检查名称、合法 ID（小写字母开头）、用途与提示词是否完整。',
		errPayloadTooLarge: '提交内容超过 128KB 上限，请精简提示词后再试。',
		errAccessDenied: '当前连接没有全局修改权限，无法创建或撤销预设。',
		errReadOnly: '当前会话为只读模式，无法写入预设。',
		errModifiedAfterCreate: '该预设或团队在创建后已被手动修改，为防误删已拒绝自动撤销。请前往管理面板处理。',
		errNotCreated: '当前卡片尚未创建成功，无法执行撤销。',
		errUnavailable: '该操作当前不可用，请检查插件状态或刷新后重试。',
		errTransport: '暂时无法确认操作结果，请检查网络或刷新后查看卡片状态再重试。',
		errUnknown: '操作未完成（{reason}）。',
		saveCopyFail: '复制失败',
	},
	en: {
		candidateLabel: 'Candidates',
		candidateN: 'Option {n}',
		truncatedWarn: 'More than {max} candidates were proposed; showing only the first {max}.',
		strippedExtraPluginsWarn: 'For safety, extraPlugins entries were ignored.',
		droppedToolsWarn: 'Filtered unsupported tools: {tools}',
		badDataTitle: 'Unable to parse proposal',
		badDataDesc: 'The card payload does not contain a recognizable preset or team structure. Inspect the raw JSON or dismiss it.',
		rawJsonSummary: 'Show raw details JSON',
		copyJson: 'Copy JSON',
		copiedJson: 'Copied',
		dismiss: 'Not now',
		confirm: 'Create',
		confirmImport: 'Create & Import',
		confirming: 'Creating…',
		sourceBundled: 'Bundled',
		sourceCustom: 'Custom',
		undo: 'Undo',
		undoing: 'Undoing…',
		typePreset: 'Subagent Preset',
		typeTeam: 'Preset Team',
		createdTitle: 'Created and active',
		dismissedStatus: 'This proposal was dismissed.',
		undoneStatus: 'Creation undone (moved to Trash).',
		undoneExternalStatus: 'The item was already removed externally; card synced to undone.',
		fieldName: 'Name',
		fieldId: 'ID',
		fieldDesc: 'Purpose',
		fieldModel: 'Model (empty inherits main)',
		fieldModelPh: 'e.g. provider/model',
		fieldModelPick: 'Pick a discovered model',
		fieldEffort: 'Reasoning effort',
		fieldEffortDefault: 'Default',
		fieldTools: 'Tool permissions',
		toolEditLabel: 'edit / apply_patch',
		riskHigh: 'High risk',
		riskWrite: 'Write',
		fieldMcpMode: 'MCP access',
		mcpNone: 'None',
		mcpAllowlist: 'Allowlist',
		mcpUnrestricted: 'Unrestricted',
		fieldMcpList: 'MCP allowlist (comma-separated)',
		fieldCompaction: 'Auto compaction',
		fieldTimeContext: 'Time context',
		optGlobal: 'Global default',
		optOn: 'On',
		optOff: 'Off',
		promptSummary: 'View / edit system prompt ({n} chars)',
		teamModeLabel: 'Mode',
		teamParallel: 'Parallel',
		teamStaged: 'Staged',
		teamNotesLabel: 'Team notes (optional)',
		teamMembersTitle: 'Embedded members ({n})',
		memberNameLabel: 'Member name',
		memberRoleLabel: 'Role in team',
		memberStageLabel: 'Stage',
		memberPromptSummary: 'View / edit member prompt ({n} chars)',
		slugify: 'Slugify',
		idConflictMsg: 'This ID already exists. Change the ID above or tick overwrite below and try again.',
		overwriteLabel: 'Overwrite existing item with the same ID',
		highRiskWarn: 'This draft includes shell execution or wildcard MCP access. Review carefully before creating.',
		highRiskServerMsg: 'Security audit flagged high-risk permissions or patterns (shell, wildcard MCP, credential exfil, or prompt injection). Tick the box below to confirm if trusted.',
		confirmHighRiskLabel: 'I reviewed the prompt and permissions and confirm creation',
		errValidation: 'Validation failed. Check name, valid ID (lowercase letter start), purpose, and prompt.',
		errPayloadTooLarge: 'Payload exceeds the 128KB limit. Shorten the prompt and retry.',
		errAccessDenied: 'This connection lacks global access to create or undo presets.',
		errReadOnly: 'This session is read-only and cannot write presets.',
		errModifiedAfterCreate: 'This item was modified externally after creation. Undo refused to protect your edits.',
		errNotCreated: 'Nothing was created by this card yet.',
		errUnavailable: 'This action is currently unavailable.',
		errTransport: 'Could not confirm the result. Check the card state before retrying.',
		errUnknown: 'Action did not complete ({reason}).',
		saveCopyFail: 'Copy failed',
	},
}

let cachedCardModelsPromise = null
let cachedCardModels = null

function loadCardModelsOnce() {
	if (Array.isArray(cachedCardModels)) return Promise.resolve(cachedCardModels)
	if (cachedCardModelsPromise) return cachedCardModelsPromise
	cachedCardModelsPromise = api(undefined, { query: 'view=panel' })
		.then((res) => {
			const list = Array.isArray(res && res.availableModels) ? res.availableModels : []
			cachedCardModels = list
			return list
		})
		.catch(() => {
			cachedCardModelsPromise = null
			return []
		})
	return cachedCardModelsPromise
}

function cardIsPlainObject(value) {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 递归清洗对象中的 `undefined` 属性，满足 Typert `z.json()` 契约（M18）。 */
function stripUndefinedForJson(value) {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
	if (typeof value === 'number') return Number.isFinite(value) ? value : null
	if (Array.isArray(value)) {
		const out = []
		for (let i = 0; i < value.length; i++) {
			if (value[i] === undefined) continue
			out.push(stripUndefinedForJson(value[i]))
		}
		return out
	}
	if (typeof value === 'object') {
		const out = {}
		const keys = Object.keys(value)
		for (let i = 0; i < keys.length; i++) {
			const k = keys[i]
			if (value[k] === undefined) continue
			out[k] = stripUndefinedForJson(value[k])
		}
		return out
	}
	return undefined
}

function cardFnv1a(str) {
	let hash = 2166136261
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i)
		hash = Math.imul(hash, 16777619)
	}
	return (hash >>> 0).toString(36)
}

function cardSlugify(rawId, rawName, fallbackTitle, prefix) {
	const direct = typeof rawId === 'string' ? rawId.trim().toLowerCase() : ''
	if (ACTION_CARD_ID_RE.test(direct)) return direct
	const seed = direct || String(rawName || fallbackTitle || '').trim()
	if (!seed) return prefix + '-draft'
	let ascii = seed.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
	if (!ascii || !/[a-z]/.test(ascii)) return (prefix + '-' + cardFnv1a(seed)).slice(0, 32)
	if (!/^[a-z]/.test(ascii)) ascii = prefix + '-' + ascii
	return ascii.slice(0, 32).replace(/-+$/, '') || (prefix + '-' + cardFnv1a(seed))
}

function cardStringList(raw) {
	const out = []
	const seen = new Set()
	const items = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(/[,，、\s]+/) : [])
	for (let i = 0; i < items.length; i++) {
		if (typeof items[i] !== 'string') continue
		const v = items[i].trim()
		if (!v || seen.has(v)) continue
		seen.add(v)
		out.push(v)
	}
	return out
}

function cardFilterTools(raw) {
	const tools = []
	const droppedTools = []
	const seen = new Set()
	const droppedSeen = new Set()
	const items = cardStringList(raw)
	for (let i = 0; i < items.length; i++) {
		const name = items[i]
		if (ACTION_CARD_TOOL_SET.has(name)) {
			if (!seen.has(name)) { seen.add(name); tools.push(name) }
		} else if (!droppedSeen.has(name)) {
			droppedSeen.add(name)
			droppedTools.push(name)
		}
	}
	return { tools, droppedTools }
}

function cardHasExtraPlugins(obj) {
	return (Array.isArray(obj.extraPlugins) && obj.extraPlugins.length > 0)
		|| (Array.isArray(obj.extra_plugins) && obj.extra_plugins.length > 0)
		|| (Boolean(obj.extraPlugins) && !Array.isArray(obj.extraPlugins))
		|| (Boolean(obj.extra_plugins) && !Array.isArray(obj.extra_plugins))
}

function cardHasAnyPresetKey(obj) {
	return ACTION_CARD_PRESET_KEYS.some((k) => Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined)
}

function cardNormalizeMcp(raw) {
	const mcp = cardStringList(raw.mcp)
	const modeRaw = raw.mcpMode !== undefined ? raw.mcpMode : raw.mcp_mode
	const mcpMode = modeRaw === 'none' || modeRaw === 'allowlist' || modeRaw === 'unrestricted'
		? modeRaw
		: (mcp.length > 0 ? 'allowlist' : 'none')
	return { mcp, mcpMode }
}

function cardNormalizePreset(raw, title, idx) {
	const strippedExtraPlugins = cardHasExtraPlugins(raw)
	const name = typeof raw.name === 'string' && raw.name.trim() !== ''
		? raw.name.trim()
		: (title || ('Preset ' + (idx + 1)))
	const description = typeof raw.description === 'string' && raw.description.trim() !== ''
		? raw.description.trim()
		: (title || name)
	const systemPrompt = typeof raw.systemPrompt === 'string'
		? raw.systemPrompt
		: (typeof raw.system_prompt === 'string' ? raw.system_prompt : '')
	const id = cardSlugify(raw.id, name, title, 'preset')
	const tf = cardFilterTools(raw.tools)
	const mc = cardNormalizeMcp(raw)
	const eff = raw.reasoningEffort !== undefined ? raw.reasoningEffort : raw.reasoning_effort
	const tcRaw = raw.timeContext !== undefined ? raw.timeContext : raw.time_context
	const timeContext = tcRaw === true || tcRaw === 'true' ? 'true' : (tcRaw === false || tcRaw === 'false' ? 'false' : '')
	const compaction = raw.compaction === 'auto' || raw.compaction === 'off' ? raw.compaction : ''
	const scRaw = raw.subagentControl !== undefined ? raw.subagentControl : raw.subagent_control
	const subagentControl = scRaw === true || scRaw === 'true' ? true : (scRaw === false || scRaw === 'false' ? false : undefined)
	const lpiRaw = raw.loadProjectInstructions !== undefined ? raw.loadProjectInstructions : raw.load_project_instructions
	const loadProjectInstructions = lpiRaw === 'auto' || lpiRaw === true || lpiRaw === false ? lpiRaw : undefined
	const tmsRaw = raw.timeoutMs !== undefined ? raw.timeoutMs : raw.timeout_ms
	const timeoutNum = Number(tmsRaw)
	const timeoutMs = Number.isInteger(timeoutNum) && timeoutNum > 0 && timeoutNum <= ACTION_CARD_MAX_TIMEOUT_MS ? timeoutNum : undefined
	const skills = cardStringList(raw.skills)
	const smRaw = raw.skillsMode !== undefined ? raw.skillsMode : raw.skills_mode
	const skillsMode = smRaw === 'progressive' || smRaw === 'inline' ? smRaw : undefined
	const tags = cardStringList(raw.tags).map((x) => x.toLowerCase())
	return {
		kind: 'preset',
		droppedTools: tf.droppedTools,
		strippedExtraPlugins,
		preset: {
			id,
			name,
			description,
			systemPrompt,
			model: typeof raw.model === 'string' ? raw.model.trim() : '',
			reasoningEffort: typeof eff === 'string' ? eff.trim() : '',
			tools: tf.tools,
			mcpMode: mc.mcpMode,
			mcpText: mc.mcp.join(', '),
			compaction,
			timeContext,
			skills,
			skillsMode,
			tags,
			runtimeContext: typeof raw.runtimeContext === 'string' ? raw.runtimeContext : (typeof raw.runtime_context === 'string' ? raw.runtime_context : undefined),
			personaMode: typeof raw.personaMode === 'string' ? raw.personaMode : (typeof raw.persona_mode === 'string' ? raw.persona_mode : undefined),
			subagentControl,
			loadProjectInstructions,
			timeoutMs,
			enabled: raw.enabled !== false,
		},
	}
}

function cardNormalizeTeam(raw, title, idx) {
	const rawMembers = Array.isArray(raw.members) ? raw.members.filter(cardIsPlainObject) : []
	if (rawMembers.length === 0) return null
	const mode = raw.mode === 'staged' ? 'staged' : 'parallel'
	const name = typeof raw.name === 'string' && raw.name.trim() !== ''
		? raw.name.trim()
		: (title || ('Team ' + (idx + 1)))
	const description = typeof raw.description === 'string' && raw.description.trim() !== ''
		? raw.description.trim()
		: (title || name)
	const id = cardSlugify(raw.id, name, title, 'team')
	let strippedExtraPlugins = cardHasExtraPlugins(raw)
	const droppedSet = new Set()
	const usedIds = new Set()
	const members = []
	for (let i = 0; i < rawMembers.length; i++) {
		const m = rawMembers[i]
		if (cardHasExtraPlugins(m)) strippedExtraPlugins = true
		const rawMid = typeof m.memberId === 'string' ? m.memberId.trim() : (typeof m.member_id === 'string' ? m.member_id.trim() : '')
		let memberId = ACTION_CARD_MEMBER_ID_RE.test(rawMid) ? rawMid : ('m' + (i + 1))
		if (usedIds.has(memberId)) {
			let seq = i + 1
			while (usedIds.has('m' + seq)) seq++
			memberId = 'm' + seq
		}
		usedIds.add(memberId)
		const tf = cardFilterTools(m.tools)
		for (let j = 0; j < tf.droppedTools.length; j++) droppedSet.add(tf.droppedTools[j])
		const mc = cardNormalizeMcp(m)
		const eff = m.reasoningEffort !== undefined ? m.reasoningEffort : m.reasoning_effort
		const tcRaw = m.timeContext !== undefined ? m.timeContext : m.time_context
		const timeContext = tcRaw === true || tcRaw === 'true' ? true : (tcRaw === false || tcRaw === 'false' ? false : undefined)
		const scRaw = m.subagentControl !== undefined ? m.subagentControl : m.subagent_control
		const subagentControl = scRaw === true || scRaw === 'true' ? true : (scRaw === false || scRaw === 'false' ? false : undefined)
		const lpiRaw = m.loadProjectInstructions !== undefined ? m.loadProjectInstructions : m.load_project_instructions
		const loadProjectInstructions = lpiRaw === 'auto' || lpiRaw === true || lpiRaw === false ? lpiRaw : undefined
		const tmsRaw = m.timeoutMs !== undefined ? m.timeoutMs : m.timeout_ms
		const timeoutNum = Number(tmsRaw)
		const timeoutMs = Number.isInteger(timeoutNum) && timeoutNum > 0 && timeoutNum <= ACTION_CARD_MAX_TIMEOUT_MS ? timeoutNum : undefined
		const st = Number(m.stage)
		const stage = mode === 'staged' && Number.isInteger(st) && st >= 1 && st <= 20 ? st : 1
		members.push({
			memberId,
			name: typeof m.name === 'string' && m.name.trim() !== '' ? m.name.trim() : (typeof m.alias === 'string' && m.alias.trim() !== '' ? m.alias.trim() : ('Member ' + (i + 1))),
			description: typeof m.description === 'string' ? m.description.trim() : '',
			systemPrompt: typeof m.systemPrompt === 'string' ? m.systemPrompt : (typeof m.system_prompt === 'string' ? m.system_prompt : ''),
			tools: tf.tools,
			model: typeof m.model === 'string' ? m.model.trim() : '',
			reasoningEffort: typeof eff === 'string' ? eff.trim() : '',
			mcpMode: mc.mcpMode,
			mcp: mc.mcp,
			skills: cardStringList(m.skills),
			skillsMode: m.skillsMode === 'progressive' || m.skills_mode === 'progressive' ? 'progressive' : ((m.skillsMode === 'inline' || m.skills_mode === 'inline') ? 'inline' : undefined),
			runtimeContext: typeof m.runtimeContext === 'string' ? m.runtimeContext : (typeof m.runtime_context === 'string' ? m.runtime_context : undefined),
			personaMode: typeof m.personaMode === 'string' ? m.personaMode : (typeof m.persona_mode === 'string' ? m.persona_mode : undefined),
			compaction: m.compaction === 'auto' || m.compaction === 'off' ? m.compaction : undefined,
			timeContext,
			subagentControl,
			loadProjectInstructions,
			timeoutMs,
			enabled: m.enabled !== false,
			stage,
			alias: typeof m.alias === 'string' ? m.alias.trim() : '',
			roleInTeam: typeof m.roleInTeam === 'string' ? m.roleInTeam.trim() : (typeof m.role_in_team === 'string' ? m.role_in_team.trim() : ''),
		})
	}
	return {
		kind: 'team',
		droppedTools: [...droppedSet],
		strippedExtraPlugins,
		team: {
			id,
			name,
			description,
			mode,
			notes: typeof raw.notes === 'string' ? raw.notes : '',
			enabled: raw.enabled !== false,
			members,
		},
	}
}

const ACTION_CARD_SOURCE_META_KINDS = new Set(['bundled', 'custom'])

function cardExtractSourceMeta(entry) {
	if (!cardIsPlainObject(entry) || !cardIsPlainObject(entry.sourceMeta)) return undefined
	const raw = entry.sourceMeta
	const kind = typeof raw.kind === 'string' && ACTION_CARD_SOURCE_META_KINDS.has(raw.kind) ? raw.kind : null
	if (!kind) return undefined
	const meta = { kind }
	if (typeof raw.templateId === 'string' && raw.templateId.trim() !== '') meta.templateId = raw.templateId.trim()
	return meta
}

function cardSourceBadgeLabel(sourceMeta, tr) {
	if (!sourceMeta || !sourceMeta.kind) return ''
	if (sourceMeta.kind === 'bundled') return tr('sourceBundled')
	if (sourceMeta.kind === 'custom') return tr('sourceCustom')
	return ''
}

/** 同构纯 JS 归一化 `proposal.details`（供 Client 初始化表单与单测使用）。 */
function normalizeCardDraftForClient(rawDetails, fallbackTitle) {
	if (!cardIsPlainObject(rawDetails)) {
		return { candidates: [], truncated: false, totalCandidates: 0 }
	}
	const title = typeof fallbackTitle === 'string' ? fallbackTitle.trim() : ''
	const rawList = Array.isArray(rawDetails.candidates) ? rawDetails.candidates : [rawDetails]
	const totalCandidates = rawList.length
	const truncated = totalCandidates > ACTION_CARD_MAX_CANDIDATES
	const candidates = []
	for (let i = 0; i < rawList.length && candidates.length < ACTION_CARD_MAX_CANDIDATES; i++) {
		const entry = rawList[i]
		if (!cardIsPlainObject(entry)) continue
		const sourceMeta = cardExtractSourceMeta(entry)
		let norm = null
		if (entry.kind === 'team' || cardIsPlainObject(entry.team)) {
			norm = cardNormalizeTeam(cardIsPlainObject(entry.team) ? entry.team : entry, title, i)
		} else if (entry.kind === 'preset' || cardIsPlainObject(entry.preset)) {
			const target = cardIsPlainObject(entry.preset) ? entry.preset : entry
			if (cardHasAnyPresetKey(target)) norm = cardNormalizePreset(target, title, i)
		} else if (Array.isArray(entry.members)) {
			norm = cardNormalizeTeam(entry, title, i)
		} else if (cardHasAnyPresetKey(entry)) {
			norm = cardNormalizePreset(entry, title, i)
		}
		if (norm) {
			if (sourceMeta) norm.sourceMeta = sourceMeta
			candidates.push(norm)
		}
	}
	return { candidates, truncated, totalCandidates }
}

function buildDraftPayloadFromCandidate(candidate) {
	if (!candidate) return null
	if (candidate.kind === 'team') {
		const tm = candidate.team
		return stripUndefinedForJson({
			kind: 'team',
			team: {
				id: tm.id.trim(),
				name: tm.name.trim(),
				description: tm.description.trim(),
				mode: tm.mode === 'staged' ? 'staged' : 'parallel',
				notes: tm.notes && tm.notes.trim() !== '' ? tm.notes.trim() : undefined,
				enabled: tm.enabled !== false,
				members: (tm.members || []).map((m) => ({
					memberId: m.memberId,
					name: m.name.trim(),
					description: m.description && m.description.trim() !== '' ? m.description.trim() : undefined,
					systemPrompt: m.systemPrompt,
					tools: Array.isArray(m.tools) ? m.tools : [],
					model: m.model && m.model.trim() !== '' ? m.model.trim() : undefined,
					reasoningEffort: m.reasoningEffort && m.reasoningEffort.trim() !== '' ? m.reasoningEffort.trim() : undefined,
					mcpMode: m.mcpMode || 'none',
					mcp: m.mcpMode === 'allowlist' && Array.isArray(m.mcp) && m.mcp.length > 0 ? m.mcp : undefined,
					skills: Array.isArray(m.skills) && m.skills.length > 0 ? m.skills : undefined,
					skillsMode: m.skillsMode === 'progressive' ? 'progressive' : undefined,
					runtimeContext: m.runtimeContext || undefined,
					personaMode: m.personaMode || undefined,
					compaction: m.compaction || undefined,
					timeContext: typeof m.timeContext === 'boolean' ? m.timeContext : undefined,
					subagentControl: typeof m.subagentControl === 'boolean' ? m.subagentControl : undefined,
					loadProjectInstructions: m.loadProjectInstructions !== undefined ? m.loadProjectInstructions : undefined,
					timeoutMs: m.timeoutMs || undefined,
					enabled: m.enabled !== false,
					stage: tm.mode === 'staged' ? (m.stage || 1) : 1,
					alias: m.alias && m.alias.trim() !== '' ? m.alias.trim() : undefined,
					roleInTeam: m.roleInTeam && m.roleInTeam.trim() !== '' ? m.roleInTeam.trim() : undefined,
				})),
			},
		})
	}
	const p = candidate.preset
	const mcpList = cardStringList(p.mcpText)
	return stripUndefinedForJson({
		kind: 'preset',
		preset: {
			id: p.id.trim(),
			name: p.name.trim(),
			description: p.description.trim(),
			systemPrompt: p.systemPrompt,
			model: p.model && p.model.trim() !== '' ? p.model.trim() : undefined,
			reasoningEffort: p.reasoningEffort && p.reasoningEffort.trim() !== '' ? p.reasoningEffort.trim() : undefined,
			tools: Array.isArray(p.tools) ? p.tools : [],
			mcpMode: p.mcpMode || 'none',
			mcp: p.mcpMode === 'allowlist' && mcpList.length > 0 ? mcpList : undefined,
			skills: Array.isArray(p.skills) && p.skills.length > 0 ? p.skills : undefined,
			skillsMode: p.skillsMode === 'progressive' ? 'progressive' : undefined,
			tags: Array.isArray(p.tags) && p.tags.length > 0 ? p.tags : undefined,
			runtimeContext: p.runtimeContext || undefined,
			personaMode: p.personaMode || undefined,
			compaction: p.compaction === 'auto' || p.compaction === 'off' ? p.compaction : undefined,
			timeContext: p.timeContext === 'true' ? true : (p.timeContext === 'false' ? false : undefined),
			subagentControl: typeof p.subagentControl === 'boolean' ? p.subagentControl : undefined,
			loadProjectInstructions: p.loadProjectInstructions !== undefined ? p.loadProjectInstructions : undefined,
			timeoutMs: p.timeoutMs || undefined,
			enabled: p.enabled !== false,
		},
	})
}

function candidateHasLocalHighRisk(candidate) {
	if (!candidate) return false
	const checkOne = (tools, mcp) => {
		const list = Array.isArray(tools) ? tools : []
		if (list.some((x) => ACTION_CARD_HIGH_TOOLS.has(x))) return true
		const mList = Array.isArray(mcp) ? mcp : cardStringList(mcp)
		return mList.some((m) => ACTION_CARD_WILDCARD_MCP.has(String(m).trim()))
	}
	if (candidate.kind === 'team') {
		return (candidate.team.members || []).some((m) => checkOne(m.tools, m.mcpMode === 'allowlist' ? m.mcp : []))
	}
	return checkOne(candidate.preset.tools, candidate.preset.mcpMode === 'allowlist' ? candidate.preset.mcpText : '')
}

function cardTranslate(injectedT, key, vars) {
	const lang = getLang()
	const fallbackDict = ACTION_CARD_LOCALE_DICTS[lang] || ACTION_CARD_LOCALE_DICTS.zh
	let raw = typeof injectedT === 'function' ? injectedT(key, vars) : key
	if (!raw || raw === key) {
		raw = fallbackDict[key] !== undefined ? fallbackDict[key] : (ACTION_CARD_LOCALE_DICTS.zh[key] || key)
		if (!vars) return raw
		return raw.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m))
	}
	return raw
}

function formatCardRefusalMessage(reason, tr) {
	switch (reason) {
		case 'id-conflict': return tr('idConflictMsg')
		case 'high-risk-review-required': return tr('highRiskServerMsg')
		case 'validation-failed': return tr('errValidation')
		case 'payload-too-large': return tr('errPayloadTooLarge')
		case 'access-denied': return tr('errAccessDenied')
		case 'read-only': return tr('errReadOnly')
		case 'modified-after-create': return tr('errModifiedAfterCreate')
		case 'not-created': return tr('errNotCreated')
		case 'unavailable':
		case 'closing':
		case 'not-live-root':
		case 'unknown':
			return tr('errUnavailable')
		default:
			return tr('errUnknown', { reason: reason || 'unknown' })
	}
}

/** 对话内原生 action-card 正文组件（严禁提前 return 后再调用 hook）。 */
function PresetActionCardBody(props) {
	useStyle()
	const proposal = props.proposal || {}
	const parsed = useMemo(
		() => normalizeCardDraftForClient(proposal.details, proposal.title),
		[proposal.cardId, proposal.details, proposal.title],
	)
	const [drafts, setDrafts] = useState(() => parsed.candidates)
	const [activeIdx, setActiveIdx] = useState(0)
	const [overwrite, setOverwrite] = useState(false)
	const [confirmHighRisk, setConfirmHighRisk] = useState(false)
	const [needsConflictBox, setNeedsConflictBox] = useState(false)
	const [needsHighRiskBox, setNeedsHighRiskBox] = useState(false)
	const [busyVerb, setBusyVerb] = useState('')
	const [errorMsg, setErrorMsg] = useState('')
	const [copyState, setCopyState] = useState('')
	const [models, setModels] = useState(() => (Array.isArray(cachedCardModels) ? cachedCardModels : []))
	const [localDecision, setLocalDecision] = useState(null)

	useEffect(() => {
		setDrafts(parsed.candidates)
		setActiveIdx(0)
		setOverwrite(false)
		setConfirmHighRisk(false)
		setNeedsConflictBox(false)
		setNeedsHighRiskBox(false)
		setErrorMsg('')
		setLocalDecision(null)
	}, [proposal.cardId])

	const effectiveDecision = props.decision || localDecision
	const phase = effectiveDecision && effectiveDecision.phase ? effectiveDecision.phase : ''

	useEffect(() => {
		if (phase || parsed.candidates.length === 0 || models.length > 0) return
		let alive = true
		loadCardModelsOnce().then((list) => {
			if (alive && Array.isArray(list) && list.length > 0) setModels(list)
		})
		return () => { alive = false }
	}, [phase, parsed.candidates.length, models.length])

	const tr = useCallback((key, vars) => cardTranslate(props.t, key, vars), [props.t])

	const activeCandidate = drafts[activeIdx] || drafts[0] || null
	const hasLocalHighRisk = useMemo(() => candidateHasLocalHighRisk(activeCandidate), [activeCandidate])
	const modelOptions = useMemo(() => {
		const opts = [{ value: '', label: tr('fieldEffortDefault'), sub: '' }]
		for (let i = 0; i < models.length; i++) {
			const m = models[i]
			if (m && m.value) opts.push({ value: m.value, label: m.label || m.value, sub: m.value })
		}
		return opts
	}, [models, tr])

	const effortOptions = useMemo(() => {
		const base = ['low', 'medium', 'high', 'max']
		const opts = [{ value: '', label: tr('fieldEffortDefault'), sub: '' }]
		const seen = new Set()
		const selModel = activeCandidate && activeCandidate.kind === 'preset' && activeCandidate.preset.model
			? models.find((m) => m && m.value === activeCandidate.preset.model)
			: null
		const list = selModel && Array.isArray(selModel.reasoningEfforts) && selModel.reasoningEfforts.length > 0
			? selModel.reasoningEfforts
			: base
		for (let i = 0; i < list.length; i++) {
			const item = list[i]
			const id = typeof item === 'string' ? item : (item && item.id ? item.id : '')
			if (!id || seen.has(id)) continue
			seen.add(id)
			opts.push({ value: id, label: typeof item === 'object' && item.name ? item.name : id, sub: '' })
		}
		return opts
	}, [activeCandidate, models, tr])

	const updateActivePreset = useCallback((patch) => {
		setDrafts((old) => old.map((cand, idx) => (
			idx === activeIdx && cand.kind === 'preset'
				? { ...cand, preset: { ...cand.preset, ...patch } }
				: cand
		)))
		if (Object.prototype.hasOwnProperty.call(patch, 'id')) {
			setOverwrite(false)
			setNeedsConflictBox(false)
		}
		setErrorMsg('')
	}, [activeIdx])

	const updateActiveTeam = useCallback((patch) => {
		setDrafts((old) => old.map((cand, idx) => (
			idx === activeIdx && cand.kind === 'team'
				? { ...cand, team: { ...cand.team, ...patch } }
				: cand
		)))
		if (Object.prototype.hasOwnProperty.call(patch, 'id')) {
			setOverwrite(false)
			setNeedsConflictBox(false)
		}
		setErrorMsg('')
	}, [activeIdx])

	const updateActiveMember = useCallback((memberIdx, patch) => {
		setDrafts((old) => old.map((cand, idx) => {
			if (idx !== activeIdx || cand.kind !== 'team') return cand
			const nextMembers = cand.team.members.map((m, mi) => (mi === memberIdx ? { ...m, ...patch } : m))
			return { ...cand, team: { ...cand.team, members: nextMembers } }
		}))
		setErrorMsg('')
	}, [activeIdx])

	const runVerb = useCallback(async (verb, payload) => {
		if (busyVerb || typeof props.act !== 'function') return
		setBusyVerb(verb)
		setErrorMsg('')
		try {
			const cleanPayload = payload === undefined ? undefined : stripUndefinedForJson(payload)
			const res = await props.act(verb, cleanPayload)
			if (!res) {
				setErrorMsg(tr('errTransport'))
				return
			}
			if (res.status === 'settled' && res.decision) {
				setLocalDecision(res.decision)
				setNeedsConflictBox(false)
				setNeedsHighRiskBox(false)
				return
			}
			if (res.status === 'refused') {
				if (res.reason === 'id-conflict') setNeedsConflictBox(true)
				if (res.reason === 'high-risk-review-required') setNeedsHighRiskBox(true)
				setErrorMsg(formatCardRefusalMessage(res.reason, tr))
				return
			}
			if (res.status === 'unconfirmed') {
				setErrorMsg(tr('errTransport'))
			}
		} catch {
			setErrorMsg(tr('errTransport'))
		} finally {
			setBusyVerb('')
		}
	}, [busyVerb, props.act, tr])

	const handleConfirm = useCallback(() => {
		const draftPayload = buildDraftPayloadFromCandidate(activeCandidate)
		if (!draftPayload) {
			setErrorMsg(tr('errValidation'))
			return
		}
		const payload = { draft: draftPayload }
		if (overwrite) payload.overwrite = true
		if (confirmHighRisk) payload.confirmHighRisk = true
		void runVerb('confirm', payload)
	}, [activeCandidate, overwrite, confirmHighRisk, runVerb, tr])

	const handleCopyRaw = useCallback(async () => {
		let text = ''
		try { text = JSON.stringify(proposal.details, null, 2) } catch { text = String(proposal.details) }
		const ok = await copyText(text)
		setCopyState(ok ? tr('copiedJson') : tr('saveCopyFail'))
	}, [proposal.details, tr])

	// 1. 已创建态
	if (phase === 'created') {
		const data = effectiveDecision.data || {}
		const isTeam = data.entryType === 'team'
		return h('div', { className: 'af-card' },
			props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
			h('div', { className: 'af-card-status af-card-status-created', role: 'status' },
				h('div', { className: 'af-card-status-main' },
					h(Icon, { name: 'check', size: 15 }),
					h('span', { className: 'af-card-status-title' }, tr('createdTitle')),
					h('span', { className: 'af-card-badge' }, isTeam ? tr('typeTeam') : tr('typePreset')),
					h('span', { className: 'af-card-status-name' }, data.name || data.presetId || ''),
					data.presetId ? h('span', { className: 'af-row-slug' }, data.presetId) : null,
				),
				h(Button, {
					small: true,
					outline: true,
					disabled: Boolean(busyVerb),
					ariaBusy: busyVerb === 'undo',
					onClick: () => runVerb('undo'),
				}, busyVerb === 'undo' ? tr('undoing') : tr('undo')),
			),
			errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
		)
	}

	// 2. 已忽略 / 已撤销态
	if (phase === 'dismissed' || phase === 'undone') {
		const data = effectiveDecision.data || {}
		const text = phase === 'dismissed'
			? tr('dismissedStatus')
			: (data.reason === 'deleted-external' ? tr('undoneExternalStatus') : tr('undoneStatus'))
		return h('div', { className: 'af-card' },
			props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
			h('div', { className: 'af-card-status af-card-status-muted', role: 'status' },
				h('span', null, text),
				data.presetId ? h('span', { className: 'af-row-slug' }, data.presetId) : null,
			),
		)
	}

	// 3. 坏数据兜底（绝不白屏且不只返回空 fallback）
	if (!activeCandidate) {
		let prettyJson = ''
		try { prettyJson = JSON.stringify(proposal.details, null, 2) } catch { prettyJson = String(proposal.details) }
		return h('div', { className: 'af-card' },
			props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
			h('div', { className: 'af-card-error-box', role: 'alert' },
				h('div', { className: 'af-card-error-title' }, tr('badDataTitle')),
				h('p', { className: 'af-card-error-desc' }, tr('badDataDesc')),
				h('details', { className: 'af-card-details' },
					h('summary', { className: 'af-card-details-summary' }, tr('rawJsonSummary')),
					h('div', { className: 'af-card-raw-wrap' },
						h('pre', { className: 'af-card-raw-pre' }, prettyJson),
						h(Button, { small: true, outline: true, onClick: handleCopyRaw }, copyState || tr('copyJson')),
					),
				),
			),
			errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
			h('div', { className: 'af-card-footer' },
				h(Button, {
					small: true,
					outline: true,
					disabled: Boolean(busyVerb),
					onClick: () => runVerb('dismiss'),
				}, tr('dismiss')),
			),
		)
	}

	// 4. 待确认可编辑态
	const toggleTool = (tools, toolName, applyFn) => {
		const has = tools.includes(toolName)
		const next = has ? tools.filter((x) => x !== toolName) : [...tools, toolName]
		applyFn(next)
	}

	const renderToolGrid = (tools, disabled, onUpdateTools) => h('div', { className: 'af-card-tools' },
		ACTION_CARD_KNOWN_TOOLS.map((tool) => {
			const checked = tools.includes(tool)
			const isHigh = ACTION_CARD_HIGH_TOOLS.has(tool)
			const isWrite = ACTION_CARD_WRITE_TOOLS.has(tool)
			return h('label', {
				key: tool,
				className: 'af-card-tool-chip' + (checked ? ' af-card-tool-chip-on' : ''),
			},
				h(Checkbox, {
					checked,
					disabled,
					label: tool,
					onChange: () => toggleTool(tools, tool, onUpdateTools),
				}),
				h('span', { className: 'af-card-tool-name' }, tool === 'edit' ? tr('toolEditLabel') : tool),
				isHigh ? h('span', { className: 'af-card-risk af-card-risk-high' }, tr('riskHigh')) : null,
				!isHigh && isWrite ? h('span', { className: 'af-card-risk af-card-risk-write' }, tr('riskWrite')) : null,
			)
		}),
	)

	const isBusy = Boolean(busyVerb)
	const showHighRiskBanner = hasLocalHighRisk || needsHighRiskBox

	return h('div', { className: 'af-card' },
		props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
		drafts.length > 1 ? h('div', { className: 'af-card-candidates' },
			h(SegmentedControl, {
				value: String(activeIdx),
				ariaLabel: tr('candidateLabel'),
				disabled: isBusy,
				options: drafts.map((c, idx) => ({
					value: String(idx),
					label: (c.kind === 'team' ? c.team.name : c.preset.name) || tr('candidateN', { n: idx + 1 }),
				})),
				onChange: (val) => {
					setActiveIdx(Number(val))
					setOverwrite(false)
					setNeedsConflictBox(false)
					setNeedsHighRiskBox(false)
					setErrorMsg('')
				},
			}),
		) : null,
		parsed.truncated ? h('div', { className: 'af-warn-banner', role: 'status' }, tr('truncatedWarn', { max: ACTION_CARD_MAX_CANDIDATES })) : null,
		activeCandidate.strippedExtraPlugins ? h('div', { className: 'af-warn-banner', role: 'status' }, tr('strippedExtraPluginsWarn')) : null,
		activeCandidate.droppedTools && activeCandidate.droppedTools.length > 0
			? h('div', { className: 'af-warn-banner', role: 'status' }, tr('droppedToolsWarn', { tools: activeCandidate.droppedTools.join(', ') }))
			: null,
		activeCandidate.kind === 'preset'
			? h('div', { className: 'af-card-form' },
				h('div', { className: 'af-card-row-head' },
					h('span', { className: 'af-card-badge' }, tr('typePreset')),
					activeCandidate.sourceMeta ? h('span', { className: 'af-card-badge af-card-source-badge' }, cardSourceBadgeLabel(activeCandidate.sourceMeta, tr)) : null,
				),
				h('div', { className: 'af-grid-2' },
					h(Field, { label: tr('fieldName') },
						h('input', {
							className: 'af-input',
							value: activeCandidate.preset.name,
							disabled: isBusy,
							onChange: (e) => updateActivePreset({ name: e.target.value }),
						}),
					),
					h(Field, { label: tr('fieldId') },
						h('div', { className: 'af-card-id-row' },
							h('input', {
								className: 'af-input af-input-mono',
								value: activeCandidate.preset.id,
								disabled: isBusy,
								onChange: (e) => updateActivePreset({ id: e.target.value }),
							}),
							h(Button, {
								small: true,
								outline: true,
								disabled: isBusy,
								onClick: () => updateActivePreset({ id: cardSlugify('', activeCandidate.preset.name, proposal.title, 'preset') }),
							}, tr('slugify')),
						),
					),
				),
				h(Field, { label: tr('fieldDesc') },
					h('input', {
						className: 'af-input',
						value: activeCandidate.preset.description,
						disabled: isBusy,
						onChange: (e) => updateActivePreset({ description: e.target.value }),
					}),
				),
				h('div', { className: 'af-grid-2' },
					h(Field, { label: tr('fieldModel') },
						h('div', { className: 'af-card-model-box' },
							h('input', {
								className: 'af-input af-input-mono',
								value: activeCandidate.preset.model,
								disabled: isBusy,
								placeholder: tr('fieldModelPh'),
								onChange: (e) => updateActivePreset({ model: e.target.value }),
							}),
							models.length > 0 ? h(OptionSelect, {
								value: activeCandidate.preset.model,
								options: modelOptions,
								disabled: isBusy,
								searchable: modelOptions.length > 6,
								ariaLabel: tr('fieldModelPick'),
								onChange: (val) => updateActivePreset({ model: val }),
							}) : null,
						),
					),
					h(Field, { label: tr('fieldEffort') },
						h(OptionSelect, {
							value: activeCandidate.preset.reasoningEffort,
							options: effortOptions,
							disabled: isBusy,
							ariaLabel: tr('fieldEffort'),
							onChange: (val) => updateActivePreset({ reasoningEffort: val }),
						}),
					),
				),
				h(Field, { label: tr('fieldTools') },
					renderToolGrid(activeCandidate.preset.tools, isBusy, (next) => updateActivePreset({ tools: next })),
				),
				h('div', { className: 'af-card-toggles' },
					h(Field, { label: tr('fieldMcpMode') },
						h(SegmentedControl, {
							value: activeCandidate.preset.mcpMode,
							ariaLabel: tr('fieldMcpMode'),
							disabled: isBusy,
							options: [
								{ value: 'none', label: tr('mcpNone') },
								{ value: 'allowlist', label: tr('mcpAllowlist') },
								{ value: 'unrestricted', label: tr('mcpUnrestricted') },
							],
							onChange: (val) => updateActivePreset({ mcpMode: val }),
						}),
					),
					h(Field, { label: tr('fieldCompaction') },
						h(SegmentedControl, {
							value: activeCandidate.preset.compaction || '',
							ariaLabel: tr('fieldCompaction'),
							disabled: isBusy,
							options: [
								{ value: '', label: tr('optGlobal') },
								{ value: 'auto', label: tr('optOn') },
								{ value: 'off', label: tr('optOff') },
							],
							onChange: (val) => updateActivePreset({ compaction: val }),
						}),
					),
					h(Field, { label: tr('fieldTimeContext') },
						h(SegmentedControl, {
							value: activeCandidate.preset.timeContext || '',
							ariaLabel: tr('fieldTimeContext'),
							disabled: isBusy,
							options: [
								{ value: '', label: tr('optGlobal') },
								{ value: 'true', label: tr('optOn') },
								{ value: 'false', label: tr('optOff') },
							],
							onChange: (val) => updateActivePreset({ timeContext: val }),
						}),
					),
				),
				activeCandidate.preset.mcpMode === 'allowlist'
					? h(Field, { label: tr('fieldMcpList') },
						h('input', {
							className: 'af-input af-input-mono',
							value: activeCandidate.preset.mcpText,
							disabled: isBusy,
							placeholder: 'github, context7',
							onChange: (e) => updateActivePreset({ mcpText: e.target.value }),
						}),
					)
					: null,
				h('details', { className: 'af-card-details' },
					h('summary', { className: 'af-card-details-summary' }, tr('promptSummary', { n: activeCandidate.preset.systemPrompt.length })),
					h('textarea', {
						className: 'af-textarea af-textarea-sm',
						value: activeCandidate.preset.systemPrompt,
						disabled: isBusy,
						onChange: (e) => updateActivePreset({ systemPrompt: e.target.value }),
					}),
				),
			)
			: h('div', { className: 'af-card-form' },
				h('div', { className: 'af-card-row-head' },
					h('span', { className: 'af-card-badge' }, tr('typeTeam')),
					activeCandidate.sourceMeta ? h('span', { className: 'af-card-badge af-card-source-badge' }, cardSourceBadgeLabel(activeCandidate.sourceMeta, tr)) : null,
				),
				h('div', { className: 'af-grid-2' },
					h(Field, { label: tr('fieldName') },
						h('input', {
							className: 'af-input',
							value: activeCandidate.team.name,
							disabled: isBusy,
							onChange: (e) => updateActiveTeam({ name: e.target.value }),
						}),
					),
					h(Field, { label: tr('fieldId') },
						h('div', { className: 'af-card-id-row' },
							h('input', {
								className: 'af-input af-input-mono',
								value: activeCandidate.team.id,
								disabled: isBusy,
								onChange: (e) => updateActiveTeam({ id: e.target.value }),
							}),
							h(Button, {
								small: true,
								outline: true,
								disabled: isBusy,
								onClick: () => updateActiveTeam({ id: cardSlugify('', activeCandidate.team.name, proposal.title, 'team') }),
							}, tr('slugify')),
						),
					),
				),
				h(Field, { label: tr('fieldDesc') },
					h('input', {
						className: 'af-input',
						value: activeCandidate.team.description,
						disabled: isBusy,
						onChange: (e) => updateActiveTeam({ description: e.target.value }),
					}),
				),
				h(Field, { label: tr('teamModeLabel') },
					h(SegmentedControl, {
						value: activeCandidate.team.mode,
						ariaLabel: tr('teamModeLabel'),
						disabled: isBusy,
						options: [
							{ value: 'parallel', label: tr('teamParallel') },
							{ value: 'staged', label: tr('teamStaged') },
						],
						onChange: (val) => updateActiveTeam({ mode: val }),
					}),
				),
				h(Field, { label: tr('teamNotesLabel') },
					h('input', {
						className: 'af-input',
						value: activeCandidate.team.notes,
						disabled: isBusy,
						onChange: (e) => updateActiveTeam({ notes: e.target.value }),
					}),
				),
				h('div', { className: 'af-card-members' },
					h('div', { className: 'af-field-label' }, tr('teamMembersTitle', { n: activeCandidate.team.members.length })),
					activeCandidate.team.members.map((m, mi) => {
						const hasHigh = m.tools.some((x) => ACTION_CARD_HIGH_TOOLS.has(x))
						const hasWrite = m.tools.some((x) => ACTION_CARD_WRITE_TOOLS.has(x))
						return h('div', { key: m.memberId + '-' + mi, className: 'af-card-member' },
							h('div', { className: 'af-card-member-head' },
								h('span', { className: 'af-row-slug' }, m.memberId),
								hasHigh ? h('span', { className: 'af-card-risk af-card-risk-high' }, tr('riskHigh')) : null,
								!hasHigh && hasWrite ? h('span', { className: 'af-card-risk af-card-risk-write' }, tr('riskWrite')) : null,
							),
							h('div', { className: 'af-grid-2' },
								h(Field, { label: tr('memberNameLabel') },
									h('input', {
										className: 'af-input',
										value: m.name,
										disabled: isBusy,
										onChange: (e) => updateActiveMember(mi, { name: e.target.value }),
									}),
								),
								activeCandidate.team.mode === 'staged'
									? h(Field, { label: tr('memberStageLabel') },
										h('input', {
											type: 'number',
											min: 1,
											max: 20,
											className: 'af-input af-num',
											value: String(m.stage || 1),
											disabled: isBusy,
											onChange: (e) => updateActiveMember(mi, { stage: Math.max(1, Math.min(20, Number(e.target.value) || 1)) }),
										}),
									)
									: h(Field, { label: tr('memberRoleLabel') },
										h('input', {
											className: 'af-input',
											value: m.roleInTeam || '',
											disabled: isBusy,
											onChange: (e) => updateActiveMember(mi, { roleInTeam: e.target.value }),
										}),
									),
							),
							activeCandidate.team.mode === 'staged'
								? h(Field, { label: tr('memberRoleLabel') },
									h('input', {
										className: 'af-input',
										value: m.roleInTeam || '',
										disabled: isBusy,
										onChange: (e) => updateActiveMember(mi, { roleInTeam: e.target.value }),
									}),
								)
								: null,
							renderToolGrid(m.tools, isBusy, (next) => updateActiveMember(mi, { tools: next })),
							h('details', { className: 'af-card-details' },
								h('summary', { className: 'af-card-details-summary' }, tr('memberPromptSummary', { n: m.systemPrompt.length })),
								h('textarea', {
									className: 'af-textarea af-textarea-sm',
									value: m.systemPrompt,
									disabled: isBusy,
									onChange: (e) => updateActiveMember(mi, { systemPrompt: e.target.value }),
								}),
							),
						)
					}),
				),
			),
		showHighRiskBanner ? h('div', { className: 'af-warn-banner', role: 'status' },
			h('div', null, needsHighRiskBox ? tr('highRiskServerMsg') : tr('highRiskWarn')),
			h('label', { className: 'af-card-check-row' },
				h(Checkbox, {
					checked: confirmHighRisk,
					disabled: isBusy,
					label: tr('confirmHighRiskLabel'),
					onChange: () => setConfirmHighRisk((v) => !v),
				}),
				h('span', null, tr('confirmHighRiskLabel')),
			),
		) : null,
		needsConflictBox ? h('div', { className: 'af-warn-banner', role: 'status' },
			h('div', null, tr('idConflictMsg')),
			h('label', { className: 'af-card-check-row' },
				h(Checkbox, {
					checked: overwrite,
					disabled: isBusy,
					label: tr('overwriteLabel'),
					onChange: () => setOverwrite((v) => !v),
				}),
				h('span', null, tr('overwriteLabel')),
			),
		) : null,
		errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
		h('div', { className: 'af-card-footer' },
			h(Button, {
				small: true,
				outline: true,
				disabled: isBusy,
				onClick: () => runVerb('dismiss'),
			}, tr('dismiss')),
			h(Button, {
				small: true,
				primary: true,
				disabled: isBusy,
				ariaBusy: busyVerb === 'confirm',
				onClick: handleConfirm,
			}, busyVerb === 'confirm'
				? tr('confirming')
				: (activeCandidate.sourceMeta && activeCandidate.sourceMeta.kind === 'bundled'
					? tr('confirmImport')
					: tr('confirm'))),
		),
	)
}
