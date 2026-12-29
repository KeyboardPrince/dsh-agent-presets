/**
 * 模板变量解析与渲染器：支持 `{{var}}` 与带默认值的 `{{var|default}}`。
 *
 * 自动跳过围栏代码块（```...``` / ~~~...~~~）以及 GitHub Actions 表达式 `${{ ... }}`，
 * 避免示例语法被误判为缺失的模板变量。
 *
 * @module dsh-agent-presets/template
 */

const VAR_PATTERN = /(?<!\$)\{\{\s*([A-Za-z_][A-Za-z0-9_.-]*)(?:\|([^}]*))?\s*\}\}/g
const FENCE_PATTERN = /```[\s\S]*?```|~~~[\s\S]*?~~~/g

/** 把文本拆成「普通段落」与「围栏代码块」，代码块原样保留不参与模板变量匹配。 */
function splitByFences(text) {
	const parts = []
	let lastIndex = 0
	for (const match of text.matchAll(FENCE_PATTERN)) {
		const idx = match.index ?? 0
		if (idx > lastIndex) parts.push({ fence: false, value: text.slice(lastIndex, idx) })
		parts.push({ fence: true, value: match[0] })
		lastIndex = idx + match[0].length
	}
	if (lastIndex < text.length) parts.push({ fence: false, value: text.slice(lastIndex) })
	return parts
}

/**
 * 从文本中提取所有模板变量声明（按首次出现去重）。
 *
 * @param text - 系统提示词或任务范围文本。
 * @returns `Array<{ name: string, defaultValue?: string, required: boolean }>`
 */
export function extractTemplateVars(text) {
	if (typeof text !== 'string' || !text.includes('{{')) return []
	const map = new Map()
	for (const part of splitByFences(text)) {
		if (part.fence) continue
		for (const match of part.value.matchAll(VAR_PATTERN)) {
			const name = match[1]
			const rawDefault = match[2]
			const existing = map.get(name)
			if (!existing) {
				map.set(name, {
					name,
					...(rawDefault !== undefined ? { defaultValue: rawDefault.trim() } : {}),
					required: rawDefault === undefined,
				})
			} else if (existing.required && rawDefault !== undefined) {
				existing.defaultValue = rawDefault.trim()
				existing.required = false
			}
		}
	}
	return [...map.values()]
}

/**
 * 用给定变量表渲染文本中的 `{{var}}` / `{{var|default}}`。
 *
 * @param text - 待渲染文本。
 * @param vars - 调用方传入的变量键值表。
 * @returns `{ text: string, resolved: Record<string, string>, missing: string[] }`
 */
export function renderTemplate(text, vars = {}) {
	if (typeof text !== 'string' || !text.includes('{{')) {
		return { text: typeof text === 'string' ? text : '', resolved: {}, missing: [] }
	}
	const input = vars && typeof vars === 'object' ? vars : {}
	const resolved = {}
	const missingSet = new Set()

	const rendered = splitByFences(text).map((part) => {
		if (part.fence || !part.value.includes('{{')) return part.value
		return part.value.replace(VAR_PATTERN, (full, name, rawDefault) => {
			if (Object.hasOwn(input, name) && input[name] !== undefined && input[name] !== null && String(input[name]) !== '') {
				const val = String(input[name])
				resolved[name] = val
				return val
			}
			if (rawDefault !== undefined) {
				const val = rawDefault.trim()
				resolved[name] = val
				return val
			}
			missingSet.add(name)
			return full
		})
	}).join('')

	return {
		text: rendered,
		resolved,
		missing: [...missingSet],
	}
}
