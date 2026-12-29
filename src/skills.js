/**
 * DSH 本地技能发现与注入（严格仅扫描 `.dsh/skills/<skill-id>/SKILL.md`）。
 *
 * 覆盖规则与预设完全一致：
 * - 项目级 `<workspace>/.dsh/skills/<id>/SKILL.md` 优先；
 * - 全局级 `~/.dsh/skills/<id>/SKILL.md`（或显式传入的 userSkillsDir）兜底；
 * - 同名 Skill 项目级覆盖全局级，绝不扫描 `.agents/` 等其它工具目录。
 *
 * @module dsh-agent-presets/skills
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const SKILL_FILENAME = 'SKILL.md'
const SAFE_SKILL_ID = /^[A-Za-z0-9._-]+$/

/**
 * 解析项目级与全局级 `.dsh/skills` 目录路径。
 *
 * @param options
 * @param options.workspaceSkillsDir - 显式项目技能目录（测试或自定义覆盖）。
 * @param options.workspaceDir - 预设项目目录（如 `<ws>/.dsh/presets`，自动推导同级 `skills`）。
 * @param options.workspaceRoot - 当前项目根目录（自动拼 `.dsh/skills`）。
 * @param options.userSkillsDir - 显式全局技能目录；传 `null` 可显式禁用全局扫描（测试隔离）。
 */
export function resolveSkillDirs(options = {}) {
	let workspaceSkillsDir = null
	if (typeof options.workspaceSkillsDir === 'string' && options.workspaceSkillsDir.trim() !== '') {
		workspaceSkillsDir = resolve(options.workspaceSkillsDir.trim())
	} else if (typeof options.workspaceRoot === 'string' && options.workspaceRoot.trim() !== '') {
		workspaceSkillsDir = resolve(join(options.workspaceRoot.trim(), '.dsh', 'skills'))
	} else if (typeof options.workspaceDir === 'string' && options.workspaceDir.trim() !== '') {
		workspaceSkillsDir = resolve(join(dirname(resolve(options.workspaceDir.trim())), 'skills'))
	}

	let userSkillsDir = null
	if (options.userSkillsDir === null) {
		userSkillsDir = null
	} else if (typeof options.userSkillsDir === 'string' && options.userSkillsDir.trim() !== '') {
		userSkillsDir = resolve(options.userSkillsDir.trim())
	} else {
		try {
			const home = homedir()
			if (home) userSkillsDir = resolve(join(home, '.dsh', 'skills'))
		} catch {
			userSkillsDir = null
		}
	}

	if (workspaceSkillsDir && userSkillsDir && workspaceSkillsDir === userSkillsDir) {
		workspaceSkillsDir = null
	}
	return { workspaceSkillsDir, userSkillsDir }
}

/**
 * 解析 `SKILL.md` 内容（支持可选 YAML Frontmatter `name`/`description` + Markdown 正文）。
 * 使用索引直切 frontmatter，避免把长正文拆行再拼回。
 *
 * @param rawText - `SKILL.md` 文件全文。
 * @param fallbackId - 目录名作为默认名称。
 */
export function parseSkillMarkdown(rawText, fallbackId = '') {
	let text = String(rawText ?? '')
	if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1)
	const hasCr = text.includes('\r')
	let name = ''
	let description = ''
	let license = ''
	let compatibility = ''
	let allowedTools = []
	let metadata = null
	let body = text

	const firstNl = text.indexOf('\n')
	const firstLine = (firstNl < 0 ? text : text.slice(0, firstNl)).trim()
	if (firstLine === '---' && firstNl >= 0) {
		let pos = firstNl + 1
		let closeStart = -1
		let closeEnd = -1
		while (pos < text.length) {
			let nl = text.indexOf('\n', pos)
			if (nl < 0) nl = text.length
			const trimmed = text.slice(pos, nl).trim()
			if (trimmed === '---') {
				closeStart = pos
				closeEnd = nl < text.length ? nl + 1 : nl
				break
			}
			pos = nl + 1
		}
		if (closeStart >= 0) {
			const fmRaw = text.slice(firstNl + 1, closeStart)
			const lines = (hasCr ? fmRaw.replace(/\r\n/g, '\n') : fmRaw).split('\n')
			for (let i = 0; i < lines.length; i++) {
				const line = lines[i]
				if (/^\s/.test(line)) continue
				const colon = line.indexOf(':')
				if (colon <= 0) continue
				const key = line.slice(0, colon).trim().toLowerCase()
				const rawVal = line.slice(colon + 1).trim()
				if (key === 'metadata' && rawVal === '') {
					const metaObj = {}
					for (let j = i + 1; j < lines.length; j++) {
						const nextLine = lines[j]
						if (nextLine.trim() === '' || nextLine.trim().startsWith('#')) {
							i = j
							continue
						}
						if (!/^\s+/.test(nextLine)) break
						const sub = nextLine.trim()
						const subColon = sub.indexOf(':')
						if (subColon > 0) {
							const mk = sub.slice(0, subColon).trim()
							const mv = stripQuotes(sub.slice(subColon + 1).trim())
							if (mk) metaObj[mk] = mv
						}
						i = j
					}
					if (Object.keys(metaObj).length > 0) metadata = metaObj
					continue
				}
				if ((key === 'allowed-tools' || key === 'allowedtools') && rawVal === '') {
					const listItems = []
					for (let j = i + 1; j < lines.length; j++) {
						const nextLine = lines[j]
						if (nextLine.trim() === '' || nextLine.trim().startsWith('#')) {
							i = j
							continue
						}
						const itemMatch = nextLine.match(/^\s+-\s+(.*)$/)
						if (!itemMatch) break
						const itemVal = stripQuotes(itemMatch[1].trim())
						if (itemVal) listItems.push(itemVal)
						i = j
					}
					if (listItems.length > 0) allowedTools = listItems
					continue
				}
				let val
				if (rawVal === '>' || rawVal === '>-' || rawVal === '|' || rawVal === '|-') {
					const blockLines = []
					for (let j = i + 1; j < lines.length; j++) {
						const nextLine = lines[j]
						if (nextLine.trim() === '') {
							blockLines.push('')
							i = j
						} else if (/^\s+/.test(nextLine)) {
							blockLines.push(nextLine.trim())
							i = j
						} else {
							break
						}
					}
					val = rawVal.startsWith('>')
						? blockLines.filter(Boolean).join(' ').trim()
						: blockLines.join('\n').trim()
				} else {
					val = stripQuotes(rawVal)
				}
				if (key === 'name' && val) name = val
				else if (key === 'description' && val) description = val
				else if (key === 'license' && val) license = val
				else if (key === 'compatibility' && val) compatibility = val
				else if ((key === 'allowed-tools' || key === 'allowedtools') && val) {
					allowedTools = parseAllowedToolsValue(val)
				}
			}
			body = text.slice(closeEnd)
		}
	}

	if (hasCr) body = body.replace(/\r\n/g, '\n')
	body = body.trim()

	if (!name) {
		const headingMatch = body.match(/^#\s+(.+)$/m)
		name = headingMatch ? headingMatch[1].trim() : fallbackId
	}
	if (!description) {
		const bodyLines = body.split('\n')
		for (let i = 0; i < bodyLines.length; i++) {
			const l = bodyLines[i].trim()
			if (l !== '' && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('---')) {
				description = l.slice(0, 140)
				break
			}
		}
	}

	const result = { name: name || fallbackId, description, body }
	if (license) result.license = license
	if (compatibility) result.compatibility = compatibility
	if (allowedTools.length > 0) result.allowedTools = allowedTools
	if (metadata) result.metadata = metadata
	return result
}

function parseAllowedToolsValue(raw) {
	const text = String(raw || '').trim()
	if (!text) return []
	if (text.startsWith('[') && text.endsWith(']')) {
		return text.slice(1, -1).split(',').map((s) => stripQuotes(s.trim())).filter(Boolean)
	}
	return text.split(/[\s,]+/).map((s) => stripQuotes(s.trim())).filter(Boolean)
}

/** 探测技能目录下的可选辅助子目录（scripts / references / assets）。 */
export function probeSkillResources(dirPath) {
	const hasSubdir = (sub) => {
		try {
			return statSync(join(dirPath, sub)).isDirectory()
		} catch {
			return false
		}
	}
	return {
		hasScripts: hasSubdir('scripts'),
		hasReferences: hasSubdir('references'),
		hasAssets: hasSubdir('assets'),
	}
}

function stripQuotes(text) {
	if (!text) return ''
	if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
		try {
			return JSON.parse(text)
		} catch {
			return text.slice(1, -1)
		}
	}
	if (text.startsWith('\'') && text.endsWith('\'') && text.length >= 2) {
		return text.slice(1, -1).replace(/''/g, '\'')
	}
	return text
}

/** 判断目录项是否为目录（兼容符号链接、Windows 目录联接与未知 dirent 类型，断链静默跳过）。 */
function isDirectoryEntry(parentDir, entry) {
	if (entry.isDirectory()) return true
	if (entry.isFile()) return false
	try {
		return statSync(join(parentDir, entry.name)).isDirectory()
	} catch {
		return false
	}
}

/**
 * 按文件路径缓存已解析的 SKILL.md（以高精度 mtimeNs + size 校验，文件未变时零读盘零解析）。
 *
 * @type {Map<string, { mtimeNs: bigint, size: bigint, name: string, description: string, body: string }>}
 */
const skillFileCache = new Map()
const SKILL_CACHE_MAX = 512

function readParsedSkillCached(filePath, id) {
	let st
	try {
		st = statSync(filePath, { bigint: true })
	} catch {
		skillFileCache.delete(filePath)
		return null
	}
	if (!st.isFile()) return null
	const hit = skillFileCache.get(filePath)
	if (hit && hit.mtimeNs === st.mtimeNs && hit.size === st.size) {
		return hit
	}
	try {
		const raw = readFileSync(filePath, 'utf8')
		const parsed = parseSkillMarkdown(raw, id)
		const entry = {
			mtimeNs: st.mtimeNs,
			size: st.size,
			name: parsed.name,
			description: parsed.description,
			body: parsed.body,
			...(parsed.license ? { license: parsed.license } : {}),
			...(parsed.compatibility ? { compatibility: parsed.compatibility } : {}),
			...(parsed.allowedTools ? { allowedTools: parsed.allowedTools } : {}),
			...(parsed.metadata ? { metadata: parsed.metadata } : {}),
		}
		if (skillFileCache.size >= SKILL_CACHE_MAX) {
			const oldest = skillFileCache.keys().next().value
			skillFileCache.delete(oldest)
		}
		skillFileCache.set(filePath, entry)
		return entry
	} catch {
		return null
	}
}

/** 按指定 ID 直接读取单个目录下的 SKILL.md（O(1) 路径直达，绝不扫全目录）。 */
function readSkillById(skillsDir, id, scope) {
	if (!skillsDir || !id || id.startsWith('.') || !SAFE_SKILL_ID.test(id)) return null
	const dirPath = join(skillsDir, id)
	const filePath = join(dirPath, SKILL_FILENAME)
	const parsed = readParsedSkillCached(filePath, id)
	if (!parsed) return null
	return {
		id,
		name: parsed.name,
		description: parsed.description,
		scope,
		overridesUser: false,
		dirPath,
		filePath,
		body: parsed.body,
		resources: probeSkillResources(dirPath),
		...(parsed.license ? { license: parsed.license } : {}),
		...(parsed.compatibility ? { compatibility: parsed.compatibility } : {}),
		...(parsed.allowedTools ? { allowedTools: parsed.allowedTools } : {}),
		...(parsed.metadata ? { metadata: parsed.metadata } : {}),
	}
}

/** 扫描单个 `.dsh/skills` 目录的一级子目录中的 `SKILL.md`。 */
function scanSingleSkillsDir(skillsDir, scope) {
	const found = new Map()
	if (!skillsDir || !existsSync(skillsDir)) return found
	let entries
	try {
		entries = readdirSync(skillsDir, { withFileTypes: true })
	} catch {
		return found
	}
	for (const entry of entries) {
		if (!isDirectoryEntry(skillsDir, entry)) continue
		const id = entry.name
		if (id.startsWith('.') || !SAFE_SKILL_ID.test(id)) continue
		const dirPath = join(skillsDir, id)
		const filePath = join(dirPath, SKILL_FILENAME)
		const parsed = readParsedSkillCached(filePath, id)
		if (!parsed) continue
		found.set(id, {
			id,
			name: parsed.name,
			description: parsed.description,
			scope,
			overridesUser: false,
			dirPath,
			filePath,
			body: parsed.body,
			resources: probeSkillResources(dirPath),
			...(parsed.license ? { license: parsed.license } : {}),
			...(parsed.compatibility ? { compatibility: parsed.compatibility } : {}),
			...(parsed.allowedTools ? { allowedTools: parsed.allowedTools } : {}),
			...(parsed.metadata ? { metadata: parsed.metadata } : {}),
		})
	}
	return found
}

/**
 * 发现全部可用技能（仅 `.dsh/skills/<id>/SKILL.md`，项目级覆盖全局级）。
 *
 * @param options - 透传给 `resolveSkillDirs`。
 * @returns 不含正文全文的轻量列表（供面板渲染与工具展示）。
 */
export function discoverSkills(options = {}) {
	const { workspaceSkillsDir, userSkillsDir } = resolveSkillDirs(options)
	const merged = new Map()
	const userMap = scanSingleSkillsDir(userSkillsDir, 'user')
	for (const [id, item] of userMap.entries()) {
		merged.set(id, item)
	}
	const wsMap = scanSingleSkillsDir(workspaceSkillsDir, 'workspace')
	for (const [id, item] of wsMap.entries()) {
		merged.set(id, { ...item, overridesUser: userMap.has(id) })
	}
	return [...merged.values()]
		.map(({ body: _body, ...meta }) => meta)
		.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * 按技能 ID 清单读取完整 `SKILL.md` 内容（项目级优先，全局级兜底）。
 * 按目标 ID 直接定位文件（O(K)），不再为查 1 个技能扫描全目录。
 *
 * @param skillIds - 预设配置的 `skills` ID 数组。
 * @param options - 透传给 `resolveSkillDirs`。
 */
export function resolveSkillsContent(skillIds, options = {}) {
	const ids = Array.isArray(skillIds)
		? [...new Set(skillIds.filter((s) => typeof s === 'string').map((s) => s.trim()).filter(Boolean))]
		: []
	if (ids.length === 0) return { resolved: [], missing: [] }

	const { workspaceSkillsDir, userSkillsDir } = resolveSkillDirs(options)
	const resolved = []
	const missing = []
	for (let i = 0; i < ids.length; i++) {
		const id = ids[i]
		const hit = readSkillById(workspaceSkillsDir, id, 'workspace')
			?? readSkillById(userSkillsDir, id, 'user')
		if (hit) resolved.push(hit)
		else missing.push(id)
	}
	return { resolved, missing }
}

/**
 * 创建带目录监听失效与版本戳的技能缓存索引（供 PresetStore 与 HotRegistrar 共享）。
 * 开启监听且未脏时，listSkills 与 resolveSkills 零系统调用 O(1) 返回。
 */
export function createSkillsIndex(skillDirs) {
	let version = 1
	let dirty = true
	let watching = false
	let cachedList = null
	/** @type {Map<string, object>} */
	let cachedById = new Map()

	function rebuildFull() {
		const { workspaceSkillsDir, userSkillsDir } = skillDirs
		const userMap = scanSingleSkillsDir(userSkillsDir, 'user')
		const wsMap = scanSingleSkillsDir(workspaceSkillsDir, 'workspace')
		const merged = new Map()
		for (const [id, item] of userMap.entries()) merged.set(id, item)
		for (const [id, item] of wsMap.entries()) merged.set(id, { ...item, overridesUser: userMap.has(id) })
		cachedById = merged
		cachedList = [...merged.values()]
			.map(({ body: _body, ...meta }) => meta)
			.sort((a, b) => a.id.localeCompare(b.id))
		dirty = false
	}

	return {
		getVersion: () => version,
		setWatching: (flag) => {
			watching = flag === true
			if (!watching) dirty = true
		},
		markDirty: () => {
			dirty = true
			version++
		},
		list() {
			if (watching && !dirty && cachedList !== null) return cachedList
			rebuildFull()
			return cachedList
		},
		resolve(ids) {
			const clean = Array.isArray(ids)
				? [...new Set(ids.filter((s) => typeof s === 'string').map((s) => s.trim()).filter(Boolean))]
				: []
			if (clean.length === 0) return { resolved: [], missing: [] }
			if (watching && !dirty && cachedList !== null) {
				const resolved = []
				const missing = []
				for (let i = 0; i < clean.length; i++) {
					const hit = cachedById.get(clean[i])
					if (hit) resolved.push(hit)
					else missing.push(clean[i])
				}
				return { resolved, missing }
			}
			return resolveSkillsContent(clean, skillDirs)
		},
	}
}

/**
 * 将解析后的技能内容拼装为注入子智能体 `persona` 的提示词区块（内联模式）。
 *
 * @param resolved - `resolveSkillsContent` 返回的 `resolved` 数组。
 */
export function formatSkillsPromptSection(resolved) {
	if (!Array.isArray(resolved) || resolved.length === 0) return ''
	const parts = [
		'# 已挂载技能（Skills）',
		'以下技能来自 `.dsh/skills/*/SKILL.md`，已直接加载到你的上下文中。执行匹配任务时请严格遵循技能规范；如需读取该技能附带的参考文档或脚本，请从对应技能目录读取。',
	]
	for (const skill of resolved) {
		parts.push(
			'',
			`## Skill: ${skill.name}（${skill.id}）`,
			`技能目录：\`${skill.dirPath}\``,
		)
		if (skill.body) {
			parts.push('', skill.body)
		}
	}
	return parts.join('\n')
}

/**
 * 将解析后的技能元数据拼装为渐进式按需加载目录（不内联正文，节省上下文 token）。
 *
 * @param resolved - `resolveSkillsContent` 返回的 `resolved` 数组。
 */
export function formatSkillsCatalogSection(resolved) {
	if (!Array.isArray(resolved) || resolved.length === 0) return ''
	const parts = [
		'# 可用技能目录（渐进式按需加载）',
		'以下为当前预设已授权的技能元数据。需要详细操作步骤时，请调用 `load_preset_skill({ skill_id })` 读取对应技能正文，不要猜测未加载的规范细节。',
	]
	for (const skill of resolved) {
		const metaBits = []
		if (skill.compatibility) metaBits.push(`兼容：${skill.compatibility}`)
		const res = skill.resources
		if (res && typeof res === 'object') {
			const dirs = []
			if (res.hasScripts) dirs.push('scripts')
			if (res.hasReferences) dirs.push('references')
			if (res.hasAssets) dirs.push('assets')
			if (dirs.length > 0) metaBits.push(`资源目录：${dirs.join('/')}`)
		}
		const desc = skill.description ? `：${skill.description}` : ''
		const suffix = metaBits.length > 0 ? `（${metaBits.join('；')}）` : ''
		parts.push(`- \`${skill.id}\`｜${skill.name}${desc}${suffix}`)
	}
	return parts.join('\n')
}
