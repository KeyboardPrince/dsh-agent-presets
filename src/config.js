/**
 * 预设子智能体的数据校验（Standard Schema，Cordis 直接消费）。
 *
 * 校验失败必须给出明确 issue，禁止静默忽略——配置文件里一个 typo
 * 应该大声失败，而不是装作没事。
 *
 * @module dsh-agent-presets/config
 */

/** 预设 ID 的合法形态：小写字母开头，小写字母/数字/连字符。 */
const ID_PATTERN = /^[a-z][a-z0-9-]*$/

/**
 * 工具白名单允许的全部工具名 → 插件行的映射见 tools-map.js。
 * 这里只校验"是不是认识的工具名"，不认识的直接报错，防 UI/手改拼错。
 */
const TOOL_NAMES = new Set([
	'read', 'read_image', 'write', 'edit',
	'glob', 'grep',
	'web_search', 'web_fetch',
	'pwsh', 'bash',
	'todo_write',
])

/** 校验器和面板共用的已知工具名清单（稳定顺序）。 */
export const KNOWN_TOOLS = [...TOOL_NAMES]

/** 允许的运行时上下文模式：auto 按工具自动决定，always 始终注入，never 始终关闭。 */
export const RUNTIME_CONTEXT_MODES = ['auto', 'always', 'never']
const RUNTIME_CONTEXT_SET = new Set(RUNTIME_CONTEXT_MODES)

/** 允许的人设模式：complete 完全接管系统提示词，append 保留宿主基线并追加人设。 */
export const PERSONA_MODES = ['complete', 'append']
const PERSONA_MODE_SET = new Set(PERSONA_MODES)

/** 允许的预设级自动压缩覆盖：省略跟随全局，auto 开启，off 关闭整组。 */
export const COMPACTION_MODES = ['auto', 'off']
const COMPACTION_MODE_SET = new Set(COMPACTION_MODES)

/** 允许的项目指令（AGENTS.md / CLAUDE.md）加载模式。 */
export const LOAD_INSTRUCTION_MODES = ['auto', true, false]

/** 允许的 Skills 注入模式：inline（默认内联全文）或 progressive（仅注入元数据目录并挂载 load_preset_skill）。 */
export const SKILLS_MODES = ['inline', 'progressive']
const SKILLS_MODE_SET = new Set(SKILLS_MODES)

/** 允许的 MCP 权限模式：unrestricted 不限制（老配置兼容默认），none 全部禁用，allowlist 仅白名单。 */
export const MCP_MODES = ['unrestricted', 'none', 'allowlist']
const MCP_MODE_SET = new Set(MCP_MODES)

/** 自动压缩触发比例合法区间（M8：0.50～0.90，步进 0.05，默认 0.90）。 */
export const MIN_COMPACTION_THRESHOLD_RATIO = 0.5
export const MAX_COMPACTION_THRESHOLD_RATIO = 0.9
export const DEFAULT_COMPACTION_THRESHOLD_RATIO = 0.9
export const COMPACTION_THRESHOLD_STEP = 0.05

/** 运行中超时上限（毫秒，1 小时）。 */
export const MAX_TIMEOUT_MS = 3_600_000

/**
 * 校验全局自动压缩触发比例（M8：有限数值且严格在 [0.50, 0.90] 内）。
 *
 * @param raw - 输入值。
 * @returns `{ ok: true, value: number }` 或 `{ ok: false, message: string }`。
 */
export function validateCompactionThresholdRatio(raw) {
	if (typeof raw !== 'number' || !Number.isFinite(raw)) {
		return { ok: false, message: 'compactionThresholdRatio 必须是有限数字' }
	}
	if (raw < MIN_COMPACTION_THRESHOLD_RATIO || raw > MAX_COMPACTION_THRESHOLD_RATIO) {
		return { ok: false, message: `compactionThresholdRatio 必须在 ${MIN_COMPACTION_THRESHOLD_RATIO.toFixed(2)}～${MAX_COMPACTION_THRESHOLD_RATIO.toFixed(2)} 之间` }
	}
	const rounded = Math.round(raw * 100) / 100
	return { ok: true, value: rounded }
}

/** 单个标签合法长度上限。 */
const MAX_TAG_LENGTH = 32

/**
 * 不内置任何预设：全新安装就是空的，由用户在面板里建。
 * 空数组是合法状态（用户删光了也是空），不会被重新灌入。
 */
export const DEFAULT_PRESETS = []

const ALLOWED_PRESET_KEYS_LIST = [
	'id', 'name', 'description', 'systemPrompt',
	'model', 'reasoningEffort', 'tools', 'enabled',
	'runtimeContext', 'personaMode', 'tags',
	'mcp', 'mcpMode', 'skills', 'skillsMode', 'extraPlugins', 'pinned',
	'compaction', 'timeContext', 'subagentControl',
	'loadProjectInstructions', 'timeoutMs',
]
const ALLOWED_PRESET_KEYS = new Set(ALLOWED_PRESET_KEYS_LIST)
const LEGACY_PRESET_KEYS = new Set(['outputContract'])
const ALLOWED_CONFIG_KEYS_LIST = [
	'presets', 'orchestration',
	'storageMode', 'storageDir', 'workspaceDir',
]
const ALLOWED_CONFIG_KEYS = new Set(ALLOWED_CONFIG_KEYS_LIST)
/** 已下线的历史编排子策略字段：允许老配置平滑加载并静默忽略，避免升级报错。 */
const LEGACY_CONFIG_KEYS = new Set(['orchestrationPolicy', 'customOrchestrationPrompt'])

/**
 * 校验一个预设对象；返回 `{ value }` 或 `{ issues }`。
 *
 * @param raw - UI 或配置文件里来的单个预设。
 * @param seen - 同一次校验里已出现过的预设 ID 集合（查重）。
 */
export function validatePreset(raw, seen) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { issues: [{ message: '每个预设必须是一个对象' }] }
	}
	const issues = []
	for (const key of Object.keys(raw)) {
		if (!ALLOWED_PRESET_KEYS.has(key) && !LEGACY_PRESET_KEYS.has(key)) {
			issues.push({ message: `预设不认识字段 ${JSON.stringify(key)}，只接受 ${ALLOWED_PRESET_KEYS_LIST.join(', ')}` })
		}
	}
	const str = (key, required) => {
		const value = raw[key]
		if (value === undefined && !required) return undefined
		if (typeof value !== 'string' || value.trim() === '') {
			issues.push({ message: `预设的 ${key} 必须是非空字符串` })
			return undefined
		}
		return value.trim()
	}
	const id = str('id', true)
	if (id !== undefined) {
		if (!ID_PATTERN.test(id)) {
			issues.push({ message: `预设 id ${JSON.stringify(id)} 必须匹配 ${ID_PATTERN}` })
		}
		if (seen.has(id)) {
			issues.push({ message: `预设 id ${JSON.stringify(id)} 重复` })
		}
		seen.add(id)
	}
	const name = str('name', true)
	const description = str('description', true)
	// systemPrompt（完整系统提示词）是预设的核心，必填。
	const systemPrompt = str('systemPrompt', true)

	// model：可选。给了就必须是 "provider/model"，第一段 provider，其余全是 model。
	// model 名本身可以带斜杠（实测授权路由有 magpie/auto/kimi-k3.1-pro 这种形态），
	// 所以只按第一个 / 切分，不能假设整串只有两个 /。
	let model
	if (raw.model !== undefined && raw.model !== null && raw.model !== '') {
		if (typeof raw.model !== 'string') {
			issues.push({ message: '预设 model 必须是 "provider/model" 形式的字符串' })
		} else {
			const slash = raw.model.indexOf('/')
			const provider = slash < 0 ? '' : raw.model.slice(0, slash).trim()
			const modelName = slash < 0 ? '' : raw.model.slice(slash + 1).trim()
			if (provider === '' || modelName === '') {
				issues.push({ message: `预设 model ${JSON.stringify(raw.model)} 必须是 "provider/model"，两段都不能为空` })
			} else {
				model = `${provider}/${modelName}`
			}
		}
	}

	// reasoningEffort：可选，思考强度（如 low / medium / high / max）。
	let reasoningEffort
	if (raw.reasoningEffort !== undefined && raw.reasoningEffort !== null && raw.reasoningEffort !== '') {
		if (typeof raw.reasoningEffort !== 'string' || raw.reasoningEffort.trim() === '') {
			issues.push({ message: '预设 reasoningEffort 必须是非空字符串' })
		} else {
			reasoningEffort = raw.reasoningEffort.trim()
		}
	}

	// tools：可选。给了就必须是认识的工具名数组。
	let tools
	if (raw.tools !== undefined && raw.tools !== null) {
		if (!Array.isArray(raw.tools) || raw.tools.some((t) => typeof t !== 'string')) {
			issues.push({ message: '预设 tools 必须是工具名字符串数组' })
		} else {
			const unknown = raw.tools.filter((t) => !TOOL_NAMES.has(t))
			if (unknown.length > 0) {
				issues.push({ message: `预设 tools 里有不认识的工具名：${unknown.join(', ')}；可用：${[...TOOL_NAMES].join(', ')}` })
			} else {
				tools = [...new Set(raw.tools)]
			}
		}
	}

	// runtimeContext：可选，'auto' | 'always' | 'never'。
	let runtimeContext
	if (raw.runtimeContext !== undefined && raw.runtimeContext !== null && raw.runtimeContext !== '') {
		if (typeof raw.runtimeContext !== 'string' || !RUNTIME_CONTEXT_SET.has(raw.runtimeContext)) {
			issues.push({ message: `预设 runtimeContext 必须是 ${RUNTIME_CONTEXT_MODES.join(' / ')} 之一` })
		} else {
			runtimeContext = raw.runtimeContext
		}
	}

	// personaMode：可选，'complete' | 'append'。
	let personaMode
	if (raw.personaMode !== undefined && raw.personaMode !== null && raw.personaMode !== '') {
		if (typeof raw.personaMode !== 'string' || !PERSONA_MODE_SET.has(raw.personaMode)) {
			issues.push({ message: `预设 personaMode 必须是 ${PERSONA_MODES.join(' / ')} 之一` })
		} else {
			personaMode = raw.personaMode
		}
	}

	// tags：可选字符串数组，用于分类筛选和批量标签定位；自动去空白、转小写、去重。
	let tags
	if (raw.tags !== undefined && raw.tags !== null) {
		if (!Array.isArray(raw.tags) || raw.tags.some((t) => typeof t !== 'string')) {
			issues.push({ message: '预设 tags 必须是字符串数组' })
		} else {
			const normalized = []
			const tagSeen = new Set()
			for (const item of raw.tags) {
				const tag = item.trim().toLowerCase()
				if (tag === '') {
					issues.push({ message: '预设 tags 不能包含空字符串' })
					break
				}
				if (tag.length > MAX_TAG_LENGTH) {
					issues.push({ message: `预设标签 ${JSON.stringify(tag)} 超过 ${MAX_TAG_LENGTH} 个字符` })
					break
				}
				if (!tagSeen.has(tag)) {
					tagSeen.add(tag)
					normalized.push(tag)
				}
			}
			if (normalized.length > 0) tags = normalized
		}
	}

	// mcp：可选，允许的 MCP Server 名称或工具前缀白名单（如 github、context7、github/*）。
	let mcp
	if (raw.mcp !== undefined && raw.mcp !== null) {
		if (!Array.isArray(raw.mcp) || raw.mcp.some((m) => typeof m !== 'string')) {
			issues.push({ message: '预设 mcp 必须是字符串数组' })
		} else {
			const normalized = []
			const mcpSeen = new Set()
			for (const item of raw.mcp) {
				const entry = item.trim()
				if (entry === '' || !/^[A-Za-z0-9._/*:-]+$/.test(entry)) {
					issues.push({ message: `预设 mcp 项 ${JSON.stringify(item)} 格式非法` })
					break
				}
				if (!mcpSeen.has(entry)) {
					mcpSeen.add(entry)
					normalized.push(entry)
				}
			}
			if (normalized.length > 0) mcp = normalized
		}
	}

	// skills：可选，挂载的本地技能 ID 清单（仅扫描 .dsh/skills/<id>/SKILL.md）。
	let skills
	if (raw.skills !== undefined && raw.skills !== null) {
		if (!Array.isArray(raw.skills) || raw.skills.some((s) => typeof s !== 'string')) {
			issues.push({ message: '预设 skills 必须是字符串数组' })
		} else {
			const normalized = []
			const skillSeen = new Set()
			for (const item of raw.skills) {
				const entry = item.trim()
				if (entry === '' || !/^[A-Za-z0-9._-]+$/.test(entry)) {
					issues.push({ message: `预设 skills 项 ${JSON.stringify(item)} 格式非法` })
					break
				}
				if (!skillSeen.has(entry)) {
					skillSeen.add(entry)
					normalized.push(entry)
				}
			}
			if (normalized.length > 0) skills = normalized
		}
	}

	// skillsMode：可选，'inline' | 'progressive'（省略维持 'inline' 默认内联行为）。
	let skillsMode
	if (raw.skillsMode !== undefined && raw.skillsMode !== null && raw.skillsMode !== '') {
		if (typeof raw.skillsMode !== 'string' || !SKILLS_MODE_SET.has(raw.skillsMode)) {
			issues.push({ message: `预设 skillsMode 必须是 ${SKILLS_MODES.join(' / ')} 之一` })
		} else {
			skillsMode = raw.skillsMode
		}
	}

	// extraPlugins：可选，高级透传的额外 DSH 插件行数组。
	let extraPlugins
	if (raw.extraPlugins !== undefined && raw.extraPlugins !== null) {
		if (!Array.isArray(raw.extraPlugins)) {
			issues.push({ message: '预设 extraPlugins 必须是插件行对象数组' })
		} else {
			const cleaned = []
			const rowIds = new Set()
			for (const row of raw.extraPlugins) {
				if (!row || typeof row !== 'object' || Array.isArray(row)) {
					issues.push({ message: 'extraPlugins 每一项必须是对象' })
					break
				}
				const rowId = typeof row.id === 'string' ? row.id.trim() : ''
				const rowName = typeof row.name === 'string' ? row.name.trim() : ''
				if (rowId === '' || rowName === '') {
					issues.push({ message: 'extraPlugins 每一项必须包含非空字符串 id 与 name' })
					break
				}
				if (rowIds.has(rowId)) {
					issues.push({ message: `extraPlugins 中存在重复 id：${rowId}` })
					break
				}
				rowIds.add(rowId)
				const cleanRow = { id: rowId, name: rowName }
				if (row.config !== undefined) {
					if (!row.config || typeof row.config !== 'object' || Array.isArray(row.config)) {
						issues.push({ message: `extraPlugins[${rowId}].config 必须是对象` })
						break
					}
					cleanRow.config = row.config
				}
				cleaned.push(cleanRow)
			}
			if (cleaned.length > 0) extraPlugins = cleaned
		}
	}

	// mcpMode：可选，'unrestricted' | 'none' | 'allowlist'（省略保持老配置兼容语义）。
	let mcpMode
	if (raw.mcpMode !== undefined && raw.mcpMode !== null && raw.mcpMode !== '') {
		if (typeof raw.mcpMode !== 'string' || !MCP_MODE_SET.has(raw.mcpMode)) {
			issues.push({ message: `预设 mcpMode 必须是 ${MCP_MODES.join(' / ')} 之一` })
		} else {
			mcpMode = raw.mcpMode
		}
	}

	// compaction：可选，'auto' | 'off'（省略跟随全局 compactionEnabled）。
	let compaction
	if (raw.compaction !== undefined && raw.compaction !== null && raw.compaction !== '') {
		if (typeof raw.compaction !== 'string' || !COMPACTION_MODE_SET.has(raw.compaction)) {
			issues.push({ message: `预设 compaction 必须是 ${COMPACTION_MODES.join(' / ')} 之一` })
		} else {
			compaction = raw.compaction
		}
	}

	// timeContext：可选布尔（省略跟随全局 timeContextEnabled）。
	let timeContext
	if (raw.timeContext !== undefined && raw.timeContext !== null) {
		if (typeof raw.timeContext !== 'boolean') {
			issues.push({ message: '预设 timeContext 必须是布尔值' })
		} else {
			timeContext = raw.timeContext
		}
	}

	// subagentControl：可选布尔（省略时 solo 关、团队派发开）。
	let subagentControl
	if (raw.subagentControl !== undefined && raw.subagentControl !== null) {
		if (typeof raw.subagentControl !== 'boolean') {
			issues.push({ message: '预设 subagentControl 必须是布尔值' })
		} else {
			subagentControl = raw.subagentControl
		}
	}

	// loadProjectInstructions：可选，'auto' | true | false（省略按 'auto'）。
	let loadProjectInstructions
	if (raw.loadProjectInstructions !== undefined && raw.loadProjectInstructions !== null && raw.loadProjectInstructions !== '') {
		if (raw.loadProjectInstructions === 'auto' || raw.loadProjectInstructions === true || raw.loadProjectInstructions === false) {
			loadProjectInstructions = raw.loadProjectInstructions
		} else {
			issues.push({ message: '预设 loadProjectInstructions 必须是 "auto" / true / false 之一' })
		}
	}

	// timeoutMs：可选正整数毫秒，上限 MAX_TIMEOUT_MS（3600000）。
	let timeoutMs
	if (raw.timeoutMs !== undefined && raw.timeoutMs !== null && raw.timeoutMs !== '') {
		const num = Number(raw.timeoutMs)
		if (!Number.isInteger(num) || num <= 0 || num > MAX_TIMEOUT_MS) {
			issues.push({ message: `预设 timeoutMs 必须是 1～${MAX_TIMEOUT_MS} 之间的正整数毫秒` })
		} else {
			timeoutMs = num
		}
	}

	// pinned：可选布尔，置顶核心预设（在 50+ 预设渐进式发现中优先常驻主会话清单）。
	let pinned
	if (raw.pinned !== undefined && raw.pinned !== null) {
		if (typeof raw.pinned !== 'boolean') {
			issues.push({ message: '预设 pinned 必须是布尔值' })
		} else if (raw.pinned === true) {
			pinned = true
		}
	}

	// enabled：可选布尔，默认 true。
	let enabled = true
	if (raw.enabled !== undefined && raw.enabled !== null) {
		if (typeof raw.enabled !== 'boolean') {
			issues.push({ message: '预设 enabled 必须是布尔值' })
		} else {
			enabled = raw.enabled
		}
	}

	if (issues.length > 0) return { issues }
	// 未提供的字段必须整个省略，不能留 key: undefined——configEditor 写回
	// YAML 时 undefined 落成 null，它再合成对比就会发现"写的不等于生效的"，
	// 误判为被更高层覆盖而拒绝保存（delete 空数组没事，upsert 全踩中）。
	// 历史交付契约并入系统提示词：验收要求本来就该直接写在提示词里。
	const legacyContract = typeof raw.outputContract === 'string' ? raw.outputContract.trim() : ''
	const value = {
		id,
		name,
		description,
		systemPrompt: legacyContract === '' ? systemPrompt : `${systemPrompt}\n\n${legacyContract}`,
		enabled,
	}
	if (model !== undefined) value.model = model
	if (reasoningEffort !== undefined) value.reasoningEffort = reasoningEffort
	if (tools !== undefined) value.tools = tools
	if (runtimeContext !== undefined) value.runtimeContext = runtimeContext
	if (personaMode !== undefined) value.personaMode = personaMode
	if (tags !== undefined) value.tags = tags
	if (mcp !== undefined) value.mcp = mcp
	if (mcpMode !== undefined) value.mcpMode = mcpMode
	if (skills !== undefined) value.skills = skills
	if (skillsMode !== undefined) value.skillsMode = skillsMode
	if (extraPlugins !== undefined) value.extraPlugins = extraPlugins
	if (compaction !== undefined) value.compaction = compaction
	if (timeContext !== undefined) value.timeContext = timeContext
	if (subagentControl !== undefined) value.subagentControl = subagentControl
	if (loadProjectInstructions !== undefined) value.loadProjectInstructions = loadProjectInstructions
	if (timeoutMs !== undefined) value.timeoutMs = timeoutMs
	if (pinned === true) value.pinned = true
	return { value }
}

/** 允许的存储模式：auto 自动启用热重载文件存储（无目录上下文时回退 config），files 强制文件存储，config 沿用旧版 YAML。 */
export const STORAGE_MODES = ['auto', 'files', 'config']
const STORAGE_MODE_SET = new Set(STORAGE_MODES)

/**
 * 校验整份插件配置。
 *
 * presets 省略时视为空清单（插件不内置任何预设）；空数组是合法状态。
 *
 * @param value - profile patch 里来的插件 config。
 */
export function validateConfig(value) {
	if (value === undefined || value === null) {
		return { value: { presets: DEFAULT_PRESETS } }
	}
	if (typeof value !== 'object' || Array.isArray(value)) {
		return { issues: [{ message: 'agent-presets config 必须是对象' }] }
	}
	const unknown = Object.keys(value).filter((key) => !ALLOWED_CONFIG_KEYS.has(key) && !LEGACY_CONFIG_KEYS.has(key))
	if (unknown.length > 0) {
		return { issues: [{ message: `agent-presets config 只接受 ${ALLOWED_CONFIG_KEYS_LIST.join(' / ')} 字段，不认识 ${unknown.join(', ')}` }] }
	}
	const issues = []
	let orchestration
	if (value.orchestration !== undefined && value.orchestration !== null) {
		if (typeof value.orchestration !== 'boolean') {
			issues.push({ message: 'agent-presets config orchestration 必须是布尔值' })
		} else {
			orchestration = value.orchestration
		}
	}
	let storageMode
	if (value.storageMode !== undefined && value.storageMode !== null && value.storageMode !== '') {
		if (typeof value.storageMode !== 'string' || !STORAGE_MODE_SET.has(value.storageMode)) {
			issues.push({ message: `agent-presets config storageMode 必须是 ${STORAGE_MODES.join(' / ')} 之一` })
		} else {
			storageMode = value.storageMode
		}
	}
	let storageDir
	if (value.storageDir !== undefined && value.storageDir !== null && value.storageDir !== '') {
		if (typeof value.storageDir !== 'string' || value.storageDir.trim() === '') {
			issues.push({ message: 'agent-presets config storageDir 必须是非空字符串' })
		} else {
			storageDir = value.storageDir.trim()
		}
	}
	let workspaceDir
	if (value.workspaceDir !== undefined && value.workspaceDir !== null && value.workspaceDir !== '') {
		if (typeof value.workspaceDir !== 'string' || value.workspaceDir.trim() === '') {
			issues.push({ message: 'agent-presets config workspaceDir 必须是非空字符串' })
		} else {
			workspaceDir = value.workspaceDir.trim()
		}
	}
	const rawPresets = value.presets === undefined || value.presets === null ? DEFAULT_PRESETS : value.presets
	if (!Array.isArray(rawPresets)) {
		return { issues: [...issues, { message: 'agent-presets config presets 必须是数组' }] }
	}
	const seen = new Set()
	const accepted = []
	for (const raw of rawPresets) {
		const result = validatePreset(raw, seen)
		if (result.issues) {
			issues.push(...result.issues.map((issue) => ({ ...issue, message: '预设校验失败：' + issue.message })))
		} else {
			accepted.push(result.value)
		}
	}
	if (issues.length > 0) return { issues }
	const result = { presets: accepted }
	// 未提供的字段整个省略，避免 YAML undefined/null 触发 configEditor 自检误报。
	if (orchestration !== undefined) result.orchestration = orchestration
	if (storageMode !== undefined) result.storageMode = storageMode
	if (storageDir !== undefined) result.storageDir = storageDir
	if (workspaceDir !== undefined) result.workspaceDir = workspaceDir
	return { value: result }
}

/** Cordis 消费的 Standard Schema 形态。 */
export const Config = {
	'~standard': {
		version: 1,
		vendor: 'dsh-agent-presets',
		validate: validateConfig,
	},
}

export default Config
