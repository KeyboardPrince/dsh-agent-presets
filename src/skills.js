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
 *
 * @param rawText - `SKILL.md` 文件全文。
 * @param fallbackId - 目录名作为默认名称。
 */
export function parseSkillMarkdown(rawText, fallbackId = '') {
	const normalized = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
	const lines = normalized.split('\n')
	let name = ''
	let description = ''
	let body = normalized.trim()

	if (lines[0]?.trim() === '---') {
		let closeIdx = -1
		for (let i = 1; i < lines.length; i++) {
			if (lines[i].trim() === '---') {
				closeIdx = i
				break
			}
		}
		if (closeIdx > 0) {
			for (let i = 1; i < closeIdx; i++) {
				const line = lines[i]
				if (/^\s/.test(line)) continue
				const colon = line.indexOf(':')
				if (colon <= 0) continue
				const key = line.slice(0, colon).trim().toLowerCase()
				const rawVal = line.slice(colon + 1).trim()
				let val
				if (rawVal === '>' || rawVal === '>-' || rawVal === '|' || rawVal === '|-') {
					const blockLines = []
					for (let j = i + 1; j < closeIdx; j++) {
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
			}
			body = lines.slice(closeIdx + 1).join('\n').trim()
		}
	}

	if (!name) {
		const headingMatch = body.match(/^#\s+(.+)$/m)
		name = headingMatch ? headingMatch[1].trim() : fallbackId
	}
	if (!description) {
		const firstPara = body
			.split('\n')
			.map((l) => l.trim())
			.find((l) => l !== '' && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('---'))
		description = firstPara ? firstPara.slice(0, 140) : ''
	}

	return { name: name || fallbackId, description, body }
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
		if (!existsSync(filePath)) continue
		try {
			const raw = readFileSync(filePath, 'utf8')
			const parsed = parseSkillMarkdown(raw, id)
			found.set(id, {
				id,
				name: parsed.name,
				description: parsed.description,
				scope,
				overridesUser: false,
				dirPath,
				filePath,
				body: parsed.body,
			})
		} catch {
			// 跳过无法读取的单个 Skill 文件
		}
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
	const userMap = scanSingleSkillsDir(userSkillsDir, 'user')
	const wsMap = scanSingleSkillsDir(workspaceSkillsDir, 'workspace')

	const resolved = []
	const missing = []
	for (const id of ids) {
		const hit = wsMap.get(id) ?? userMap.get(id)
		if (hit) resolved.push(hit)
		else missing.push(id)
	}
	return { resolved, missing }
}

/**
 * 将解析后的技能内容拼装为注入子智能体 `persona` 的提示词区块。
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
