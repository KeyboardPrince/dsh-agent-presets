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
 * @module @local/dsh-agent-presets/tools-map
 */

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
 */

/**
 * 组装一个预设的插件清单。
 *
 * persona 行 = 完整系统提示词（complete: true，压掉其它所有 section，
 * 不带部署默认的运行指导，最省 token 且身份最干净）。
 *
 * @param preset - 校验过的预设。
 * @returns PresetDefinition.plugins 行数组。
 */
export function buildPresetPlugins(preset) {
	const rows = [
		{
			id: 'persona',
			name: '@deepseek-ai/dsh-persona',
			config: {
				prefix: preset.systemPrompt,
				complete: true,
				includeRuntimeContext: false,
			},
		},
	]
	rows.push(...toolRows(preset.tools ?? []))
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
