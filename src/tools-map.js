/**
 * 工具名 → 预设插件行的映射。
 *
 * "白名单即插件清单"：预设只挂载白名单对应的工具插件行，没挂的工具
 * 子智能体根本拿不到。官方工具插件大多支持 config 开关，所以大部分
 * 工具能精确到单个名字；glob/grep 由同一行提供，是一组的。
 *
 * 注意：预设里挂的是"插件行"，不是工具本身。行挂上去之后，工具的
 * 注册、作用域、可见性全部走官方插件的正常流程。
 *
 * @module dsh-agent-presets/tools-map
 */

import { formatSkillsPromptSection } from './skills.js'

/**
 * @typedef {object} Preset
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string} systemPrompt
 * @property {string} [model]
 * @property {string} [reasoningEffort]
 * @property {string[]} [tools]
 * @property {boolean} [enabled]
 * @property {'auto' | 'always' | 'never'} [runtimeContext]
 * @property {'complete' | 'append'} [personaMode]
 * @property {string[]} [tags]
 */

/** 需要感知当前工作目录 / 操作系统 / 环境信息的本地工具集合。 */
export const LOCAL_ENV_TOOLS = new Set([
	'read', 'read_image', 'write', 'edit',
	'glob', 'grep',
	'pwsh', 'bash',
])

/**
 * 解析该预设是否向 persona 注入宿主运行时上下文（工作目录、平台、时间等）。
 *
 * 默认 `auto`：勾选了本地文件/搜索/终端工具的预设自动开启，纯推理或纯联网预设保持关闭省 token；
 * 也可显式配置 `always` 或 `never` 覆盖。
 *
 * @param preset - 校验过的预设。
 */
export function resolveIncludeRuntimeContext(preset) {
	if (preset?.runtimeContext === 'always') return true
	if (preset?.runtimeContext === 'never') return false
	const tools = Array.isArray(preset?.tools) ? preset.tools : []
	return tools.some((tool) => LOCAL_ENV_TOOLS.has(tool))
}

/**
 * 解析 persona 的 complete 开关：
 * - `complete`（默认）：完全由预设 systemPrompt 接管，最干净省 token；
 * - `append`：保留宿主基础规范并追加预设人设。
 *
 * @param preset - 校验过的预设。
 */
export function resolvePersonaComplete(preset) {
	return preset?.personaMode !== 'append'
}

/**
 * 按风险与职责对工具白名单与 MCP 授权做精简能力归纳，供主会话清单和 UI 快速辨别权限边界。
 *
 * @param tools - 工具白名单。
 * @param mcp - 可选 MCP Server / 工具前缀白名单。
 * @returns 能力摘要数组（如 `['只读', '联网']`、`['读写', '终端', 'MCP']`）；纯推理返回空数组。
 */
export function classifyToolCapabilities(tools, mcp) {
	const list = Array.isArray(tools) ? tools : []
	const mcpList = Array.isArray(mcp) ? mcp : []
	if (list.length === 0 && mcpList.length === 0) return []
	const has = (name) => list.includes(name)
	const badges = []
	const hasRead = has('read') || has('read_image') || has('glob') || has('grep')
	const hasWrite = has('write') || has('edit')
	if (hasWrite) badges.push(hasRead ? '读写' : '写入')
	else if (hasRead) badges.push('只读')
	if (has('web_search') || has('web_fetch')) badges.push('联网')
	if (has('pwsh') || has('bash')) badges.push('终端')
	if (has('todo_write')) badges.push('任务')
	if (mcpList.length > 0) badges.push('MCP')
	return badges
}

/**
 * 组装一个预设的插件清单。
 *
 * persona 行承载完整系统提示词，按 preset.personaMode 与 preset.runtimeContext
 * 决定是否完全接管人设以及是否注入宿主运行环境；若配置了 mcp / outputContract，
 * 附加清晰策略区块；若配置了 extraPlugins，安全透传挂载额外插件行。
 *
 * @param preset - 校验过的预设。
 * @returns PresetDefinition.plugins 行数组。
 */
export function buildPresetPlugins(preset, options = {}) {
	const prefixParts = [preset.systemPrompt]
	if (Array.isArray(preset.skills) && preset.skills.length > 0) {
		let resolvedSkills = Array.isArray(options.resolvedSkills) ? options.resolvedSkills : null
		if (!resolvedSkills && typeof options.resolveSkills === 'function') {
			try {
				const res = options.resolveSkills(preset.skills)
				resolvedSkills = Array.isArray(res?.resolved) ? res.resolved : (Array.isArray(res) ? res : [])
			} catch {
				resolvedSkills = []
			}
		}
		const skillsSection = formatSkillsPromptSection(resolvedSkills || [])
		if (skillsSection) {
			prefixParts.push('', skillsSection)
		}
	}
	if (Array.isArray(preset.mcp) && preset.mcp.length > 0) {
		prefixParts.push(
			'',
			'# 授权 MCP 工具范围',
			`仅允许使用以下已授权的 MCP Server / 工具前缀：${preset.mcp.join(', ')}。未列入的外部工具禁止调用。`,
		)
	}
	// 交付契约单一权威来源：静态契约只注入 persona，模板契约只在派发任务侧渲染后拼接。
	if (isStaticOutputContract(preset.outputContract)) {
		prefixParts.push('', '# 默认交付契约', preset.outputContract.trim())
	}
	const rows = [
		{
			id: 'persona',
			name: '@deepseek-ai/dsh-persona',
			config: {
				prefix: prefixParts.join('\n'),
				complete: resolvePersonaComplete(preset),
				includeRuntimeContext: resolveIncludeRuntimeContext(preset),
			},
		},
	]
	rows.push(...toolRows(preset.tools ?? []))
	if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) {
		const usedIds = new Set(rows.map((r) => r.id))
		for (const extra of preset.extraPlugins) {
			if (!extra?.id || !extra?.name || usedIds.has(extra.id)) continue
			usedIds.add(extra.id)
			const row = { id: extra.id, name: extra.name }
			if (extra.config && typeof extra.config === 'object') row.config = extra.config
			rows.push(row)
		}
	}
	return rows
}

/**
 * 工具名列表 → 插件行。同一行的工具名用 config 开关精确开关。
 *
 * @param tools - 白名单里的工具名。
 */
function toolRows(tools) {
	const has = (name) => tools.includes(name)
	const rows = []

	// 文件读写（read / read_image / write / edit 四个开关在一行上）。
	if (tools.some((t) => ['read', 'read_image', 'write', 'edit'].includes(t))) {
		rows.push({
			id: 'tool-fs',
			name: '@deepseek-ai/dsh-tool-fs',
			config: {
				read: has('read'),
				readImage: has('read_image'),
				write: has('write'),
				edit: has('edit'),
			},
		})
	}

	// 文件搜索：glob 和 grep 由同一行提供，要么都给要么都不给。
	if (has('glob') || has('grep')) {
		rows.push({
			id: 'tool-fs-search',
			name: '@deepseek-ai/dsh-tool-fs-search',
			config: { sampleOverCapGlobResults: false },
		})
	}

	// 联网：search / fetch 可分别开关。
	if (has('web_search') || has('web_fetch')) {
		rows.push({
			id: 'tool-web',
			name: '@deepseek-ai/dsh-tool-web',
			config: { search: has('web_search'), fetch: has('web_fetch') },
		})
	}

	// 终端：pwsh（Windows）/ bash（bash 平台）。
	if (has('pwsh')) rows.push({ id: 'tool-pwsh', name: '@deepseek-ai/dsh-tool-pwsh' })
	if (has('bash')) rows.push({ id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' })

	// 任务清单。官方 0.2.2-rc.5 要求显式提供 allowParallelInProgress，无默认值。
	if (has('todo_write')) {
		rows.push({
			id: 'tool-todo',
			name: '@deepseek-ai/dsh-tool-todo',
			config: { allowParallelInProgress: true },
		})
	}

	return rows
}

/** 注册到全局预设表时的 ID 前缀，避免和部署预设撞名。 */
const PRESET_KEY_PREFIX = 'agent-presets-'

/**
 * 预设 ID → 全局 agent preset key。
 *
 * @param id - 预设自己的短 ID。
 */
export function presetKey(id) {
	return PRESET_KEY_PREFIX + id
}

/**
 * 交付契约是否为静态文本（不含 `{{var}}` 占位符）。
 *
 * 静态契约只注入 persona（系统提示词），模板契约只在派发任务侧渲染后拼接，
 * 两处只保留单一权威来源，避免重复注入与未渲染占位符泄漏到系统提示词。
 *
 * @param contract - 预设的 `outputContract`。
 */
export function isStaticOutputContract(contract) {
	return typeof contract === 'string' && contract.trim() !== '' && !contract.includes('{{')
}
