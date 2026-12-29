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

import { formatSkillsCatalogSection, formatSkillsPromptSection } from './skills.js'

const DEFAULT_SKILL_LOADER_MAX_BYTES = 64 * 1024
import {
	DEFAULT_COMPACTION_THRESHOLD_RATIO,
	MAX_COMPACTION_THRESHOLD_RATIO,
	MIN_COMPACTION_THRESHOLD_RATIO,
} from './config.js'

/** 全局运行默认值（供 DSH 0.4.0 分层默认挂载与设置页共用）。 */
export const DEFAULT_RUNTIME_SETTINGS = Object.freeze({
	compactionEnabled: true,
	compactionThresholdRatio: DEFAULT_COMPACTION_THRESHOLD_RATIO,
	timeContextEnabled: false,
	keepPresetsRegisteredOnStartup: false,
})

const SHELL_TOOLS = new Set(['pwsh', 'bash'])
const INSTRUCTION_TOOLS = new Set(['read', 'write', 'edit', 'glob', 'grep', 'pwsh', 'bash'])

/** 将阈值比例夹紧在 M8 规定的 [0.50, 0.90] 范围内。 */
function clampThresholdRatio(raw) {
	if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_COMPACTION_THRESHOLD_RATIO
	const clamped = Math.min(MAX_COMPACTION_THRESHOLD_RATIO, Math.max(MIN_COMPACTION_THRESHOLD_RATIO, raw))
	return Math.round(clamped * 100) / 100
}

/** 比较 semver 是否 >= 0.4.0-rc.1（零外部依赖）。 */
function isSemverAtLeast040Rc1(rawVersion) {
	if (typeof rawVersion !== 'string') return false
	const m = rawVersion.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/)
	if (!m) return false
	const major = Number(m[1])
	const minor = Number(m[2])
	const patch = Number(m[3])
	const pre = m[4] || ''
	if (major > 0) return true
	if (minor > 4) return true
	if (minor < 4) return false
	if (patch > 0) return true
	if (!pre) return true
	// 同 0.4.0 预发布：按 dot-separated prerelease 标识符与 rc.1 对比
	const a = pre.split('.')
	const b = ['rc', '1']
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		if (i >= a.length) return false
		if (i >= b.length) return true
		const ai = a[i]
		const bi = b[i]
		const aNum = /^\d+$/.test(ai)
		const bNum = /^\d+$/.test(bi)
		if (aNum && bNum) {
			const diff = Number(ai) - Number(bi)
			if (diff !== 0) return diff > 0
		} else if (aNum !== bNum) {
			return !aNum
		} else if (ai !== bi) {
			return ai > bi
		}
	}
	return true
}

/**
 * 纯探测当前宿主是否为 DSH >= 0.4.0-rc.1（规避 N4 preflight 静默 disabled）。
 *
 * - 优先读取 `ctx.get('profileContext')?.runtimeVersion`；
 * - 若未暴露版本串，回退检查 0.4.0 特有服务/契约（`actionCards` 或 `tools.registrations.getAll`）；
 * - 绝不通过 `try/catch register` 或插件目录 `createRequire` 探测。
 *
 * @param ctx - Cordis 上下文。
 * @returns {boolean}
 */
export function isDsh04Host(ctx) {
	if (!ctx || typeof ctx !== 'object') return false
	let profileCtx
	try {
		profileCtx = typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined
	} catch {
		profileCtx = undefined
	}
	const runtimeVersion = profileCtx?.runtimeVersion
	if (typeof runtimeVersion === 'string' && runtimeVersion.trim() !== '') {
		return isSemverAtLeast040Rc1(runtimeVersion)
	}
	try {
		if (typeof ctx.get === 'function' && ctx.get('actionCards')) return true
	} catch { /* ignore */ }
	try {
		if (typeof ctx.tools?.registrations?.getAll === 'function') return true
	} catch { /* ignore */ }
	return false
}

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
 * 决定是否完全接管人设以及是否注入宿主运行环境；若配置了 mcp，
 * 附加清晰策略区块；若配置了 extraPlugins，安全透传挂载额外插件行。
 *
 * @param preset - 校验过的预设。
 * @returns PresetDefinition.plugins 行数组。
 */
export function buildPresetPlugins(preset, options = {}) {
	const prefixParts = [preset.systemPrompt]
	let progressiveSkillLoaderRow = null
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
		const skillsList = Array.isArray(resolvedSkills) ? resolvedSkills : []
		if (preset.skillsMode === 'progressive') {
			if (skillsList.length > 0) {
				const catalogSection = formatSkillsCatalogSection(skillsList)
				if (catalogSection) prefixParts.push('', catalogSection)
				progressiveSkillLoaderRow = {
					id: 'preset-skill-loader',
					name: 'dsh-agent-presets/skill-loader-tool',
					config: {
						allowedSkills: skillsList.map((s) => ({
							id: s.id,
							name: s.name || s.id,
							dir: s.dirPath || s.dir,
							filePath: s.filePath,
							...(typeof s.description === 'string' && s.description !== '' ? { description: s.description } : {}),
						})),
						maxBytes: DEFAULT_SKILL_LOADER_MAX_BYTES,
					},
				}
			}
		} else {
			const skillsSection = formatSkillsPromptSection(skillsList)
			if (skillsSection) {
				prefixParts.push('', skillsSection)
			}
		}
	}
	if (preset.mcpMode === 'none') {
		prefixParts.push(
			'',
			'# MCP 权限范围',
			'本次运行已禁用全部外部 MCP 工具与 MCP 资源工具。',
		)
	} else if (preset.mcpMode === 'allowlist' && (!Array.isArray(preset.mcp) || preset.mcp.length === 0)) {
		prefixParts.push(
			'',
			'# MCP 权限范围',
			'当前为仅白名单模式且白名单为空，禁止调用任何外部 MCP 工具。',
		)
	} else if (preset.mcpMode !== 'unrestricted' && Array.isArray(preset.mcp) && preset.mcp.length > 0) {
		prefixParts.push(
			'',
			'# 授权 MCP 工具范围',
			`仅允许使用以下已授权的 MCP Server / 工具前缀：${preset.mcp.join(', ')}。未列入的外部工具禁止调用。`,
		)
	}
	const rows = [
		{
			id: 'persona',
			name: 'dsh-agent-presets/persona-literal',
			config: {
				prefix: prefixParts.join('\n'),
				complete: resolvePersonaComplete(preset),
				includeRuntimeContext: resolveIncludeRuntimeContext(preset),
			},
		},
	]
	const tools = Array.isArray(preset.tools) ? preset.tools : []
	rows.push(...toolRows(tools))
	if (progressiveSkillLoaderRow) rows.push(progressiveSkillLoaderRow)

	// DSH >= 0.4.0-rc.1 Preset-Plane 分层默认挂载（规避 N4；旧宿主与旧单测保持零变化）
	if (options.dsh04 === true) {
		const runtimeSettings = options.runtimeSettings && typeof options.runtimeSettings === 'object'
			? options.runtimeSettings
			: DEFAULT_RUNTIME_SETTINGS
		const isTeamMember = options.isTeamMember === true
			|| (typeof preset.id === 'string' && preset.id.startsWith('__team__'))

		// 1. compaction 隔离组（M8）：关闭时整组不挂；开启时仅传 { auto: true, thresholdRatio }，严禁传 headroomTokens
		const compactionActive = preset.compaction === 'off'
			? false
			: (preset.compaction === 'auto' ? true : runtimeSettings.compactionEnabled !== false)
		if (compactionActive) {
			const thresholdRatio = clampThresholdRatio(runtimeSettings.compactionThresholdRatio)
			rows.push({
				id: 'compaction',
				name: 'cordis:group',
				group: true,
				isolate: { compaction: true, toolResultPruner: true },
				config: [
					{
						id: 'compaction-basic',
						name: '@deepseek-ai/dsh-compaction-basic',
						config: { auto: true, thresholdRatio },
					},
					{
						id: 'tool-result-pruner',
						name: '@deepseek-ai/dsh-compaction-tool-result-pruner',
						config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 },
					},
				],
			})
		}

		// 2. dsh-tool-jobs：含 pwsh 或 bash 时自动挂载
		if (tools.some((t) => SHELL_TOOLS.has(t))) {
			rows.push({
				id: 'tool-jobs',
				name: '@deepseek-ai/dsh-tool-jobs',
				config: { maxConsecutiveWakes: 6 },
			})
		}

		// 3. dsh-tool-subagent-control：团队默认开、单人默认关（严禁挂载 @deepseek-ai/dsh-tool-agent-team，M10）
		const subagentControlActive = typeof preset.subagentControl === 'boolean'
			? preset.subagentControl
			: isTeamMember
		if (subagentControlActive) {
			rows.push({
				id: 'tool-subagent-control',
				name: '@deepseek-ai/dsh-tool-subagent-control',
				config: { interrupt: false },
			})
		}

		// 4. dsh-agent-instructions：loadProjectInstructions === true 或 (auto/省略 且含文件/搜索/shell 工具)
		const loadInstr = preset.loadProjectInstructions
		const instrActive = loadInstr === true
			|| ((loadInstr === undefined || loadInstr === 'auto') && tools.some((t) => INSTRUCTION_TOOLS.has(t)))
		if (instrActive) {
			rows.push({
				id: 'agent-instructions',
				name: '@deepseek-ai/dsh-agent-instructions',
				config: { maxBytes: 32768 },
			})
		}

		// 5. dsh-time-context：与 includeRuntimeContext 彻底解耦，传 {}
		const timeContextActive = typeof preset.timeContext === 'boolean'
			? preset.timeContext
			: runtimeSettings.timeContextEnabled === true
		if (timeContextActive) {
			rows.push({
				id: 'time-context',
				name: '@deepseek-ai/dsh-time-context',
				config: {},
			})
		}
	}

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

	// 文件读写（read / read_image / write / edit 四个开关在一行上；显式传递 applyPatch: has('edit')，M7）。
	if (tools.some((t) => ['read', 'read_image', 'write', 'edit'].includes(t))) {
		rows.push({
			id: 'tool-fs',
			name: '@deepseek-ai/dsh-tool-fs',
			config: {
				read: has('read'),
				readImage: has('read_image'),
				write: has('write'),
				edit: has('edit'),
				applyPatch: has('edit'),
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
export const PRESET_KEY_PREFIX = 'agent-presets-'

/**
 * 预设 ID → 全局 agent preset key。
 *
 * @param id - 预设自己的短 ID。
 */
export function presetKey(id) {
	return PRESET_KEY_PREFIX + id
}

