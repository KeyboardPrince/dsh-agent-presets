/**
 * Phase 2 全能力运行时、静态体检、模板库、Playground 试跑、i18n 与前端构建回归测试。
 * 用法：node test/phase2.test.mjs
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildDispatchTool, buildSavePresetTool, compileDispatchTask, runPresetPlayground } from '../index.js'
import { buildClientSource } from '../scripts/build-client.mjs'
import { discoverCapabilities, extractMcpServerFromTool, parseMcpServersFromCordisYaml, parseMcpServersFromJson } from '../src/capabilities.js'
import { validateConfig, validatePreset } from '../src/config.js'
import { defineTool } from '../src/define-tool.js'
import { estimateTokens, lintPreset } from '../src/linter.js'
import { parseMarkdownPreset, serializeMarkdownPreset } from '../src/markdown-codec.js'
import { registerPanel } from '../src/panel.js'
import { createCloudStartersManager } from '../src/cloud-starters.js'
import { extractTemplateVars, renderTemplate } from '../src/template.js'
import { buildPresetPlugins, classifyToolCapabilities } from '../src/tools-map.js'

const PHASE2_CATALOG = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'catalog.json'), 'utf8'))

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

// ── 1. 模板变量解析与渲染 ─────────────────────────────────────────────
{
	const vars = extractTemplateVars('面向 {{audience|开发者}}，目标仓库 {{repo}}，语言 {{lang|TypeScript}}，重复 {{repo}}。')
	assert('extractTemplateVars 正确提取必填与带默认值变量并去重',
		vars.length === 3 &&
		vars[0].name === 'audience' && vars[0].required === false && vars[0].defaultValue === '开发者' &&
		vars[1].name === 'repo' && vars[1].required === true &&
		vars[2].name === 'lang' && vars[2].defaultValue === 'TypeScript')

	const miss = renderTemplate('检查 {{repo}} 的 {{module|core}}')
	assert('renderTemplate 识别缺失的必填变量同时应用默认值',
		miss.missing.length === 1 && miss.missing[0] === 'repo' && miss.resolved.module === 'core')

	const ok = renderTemplate('检查 {{repo}} 的 {{module|core}}', { repo: 'dsh-agent-presets', module: 'store' })
	assert('renderTemplate 按传入值覆盖默认值并完成替换',
		ok.missing.length === 0 && ok.text === '检查 dsh-agent-presets 的 store')
}

// ── 2. 静态 Linter 体检与 Token 估算 ──────────────────────────────────
{
	const draft = {
		id: 'broken-coder',
		name: '漏工具代码手',
		description: '负责修改代码并运行测试验证',
		systemPrompt: '你是工程师。请修改代码、运行测试并联网搜索最新文档。',
		tools: ['read'],
	}
	const report = lintPreset(draft, {
		platform: 'win32',
		allPresets: [
			{ id: 'other', name: '其他代码手', description: '负责修改代码并运行测试验证结果', enabled: true },
		],
	})
	const codes = new Set(report.findings.map((f) => f.code))
	assert('lintPreset 检测出缺写入/缺终端/缺联网与描述重叠四类警告',
		codes.has('missing_write_tools') &&
		codes.has('missing_shell_tool') &&
		codes.has('missing_web_tools') &&
		codes.has('description_overlap'))
	assert('estimateTokens 给出合理正数估算', estimateTokens('你好世界 hello world') > 0 && report.promptTokens > 0)

	const crossWin = lintPreset({ id: 'x', name: 'X', description: '跑脚本的工具助手', systemPrompt: '执行任务', tools: ['bash'] }, { platform: 'win32' })
	const crossMac = lintPreset({ id: 'x', name: 'X', description: '跑脚本的工具助手', systemPrompt: '执行任务', tools: ['pwsh'] }, { platform: 'darwin' })
	assert('跨平台终端检测分别在 Windows 与 macOS 告警并给出一键修复建议',
		crossWin.findings.some((f) => f.code === 'platform_shell_mismatch' && f.quickFixTools.includes('pwsh')) &&
		crossMac.findings.some((f) => f.code === 'platform_shell_mismatch' && f.quickFixTools.includes('bash')))
}

// ── 3. 宿主能力动态发现 ───────────────────────────────────────────────
{
	const caps = await discoverCapabilities({
		get: (name) => {
			if (name === 'mcp') return { listServers: async () => [{ id: 'github', label: 'GitHub', toolCount: 12 }] }
			if (name === 'tools') return { list: () => [{ name: 'mcp_context7__query_docs' }, { name: 'mcp_context7__resolve_id' }, { name: 'read' }] }
			return undefined
		},
	})
	assert('discoverCapabilities 合并 mcp 服务与 tools 命名空间发现 MCP Server',
		caps.mcpServers.length === 2 &&
		caps.mcpServers.some((s) => s.id === 'github' && s.toolCount === 12) &&
		caps.mcpServers.some((s) => s.id === 'context7' && s.toolCount === 2))

	// DSH Cordis configEditor 中的 @deepseek-ai/dsh-mcp-client + 根 Agent 工具镜像 + mcp__<srv>__<tool>
	const dshCaps = await discoverCapabilities({
		get: (name) => {
			if (name === 'configEditor') {
				return {
					configuration: () => [
						{
							entry: { options: { id: 'magpie-mcp-magpie', name: '@deepseek-ai/dsh-mcp-client' } },
							override: { serverName: 'magpie', transport: 'streamable-http' },
						},
						{
							entry: { options: { id: 'disabled-mcp', name: '@deepseek-ai/dsh-mcp-client', disabled: true } },
							override: { serverName: 'off-srv', transport: 'stdio' },
						},
					],
				}
			}
			return undefined
		},
		agents: {
			list: () => [
				{
					id: 'root-1',
					session: { header: {} },
					ctx: {
						tools: {
							all: () => [
								{ name: 'mcp__magpie__context7__query-docs' },
								{ name: 'mcp__magpie__github__list_issues' },
								{ name: 'mcp__notion__search' },
							],
						},
					},
				},
			],
		},
	})
	assert('discoverCapabilities 从 configEditor 读取 dsh-mcp-client 并合并根 Agent 工具数',
		dshCaps.mcpServers.length === 2 &&
		dshCaps.mcpServers.some((s) => s.id === 'magpie' && s.transport === 'streamable-http' && s.toolCount === 2) &&
		dshCaps.mcpServers.some((s) => s.id === 'notion' && s.toolCount === 1) &&
		!dshCaps.mcpServers.some((s) => s.id === 'off-srv'))

	assert('extractMcpServerFromTool 正确解析 mcp__server__tool / mcp_server__tool / server__tool',
		extractMcpServerFromTool('mcp__magpie__context7__query-docs') === 'magpie' &&
		extractMcpServerFromTool('mcp_context7__query_docs') === 'context7' &&
		extractMcpServerFromTool('github__list_issues') === 'github' &&
		extractMcpServerFromTool('read') === null)

	const yamlParsed = parseMcpServersFromCordisYaml([
		'- insert:',
		'    # magpie',
		'    - id: magpie-mcp-magpie',
		'      name: "@deepseek-ai/dsh-mcp-client"',
		'      config:',
		'        serverName: "magpie"',
		'        transport: "streamable-http"',
		'        url: "https://example.invalid/secret"',
		'- id: disabled-one',
		'  name: "@deepseek-ai/dsh-mcp-client"',
		'  disabled: true',
		'  config:',
		'    serverName: hidden-mcp',
	].join('\n'))
	assert('parseMcpServersFromCordisYaml 准确解析 insert 块内 MCP Server 且跳过 disabled 项',
		yamlParsed.servers.length === 1 &&
		yamlParsed.servers[0].id === 'magpie' &&
		yamlParsed.servers[0].transport === 'streamable-http' &&
		yamlParsed.disabledPluginIds.has('disabled-one'))

	const jsonParsed = parseMcpServersFromJson(JSON.stringify({
		mcpServers: {
			fs: { type: 'stdio', command: 'npx' },
			off: { type: 'http', disabled: true },
		},
	}))
	assert('parseMcpServersFromJson 解析启用的 mcpServers 并过滤 disabled 项',
		jsonParsed.length === 1 && jsonParsed[0].id === 'fs' && jsonParsed[0].transport === 'stdio')
}

// ── 4. Cloud Starter 模板库校验与跨平台适配 ───────────────────────────
{
	const catalogPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'catalog.json')
	const starterCatalog = JSON.parse(readFileSync(catalogPath, 'utf8'))
	const makeMgr = (platform) => createCloudStartersManager({
		cacheDir: null,
		getSourceUrl: () => '',
		getPlatform: () => platform,
		fetchImpl: async () => new Response(JSON.stringify(starterCatalog), { status: 200, headers: { 'content-type': 'application/json' } }),
	})
	const winMgr = makeMgr('win32')
	const macMgr = makeMgr('darwin')
	await winMgr.getCatalog()
	await macMgr.getCatalog()
	const winStarters = winMgr.getPresetTemplates('zh')
	const macStarters = macMgr.getPresetTemplates('en')
	assert('Cloud Starter 模板库含 24 份精选模板并按平台自动选择 pwsh / bash',
		winStarters.length === 24 &&
		winStarters.find((s) => s.id === 'coder').tools.includes('pwsh') &&
		macStarters.find((s) => s.id === 'coder').tools.includes('bash'))
	const allValid = [...winStarters, ...macStarters].every((s) => {
		const { category, droppedTools, ...preset } = s
		return !validatePreset(preset, new Set()).issues
	})
	assert('中英文全部 Starter 模板均通过 validatePreset 严格校验', allValid)
}

// ── 5. MCP / extraPlugins 校验、编解码与插件装配 + 历史交付契约迁移 ─────
{
	const advanced = {
		id: 'mcp-agent',
		name: 'MCP 专家',
		description: '调用 GitHub 与文档 MCP',
		systemPrompt: '负责查询 {{repo}} 仓库信息。',
		tools: ['read'],
		mcp: ['github', 'context7'],
		extraPlugins: [{ id: 'custom-skill', name: '@local/my-skill', config: { strict: true } }],
		enabled: true,
	}
	const checked = validateConfig({ presets: [advanced] })
	assert('validateConfig 接受 mcp / extraPlugins', !checked.issues)

	const md = serializeMarkdownPreset(checked.value.presets[0])
	const reparsed = parseMarkdownPreset(md)
	assert('Markdown 编解码无损往返 mcp / extraPlugins',
		JSON.stringify(reparsed.mcp) === JSON.stringify(['github', 'context7']) &&
		reparsed.extraPlugins?.[0]?.id === 'custom-skill' &&
		reparsed.extraPlugins?.[0]?.config?.strict === true)

	// 交付契约已整条下线：历史预设里的 outputContract 读取时一次性并入系统提示词，
	// 既不丢用户写的验收要求，也不再作为字段写回。
	const legacyChecked = validateConfig({ presets: [{ ...advanced, outputContract: '必须给出结论。' }] })
	assert('历史 outputContract 并入系统提示词且不再写回',
		!legacyChecked.issues &&
		legacyChecked.value.presets[0].systemPrompt === advanced.systemPrompt + '\n\n必须给出结论。' &&
		!Object.keys(legacyChecked.value.presets[0]).includes('outputContract'))
	assert('序列化不再写出 outputContract',
		!serializeMarkdownPreset(legacyChecked.value.presets[0]).includes('outputContract'))

	const plugins = buildPresetPlugins(checked.value.presets[0])
	assert('buildPresetPlugins 注入 MCP 策略并挂载 extraPlugins',
		plugins[0].config.prefix.includes('github, context7') &&
		plugins.some((r) => r.id === 'custom-skill' && r.name === '@local/my-skill'))
	assert('classifyToolCapabilities 包含 MCP 能力标签',
		classifyToolCapabilities(['read'], ['github']).includes('MCP'))
}

// ── 6. 派发模板变量、save lint_warnings 与 Playground 试跑 ────────────
{
	const presetWithVars = {
		id: 'templated',
		name: '参数化助手',
		description: '支持模板变量',
		systemPrompt: '你是 {{domain}} 专家，使用 {{lang|中文}} 输出。',
		tools: ['read', 'write', 'pwsh'],
		enabled: true,
	}
	const missingVars = compileDispatchTask(presetWithVars, { task_scope: '分析一下' })
	assert('缺少必填模板变量时派发被拒并返回缺失变量名',
		missingVars.ok === false && missingVars.code === 'missing_vars' && missingVars.missing.includes('domain'))

	const compiled = compileDispatchTask(presetWithVars, {
		task_scope: '检查 {{domain}} 架构',
		vars: { domain: '支付结算' },
	})
	assert('预设自身模板变量渲染并自动注入模板参数（task_scope 原样透传）',
		compiled.ok === true &&
		compiled.promptText.includes('- domain = 支付结算') &&
		compiled.promptText.includes('- lang = 中文') &&
		compiled.promptText.includes('检查 {{domain}} 架构'))

	const rawScope = compileDispatchTask({ ...presetWithVars, systemPrompt: '你好 {{name}}' }, {
		task_scope: '请修改 {{ user.name }} 与 {{name}}',
		context: '背景：{{ user.name }}',
		vars: { name: '张三' },
	})
	assert('调用方传入的 task_scope / context 原样保留，仅预设自身模板做替换',
		rawScope.ok === true &&
		rawScope.promptText.includes('请修改 {{ user.name }} 与 {{name}}') &&
		rawScope.promptText.includes('背景：{{ user.name }}') &&
		rawScope.promptText.includes('- name = 张三') &&
		rawScope.resolvedVars.name === '张三')

	// 交付要求直接写进系统提示词即可：随提示词渲染，任务侧不再拼接任何契约区块。
	const inlinePreset = { ...presetWithVars, systemPrompt: '你是 {{domain}} 专家。\n\n## 交付要求\n必须给出结论。' }
	const inlineCompiled = compileDispatchTask(inlinePreset, { task_scope: '干活', vars: { domain: '支付' } })
	const inlinePlugins = buildPresetPlugins(inlinePreset)
	assert('交付要求写进系统提示词即生效，任务侧不拼接契约区块',
		inlineCompiled.ok === true &&
		inlinePlugins[0].config.prefix.includes('必须给出结论。') &&
		!inlineCompiled.promptText.includes('必须给出结论。') &&
		!inlineCompiled.promptText.includes('交付契约'))

	// save_preset_agent 附带非阻塞 lint_warnings
	let store = []
	const saveTool = defineTool(buildSavePresetTool(async (u) => { store = u(store) }))
	const saved = await saveTool.execute({
		id: 'warn-coder',
		name: '提示词矛盾测试',
		description: '用于验证静态体检警告',
		system_prompt: '请修改代码并运行测试验证。',
		tools: ['read'],
	})
	assert('save_preset_agent 返回非阻塞 lint_warnings 提醒工具与提示词矛盾',
		saved.ok === true && Array.isArray(saved.lint_warnings) && saved.lint_warnings.length >= 2)

	// Playground dry-run 预览与 live 沙箱实跑
	const previewRes = await runPresetPlayground({}, {
		preset: presetWithVars,
		taskScope: '评估支付链路',
		vars: { domain: '支付' },
		readOnly: true,
		live: false,
	})
	assert('Playground 编译预览剥离 write/pwsh 保持只读沙箱且 0 Token 启动',
		previewRes.mode === 'preview' &&
		previewRes.preview.readOnlySandbox === true &&
		JSON.stringify(previewRes.preview.effectiveTools) === JSON.stringify(['read']))

	let tempRegistered = false
	let tempDisposed = false
	const liveRes = await runPresetPlayground({
		agents: { list: () => [{ id: 'root', session: { header: {} } }] },
		agentPresets: {
			register: async () => {
				tempRegistered = true
				return async () => { tempDisposed = true }
			},
		},
		subagents: {
			resolveMaxDepth: () => 2,
			startActivation: async (spec) => ({ name: spec.label, childId: 'pg-child-1' }),
		},
	}, {
		preset: presetWithVars,
		taskScope: '沙箱实跑',
		vars: { domain: '支付' },
		readOnly: true,
		live: true,
	})
	assert('Playground 实跑注册临时预设、发起派发并在结束后彻底注销临时预设',
		liveRes.mode === 'live' && liveRes.sessionId === 'pg-child-1' && tempRegistered && tempDisposed)
}

// ── 7. Panel API：importStarters / lint / testRun ─────────────────────
{
	let presets = [{ id: 'researcher', name: '已有', description: '旧', systemPrompt: '旧', enabled: true }]
	let handler
	registerPanel(
		{ connection: { fetch: { register: (r) => { handler = r.fetch; return () => {} } } } },
		{
			getPresets: () => presets,
			getOrchestration: () => false,
			getPlatform: () => 'linux',
			cloudStarters: createCloudStartersManager({ cacheDir: null, getSourceUrl: () => '', getPlatform: () => 'linux', fetchImpl: async () => new Response(JSON.stringify(PHASE2_CATALOG), { status: 200 }) }),
			testRun: (req) => runPresetPlayground({}, req, presets),
			writePresets: async (u) => { presets = u(presets) },
			writeOrchestration: async () => {},
		},
	)
	const url = 'http://x/api/agent-presets/presets'
	const post = async (body) => (await handler(new Request(url, { method: 'POST', body: JSON.stringify(body) }))).json()

	const imp = await post({ action: 'importStarters', ids: ['researcher', 'coder'], lang: 'zh' })
	assert('importStarters 撞名自动递增后缀并按平台适配终端工具',
		imp.ok === true &&
		imp.imported.includes('researcher-2') &&
		imp.imported.includes('coder') &&
		presets.find((p) => p.id === 'coder').tools.includes('bash'))

	const lintRes = await post({ action: 'lint', preset: { id: 'x', name: 'X', description: 'x', systemPrompt: '运行测试', tools: [] } })
	assert('Panel POST lint 返回完整体检报告', lintRes.ok === true && lintRes.report.warnings.length > 0)

	const runRes = await post({ action: 'testRun', preset: presets[0], live: false })
	assert('Panel POST testRun 返回编译预览', runRes.ok === true && runRes.mode === 'preview')
}

// ── 8. 中英双语词典键 100% 对齐 + client.js 构建产物同步校验 ─────────
{
	const here = dirname(fileURLToPath(import.meta.url))
	const i18nSrc = readFileSync(join(here, '..', 'src', 'client', 'i18n.js'), 'utf8')
	const dict = new Function(i18nSrc + '\nreturn I18N')()
	const zhKeys = Object.keys(dict.zh).sort()
	const enKeys = Object.keys(dict.en).sort()
	assert('i18n 中英文词典键 100% 一致无遗漏', JSON.stringify(zhKeys) === JSON.stringify(enKeys) && zhKeys.length >= 90)

	const built = buildClientSource()
	const committed = readFileSync(join(here, '..', 'client.js'), 'utf8').replace(/\r\n/g, '\n')
	assert('client.js 与 src/client/*.js 构建产物完全同步', built === committed)
}

console.log('done')
