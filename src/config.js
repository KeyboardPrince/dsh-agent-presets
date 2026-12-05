/**
 * 预设子智能体的数据校验（Standard Schema，Cordis 直接消费）。
 *
 * 校验失败必须给出明确 issue，禁止静默忽略——配置文件里一个 typo
 * 应该大声失败，而不是装作没事。
 *
 * @module @local/dsh-agent-presets/config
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

/**
 * 不内置任何预设：全新安装就是空的，由用户在面板里建。
 * 空数组是合法状态（用户删光了也是空），不会被重新灌入。
 */
export const DEFAULT_PRESETS = []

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
	const allowed = ['id', 'name', 'description', 'systemPrompt', 'model', 'reasoningEffort', 'tools', 'enabled']
	const issues = []
	for (const key of Object.keys(raw)) {
		if (!allowed.includes(key)) {
			issues.push({ message: `预设不认识字段 ${JSON.stringify(key)}，只接受 ${allowed.join(', ')}` })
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
			const name = slash < 0 ? '' : raw.model.slice(slash + 1).trim()
			if (provider === '' || name === '') {
				issues.push({ message: `预设 model ${JSON.stringify(raw.model)} 必须是 "provider/model"，两段都不能为空` })
			} else {
				model = `${provider}/${name}`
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
	const value = { id, name, description, systemPrompt, enabled }
	if (model !== undefined) value.model = model
	if (reasoningEffort !== undefined) value.reasoningEffort = reasoningEffort
	if (tools !== undefined) value.tools = tools
	return { value }
}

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
	const unknown = Object.keys(value).filter((key) => !['presets', 'orchestration'].includes(key))
	if (unknown.length > 0) {
		return { issues: [{ message: `agent-presets config 只接受 presets / orchestration 字段，不认识 ${unknown.join(', ')}` }] }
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
