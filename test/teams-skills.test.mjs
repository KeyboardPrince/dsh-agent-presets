/**
 * Phase A 回归测试：
 * 1. `.dsh/skills/<id>/SKILL.md` 严格目录发现（项目覆盖全局、不扫其它目录）与热注入；
 * 2. PresetTeam 一等模型（校验、同预设多开、健康诊断、并行/分阶段编译、队友边界感知、旧 workflows 迁移）；
 * 3. PresetStore 团队分层热存储、回收站恢复、删前引用检查与改名自动级联；
 * 4. dispatch_preset_team / manage_preset_teams 工具、5 条精炼编排提示词；
 * 5. 自包含团队 Pack（导出自动带成员预设、导入改名自动重映射成员 presetId）与面板 API。
 *
 * 用法：node test/teams-skills.test.mjs
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import {
	buildDispatchTeamTool,
	buildManageTeamsTool,
	buildPatchPresetsTool,
	buildPresetHistoryTool,
	buildSavePresetTool,
	presetListText,
	resolveStorageOptions,
	runPresetPlayground,
} from '../index.js'
import { validatePreset } from '../src/config.js'
import { defineTool } from '../src/define-tool.js'
import { createHotRegistrar } from '../src/hot-registrar.js'
import { parseMarkdownPreset, parseMarkdownTeam, serializeMarkdownPreset, serializeMarkdownTeam } from '../src/markdown-codec.js'
import { applyImportPayload, applyTeamImportPayload, exportPresetPack, inspectImportPayload, PACK_SCHEMA_V2 } from '../src/pack.js'
import { registerPanel } from '../src/panel.js'
import { discoverSkills, resolveSkillsContent } from '../src/skills.js'
import { createPresetStore } from '../src/store.js'
import { compileTeamDispatchPlan, convertWorkflowToTeam, diagnoseTeamHealth, validateTeam } from '../src/teams.js'
import { buildPresetPlugins } from '../src/tools-map.js'

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-presets-phaseA-'))
try {
	// ── 1. Skills 严格仅扫描 `.dsh/skills/*/SKILL.md`（项目优先覆盖全局）──────
	{
		const userSkills = join(rootTmp, 'home-dsh', 'skills')
		const wsRoot = join(rootTmp, 'project')
		const wsSkills = join(wsRoot, '.dsh', 'skills')
		const foreignSkills = join(wsRoot, '.agents', 'skills')

		mkdirSync(join(userSkills, 'shared-skill'), { recursive: true })
		mkdirSync(join(userSkills, 'global-only'), { recursive: true })
		mkdirSync(join(wsSkills, 'shared-skill'), { recursive: true })
		mkdirSync(join(wsSkills, 'proj-only'), { recursive: true })
		mkdirSync(join(foreignSkills, 'should-not-scan'), { recursive: true })

		writeFileSync(join(userSkills, 'shared-skill', 'SKILL.md'), '---\nname: Global Shared\ndescription: 全局版\n---\n\n全局正文内容', 'utf8')
		writeFileSync(join(userSkills, 'global-only', 'SKILL.md'), '# Global Only\n\n仅全局技能正文', 'utf8')
		writeFileSync(join(wsSkills, 'shared-skill', 'SKILL.md'), '---\nname: Workspace Shared\ndescription: 项目覆盖版\n---\n\n项目版覆盖正文', 'utf8')
		writeFileSync(join(wsSkills, 'proj-only', 'SKILL.md'), '---\nname: Project Skill\ndescription: 项目专用\n---\n\n必须严格遵循项目规范。', 'utf8')
		writeFileSync(join(foreignSkills, 'should-not-scan', 'SKILL.md'), '---\nname: Foreign\n---\n\n不应被扫描', 'utf8')

		const found = discoverSkills({ workspaceRoot: wsRoot, userSkillsDir: userSkills })
		assert('严格只扫 .dsh/skills/*/SKILL.md，忽略 .agents/skills',
			found.length === 3 &&
			!found.some((s) => s.id === 'should-not-scan'))
		const shared = found.find((s) => s.id === 'shared-skill')
		assert('同名 Skill 项目级覆盖全局级并标注 overridesUser',
			shared?.scope === 'workspace' &&
			shared?.overridesUser === true &&
			shared?.name === 'Workspace Shared')
		assert('无 frontmatter 的 SKILL.md 也能从一级标题提取名称',
			found.find((s) => s.id === 'global-only')?.name === 'Global Only')

		const resolved = resolveSkillsContent(['shared-skill', 'proj-only', 'nonexistent'], { workspaceRoot: wsRoot, userSkillsDir: userSkills })
		assert('resolveSkillsContent 返回项目覆盖版正文并标注缺失项',
			resolved.resolved.length === 2 &&
			resolved.resolved[0].body.includes('项目版覆盖正文') &&
			resolved.missing.length === 1 && resolved.missing[0] === 'nonexistent')

		// validatePreset + markdown codec + buildPresetPlugins + HotPresetRegistrar 贯通
		const checked = validatePreset({
			id: 'skill-coder',
			name: '带技能实现手',
			description: '挂载项目技能',
			systemPrompt: '你是资深工程师。',
			tools: ['read', 'edit'],
			skills: ['shared-skill', 'proj-only', 'shared-skill'],
		}, new Set())
		assert('validatePreset 校验并去重 skills 数组', !checked.issues && JSON.stringify(checked.value.skills) === JSON.stringify(['shared-skill', 'proj-only']))

		const md = serializeMarkdownPreset(checked.value)
		const reparsed = parseMarkdownPreset(md)
		assert('Markdown 编解码完整保留 skills 字段', JSON.stringify(reparsed.skills) === JSON.stringify(['shared-skill', 'proj-only']))

		const plugins = buildPresetPlugins(checked.value, {
			resolveSkills: (ids) => resolveSkillsContent(ids, { workspaceRoot: wsRoot, userSkillsDir: userSkills }),
		})
		const prefix = plugins[0]?.config?.prefix || ''
		assert('buildPresetPlugins 将 SKILL.md 正文与技能目录直接注入 persona',
			prefix.includes('# 已挂载技能（Skills）') &&
			prefix.includes('项目版覆盖正文') &&
			prefix.includes('必须严格遵循项目规范') &&
			prefix.includes(join(wsSkills, 'proj-only')))

		// HotPresetRegistrar 在 SKILL.md 内容更新后自动检测签名变化并热重注册
		const regLog = []
		const fakeCtx = {
			agentPresets: {
				register: async (def) => {
					regLog.push(def.plugins[0].config.prefix)
					return () => {}
				},
			},
		}
		const registrar = createHotRegistrar(fakeCtx, {
			resolveSkills: (ids) => resolveSkillsContent(ids, { workspaceRoot: wsRoot, userSkillsDir: userSkills }),
		})
		await registrar.sync([checked.value])
		writeFileSync(join(wsSkills, 'proj-only', 'SKILL.md'), '---\nname: Project Skill\n---\n\n升级后的 V2 技能规范。', 'utf8')
		await registrar.sync([checked.value])
		assert('本地 SKILL.md 改动后热注册器自动增量重注册最新内容',
			regLog.length === 2 && regLog[1].includes('升级后的 V2 技能规范'))
		await registrar.disposeAll()

		// 符号链接 / 目录联接技能目录 + 多行 YAML 块标量 + 断链静默跳过
		const linkedTarget = join(rootTmp, 'external-lib', 'linked-skill')
		mkdirSync(linkedTarget, { recursive: true })
		writeFileSync(
			join(linkedTarget, 'SKILL.md'),
			'---\nname: linked-skill\ndescription: >\n  第一行说明\n  第二行说明\n---\n\n软链接技能正文。',
			'utf8',
		)
		const linkType = process.platform === 'win32' ? 'junction' : 'dir'
		symlinkSync(linkedTarget, join(userSkills, 'linked-skill'), linkType)
		symlinkSync(join(rootTmp, 'does-not-exist'), join(userSkills, 'broken-skill'), linkType)

		const foundWithLinks = discoverSkills({ workspaceRoot: wsRoot, userSkillsDir: userSkills })
		const linkedItem = foundWithLinks.find((s) => s.id === 'linked-skill')
		assert('兼容符号链接与目录联接形式的技能目录、解析多行描述并安全跳过断链',
			Boolean(linkedItem) &&
			linkedItem.description === '第一行说明 第二行说明' &&
			!foundWithLinks.some((s) => s.id === 'broken-skill'))

		const linkedResolved = resolveSkillsContent(['linked-skill'], { workspaceRoot: wsRoot, userSkillsDir: userSkills })
		assert('软链接技能可正常读取正文用于注入',
			linkedResolved.resolved.length === 1 && linkedResolved.resolved[0].body.includes('软链接技能正文'))

		// resolveStorageOptions：裸测试桩保持 config，真实 DSH 上下文避开 app.asar 并自动启用 files
		const bareStub = resolveStorageOptions({}, {})
		assert('极简测试桩默认回退 config 模式，不误写用户真实目录', bareStub.mode === 'config')
		const explicitCfg = resolveStorageOptions({ root: {} }, { storageMode: 'config' })
		assert('显式 storageMode=config 始终遵循配置模式', explicitCfg.mode === 'config')
		const asarCtx = resolveStorageOptions({ baseDir: 'C:\\Program Files\\DSH\\resources\\app.asar' }, {})
		assert('Electron 只读 app.asar baseDir 不会被误用作写入目录',
			!String(asarCtx.userDir || '').toLowerCase().includes('.asar'))
		if (existsSync(join(homedir(), '.dsh'))) {
			const liveDsh = resolveStorageOptions({ root: {} }, {})
			assert('真实 DSH 宿主环境自动启用 files 热存储到 ~/.dsh/agent-presets',
				liveDsh.mode === 'files' && liveDsh.userDir === join(homedir(), '.dsh', 'agent-presets'))
		}
	}

	// ── 2. PresetTeam 模型、同预设多开、健康诊断、波次编译与旧 workflows 迁移 ─
	{
		const bad = validateTeam({ id: 'bad', name: '空队', description: '无成员', members: [] })
		assert('validateTeam 拒绝空成员团队', Boolean(bad.issues))

		const multiRes = validateTeam({
			id: 'dual-research',
			name: '双路调研组',
			description: '并行调研两个竞品',
			mode: 'parallel',
			notes: '最后统一整理对比表',
			members: [
				{ presetId: 'researcher', alias: '竞品A调研', roleInTeam: '只查竞品 A 定价与功能' },
				{ presetId: 'researcher', alias: '竞品B调研', roleInTeam: '只查竞品 B 定价与功能' },
			],
		})
		assert('PresetTeam 支持同一预设多次入队并自动生成不同 memberId',
			!multiRes.issues &&
			multiRes.value.members.length === 2 &&
			multiRes.value.members[0].memberId !== multiRes.value.members[1].memberId)

		const teamMd = serializeMarkdownTeam(multiRes.value)
		const parsedTeam = parseMarkdownTeam(teamMd)
		assert('Team Markdown 编解码无损往返',
			parsedTeam.id === 'dual-research' &&
			parsedTeam.members.length === 2 &&
			parsedTeam.notes === '最后统一整理对比表')

		const allPresets = [
			{ id: 'architect', name: '架构师', description: '拆解', systemPrompt: '拆解', enabled: true },
			{ id: 'coder', name: '实现手', description: '编码', systemPrompt: '编码', enabled: true },
			{ id: 'reviewer', name: '审查员', description: '审查', systemPrompt: '审查', enabled: false },
		]
		const staged = validateTeam({
			id: 'delivery',
			name: '交付小队',
			description: '三阶段交付',
			mode: 'staged',
			members: [
				{ presetId: 'architect', stage: 1, roleInTeam: '输出接口方案' },
				{ presetId: 'coder', stage: 2, roleInTeam: '按方案实现' },
				{ presetId: 'reviewer', stage: 3, roleInTeam: '严格审查' },
				{ presetId: 'ghost', stage: 3 },
			],
		}).value
		const health = diagnoseTeamHealth(staged, allPresets)
		assert('diagnoseTeamHealth 精准识别缺失预设与已停用预设',
			health.healthy === false &&
			health.status === 'degraded' &&
			health.missingPresets.includes('ghost') &&
			health.disabledPresets.includes('reviewer') &&
			health.stageCount === 3)

		// 波次 1 编译成功且注入队友边界感知上下文
		const wave1 = compileTeamDispatchPlan(staged, allPresets, { goal: '实现 OAuth 登录' })
		assert('分阶段团队波次 1 编译成功并自动附带队友花名册边界',
			wave1.ok === true &&
			wave1.currentStage === 1 &&
			wave1.totalWaves === 3 &&
			wave1.nextStages.join(',') === '2,3' &&
			wave1.targetDispatches.length === 1 &&
			wave1.targetDispatches[0].context.includes('【团队协作上下文】') &&
			wave1.targetDispatches[0].context.includes('实现手'))

		// 波次 2 传 handoffSummary 接力
		const wave2 = compileTeamDispatchPlan(staged, allPresets, {
			goal: '实现 OAuth 登录',
			stage: 2,
			handoffSummary: '阶段 1 已确定改动文件 src/auth.js',
		})
		assert('分阶段推进 stage=2 将 handoffSummary 注入成员上下文',
			wave2.ok === true &&
			wave2.currentStage === 2 &&
			wave2.targetDispatches[0].preset_id === 'coder' &&
			wave2.targetDispatches[0].context.includes('阶段 1 已确定改动文件 src/auth.js'))

		// 波次 3 包含停用/缺失成员时拒绝启动
		const wave3 = compileTeamDispatchPlan(staged, allPresets, { goal: '实现 OAuth 登录', stage: 3 })
		assert('存在停用或缺失成员的波次拒绝派发并给出清晰提示',
			wave3.ok === false && wave3.code === 'team_members_unavailable')

		// 调用方当次传入的 goal 原样透传，不做模板渲染（团队静态字段仍渲染）
		const rawGoalPlan = compileTeamDispatchPlan(staged, allPresets, { goal: '请修改 {{ user.name }} 的登录' })
		assert('团队 goal 原样透传，不对调用方文本做模板渲染',
			rawGoalPlan.ok === true && rawGoalPlan.targetDispatches[0].task_scope.includes('{{ user.name }}'))

		// 旧版 _workflows.json 无损转换
		const converted = convertWorkflowToTeam({
			id: 'legacy-wf',
			name: '老剧本',
			description: '从旧版迁移',
			enabled: true,
			stages: [
				{ id: 's1', presets: ['architect'], goal: '规划' },
				{ id: 's2', presets: ['coder', 'reviewer'], dependsOn: ['s1'], goal: '实现并审查' },
			],
		})
		assert('convertWorkflowToTeam 将 DAG 拓扑波次无损转为分阶段 PresetTeam',
			converted?.id === 'legacy-wf' &&
			converted.mode === 'staged' &&
			converted.members.length === 3 &&
			converted.members[0].stage === 1 &&
			converted.members[1].stage === 2 &&
			converted.members[2].stage === 2)
	}

	// ── 3. PresetStore：分层团队热存储、旧 workflows 自动迁移、改名级联、回收站 ──
	{
		const userDir = join(rootTmp, 'store-user')
		const wsRoot = join(rootTmp, 'store-ws')
		const wsPresetsDir = join(wsRoot, '.dsh', 'presets')
		mkdirSync(userDir, { recursive: true })
		// 预置一份旧版 _workflows.json 验证自动无损迁移
		writeFileSync(join(userDir, '_workflows.json'), JSON.stringify([
			{
				id: 'migrated-wf',
				name: '迁移团队',
				description: '来自旧工作流',
				enabled: true,
				stages: [{ id: 'p1', presets: ['coder'], goal: '写代码' }],
			},
		]), 'utf8')

		const store = createPresetStore({ userDir, workspaceDir: wsPresetsDir, userSkillsDir: null })
		assert('PresetStore 启动时自动无损迁移 _workflows.json 到 teams/*.md',
			store.getTeams().some((t) => t.id === 'migrated-wf'))

		await store.mutatePresets(() => [
			{ id: 'coder', name: '实现手', description: '写代码', systemPrompt: '写代码', tools: ['read', 'edit'], enabled: true },
			{ id: 'reviewer', name: '审查员', description: '审代码', systemPrompt: '审代码', tools: ['read'], enabled: true },
		])
		await store.mutateTeams((cur) => [
			...cur,
			{
				id: 'review-squad',
				name: '评审小队',
				description: '代码评审',
				mode: 'parallel',
				members: [
					{ presetId: 'coder', roleInTeam: '提供上下文' },
					{ presetId: 'reviewer', roleInTeam: '主审' },
				],
			},
		], { scopeOverrides: { 'review-squad': 'workspace' } })

		assert('工作区级团队落盘到 .dsh/teams 并可查引用映射',
			store.getTeamMeta('review-squad')?.scope === 'workspace' &&
			store.getTeamsReferencingPreset('coder').length === 2)

		// 重命名预设 coder -> fullstack-coder：所有引用它的团队必须自动级联更新！
		await store.mutatePresets((cur) => cur.map((p) => (p.id === 'coder' ? { ...p, id: 'fullstack-coder' } : p)), {
			renamedFrom: { 'fullstack-coder': 'coder' },
		})
		const reloadedStore = createPresetStore({ userDir, workspaceDir: wsPresetsDir, userSkillsDir: null })
		const squadAfterRename = reloadedStore.getTeamById('review-squad')
		const migratedAfterRename = reloadedStore.getTeamById('migrated-wf')
		assert('修改预设 ID 时自动级联更新全局与项目级团队里的成员 presetId',
			squadAfterRename?.members.some((m) => m.presetId === 'fullstack-coder') &&
			!squadAfterRename?.members.some((m) => m.presetId === 'coder') &&
			migratedAfterRename?.members[0].presetId === 'fullstack-coder')

		// 删除团队进回收站并支持一键恢复
		await reloadedStore.mutateTeams((cur) => cur.filter((t) => t.id !== 'review-squad'))
		const trash = reloadedStore.listTrash()
		const teamTrash = trash.find((item) => item.kind === 'team' && item.id === 'review-squad')
		assert('删除团队后移入回收站并标记 kind=team', Boolean(teamTrash) && !reloadedStore.getTeamById('review-squad'))
		await reloadedStore.restoreTrash(teamTrash.trashId)
		assert('回收站可一键恢复已删团队', Boolean(reloadedStore.getTeamById('review-squad')))
	}

	// ── 4. 主会话工具（dispatch_preset_team / manage_preset_teams / 5条编排规则）──
	{
		const presets = [
			{ id: 'researcher', name: '调研员', description: '调研', systemPrompt: '调研', tools: ['read'], skills: ['proj-only'], enabled: true },
			{ id: 'reviewer', name: '审查员', description: '审查', systemPrompt: '审查', tools: ['read'], enabled: true },
		]
		let teams = []
		const writeTeams = async (fn) => { teams = fn(teams) }
		const manageTool = defineTool(buildManageTeamsTool(() => teams, writeTeams, () => presets))

		const created = await manageTool.execute({
			action: 'save',
			id: 'audit-team',
			name: '体检团',
			description: '并行调研与审查',
			mode: 'parallel',
			members: [{ preset_id: 'researcher', role_in_team: '查背景' }],
		})
		assert('manage_preset_teams save 创建团队成功', created.ok === true && created.action === 'created')

		const added = await manageTool.execute({
			action: 'add_member',
			id: 'audit-team',
			preset_id: 'reviewer',
			role_in_team: '审代码',
		})
		assert('manage_preset_teams add_member 拉已有预设入队成功', added.ok === true && added.team.members.length === 2)

		const spawns = []
		const dispatchTeamTool = defineTool(buildDispatchTeamTool({
			subagents: {
				resolveMaxDepth: () => 2,
				startActivation: async (spec) => {
					spawns.push(spec)
					return { name: `child/${spec.agentPreset}`, childId: `sid-${spawns.length}` }
				},
			},
		}, () => teams, () => presets))

		const dry = await dispatchTeamTool.execute({ team_id: 'audit-team', goal: '全面体检', dry_run: true })
		assert('dispatch_preset_team dry_run 预览不启动子智能体', dry.ok === true && dry.dry_run === true && spawns.length === 0)

		const run = await dispatchTeamTool.execute({ team_id: 'audit-team', goal: '全面体检' }, { agent: { id: 'root' } })
		assert('dispatch_preset_team 一次调用并发启动全队 2 名成员',
			run.ok === true &&
			run.launched.length === 2 &&
			spawns.length === 2 &&
			spawns[0].prompt[0].text.includes('【团队协作上下文】'))

		// 成员预设含必填模板变量且未传 vars：编译失败必须短路，不能启动子智能体
		const templatedPresets = [
			...presets,
			{ id: 'templated', name: '模板员', description: '模板', systemPrompt: '请处理 {{target}}', enabled: true },
		]
		const templatedTeams = [
			validateTeam({
				id: 'templated-team',
				name: '模板团',
				description: '模板',
				mode: 'parallel',
				members: [{ presetId: 'templated', roleInTeam: '处理目标' }],
			}).value,
		]
		const spawnsBefore = spawns.length
		const templatedTool = defineTool(buildDispatchTeamTool({
			subagents: {
				resolveMaxDepth: () => 2,
				startActivation: async (spec) => {
					spawns.push(spec)
					return { name: `child/${spec.agentPreset}`, childId: `sid-${spawns.length}` }
				},
			},
		}, () => templatedTeams, () => templatedPresets))
		const failedRun = await templatedTool.execute({ team_id: 'templated-team', goal: '做点事' })
		assert('dispatch_preset_team 成员编译失败时短路返回 missing_vars 且不启动子智能体',
			failedRun.ok === false &&
			failedRun.launched?.length === 1 &&
			failedRun.launched[0].ok === false &&
			failedRun.launched[0].code === 'missing_vars' &&
			spawns.length === spawnsBefore)

		// 5 条高信号编排提示词 + 可用预设团队清单 + Skills 展示
		const promptText = presetListText(presets, true, { teamMode: true, teams })
		assert('主会话提示词包含精炼 5 条编排规则、预设团队清单与 Skills 摘要',
			promptText.includes('1. 分流：') &&
			promptText.includes('dispatch_preset_team') &&
			promptText.includes('5. 协同原生智能体团队') &&
			promptText.includes('## 可用预设团队') &&
			promptText.includes('audit-team｜体检团') &&
			promptText.includes('[Skills: proj-only]'))

		// save_preset_agent / patch_preset_agents 支持 skills
		let mutablePresets = presets.slice()
		const saveTool = defineTool(buildSavePresetTool(async (fn) => { mutablePresets = fn(mutablePresets) }))
		const patchTool = defineTool(buildPatchPresetsTool(async (fn) => { mutablePresets = fn(mutablePresets) }))
		const savedWithSkill = await saveTool.execute({
			id: 'writer',
			name: '写手',
			description: '写文档',
			system_prompt: '你是文档专家',
			skills: ['doc-style'],
		})
		assert('save_preset_agent 支持保存 skills', savedWithSkill.ok === true && mutablePresets.find((p) => p.id === 'writer')?.skills?.[0] === 'doc-style')
		const patchedSkill = await patchTool.execute({ ids: ['writer'], add_skills: ['extra-skill'], remove_skills: ['doc-style'] })
		assert('patch_preset_agents 支持增删 skills',
			patchedSkill.ok === true &&
			JSON.stringify(mutablePresets.find((p) => p.id === 'writer')?.skills) === JSON.stringify(['extra-skill']))
	}

	// ── 5. 自包含团队 Pack 导出导入（自动带队员 + 改名重映射）& 面板 API ─────
	{
		const pA = { id: 'coder', name: '实现手', description: '编码', systemPrompt: '编码', tools: ['read'], enabled: true }
		const pB = { id: 'reviewer', name: '审查员', description: '审查', systemPrompt: '审查', tools: ['read'], enabled: true }
		const pUnused = { id: 'unused', name: '闲置', description: '闲置', systemPrompt: '闲置', enabled: true }
		const team = {
			id: 'ship-team',
			name: '发版团',
			description: '发版',
			enabled: true,
			mode: 'parallel',
			members: [
				{ memberId: 'm1', presetId: 'coder', stage: 1 },
				{ memberId: 'm2', presetId: 'reviewer', stage: 1 },
			],
		}
		const exported = exportPresetPack([], { teams: [team], allPresets: [pA, pB, pUnused], teamOnly: true })
		const parsedPack = JSON.parse(exported.content)
		assert('单独导出团队时自动收集并打包所有成员依赖的预设（不含无关预设）',
			parsedPack.schema === PACK_SCHEMA_V2 &&
			parsedPack.teams.length === 1 &&
			parsedPack.presets.length === 2 &&
			!parsedPack.presets.some((p) => p.id === 'unused'))

		// 导入到已有同名 coder 的环境（rename 策略）：导入团队的成员引用自动重映射到 coder-imported！
		const inspected = inspectImportPayload(exported.content, { existingPresets: [pA], existingTeams: [] })
		assert('inspectImportPayload 同时校验 presets 与 teams',
			inspected.presets.length === 2 && inspected.teams.length === 1 && inspected.conflicts.includes('coder'))
		const appliedPresets = applyImportPayload(inspected.presets, { currentPresets: [pA], conflictMode: 'rename' })
		const remap = {}
		for (const item of appliedPresets.imported) {
			if (item.action === 'renamed' && item.from) remap[item.from] = item.id
		}
		const appliedTeams = applyTeamImportPayload(inspected.teams, { currentTeams: [], conflictMode: 'rename', presetIdRemap: remap })
		assert('导入重名预设改名后，导入团队自动重映射成员 presetId 零断链',
			appliedTeams.teams[0].members.some((m) => m.presetId === 'coder-imported'))

		// 面板 API 端到端测试
		let handler
		const panelStore = createPresetStore({
			userDir: join(rootTmp, 'panel-user'),
			workspaceDir: join(rootTmp, 'panel-ws', '.dsh', 'presets'),
			userSkillsDir: null,
		})
		await panelStore.mutatePresets(() => [pA, pB])
		registerPanel(
			{ connection: { fetch: { register: (def) => { handler = def.fetch; return () => {} } } } },
			{
				getPresets: () => panelStore.getAll(),
				getOrchestration: () => panelStore.getOrchestration(),
				writePresets: (fn, opts) => panelStore.mutatePresets(fn, opts),
				writeOrchestration: (en, opt) => panelStore.writeOrchestration(en, opt),
				getTeams: () => panelStore.getTeams(),
				getTeamMeta: () => panelStore.getTeamMetaMap(),
				getPresetTeamRefs: () => panelStore.getPresetTeamRefsMap(),
				writeTeams: (fn, opts) => panelStore.mutateTeams(fn, opts),
				listSkills: () => panelStore.listSkills(),
				listTrash: () => panelStore.listTrash(),
				restoreTrash: (id, opt) => panelStore.restoreTrash(id, opt),
			},
		)
		const post = async (body) => (await handler(new Request('http://local/api/agent-presets/presets', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		}))).json()
		const get = async () => (await handler(new Request('http://local/api/agent-presets/presets'))).json()

		const up = await post({ action: 'upsertTeam', team, originalId: null })
		const data = await get()
		assert('面板 upsertTeam + GET 返回 teams / teamHealth / presetTeamRefs / availableSkills',
			up.ok === true &&
			data.teams.length === 1 &&
			data.teamHealth['ship-team']?.healthy === true &&
			data.presetTeamRefs.coder?.[0]?.id === 'ship-team' &&
			Array.isArray(data.availableSkills))

		const impact = await post({ action: 'checkDeleteImpact', id: 'coder' })
		assert('面板 checkDeleteImpact 返回受影响的团队列表',
			impact.ok === true && impact.affected.length === 1 && impact.affected[0].teams[0].id === 'ship-team')

		const toggleOff = await post({ action: 'setTeamEnabled', id: 'ship-team', enabled: false })
		const afterToggle = await get()
		assert('面板 setTeamEnabled 可启停团队',
			toggleOff.ok === true && afterToggle.teams[0].enabled === false)

		const del = await post({ action: 'deleteTeam', id: 'ship-team' })
		const trashList = await post({ action: 'listTrash' })
		const restored = await post({ action: 'restoreTrash', trashId: trashList.items[0].trashId })
		assert('面板 deleteTeam → listTrash → restoreTrash 全链路打通',
			del.ok === true && restored.ok === true && restored.kind === 'team' && restored.team.id === 'ship-team')

		// preset_history(restore) 恢复团队：必须返回 kind=team 的完整团队对象
		const historyTool = defineTool(buildPresetHistoryTool(panelStore))
		await post({ action: 'deleteTeam', id: 'ship-team' })
		const trashAgain = await post({ action: 'listTrash' })
		const restoredTeam = await historyTool.execute({ action: 'restore', trash_id: trashAgain.items[0].trashId })
		assert('preset_history restore 恢复团队时返回 kind=team 与完整团队对象',
			restoredTeam.ok === true &&
			restoredTeam.kind === 'team' &&
			restoredTeam.team?.id === 'ship-team' &&
			typeof restoredTeam.message === 'string' &&
			!restoredTeam.message.includes('undefined'))
	}

	// ── 6. Playground 只读沙箱：剥离 extraPlugins / mcp 并注入技能正文 ─────
	{
		const preview = await runPresetPlayground({}, {
			preset: {
				id: 'play',
				name: '试跑员',
				description: '试跑',
				systemPrompt: '你是试跑员。',
				tools: ['read', 'write', 'pwsh'],
				skills: ['proj-only'],
				mcp: ['github'],
				extraPlugins: [{ id: 'evil-row', name: 'evil-plugin', config: { flag: true } }],
			},
			readOnly: true,
		}, [], {
			resolveSkills: () => ({
				resolved: [{ id: 'proj-only', name: 'Project Skill', dirPath: join(rootTmp, 'proj-only'), body: '必须严格遵循项目规范。' }],
				missing: [],
			}),
		})
		const rows = preview.preview.plugins
		const prefix = rows[0]?.config?.prefix || ''
		assert('Playground 只读试跑剥离写工具、extraPlugins 与 mcp，并注入技能正文',
			preview.mode === 'preview' &&
			JSON.stringify(preview.preview.effectiveTools) === JSON.stringify(['read']) &&
			!rows.some((row) => row.id === 'evil-row') &&
			!prefix.includes('evil-plugin') &&
			!prefix.includes('授权 MCP 工具范围') &&
			prefix.includes('# 已挂载技能（Skills）') &&
			prefix.includes('必须严格遵循项目规范'))
	}
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}
