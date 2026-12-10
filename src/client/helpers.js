function getToolGroups() {
	return [
		{ label: t('groupFs'), tools: ['read', 'read_image', 'write', 'edit'] },
		{ label: t('groupSearch'), tools: ['glob', 'grep'] },
		{ label: t('groupWeb'), tools: ['web_search', 'web_fetch'] },
		{ label: t('groupShell'), tools: ['pwsh', 'bash'] },
		{ label: t('groupTodo'), tools: ['todo_write'] },
	]
}

/** 空白草稿（新建用）：ID 自动生成，不用用户想；可改。 */
function blankDraft(existingIds) {
	const taken = new Set(existingIds || [])
	let id
	do {
		id = 'p-' + Math.random().toString(36).slice(2, 8)
	} while (taken.has(id))
	return {
		id, name: '', description: '', systemPrompt: '',
		model: '', reasoningEffort: '', runtimeContext: '', personaMode: '',
		tagsText: '', mcpText: '', outputContract: '', scope: 'user',
		tools: ['read', 'glob', 'grep'], enabled: true, isNew: true,
	}
}

/** 从已有预设克隆一份新草稿（自动生成不冲突的新 ID）。 */
function clonePresetToDraft(preset, existingIds, meta) {
	const taken = new Set(existingIds || [])
	let nextId = preset.id + '-copy'
	let seq = 2
	while (taken.has(nextId)) {
		nextId = preset.id + '-copy-' + seq++
	}
	return {
		id: nextId,
		name: preset.name + (getLang() === 'en' ? ' (Copy)' : ' 副本'),
		description: preset.description || '',
		systemPrompt: preset.systemPrompt || '',
		model: preset.model || '',
		reasoningEffort: preset.reasoningEffort || '',
		runtimeContext: preset.runtimeContext || '',
		personaMode: preset.personaMode || '',
		tagsText: Array.isArray(preset.tags) ? preset.tags.join(', ') : '',
		mcpText: Array.isArray(preset.mcp) ? preset.mcp.join(', ') : '',
		outputContract: preset.outputContract || '',
		scope: (meta && meta.scope) || 'user',
		tools: Array.isArray(preset.tools) ? preset.tools.slice() : [],
		enabled: preset.enabled !== false,
		isNew: true,
	}
}

/** 从英文名称或混合名称推导合规预设 ID。 */
function slugifyName(name, existingIds) {
	const taken = new Set(existingIds || [])
	let base = String(name || '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
	if (!base || !/^[a-z]/.test(base)) base = 'agent-' + (base || Math.random().toString(36).slice(2, 6))
	let candidate = base.slice(0, 32).replace(/-+$/, '')
	let seq = 2
	while (taken.has(candidate)) {
		candidate = base.slice(0, 28) + '-' + seq++
	}
	return candidate
}

/** 把逗号/空格/顿号分隔的标签文本规整为小写去重数组。 */
function parseTagsText(text) {
	if (typeof text !== 'string') return []
	const seen = new Set()
	const result = []
	for (const part of text.split(/[,，、\s]+/)) {
		const tag = part.trim().toLowerCase()
		if (!tag || seen.has(tag)) continue
		seen.add(tag)
		result.push(tag)
	}
	return result
}

/** 把逗号/空格分隔的 MCP 白名单文本规整为去重数组。 */
function parseMcpText(text) {
	if (typeof text !== 'string') return []
	const seen = new Set()
	const result = []
	for (const part of text.split(/[,，、\s]+/)) {
		const item = part.trim()
		if (!item || seen.has(item)) continue
		seen.add(item)
		result.push(item)
	}
	return result
}

/** 比较草稿与初始值是否存在未保存改动。 */
function isDraftDirty(draft, initial) {
	if (!draft || !initial) return false
	if (draft.id !== initial.id) return true
	if (draft.name !== initial.name) return true
	if (draft.description !== initial.description) return true
	if (draft.systemPrompt !== initial.systemPrompt) return true
	if ((draft.model || '') !== (initial.model || '')) return true
	if ((draft.reasoningEffort || '') !== (initial.reasoningEffort || '')) return true
	if ((draft.runtimeContext || '') !== (initial.runtimeContext || '')) return true
	if ((draft.personaMode || '') !== (initial.personaMode || '')) return true
	if ((draft.outputContract || '') !== (initial.outputContract || '')) return true
	if ((draft.scope || 'user') !== (initial.scope || 'user')) return true
	if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
	if (JSON.stringify(parseTagsText(draft.tagsText || '')) !== JSON.stringify(parseTagsText(initial.tagsText || ''))) return true
	if (JSON.stringify(parseMcpText(draft.mcpText || '')) !== JSON.stringify(parseMcpText(initial.mcpText || ''))) return true
	const aTools = [...(draft.tools || [])].sort()
	const bTools = [...(initial.tools || [])].sort()
	return JSON.stringify(aTools) !== JSON.stringify(bTools)
}

/** 把已知工具按职责分组，未归类的放进"其他"。 */
function groupTools(knownTools) {
	const knownSet = new Set(knownTools)
	const grouped = []
	const assigned = new Set()
	for (const g of getToolGroups()) {
		const list = g.tools.filter((tool) => knownSet.has(tool))
		if (list.length > 0) {
			grouped.push({ label: g.label, tools: list })
			list.forEach((tool) => assigned.add(tool))
		}
	}
	const rest = knownTools.filter((tool) => !assigned.has(tool))
	if (rest.length > 0) grouped.push({ label: t('groupOther'), tools: rest })
	return grouped
}

/** 按提供商分组可用模型。 */
function groupModelsByProvider(models) {
	const groups = []
	const byProvider = new Map()
	for (const m of models || []) {
		const key = m.providerName || m.providerId || 'Default'
		let list = byProvider.get(key)
		if (!list) {
			list = []
			byProvider.set(key, list)
			groups.push({ providerName: key, models: list })
		}
		list.push(m)
	}
	return groups
}

/** 合并全部模型的思考强度列表（未指定模型时供参考）。 */
function collectUnionEfforts(availableModels) {
	const seen = new Set()
	const list = []
	for (const m of availableModels || []) {
		for (const e of m.reasoningEfforts || []) {
			if (!e || !e.id || seen.has(e.id)) continue
			seen.add(e.id)
			list.push({ id: e.id, name: e.name || e.id })
		}
	}
	if (list.length > 0) return list
	return [
		{ id: 'low', name: 'low' },
		{ id: 'medium', name: 'medium' },
		{ id: 'high', name: 'high' },
		{ id: 'max', name: 'max' },
	]
}

/** 客户端轻量 Token 估算（与服务端 src/linter.js 保持一致算法）。 */
function estimateClientTokens(text) {
	if (typeof text !== 'string' || text === '') return 0
	let cjk = 0
	let other = 0
	for (const ch of text) {
		const code = ch.codePointAt(0)
		if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)) cjk++
		else other++
	}
	return Math.max(1, Math.ceil(cjk / 1.5 + other / 4))
}

/** 提取 `{{var}}` / `{{var|default}}` 变量清单供编辑器即时展示。 */
function extractClientVars(text) {
	if (typeof text !== 'string' || !text.includes('{{')) return []
	const re = /\{\{\s*([A-Za-z_][A-Za-z0-9_.-]*)(?:\|([^}]*))?\s*\}\}/g
	const map = new Map()
	let m
	while ((m = re.exec(text)) !== null) {
		const name = m[1]
		const def = m[2]
		if (!map.has(name)) map.set(name, { name, defaultValue: def !== undefined ? def.trim() : undefined, required: def === undefined })
	}
	return [...map.values()]
}

/** 编辑器本地即时静态体检（零网络往返，实时随输入刷新）。 */
function lintDraftClient(draft, platform) {
	const findings = []
	const tools = Array.isArray(draft.tools) ? draft.tools : []
	const prompt = draft.systemPrompt || ''
	const has = (name) => tools.includes(name)
	const isEn = getLang() === 'en'

	if (/修改代码|修改文件|编辑代码|编辑文件|写入文件|写代码|实现功能|修复\s*bug|edit\s+files?|write\s+code|modify\s+files?/i.test(prompt) && !has('write') && !has('edit')) {
		findings.push({
			code: 'missing_write_tools',
			severity: 'warn',
			message: isEn ? 'Prompt mentions editing/writing files, but neither write nor edit is selected.' : '提示词提到了修改/编写文件，但工具白名单未勾选 write 或 edit。',
			quickFixTools: ['write', 'edit'],
		})
	}
	if (/运行测试|跑单测|执行命令|跑测试|终端命令|npm\s+test|pytest|run\s+tests?|execute\s+commands?/i.test(prompt) && !has('pwsh') && !has('bash')) {
		const rec = platform === 'win32' ? 'pwsh' : 'bash'
		findings.push({
			code: 'missing_shell_tool',
			severity: 'warn',
			message: isEn ? `Prompt mentions running tests/commands, but no shell tool is enabled (recommended: ${rec}).` : `提示词提到了运行测试或执行命令，但未勾选终端工具（推荐 ${rec}）。`,
			quickFixTools: [rec],
		})
	}
	if (/联网搜索|搜索资料|查网页|抓取网页|访问链接|竞品调研|web\s+search|fetch\s+url/i.test(prompt) && !has('web_search') && !has('web_fetch')) {
		findings.push({
			code: 'missing_web_tools',
			severity: 'warn',
			message: isEn ? 'Prompt mentions web research, but neither web_search nor web_fetch is enabled.' : '提示词提到了联网搜集或访问网页，但未勾选 web_search 或 web_fetch。',
			quickFixTools: ['web_search', 'web_fetch'],
		})
	}
	if (platform === 'win32' && has('bash') && !has('pwsh')) {
		findings.push({
			code: 'platform_shell_mismatch',
			severity: 'warn',
			message: isEn ? 'Running on Windows: bash is enabled without pwsh.' : '当前为 Windows 平台，勾选了 bash 但未勾选 pwsh，建议补充 pwsh。',
			quickFixTools: ['pwsh'],
		})
	} else if (platform && platform !== 'win32' && has('pwsh') && !has('bash')) {
		findings.push({
			code: 'platform_shell_mismatch',
			severity: 'warn',
			message: isEn ? `Running on ${platform}: pwsh is enabled without bash.` : `当前为 ${platform} 平台，勾选了 pwsh 但未勾选 bash，建议补充 bash。`,
			quickFixTools: ['bash'],
		})
	}

	const promptTokens = estimateClientTokens(prompt + (draft.outputContract ? '\n' + draft.outputContract : ''))
	if (promptTokens > 4000) {
		findings.push({
			code: 'large_prompt',
			severity: 'warn',
			message: isEn ? `System prompt is ~${promptTokens} tokens — consider trimming for faster startup.` : `系统提示词约 ${promptTokens} tokens，篇幅偏长可能增加子智能体启动成本。`,
		})
	}
	const variables = extractClientVars(prompt + '\n' + (draft.outputContract || ''))
	return { findings, promptTokens, variables }
}

/** 结构化分段 <-> Markdown 提示词双向转换。 */
function parseStructuredPrompt(text) {
	const src = String(text || '').replace(/\r\n/g, '\n').trim()
	const sections = { role: '', duties: '', workflow: '', output: '', forbidden: '' }
	if (!src) return sections
	const headingMap = [
		{ key: 'duties', re: /^##\s*(职责|核心职责|Responsibilities)\s*$/i },
		{ key: 'workflow', re: /^##\s*(工作流程|工作步骤|步骤|Workflow(?:\s+Steps)?)\s*$/i },
		{ key: 'output', re: /^##\s*(输出格式|交付格式|Output\s+Format)\s*$/i },
		{ key: 'forbidden', re: /^##\s*(禁止|边界|禁止边界|Boundaries(?:\s*\/\s*Prohibitions)?)\s*$/i },
	]
	let current = 'role'
	const buffers = { role: [], duties: [], workflow: [], output: [], forbidden: [] }
	for (const line of src.split('\n')) {
		const hit = headingMap.find((item) => item.re.test(line.trim()))
		if (hit) {
			current = hit.key
			continue
		}
		buffers[current].push(line)
	}
	for (const key of Object.keys(sections)) {
		sections[key] = buffers[key].join('\n').trim()
	}
	return sections
}

function composeStructuredPrompt(sections) {
	const isEn = getLang() === 'en'
	const parts = []
	if (sections.role && sections.role.trim()) parts.push(sections.role.trim())
	if (sections.duties && sections.duties.trim()) {
		parts.push((isEn ? '## Responsibilities\n' : '## 职责\n') + sections.duties.trim())
	}
	if (sections.workflow && sections.workflow.trim()) {
		parts.push((isEn ? '## Workflow\n' : '## 工作流程\n') + sections.workflow.trim())
	}
	if (sections.output && sections.output.trim()) {
		parts.push((isEn ? '## Output Format\n' : '## 输出格式\n') + sections.output.trim())
	}
	if (sections.forbidden && sections.forbidden.trim()) {
		parts.push((isEn ? '## Boundaries\n' : '## 边界\n') + sections.forbidden.trim())
	}
	return parts.join('\n\n')
}
