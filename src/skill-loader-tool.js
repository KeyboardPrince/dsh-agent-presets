/**
 * 严格白名单只读技能加载工具（零外部运行时依赖，M7）。
 *
 * 挂载在渐进式 Skills 模式（`skillsMode: 'progressive'`）的子智能体 Preset plugins 行中：
 * - `allowedSkills` 在宿主侧组装 Preset 定义时解析并固化进 `config`，天然兼容
 *   `.session-bindings.json` 冷恢复与远端 exec-host；
 * - 执行期强制三重安全校验：
 *   1. 严格白名单：仅允许精确命中 `allowedSkills` 的 `skill_id`，绝不扫盘或泄露非授权技能；
 *   2. 严格路径穿越与符号链接越界校验：词法路径与 `realpathSync` 均须严格位于所属合法 `dir` 之下，
 *      且文件名与真实目标文件名均须为 `SKILL.md`；
 *   3. UTF-8 字节上限（默认 64 KiB）：按 `maxBytes + 1` 流式定长读取，超限安全截断且不劈裂多字节字符。
 *
 * @module dsh-agent-presets/skill-loader-tool
 */

import { closeSync, openSync, readSync, realpathSync, statSync } from 'node:fs'
import { basename, isAbsolute, relative, resolve } from 'node:path'
import { defineTool } from './define-tool.js'

export const name = 'skill-loader-tool'
export const inject = ['tools']
export const DEFAULT_MAX_SKILL_BYTES = 64 * 1024
const SKILL_FILENAME = 'SKILL.md'

function isPlainObject(value) {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeMaxBytes(raw) {
	if (Number.isInteger(raw) && raw > 0) return raw
	return DEFAULT_MAX_SKILL_BYTES
}

function isStrictlyInside(childPath, parentDir) {
	const child = process.platform === 'win32' ? childPath.toLowerCase() : childPath
	const parent = process.platform === 'win32' ? parentDir.toLowerCase() : parentDir
	const rel = relative(parent, child)
	return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/** 从 Buffer 中截取不超过 maxBytes 的合法 UTF-8 文本，绝不截断半个多字节字符。 */
function decodeUtf8Safe(buf, validLen) {
	let end = validLen
	if (end > 0) {
		// 从末尾最多回退 3 字节寻找最后一个完整 UTF-8 序列边界
		let start = end - 1
		while (start > 0 && start >= end - 4 && (buf[start] & 0xC0) === 0x80) {
			start--
		}
		const lead = buf[start]
		let expectedLen = 1
		if ((lead & 0x80) === 0) expectedLen = 1
		else if ((lead & 0xE0) === 0xC0) expectedLen = 2
		else if ((lead & 0xF0) === 0xE0) expectedLen = 3
		else if ((lead & 0xF8) === 0xF0) expectedLen = 4
		if (start + expectedLen > end) {
			end = start
		}
	}
	return buf.subarray(0, end).toString('utf8')
}

function readFileCapped(filePath, maxBytes) {
	const fd = openSync(filePath, 'r')
	try {
		const buf = Buffer.allocUnsafe(maxBytes + 1)
		let total = 0
		while (total < buf.length) {
			const n = readSync(fd, buf, total, buf.length - total, null)
			if (n <= 0) break
			total += n
		}
		const truncated = total > maxBytes
		const sliceLen = truncated ? maxBytes : total
		const text = truncated ? decodeUtf8Safe(buf, sliceLen) : buf.subarray(0, sliceLen).toString('utf8')
		return { text, truncated, byteLength: sliceLen }
	} finally {
		closeSync(fd)
	}
}

/** 轻量 Standard Schema 校验（零外部依赖）。 */
export const Config = {
	'~standard': {
		version: 1,
		vendor: 'dsh-agent-presets',
		validate(value) {
			if (!isPlainObject(value)) {
				return { issues: [{ message: 'skill-loader-tool config 必须是对象' }] }
			}
			if (!Array.isArray(value.allowedSkills)) {
				return { issues: [{ message: 'skill-loader-tool config.allowedSkills 必须是数组' }] }
			}
			const allowedSkills = []
			for (let i = 0; i < value.allowedSkills.length; i++) {
				const item = value.allowedSkills[i]
				if (!isPlainObject(item)) {
					return { issues: [{ message: `allowedSkills[${i}] 必须是对象` }] }
				}
				const id = typeof item.id === 'string' ? item.id.trim() : ''
				const dir = typeof item.dir === 'string' ? item.dir.trim() : ''
				const filePath = typeof item.filePath === 'string' ? item.filePath.trim() : ''
				if (!id || !dir || !filePath) {
					return { issues: [{ message: `allowedSkills[${i}] 必须包含非空 id、dir、filePath` }] }
				}
				allowedSkills.push({
					id,
					name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id,
					dir,
					filePath,
					...(typeof item.description === 'string' && item.description.trim() !== '' ? { description: item.description.trim() } : {}),
				})
			}
			if (value.maxBytes !== undefined && (!Number.isInteger(value.maxBytes) || value.maxBytes <= 0)) {
				return { issues: [{ message: 'skill-loader-tool config.maxBytes 必须是正整数' }] }
			}
			return {
				value: {
					allowedSkills,
					maxBytes: normalizeMaxBytes(value.maxBytes),
				},
			}
		},
	},
}

/**
 * 构造 `load_preset_skill` 工具定义（严格白名单 + 路径越界/软链接逃逸校验 + 字节上限）。
 *
 * @param config - `{ allowedSkills: Array<{ id, name, dir, filePath, description? }>, maxBytes?: number }`
 */
export function createSkillLoaderTool(config = {}) {
	const rawList = Array.isArray(config?.allowedSkills) ? config.allowedSkills : []
	const maxBytes = normalizeMaxBytes(config?.maxBytes)
	const allowedMap = new Map()
	for (const item of rawList) {
		if (!isPlainObject(item)) continue
		const id = typeof item.id === 'string' ? item.id.trim() : ''
		const dir = typeof item.dir === 'string' ? item.dir.trim() : ''
		const filePath = typeof item.filePath === 'string' ? item.filePath.trim() : ''
		if (!id || !dir || !filePath) continue
		allowedMap.set(id, {
			id,
			name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id,
			dir,
			filePath,
			description: typeof item.description === 'string' ? item.description.trim() : '',
		})
	}

	return defineTool({
		name: 'load_preset_skill',
		description: '按需读取当前预设已授权的技能正文（仅限系统提示词技能目录中列出的 skill_id）。',
		parameters: {
			skill_id: {
				type: 'string',
				required: true,
				description: '已授权的技能 ID（精确匹配技能目录中的 id）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => true,
		presentCall(args) {
			const id = typeof args?.skill_id === 'string' ? args.skill_id.trim() : ''
			return {
				card: 'generic',
				kind: 'read',
				title: id ? `加载预设技能：${id}` : '加载预设技能',
				...(id ? { rawInput: { skill_id: id } } : {}),
			}
		},
		async execute(args) {
			const skillId = typeof args?.skill_id === 'string' ? args.skill_id.trim() : ''
			// 校验 1：严格白名单精确命中（绝不扫盘找未授权全局技能，不泄露其它技能信息）
			const entry = skillId ? allowedMap.get(skillId) : undefined
			if (!entry) {
				return {
					ok: false,
					code: 'skill_not_allowed',
					message: '技能未在当前预设授权白名单内，或 skill_id 不存在。',
				}
			}

			// 校验 2：词法路径穿越 + 文件名校验 + realpathSync 符号链接越界校验
			const resolvedDir = resolve(entry.dir)
			const resolvedFile = resolve(entry.filePath)
			if (basename(resolvedFile) !== SKILL_FILENAME || !isStrictlyInside(resolvedFile, resolvedDir)) {
				return {
					ok: false,
					code: 'skill_path_denied',
					message: `技能 ${entry.id} 的文件路径未通过安全边界校验。`,
				}
			}
			let realDir
			let realFile
			try {
				realDir = realpathSync(resolvedDir)
				realFile = realpathSync(resolvedFile)
			} catch {
				return {
					ok: false,
					code: 'skill_not_found',
					message: `技能 ${entry.id} 的 SKILL.md 文件无法读取或已不存在。`,
				}
			}
			if (basename(realFile) !== SKILL_FILENAME || !isStrictlyInside(realFile, realDir)) {
				return {
					ok: false,
					code: 'skill_path_denied',
					message: `技能 ${entry.id} 的真实路径超出所属技能目录或文件名非法。`,
				}
			}
			let st
			try {
				st = statSync(realFile)
			} catch {
				return {
					ok: false,
					code: 'skill_not_found',
					message: `技能 ${entry.id} 的 SKILL.md 文件无法访问。`,
				}
			}
			if (!st.isFile()) {
				return {
					ok: false,
					code: 'skill_path_denied',
					message: `技能 ${entry.id} 的目标不是常规文件。`,
				}
			}

			// 校验 3：UTF-8 字节上限（默认 64 KiB，超限安全截断并附明确提示）
			let readRes
			try {
				readRes = readFileCapped(realFile, maxBytes)
			} catch {
				return {
					ok: false,
					code: 'skill_read_failed',
					message: `读取技能 ${entry.id} 失败。`,
				}
			}
			const notice = readRes.truncated
				? `内容超过 ${maxBytes} 字节上限，已安全截断。`
				: undefined
			const content = readRes.truncated
				? `${readRes.text}\n\n[提示：${notice}]`
				: readRes.text

			return {
				ok: true,
				id: entry.id,
				name: entry.name,
				dir: entry.dir,
				...(entry.description ? { description: entry.description } : {}),
				byteLength: readRes.byteLength,
				truncated: readRes.truncated,
				...(notice ? { notice } : {}),
				content,
			}
		},
	})
}

/**
 * 在挂载作用域注册只读 `load_preset_skill` 工具。
 *
 * @param ctx - Cordis 上下文。
 * @param config - `{ allowedSkills, maxBytes? }`。
 */
export function apply(ctx, config) {
	const tool = createSkillLoaderTool(config)
	if (typeof ctx.effect === 'function') {
		ctx.effect(() => ctx.tools.register(tool), 'agent-presets: skill-loader-tool')
		return
	}
	return ctx.tools.register(tool)
}
