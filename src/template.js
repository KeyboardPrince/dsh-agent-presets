/**
 * 模板变量解析与渲染器：支持 `{{var}}` 与带默认值的 `{{var|default}}`。
 *
 * 让一份预设在不同项目、不同语言、不同交付格式下参数化复用，无需复制多份雷同模板。
 *
 * @module dsh-agent-presets/template
 */

const VAR_PATTERN = /\{\{\s*([A-Za-z_][A-Za-z0-9_.-]*)(?:\|([^}]*))?\s*\}\}/g

/**
 * 从文本中提取所有模板变量声明（按首次出现去重）。
 *
 * @param text - 系统提示词、任务范围或交付契约文本。
 * @returns `Array<{ name: string, defaultValue?: string, required: boolean }>`
 */
export function extractTemplateVars(text) {
	if (typeof text !== 'string' || !text.includes('{{')) return []
	const map = new Map()
	for (const match of text.matchAll(VAR_PATTERN)) {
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

	const rendered = text.replace(VAR_PATTERN, (full, name, rawDefault) => {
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

	return {
		text: rendered,
		resolved,
		missing: [...missingSet],
	}
}
