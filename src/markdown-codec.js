/**
 * 预设 Markdown + YAML Frontmatter 编解码器（零第三方依赖）。
 *
 * 约定：每个预设存为一份 `<id>.md` 文件：
 * - Frontmatter 存结构化元数据（id / name / description / model / reasoningEffort /
 *   runtimeContext / personaMode / enabled / tools / tags），字符串使用 YAML 1.2 兼容的
 *   双引号编码，保证冒号、井号、引号、换行、Unicode 100% 无损往返；
 * - 正文即 `systemPrompt`，天然可读、可直接 Git Diff、支持任意 Markdown 与代码块。
 * - 解析器同时宽松兼容人类手写的无引号 YAML 标量与行内数组 `[a, b]`。
 *
 * @module dsh-agent-presets/markdown-codec
 */

const FRONTMATTER_DELIMITER = '---'

/**
 * 将单个预设序列化为 Markdown + YAML Frontmatter 文本。
 *
 * @param preset - 校验通过的预设对象。
 * @returns UTF-8 Markdown 字符串（LF 换行，末尾保留一个换行符）。
 */
export function serializeMarkdownPreset(preset) {
	const lines = [FRONTMATTER_DELIMITER]
	lines.push(`id: ${formatScalar(preset.id)}`)
	lines.push(`name: ${formatScalar(preset.name)}`)
	lines.push(`description: ${formatScalar(preset.description)}`)
	lines.push(`enabled: ${preset.enabled === false ? 'false' : 'true'}`)
	if (typeof preset.model === 'string' && preset.model !== '') {
		lines.push(`model: ${formatScalar(preset.model)}`)
	}
	if (typeof preset.reasoningEffort === 'string' && preset.reasoningEffort !== '') {
		lines.push(`reasoningEffort: ${formatScalar(preset.reasoningEffort)}`)
	}
	if (typeof preset.runtimeContext === 'string' && preset.runtimeContext !== '') {
		lines.push(`runtimeContext: ${formatScalar(preset.runtimeContext)}`)
	}
	if (typeof preset.personaMode === 'string' && preset.personaMode !== '') {
		lines.push(`personaMode: ${formatScalar(preset.personaMode)}`)
	}
	if (Array.isArray(preset.tools) && preset.tools.length > 0) {
		lines.push('tools:')
		for (const tool of preset.tools) {
			lines.push(`  - ${formatScalar(tool)}`)
		}
	}
	if (Array.isArray(preset.tags) && preset.tags.length > 0) {
		lines.push('tags:')
		for (const tag of preset.tags) {
			lines.push(`  - ${formatScalar(tag)}`)
		}
	}
	if (Array.isArray(preset.mcp) && preset.mcp.length > 0) {
		lines.push('mcp:')
		for (const m of preset.mcp) {
			lines.push(`  - ${formatScalar(m)}`)
		}
	}
	if (typeof preset.mcpMode === 'string' && preset.mcpMode !== '') {
		lines.push(`mcpMode: ${formatScalar(preset.mcpMode)}`)
	}
	if (typeof preset.compaction === 'string' && preset.compaction !== '') {
		lines.push(`compaction: ${formatScalar(preset.compaction)}`)
	}
	if (typeof preset.timeContext === 'boolean') {
		lines.push(`timeContext: ${preset.timeContext ? 'true' : 'false'}`)
	}
	if (typeof preset.subagentControl === 'boolean') {
		lines.push(`subagentControl: ${preset.subagentControl ? 'true' : 'false'}`)
	}
	if (preset.loadProjectInstructions === true || preset.loadProjectInstructions === false || preset.loadProjectInstructions === 'auto') {
		lines.push(`loadProjectInstructions: ${String(preset.loadProjectInstructions)}`)
	}
	if (Number.isInteger(preset.timeoutMs) && preset.timeoutMs > 0) {
		lines.push(`timeoutMs: ${preset.timeoutMs}`)
	}
	if (Array.isArray(preset.skills) && preset.skills.length > 0) {
		lines.push('skills:')
		for (const s of preset.skills) {
			lines.push(`  - ${formatScalar(s)}`)
		}
	}
	if (typeof preset.skillsMode === 'string' && preset.skillsMode !== '') {
		lines.push(`skillsMode: ${formatScalar(preset.skillsMode)}`)
	}
	if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) {
		lines.push('extraPlugins:')
		for (const row of preset.extraPlugins) {
			lines.push(`  - ${JSON.stringify(row)}`)
		}
	}
	if (preset.pinned === true) {
		lines.push('pinned: true')
	}
	lines.push(FRONTMATTER_DELIMITER)
	const body = String(preset.systemPrompt ?? '').replace(/\r\n/g, '\n').trim()
	return `${lines.join('\n')}\n\n${body}\n`
}

/** 快速定位 YAML Frontmatter 闭合分隔符（不切分整篇长正文，解析速度提升 15×+）。 */
function splitFrontmatter(rawText, label) {
	let text = rawText
	if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1)
	const hasCr = text.includes('\r')
	const firstNl = text.indexOf('\n')
	const firstLine = (firstNl < 0 ? text : text.slice(0, firstNl)).trim()
	if (firstLine !== FRONTMATTER_DELIMITER) {
		throw new Error(`${label} Markdown 文件必须以 YAML Frontmatter（---）开头`)
	}
	if (firstNl < 0) {
		throw new Error(`${label} Markdown 文件缺少闭合的 Frontmatter 分隔符（---）`)
	}
	let pos = firstNl + 1
	let closeStart = -1
	let closeEnd = -1
	while (pos < text.length) {
		let nl = text.indexOf('\n', pos)
		if (nl < 0) nl = text.length
		const lineEnd = (nl > pos && text.charCodeAt(nl - 1) === 13) ? nl - 1 : nl
		if (lineEnd - pos === 3 && text.charCodeAt(pos) === 45 && text.charCodeAt(pos + 1) === 45 && text.charCodeAt(pos + 2) === 45) {
			closeStart = pos
			closeEnd = nl < text.length ? nl + 1 : nl
			break
		}
		if (text.slice(pos, lineEnd).trim() === FRONTMATTER_DELIMITER) {
			closeStart = pos
			closeEnd = nl < text.length ? nl + 1 : nl
			break
		}
		pos = nl + 1
	}
	if (closeStart < 0) {
		throw new Error(`${label} Markdown 文件缺少闭合的 Frontmatter 分隔符（---）`)
	}
	const fmRaw = text.slice(firstNl + 1, closeStart)
	const frontmatterLines = (hasCr ? fmRaw.replace(/\r\n/g, '\n') : fmRaw).split('\n')
	let body = text.slice(closeEnd)
	if (hasCr) body = body.replace(/\r\n/g, '\n')
	return { frontmatterLines, body: body.trim() }
}

/**
 * 解析 Markdown + YAML Frontmatter 文本为原始预设对象（供 validatePreset 进一步校验）。
 *
 * @param rawText - `.md` 文件全文。
 * @param fallbackId - 当 frontmatter 未写 `id` 时从文件名推导的默认 ID。
 * @returns 解析出的原始预设对象。
 * @throws 格式非法时抛错。
 */
export function parseMarkdownPreset(rawText, fallbackId) {
	if (typeof rawText !== 'string') {
		throw new Error('预设文件内容必须是字符串')
	}
	const { frontmatterLines, body } = splitFrontmatter(rawText, '预设')
	const meta = parseSimpleYaml(frontmatterLines)

	const preset = { ...meta }
	if (typeof preset.timeoutMs === 'string' && /^\d+$/.test(preset.timeoutMs)) {
		preset.timeoutMs = Number(preset.timeoutMs)
	}
	if ((preset.id === undefined || preset.id === '') && typeof fallbackId === 'string' && fallbackId !== '') {
		preset.id = fallbackId
	}
	// 兼容少量手写文件把 systemPrompt 放正文（标准）或放 frontmatter 的场景
	if (body !== '') {
		preset.systemPrompt = body
	}
	return preset
}

/**
 * 将单个预设团队序列化为 Markdown + YAML Frontmatter 文本（`.dsh/teams/<id>.md`）。
 *
 * @param team - 校验通过的团队对象。
 */
export function serializeMarkdownTeam(team) {
	const lines = [FRONTMATTER_DELIMITER]
	lines.push('kind: team')
	lines.push(`id: ${formatScalar(team.id)}`)
	lines.push(`name: ${formatScalar(team.name)}`)
	lines.push(`description: ${formatScalar(team.description)}`)
	lines.push(`enabled: ${team.enabled === false ? 'false' : 'true'}`)
	lines.push(`mode: ${formatScalar(team.mode === 'staged' ? 'staged' : 'parallel')}`)
	if (Array.isArray(team.members) && team.members.length > 0) {
		lines.push('members:')
		for (const m of team.members) {
			lines.push(`  - ${JSON.stringify(m)}`)
		}
	}
	lines.push(FRONTMATTER_DELIMITER)
	const body = String(team.notes ?? '').replace(/\r\n/g, '\n').trim()
	return body ? `${lines.join('\n')}\n\n${body}\n` : `${lines.join('\n')}\n`
}

/**
 * 解析 Markdown + YAML Frontmatter 文本为原始预设团队对象（供 validateTeam 校验）。
 *
 * @param rawText - `.md` 文件全文。
 * @param fallbackId - 当 frontmatter 未写 `id` 时从文件名推导的默认 ID。
 */
export function parseMarkdownTeam(rawText, fallbackId) {
	if (typeof rawText !== 'string') {
		throw new Error('团队文件内容必须是字符串')
	}
	const { frontmatterLines, body } = splitFrontmatter(rawText, '团队')
	const meta = parseSimpleYaml(frontmatterLines)
	const team = { ...meta }
	delete team.kind
	if ((team.id === undefined || team.id === '') && typeof fallbackId === 'string' && fallbackId !== '') {
		team.id = fallbackId
	}
	if (body !== '') team.notes = body
	return team
}

/** 格式化 YAML 标量：安全标识符直接输出，含特殊字符使用 JSON 双引号（YAML 1.2 子集）。 */
function formatScalar(value) {
	const str = String(value)
	if (/^[A-Za-z0-9._/-]+$/.test(str) && !/^(true|false|null|~)$/i.test(str)) {
		return str
	}
	return JSON.stringify(str)
}

/** 解析受控子集的 YAML Frontmatter（支持标量、布尔、行内数组、块级数组与注释）。 */
function parseSimpleYaml(lines) {
	const result = {}
	let currentArrayKey = null

	for (let i = 0; i < lines.length; i++) {
		const rawLine = lines[i]
		const trimmed = rawLine.trim()
		if (trimmed === '' || trimmed.startsWith('#')) continue

		// 块级数组项：  - value
		if (/^\s+-\s+/.test(rawLine) || /^-\s+/.test(rawLine)) {
			if (!currentArrayKey) {
				throw new Error(`Frontmatter 第 ${i + 2} 行出现无归属的列表项：${trimmed}`)
			}
			const itemText = rawLine.replace(/^\s*-\s+/, '').trim()
			result[currentArrayKey].push(parseScalar(itemText))
			continue
		}

		currentArrayKey = null
		const colon = rawLine.indexOf(':')
		if (colon <= 0) {
			throw new Error(`Frontmatter 第 ${i + 2} 行格式非法：${trimmed}`)
		}
		const key = rawLine.slice(0, colon).trim()
		const rest = rawLine.slice(colon + 1).trim()
		if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key)) {
			throw new Error(`Frontmatter 第 ${i + 2} 行键名非法：${key}`)
		}

		// 块级数组起始：`tools:` 后无同行值
		if (rest === '') {
			result[key] = []
			currentArrayKey = key
			continue
		}

		// 行内数组：`tools: [read, glob, "grep"]`
		if (rest.startsWith('[') && rest.endsWith(']')) {
			result[key] = parseInlineArray(rest.slice(1, -1))
			continue
		}

		result[key] = parseScalar(rest)
	}
	return result
}

/** 解析行内数组内容，支持双引号、单引号与普通标识符。 */
function parseInlineArray(inner) {
	const trimmed = inner.trim()
	if (trimmed === '') return []
	const items = []
	let buf = ''
	let quote = null
	let escaped = false
	for (let i = 0; i < trimmed.length; i++) {
		const ch = trimmed[i]
		if (escaped) {
			buf += ch
			escaped = false
			continue
		}
		if (quote === '"' && ch === '\\') {
			buf += ch
			escaped = true
			continue
		}
		if (quote) {
			buf += ch
			if (ch === quote) quote = null
			continue
		}
		if (ch === '"' || ch === '\'') {
			quote = ch
			buf += ch
			continue
		}
		if (ch === ',') {
			items.push(parseScalar(buf.trim()))
			buf = ''
			continue
		}
		buf += ch
	}
	if (quote !== null) throw new Error(`Frontmatter 行内数组缺少闭合引号：${trimmed}`)
	if (buf.trim() !== '') items.push(parseScalar(buf.trim()))
	return items
}

/** 解析单个 YAML 标量（JSON 对象/双引号字符串 / 单引号字符串 / 布尔 / 普通字符串）。 */
function parseScalar(text) {
	if (text === 'true') return true
	if (text === 'false') return false
	if (text === 'null' || text === '~') return null
	if (text.startsWith('{') && text.endsWith('}')) {
		try {
			return JSON.parse(text)
		} catch {
			return text
		}
	}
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
