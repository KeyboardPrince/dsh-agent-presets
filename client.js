/**
 * Agent Presets 的浏览器半边：侧边栏图标 + 中央管理工作台。
 *
 * 本文件由 `node scripts/build-client.mjs` 从 `src/client/*.js` 零依赖拼接生成，
 * 请编辑 `src/client/` 下的对应模块后重新构建。
 */

window.__ModuleLoader__.load({
	id: 'dsh-agent-presets',
	factory(require) {
		const React = require('react')
		const h = React.createElement
		const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React

		// ── i18n.js ─────────────────────────────────────────────
		let activeLocaleService = null

		function getLang() {
			try {
				const fromService = activeLocaleService && (
					(typeof activeLocaleService.current === 'function' ? activeLocaleService.current() : activeLocaleService.current)
					|| activeLocaleService.locale
					|| activeLocaleService.language
				)
				const raw = String(
					fromService
					|| (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang)
					|| (typeof navigator !== 'undefined' && navigator.language)
					|| 'zh',
				).toLowerCase()
				return raw.startsWith('en') ? 'en' : 'zh'
			} catch {
				return 'zh'
			}
		}

		const I18N = {
			zh: {
				sidebarLabel: '智能体预设',
				pageTitle: '智能体预设',
				pageSubtitle: '把子智能体的系统提示词、指定模型、工具白名单与 MCP 范围存成模板。主会话通过 dispatch_preset_agent 一键派发，支持零重启热生效、试跑体检与历史回滚。',
				countSummary: '共 {total} 个 · 已启用 {enabled} 个',
				hotStoreBadge: '零重启热存储',
				newPreset: '新建预设',
				starterGallery: '精选模板',
				trashBtn: '回收站（{n}）',
				orchTitle: '编排模式',
				orchDesc: '主会话模型担任大管家，负责拆单、并行派活、续派返工与验收汇总；子智能体按各自预设里的模型执行（留空继承主会话）。开启「智能体团队」时会自动配合共享任务板，不冲突；简单任务无需强行编排。',
				orchSaving: '保存中…',
				orchUnknown: '状态未知',
				orchOn: '已开启',
				orchOff: '已关闭',
				orchToastOn: '已开启编排模式',
				orchToastOff: '已关闭编排模式',
				retry: '重试',
				emptyText: '还没有预设子智能体。可以新建第一个常用角色，或从精选模板库 5 秒一键导入。',
				sectionTitle: '预设列表',
				searchPlaceholder: '搜索预设（/）',
				clearSearch: '清空搜索',
				bulkSelect: '批量选择',
				exitBulkSelect: '退出批量选择',
				selectAll: '全选',
				unselectAll: '取消全选',
				bulkSelected: '已选 {n} 个预设',
				bulkDeleteConfirm: '删除选中的 {n} 个预设？可在回收站恢复。',
				bulkDeleteConfirmLegacy: '删除选中的 {n} 个预设？删除后无法恢复。',
				enable: '启用',
				disable: '停用',
				exitBulk: '退出批量',
				noSearchMatch: '没有匹配「{q}」的预设。换一个关键词、筛选条件，或清空搜索看全部。',
				noFilterMatch: '当前筛选条件下没有预设。切换筛选或重置条件查看全部。',
				resetFilters: '重置筛选',
				filterAll: '全部',
				filterEnabled: '已启用',
				filterDisabled: '已停用',
				filterWorkspace: '项目级',
				filterPure: '纯推理',
				inheritMainModel: '继承主模型',
				inheritMainModelFull: '继承主会话模型（默认）',
				effortPrefix: '思考：',
				pureReasoningTag: '纯推理 · 无工具',
				disabledTag: '已停用',
				workspaceTag: '项目',
				workspaceOverrideTag: '项目 · 覆盖全局',
				cloneBtn: '复制预设',
				cloneToast: '已基于「{name}」创建副本草稿',
				backToList: '返回列表',
				createTitle: '新建预设',
				editTitle: '编辑预设：{name}',
				cancel: '取消',
				savePreset: '保存预设',
				saving: '保存中…',
				dirtyPrompt: '当前有未保存的修改，确认放弃并返回列表？',
				keepEditing: '继续编辑',
				discardChanges: '放弃修改',
				fieldName: '显示名称',
				fieldNamePh: '例如 资料搜集员',
				fieldId: '预设 ID（小写字母/数字/连字符）',
				fieldIdHintNew: '已自动生成，主会话凭它派活；也可改成好记的英文名。',
				fieldIdHintEdit: '修改后主会话清单立即换用新 ID，进行中的子智能体不受影响。',
				slugFromName: '按名称生成',
				fieldDesc: '用途说明（给主模型看，决定什么时候派给它）',
				fieldDescHint: '主会话提示词里只注入这一句和权限摘要，不注入完整提示词。',
				fieldDescPh: '例如：围绕主题搜集资料，交叉验证后输出带出处的要点摘要',
				fieldPrompt: '完整系统提示词（支持 {{变量}} / {{变量|默认值}}）',
				fieldPromptPh: '你是……。职责：……。输出格式：……。禁止：……。',
				modeRaw: 'Markdown 源码',
				modeStructured: '结构化向导',
				structRole: '角色身份',
				structDuties: '核心职责',
				structWorkflow: '工作步骤',
				structOutput: '输出格式',
				structForbidden: '禁止边界',
				fieldModel: '指定模型（可选）',
				fieldModelHint: '默认继承当前主会话模型；下拉支持关键词搜索。',
				refreshModels: '刷新模型',
				refreshing: '刷新中…',
				fieldEffort: '思考强度（可选）',
				fieldEffortDefault: '跟随默认（不单独指定）',
				fieldEffortNone: '当前所选模型未提供可选思考强度，将按模型默认运行。',
				fieldEffortHint: '控制子智能体思考深度；不选则跟随当前模型或主会话默认设置。',
				fieldRuntime: '运行时上下文（可选）',
				fieldRuntimeHint: '自动模式会在勾选本地文件/终端工具时注入工作目录与平台信息，纯推理保持关闭。',
				runtimeAuto: '自动（带本地文件/终端工具时注入，默认）',
				runtimeAlways: '始终注入宿主运行环境',
				runtimeNever: '始终关闭（最省 Token）',
				fieldPersona: '人设模式（可选）',
				fieldPersonaHint: '完全独立人设最省 Token；如需继承宿主通用工程规范可选追加模式。',
				personaComplete: '完全独立人设（默认）',
				personaAppend: '保留宿主基线并追加人设',
				fieldScope: '存储作用域',
				fieldScopeHint: '项目级预设保存在当前仓库 .dsh/presets/*.md，可提交 Git 与团队共享，且优先覆盖同名全局预设。',
				scopeUser: '全局（当前 Profile）',
				scopeWorkspace: '当前项目（.dsh/presets，可提交 Git）',
				fieldTags: '分类标签（可选，逗号或空格分隔）',
				fieldTagsHint: '便于在面板按标签筛选，以及让主会话按标签批量调整模型或启停。',
				fieldTagsPh: '例如：coding, review, frontend',
				fieldMcp: 'MCP 工具白名单（可选）',
				fieldMcpHint: '勾选已发现的 MCP Server 或手动输入名称/前缀（逗号分隔），子智能体仅限使用授权 MCP。',
				fieldMcpPh: '例如：github, context7, playwright',
				fieldContract: '默认交付契约（可选）',
				fieldContractHint: '每次派发自动附加到任务尾部，约束输出结构与验收项（支持 {{变量|默认值}}）。',
				fieldContractPh: '例如：交付需包含：1. 结论摘要 2. 修改文件清单 3. 验证输出 4. 风险点',
				fieldTools: '工具白名单（已选 {n} 项；全不选 = 纯推理）',
				tplReadonly: '只读搜集',
				tplCoding: '代码开发',
				tplClear: '清空（纯推理）',
				globGrepHint: 'glob 和 grep 由同一官方插件提供，勾选任意一个两者都会生效。',
				enableRowTitle: '启用此预设',
				enableRowDesc: '停用后不再出现在主会话清单，主模型也无法派发它。',
				historyBtn: '历史版本',
				historyTitle: '历史版本快照（回滚前会自动保留当前版本）',
				historyEmpty: '暂无历史快照。修改并保存预设后会自动留存历史版本。',
				rollbackBtn: '回滚此版',
				collapse: '收起',
				trashTitle: '回收站（已删除预设，可随时一键恢复）',
				trashEmpty: '回收站是空的。',
				purgeAll: '清空全部',
				restoreBtn: '恢复',
				playgroundBtn: '试跑 / 预览',
				playgroundTitle: 'Playground 试跑与编译预览',
				playgroundTaskPh: '输入一段测试任务（留空则让子智能体自我介绍职责与输出示例）',
				playgroundReadOnly: '只读安全沙箱（自动剥离写入与终端工具）',
				playgroundPreviewBtn: '编译预览（0 Token）',
				playgroundLiveBtn: '实跑测试',
				playgroundRunning: '执行中…',
				linterTitle: '实时体检',
				linterHealthy: '体检通过，无明显配置冲突',
				quickFix: '一键补勾',
				starterTitle: '精选预设模板库（按需一键导入，不预装污染配置）',
				starterImportOne: '导入',
				starterImportAll: '导入全部（{n}）',
				starterImportedToast: '已导入 {n} 个预设模板',
				selectSearchPh: '搜索选项…',
				noOptionsMatch: '无匹配项',
				savedToast: '已保存预设「{name}」',
				errName: '请填写显示名称',
				errId: '请填写预设 ID',
				errIdFormat: '需以小写字母开头，仅含小写字母、数字或连字符',
				errDesc: '请填写用途说明',
				errPrompt: '请填写完整系统提示词',
				errTagLen: '单个标签不能超过 32 个字符',
				groupFs: '文件读写',
				groupSearch: '代码搜索',
				groupWeb: '联网搜集',
				groupShell: '终端执行',
				groupTodo: '任务清单',
				groupOther: '其他',
				pinBtn: '置顶预设',
				unpinBtn: '取消置顶',
				pinnedTag: '置顶',
				runsBadge: '{n} 次 · {rate}%',
				staleTag: '30天未使用',
				policyLabel: '编排策略',
				policyBalanced: '均衡大管家（默认）',
				policyStrict: '严格审查门控（先拆单→实现→独立验收）',
				policyParallel: '并行探索综合（多视角并发对比）',
				policyCustom: '自定义编排 SOP',
				policyCustomPh: '填写自定义大管家编排准则…',
				savePolicy: '保存策略',
				packBtn: '导入 / 导出',
				packTitle: 'Preset Pack 导入与导出（含模型重映射与高危权限审计）',
				exportJsonBtn: '导出全部预设包（JSON）',
				uploadFileBtn: '选择 .md / .json 文件',
				importPh: '粘贴 .agent-presets.json 预设包或单个 Markdown（---）预设全文…',
				inspectBtn: '预检与安全审计',
				confirmImportBtn: '确认导入（{n} 个）',
				conflictLabel: '重名冲突策略',
				conflictRename: '自动重命名（安全）',
				conflictSkip: '跳过已有 ID',
				conflictOverwrite: '覆盖已有预设',
				stripHighRiskLabel: '安全降权：剥离导入预设里的终端（pwsh/bash）、文件写入与 MCP 权限',
				securityAuditTitle: '安全权限审计：以下预设申请了高风险权限，请确认可信后再导入',
				modelRemapTitle: '本机模型重映射：以下导入模型在当前环境未找到',
				importedToast: '导入完成：写入 {n} 个，跳过 {s} 个',
				exportedToast: '已导出预设包（{file}）',
				workflowBtn: '编排剧本',
				workflowTitle: '多智能体编排剧本（Workflow DAG，复用原生子智能体与团队任务板）',
				workflowEmpty: '还没有编排剧本。可在下方新建，或直接在主会话让 AI 用 preset_workflow 创建。',
				workflowNew: '新建剧本',
				workflowIdPh: '剧本 ID（如 feature-delivery）',
				workflowNamePh: '剧本名称（如 标准功能交付）',
				workflowDescPh: '一句话说明适用场景',
				workflowStagesPh: '阶段定义（每行：阶段ID | 预设ID,预设ID | 前置阶段ID(可空) | 阶段目标）',
				workflowSaveBtn: '保存剧本',
				workflowSavedToast: '已保存编排剧本「{name}」',
			},
			en: {
				sidebarLabel: 'Agent Presets',
				pageTitle: 'Agent Presets',
				pageSubtitle: 'Save reusable subagent templates (system prompt, model, tool allowlist & MCP scope). Dispatch from the main session via dispatch_preset_agent with zero-restart hot reload, dry-run playground, and version rollback.',
				countSummary: '{total} total · {enabled} enabled',
				hotStoreBadge: 'Hot Reload Store',
				newPreset: 'New Preset',
				starterGallery: 'Templates',
				trashBtn: 'Trash ({n})',
				orchTitle: 'Orchestration Mode',
				orchDesc: 'Main session acts as Orchestrator: plans, dispatches preset subagents in parallel, follows up with send_message, and verifies final output. Coordinates seamlessly with Agent Teams when enabled.',
				orchSaving: 'Saving…',
				orchUnknown: 'Unknown',
				orchOn: 'Enabled',
				orchOff: 'Disabled',
				orchToastOn: 'Orchestration mode enabled',
				orchToastOff: 'Orchestration mode disabled',
				retry: 'Retry',
				emptyText: 'No preset subagents yet. Create your first role or import curated starter templates in one click.',
				sectionTitle: 'Presets',
				searchPlaceholder: 'Search presets (/)',
				clearSearch: 'Clear search',
				bulkSelect: 'Bulk select',
				exitBulkSelect: 'Exit bulk select',
				selectAll: 'Select all',
				unselectAll: 'Deselect all',
				bulkSelected: '{n} selected',
				bulkDeleteConfirm: 'Delete {n} selected presets? You can restore them from Trash.',
				bulkDeleteConfirmLegacy: 'Delete {n} selected presets? This cannot be undone.',
				enable: 'Enable',
				disable: 'Disable',
				exitBulk: 'Done',
				noSearchMatch: 'No presets match "{q}". Try another keyword or clear filters.',
				noFilterMatch: 'No presets match the current filter. Reset filters to view all.',
				resetFilters: 'Reset filters',
				filterAll: 'All',
				filterEnabled: 'Enabled',
				filterDisabled: 'Disabled',
				filterWorkspace: 'Workspace',
				filterPure: 'Pure Reasoning',
				inheritMainModel: 'Inherit Main',
				inheritMainModelFull: 'Inherit main session model (default)',
				effortPrefix: 'Effort: ',
				pureReasoningTag: 'Pure Reasoning · No Tools',
				disabledTag: 'Disabled',
				workspaceTag: 'Workspace',
				workspaceOverrideTag: 'Workspace · Overrides Global',
				cloneBtn: 'Duplicate preset',
				cloneToast: 'Created draft copy from "{name}"',
				backToList: 'Back',
				createTitle: 'New Preset',
				editTitle: 'Edit Preset: {name}',
				cancel: 'Cancel',
				savePreset: 'Save Preset',
				saving: 'Saving…',
				dirtyPrompt: 'You have unsaved changes. Discard and go back?',
				keepEditing: 'Keep Editing',
				discardChanges: 'Discard',
				fieldName: 'Display Name',
				fieldNamePh: 'e.g. Research Analyst',
				fieldId: 'Preset ID (lowercase letters, digits, hyphens)',
				fieldIdHintNew: 'Auto-generated for dispatch_preset_agent; customize to a memorable slug.',
				fieldIdHintEdit: 'Renaming updates the main catalog immediately without disrupting running subagents.',
				slugFromName: 'Slugify',
				fieldDesc: 'Description (shown to main model for routing)',
				fieldDescHint: 'Only this summary and capability tags enter the main session prompt — not the full system prompt.',
				fieldDescPh: 'e.g. Research a topic across primary sources and return cited takeaways',
				fieldPrompt: 'System Prompt (supports {{var}} / {{var|default}})',
				fieldPromptPh: 'You are... Responsibilities... Output format... Boundaries...',
				modeRaw: 'Markdown Source',
				modeStructured: 'Structured Builder',
				structRole: 'Role & Persona',
				structDuties: 'Responsibilities',
				structWorkflow: 'Workflow Steps',
				structOutput: 'Output Format',
				structForbidden: 'Boundaries / Prohibitions',
				fieldModel: 'Model (optional)',
				fieldModelHint: 'Defaults to the main session model; dropdown supports search.',
				refreshModels: 'Refresh',
				refreshing: 'Refreshing…',
				fieldEffort: 'Reasoning Effort (optional)',
				fieldEffortDefault: 'Model / Session Default',
				fieldEffortNone: 'Selected model does not advertise custom reasoning effort levels.',
				fieldEffortHint: 'Controls child reasoning depth; leave unset to inherit default.',
				fieldRuntime: 'Runtime Context (optional)',
				fieldRuntimeHint: 'Auto injects cwd/platform context when local file/shell tools are enabled; off for pure reasoning.',
				runtimeAuto: 'Auto (inject for local/shell tools, default)',
				runtimeAlways: 'Always inject runtime context',
				runtimeNever: 'Never inject (lowest token cost)',
				fieldPersona: 'Persona Mode (optional)',
				fieldPersonaHint: 'Complete replaces base instructions (cleanest); Append keeps host baseline guidelines.',
				personaComplete: 'Complete standalone persona (default)',
				personaAppend: 'Append to host baseline',
				fieldScope: 'Storage Scope',
				fieldScopeHint: 'Workspace presets live in .dsh/presets/*.md for Git sharing and override global presets with the same ID.',
				scopeUser: 'Global (current Profile)',
				scopeWorkspace: 'Workspace (.dsh/presets, Git-friendly)',
				fieldTags: 'Tags (optional, comma or space separated)',
				fieldTagsHint: 'Filter presets in UI and target batches via patch_preset_agents(match_tag).',
				fieldTagsPh: 'e.g. coding, review, frontend',
				fieldMcp: 'MCP Allowlist (optional)',
				fieldMcpHint: 'Pick discovered MCP servers or type server/prefix names (comma-separated).',
				fieldMcpPh: 'e.g. github, context7, playwright',
				fieldContract: 'Default Output Contract (optional)',
				fieldContractHint: 'Appended to every dispatched task to enforce consistent deliverables (supports {{var|default}}).',
				fieldContractPh: 'e.g. Deliver: 1. Summary 2. Changed files 3. Verification output 4. Risks',
				fieldTools: 'Tool Allowlist ({n} selected; none = pure reasoning)',
				tplReadonly: 'Read-only Research',
				tplCoding: 'Code Dev',
				tplClear: 'Clear (Pure)',
				globGrepHint: 'glob and grep share one official plugin; enabling either enables both.',
				enableRowTitle: 'Enable this preset',
				enableRowDesc: 'Disabled presets are hidden from the main catalog and cannot be dispatched.',
				historyBtn: 'History',
				historyTitle: 'Version Snapshots (current version is saved before rollback)',
				historyEmpty: 'No history yet. Snapshots are created automatically on update.',
				rollbackBtn: 'Rollback',
				collapse: 'Close',
				trashTitle: 'Recycle Bin (restore deleted presets anytime)',
				trashEmpty: 'Recycle bin is empty.',
				purgeAll: 'Empty Trash',
				restoreBtn: 'Restore',
				playgroundBtn: 'Playground',
				playgroundTitle: 'Playground Preview & Safe Test Run',
				playgroundTaskPh: 'Enter a test task (leave empty to ask the preset to explain its role & output format)',
				playgroundReadOnly: 'Read-only sandbox (strips write/edit/shell tools)',
				playgroundPreviewBtn: 'Compile Preview (0 Token)',
				playgroundLiveBtn: 'Launch Live Test',
				playgroundRunning: 'Running…',
				linterTitle: 'Live Diagnostics',
				linterHealthy: 'All checks passed — no conflicts detected',
				quickFix: 'Quick Fix',
				starterTitle: 'Starter Template Gallery (import on demand, never pre-installed)',
				starterImportOne: 'Import',
				starterImportAll: 'Import All ({n})',
				starterImportedToast: 'Imported {n} starter template(s)',
				selectSearchPh: 'Filter options…',
				noOptionsMatch: 'No matches',
				savedToast: 'Saved preset "{name}"',
				errName: 'Display name is required',
				errId: 'Preset ID is required',
				errIdFormat: 'Must start with a lowercase letter and contain only a-z, 0-9, or hyphens',
				errDesc: 'Description is required',
				errPrompt: 'System prompt is required',
				errTagLen: 'Each tag must be at most 32 characters',
				groupFs: 'Files',
				groupSearch: 'Search',
				groupWeb: 'Web',
				groupShell: 'Terminal',
				groupTodo: 'Tasks',
				groupOther: 'Other',
				pinBtn: 'Pin preset',
				unpinBtn: 'Unpin preset',
				pinnedTag: 'Pinned',
				runsBadge: '{n} runs · {rate}%',
				staleTag: 'Unused 30d+',
				policyLabel: 'Policy',
				policyBalanced: 'Balanced Orchestrator (default)',
				policyStrict: 'Strict Review Gate (plan → implement → independent review)',
				policyParallel: 'Parallel Exploration (multi-perspective synthesis)',
				policyCustom: 'Custom Orchestration SOP',
				policyCustomPh: 'Enter custom orchestrator instructions…',
				savePolicy: 'Save Policy',
				packBtn: 'Import / Export',
				packTitle: 'Preset Pack Import & Export (Model Remapping + Security Audit)',
				exportJsonBtn: 'Export All (JSON Pack)',
				uploadFileBtn: 'Choose .md / .json File',
				importPh: 'Paste an .agent-presets.json pack or a single Markdown (---) preset…',
				inspectBtn: 'Inspect & Audit',
				confirmImportBtn: 'Confirm Import ({n})',
				conflictLabel: 'On ID Conflict',
				conflictRename: 'Auto-rename (safe)',
				conflictSkip: 'Skip existing IDs',
				conflictOverwrite: 'Overwrite existing',
				stripHighRiskLabel: 'Strip high-risk permissions (pwsh/bash, write/edit, MCP) on import',
				securityAuditTitle: 'Security Audit: these presets request elevated permissions — verify trust before importing',
				modelRemapTitle: 'Model Remapping: these imported models are unavailable locally',
				importedToast: 'Imported {n} preset(s), skipped {s}',
				exportedToast: 'Exported pack ({file})',
				workflowBtn: 'Workflows',
				workflowTitle: 'Multi-Agent Workflow Playbooks (DAG stages over native subagents & Agent Teams)',
				workflowEmpty: 'No workflow playbooks yet. Create one below or ask the main session via preset_workflow.',
				workflowNew: 'New Workflow',
				workflowIdPh: 'Workflow ID (e.g. feature-delivery)',
				workflowNamePh: 'Workflow Name (e.g. Feature Delivery)',
				workflowDescPh: 'One-line purpose description',
				workflowStagesPh: 'Stages (one per line: stageId | preset1,preset2 | dep1,dep2 | stage goal)',
				workflowSaveBtn: 'Save Workflow',
				workflowSavedToast: 'Saved workflow "{name}"',
			},
		}

		function t(key, params) {
			const lang = getLang()
			const dict = I18N[lang] || I18N.zh
			let text = dict[key] !== undefined ? dict[key] : (I18N.zh[key] || key)
			if (params) {
				for (const [k, v] of Object.entries(params)) {
					text = text.replaceAll('{' + k + '}', String(v))
				}
			}
			return text
		}

		// ── styles.js ─────────────────────────────────────────────
		const API = '/api/agent-presets/presets'
		const STYLE_ID = 'dsh-agent-presets-css'

		const CSS = `
		.af-shell {
		  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
		  --dsh-plugin-elevation-menu: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);

		  height: 100%;
		  overflow-x: hidden;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  box-sizing: border-box;
		  padding: 0 clamp(24px, 4vw, 48px) 48px;
		  color: var(--dsw-alias-label-primary);
		  font-family: inherit;
		}
		.af-container {
		  max-width: 960px;
		  width: 100%;
		  margin: 0 auto;
		  display: flex;
		  flex-direction: column;
		  gap: 28px;
		}
		.af-header {
		  display: flex;
		  align-items: flex-start;
		  justify-content: space-between;
		  gap: 16px;
		  padding-top: 28px;
		  flex-wrap: wrap;
		}
		.af-header-left {
		  flex: 1 1 260px;
		  min-width: 0;
		}
		[data-platform="darwin"] .af-header {
		  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
		}
		.af-title-row {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-title {
		  margin: 0;
		  font-size: 20px;
		  line-height: 28px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-subtitle {
		  margin: 4px 0 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  max-width: 68ch;
		}
		.af-header-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		  white-space: nowrap;
		}

		/* 标签与胶囊（5.6） */
		.af-tag {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  padding: 1px 8px;
		  border-radius: 999px;
		  corner-shape: round;
		  font-size: 11px;
		  line-height: 17px;
		  font-weight: 500;
		  white-space: nowrap;
		  border: .5px solid var(--dsw-alias-border-l4);
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-tag-accent {
		  border-color: transparent;
		  background: var(--dsw-alias-state-business-tertiary);
		  color: var(--dsh-plugin-accent);
		}
		.af-tag-success {
		  border-color: transparent;
		  background: var(--dsw-alias-state-success-tertiary);
		  color: var(--dsw-alias-state-success-primary);
		}
		.af-tag-warn {
		  border-color: transparent;
		  background: var(--dsw-alias-state-warn-tertiary);
		  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary));
		}
		.af-capsule {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  height: 24px;
		  padding: 0 8px;
		  border: 0;
		  border-radius: 999px;
		  corner-shape: round;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		  background: var(--dsw-alias-bg-layer-2);
		  white-space: nowrap;
		}

		/* 按钮（5.1）：无过渡，禁用 opacity .4 */
		.af-btn {
		  display: inline-flex;
		  align-items: center;
		  justify-content: center;
		  gap: 4px;
		  height: 36px;
		  padding: 0 14px;
		  border: 0;
		  border-radius: var(--dsw-radius-md, 12px);
		  font-size: 14px;
		  line-height: 22px;
		  font-family: inherit;
		  color: var(--dsw-alias-label-primary);
		  background: transparent;
		  cursor: pointer;
		  white-space: nowrap;
		  outline-offset: 1px;
		}
		.af-btn-sm {
		  height: 28px;
		  padding: 0 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  font-size: 12px;
		  line-height: 18px;
		}
		.af-btn:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		.af-btn-primary {
		  background: var(--dsw-alias-button-primary-fill);
		  color: var(--dsw-alias-label-primary-foreground);
		}
		.af-btn-outline {
		  box-shadow: inset 0 0 0 .5px var(--dsw-alias-border-l3);
		  background: transparent;
		}
		.af-btn-ghost:active:not(:disabled) {
		  background: var(--dsw-alias-interactive-bg-active);
		}
		.af-btn-danger-ghost {
		  color: var(--dsw-alias-label-secondary);
		}
		.af-btn-danger {
		  background: var(--dsw-alias-state-error-primary);
		  color: var(--dsw-alias-label-primary-foreground);
		}
		@media (hover: hover) {
		  .af-btn-primary:hover:not(:disabled) {
		    background: var(--dsw-alias-button-primary-hover);
		  }
		  .af-btn-outline:hover:not(:disabled),
		  .af-btn-ghost:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		  .af-btn-danger-ghost:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover-danger);
		    color: var(--dsw-alias-state-error-primary);
		  }
		  .af-btn-danger:hover:not(:disabled) {
		    opacity: .9;
		  }
		}

		/* 开关（5.4） */
		.af-switch {
		  display: inline-flex;
		  align-items: center;
		  flex-shrink: 0;
		  width: 36px;
		  height: 20px;
		  padding: 2px;
		  border: 0;
		  border-radius: 999px;
		  corner-shape: round;
		  background: var(--dsw-alias-border-l3);
		  cursor: pointer;
		  outline-offset: 2px;
		}
		.af-switch[aria-checked="true"] {
		  background: var(--dsw-alias-brand-primary);
		}
		.af-switch:disabled {
		  opacity: .5;
		  cursor: default;
		}
		.af-switch-thumb {
		  width: 16px;
		  height: 16px;
		  border-radius: 50%;
		  corner-shape: round;
		  background: var(--dsw-alias-switch-thumb);
		  transform: translateX(0);
		  transition: transform .12s ease;
		}
		.af-switch[aria-checked="true"] .af-switch-thumb {
		  background: var(--dsw-alias-label-primary-foreground);
		  transform: translateX(16px);
		}

		/* 复选框 */
		.af-check {
		  display: grid;
		  place-items: center;
		  flex: 0 0 20px;
		  width: 20px;
		  height: 20px;
		  padding: 0;
		  border: 0;
		  background: transparent;
		  color: transparent;
		  cursor: pointer;
		  outline-offset: 2px;
		}
		.af-check::before {
		  content: "";
		  grid-area: 1 / 1;
		  width: 14px;
		  height: 14px;
		  border: .5px solid var(--dsw-alias-border-l4);
		  border-radius: var(--dsw-radius-xs, 4px);
		  transition: background-color 120ms ease, border-color 120ms ease;
		}
		.af-check > svg {
		  grid-area: 1 / 1;
		}
		.af-check[aria-checked="true"],
		.af-check[aria-checked="mixed"] {
		  color: var(--dsw-alias-label-primary-foreground);
		}
		.af-check[aria-checked="true"]::before,
		.af-check[aria-checked="mixed"]::before {
		  border-color: var(--dsw-alias-label-primary);
		  background: var(--dsw-alias-label-primary);
		}
		.af-check:disabled {
		  opacity: .5;
		  cursor: default;
		}

		/* 图标按钮（5.2） */
		.af-icon-btn {
		  display: inline-flex;
		  align-items: center;
		  justify-content: center;
		  flex-shrink: 0;
		  width: 28px;
		  height: 28px;
		  padding: 0;
		  border: 0;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: transparent;
		  color: var(--dsw-alias-label-tertiary);
		  cursor: pointer;
		  outline-offset: 1px;
		}
		.af-icon-btn:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		.af-icon-btn-danger {
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-icon-btn-pressed {
		  background: var(--dsw-alias-interactive-bg-hover);
		  color: var(--dsw-alias-label-primary);
		}
		@media (hover: hover) {
		  .af-icon-btn:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover);
		    color: var(--dsw-alias-label-primary);
		  }
		  .af-icon-btn-danger:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover-danger);
		    color: var(--dsw-alias-state-error-primary);
		  }
		}

		/* 设置行（4.2） */
		.af-setting-row {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  padding: 16px 0;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		}
		.af-setting-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 4px;
		  padding-right: 48px;
		}
		.af-setting-title-row {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-setting-title {
		  font-size: 14px;
		  line-height: 22px;
		  font-weight: 400;
		  color: var(--dsw-alias-label-primary);
		}
		.af-setting-desc {
		  margin: 0;
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 400;
		  color: var(--dsw-alias-label-tertiary);
		}

		/* 管理列表（4.1） */
		.af-section-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  margin-bottom: 8px;
		}
		.af-section-left {
		  display: inline-flex;
		  align-items: center;
		  gap: 14px;
		  padding-left: 4px;
		}
		.af-section-head > .af-section-title {
		  margin-left: 4px;
		}
		.af-section-head > .af-icon-btn {
		  flex-shrink: 0;
		  margin-right: 4px;
		}
		.af-filter-row {
		  display: flex;
		  align-items: center;
		  flex-wrap: wrap;
		  gap: 6px;
		  margin: 0 0 10px 4px;
		}
		.af-filter-pill {
		  display: inline-flex;
		  align-items: center;
		  height: 24px;
		  padding: 0 10px;
		  border-radius: 999px;
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: transparent;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		  font-family: inherit;
		  cursor: pointer;
		}
		.af-filter-pill[aria-pressed="true"] {
		  border-color: var(--dsh-plugin-accent);
		  background: var(--dsw-alias-state-business-tertiary);
		  color: var(--dsh-plugin-accent);
		}
		.af-search {
		  position: relative;
		  display: inline-flex;
		  align-items: center;
		  flex: 0 1 220px;
		  min-width: 0;
		  margin-left: auto;
		  margin-right: 4px;
		  height: 28px;
		  padding: 0 8px;
		  gap: 6px;
		  border: .5px solid var(--dsw-alias-border-l4);
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-search:focus-within {
		  border-color: var(--dsh-plugin-accent);
		}
		.af-search-input {
		  flex: 1;
		  min-width: 0;
		  height: 100%;
		  padding: 0;
		  border: 0;
		  background: transparent;
		  color: var(--dsw-alias-label-primary);
		  font: var(--dsw-font-xs-13, 13px/20px inherit);
		  outline: none;
		}
		.af-search-input::placeholder {
		  color: var(--dsw-alias-label-dimmed);
		}
		.af-search-input::-webkit-search-cancel-button,
		.af-search-input::-webkit-search-decoration {
		  display: none;
		}
		.af-search-clear {
		  display: inline-flex;
		  align-items: center;
		  justify-content: center;
		  flex-shrink: 0;
		  width: 16px;
		  height: 16px;
		  padding: 0;
		  border: 0;
		  border-radius: var(--dsw-radius-xs, 4px);
		  background: transparent;
		  color: var(--dsw-alias-label-tertiary);
		  cursor: pointer;
		  outline-offset: 1px;
		}
		@media (hover: hover) {
		  .af-search-clear:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		    color: var(--dsw-alias-label-primary);
		  }
		}
		.af-empty-search {
		  padding: 24px 0;
		  display: flex;
		  flex-direction: column;
		  align-items: flex-start;
		  gap: 10px;
		}
		.af-bulk-bar {
		  display: flex;
		  align-items: center;
		  justify-content: flex-end;
		  flex-wrap: wrap;
		  gap: 8px 16px;
		  margin: 0 -8px 8px;
		  padding: 8px 12px;
		  border-radius: var(--dsw-radius-xl, 20px);
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-bulk-bar-text {
		  margin-right: auto;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-bulk-actions {
		  display: inline-flex;
		  align-items: center;
		  flex-wrap: wrap;
		  gap: 8px;
		}
		.af-section-title {
		  margin: 0;
		  font-size: 14px;
		  line-height: 22px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-list {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-row {
		  position: relative;
		  display: flex;
		  align-items: flex-start;
		  gap: 14px;
		  margin: 0 -8px;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-xl, 20px);
		  cursor: pointer;
		}
		.af-row:active {
		  background: var(--dsw-alias-interactive-bg-active);
		}
		@media (hover: hover) {
		  .af-row:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-row-hit {
		  padding: 0;
		  border: 0;
		  background: transparent;
		  font-size: 14px;
		  line-height: 20px;
		  font-weight: 500;
		  font-family: inherit;
		  color: var(--dsw-alias-label-primary);
		  text-align: left;
		  cursor: pointer;
		  outline-offset: 2px;
		}
		.af-row-hit:disabled {
		  cursor: default;
		}
		.af-row-hit::after {
		  content: "";
		  position: absolute;
		  inset: 0;
		  border-radius: var(--dsw-radius-xl, 20px);
		}
		.af-row-disabled {
		  opacity: .62;
		}
		.af-row-selected {
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-row-selected:active {
		  background: var(--dsw-alias-interactive-bg-active);
		}
		@media (hover: hover) {
		  .af-row-selected:hover {
		    background: var(--dsw-alias-interactive-bg-hover-accent);
		  }
		}
		.af-row-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 4px;
		}
		.af-row-title-line {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-row-name {
		  font-size: 14px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-code-badge {
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 11px;
		  line-height: 17px;
		  padding: 1px 8px;
		  border-radius: 999px;
		  corner-shape: round;
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-secondary);
		}
		.af-row-desc {
		  margin: 0;
		  font-size: 13px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-tools-row {
		  display: flex;
		  align-items: center;
		  flex-wrap: wrap;
		  gap: 6px;
		  margin-top: 4px;
		}
		.af-tool-tag {
		  display: inline-flex;
		  align-items: center;
		  padding: 1px 8px;
		  border-radius: 999px;
		  corner-shape: round;
		  border: .5px solid var(--dsw-alias-border-l4);
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 11px;
		  line-height: 17px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-tool-tag-muted {
		  font-family: inherit;
		  border-color: transparent;
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-row-end {
		  position: relative;
		  z-index: 1;
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  flex-shrink: 0;
		  padding-top: 2px;
		}
		.af-row-lead {
		  position: relative;
		  z-index: 1;
		  display: inline-flex;
		  align-items: center;
		  flex-shrink: 0;
		}

		/* 提示条 / 空态 / 骨架屏 */
		.af-alert {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 10px;
		  padding: 10px 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-state-error-primary);
		  background: var(--dsw-alias-state-error-tertiary, rgba(235, 94, 94, .14));
		  color: var(--dsw-alias-state-error-primary);
		  font-size: 13px;
		  line-height: 20px;
		}
		.af-alert-body {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  min-width: 0;
		}
		.af-inline-error {
		  margin-top: 4px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-state-error-primary);
		}
		.af-empty {
		  padding: 32px 0;
		  display: flex;
		  flex-direction: column;
		  align-items: flex-start;
		  gap: 12px;
		}
		.af-empty-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-empty-text {
		  margin: 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-skeleton-row {
		  display: flex;
		  align-items: center;
		  gap: 14px;
		  margin: 0 -8px;
		  padding: 10px 12px;
		}
		.af-skeleton-box {
		  background: var(--dsw-alias-bg-skeleton);
		  animation: af-pulse 2s cubic-bezier(.36, 0, .64, 1) infinite;
		}
		.af-skeleton-lines {
		  flex: 1;
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		}
		.af-skeleton-bar {
		  height: 12px;
		  border-radius: var(--dsw-radius-xs, 4px);
		}
		.af-skeleton-switch {
		  width: 36px;
		  height: 20px;
		  border-radius: 999px;
		  corner-shape: round;
		  flex-shrink: 0;
		}
		@keyframes af-pulse {
		  0% { opacity: 1; }
		  40% { opacity: .6; }
		  80%, to { opacity: 1; }
		}

		/* 编辑视图与抽屉 */
		.af-editor-bar {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 12px;
		  padding: 28px 0 16px;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		  flex-wrap: wrap;
		}
		[data-platform="darwin"] .af-editor-bar {
		  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
		}
		.af-editor-left {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		}
		.af-editor-body {
		  display: flex;
		  flex-direction: column;
		  gap: 18px;
		}
		.af-grid-2 {
		  display: grid;
		  grid-template-columns: repeat(2, minmax(0, 1fr));
		  gap: 14px;
		}
		.af-field {
		  display: block;
		}
		.af-field-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  margin-bottom: 6px;
		}
		.af-field-label {
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-field-meta {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-field-hint {
		  margin-top: 6px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-input, .af-textarea {
		  width: 100%;
		  box-sizing: border-box;
		  border: .5px solid var(--dsw-alias-border-l4);
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-primary);
		  font: var(--dsw-font-xs-13, 13px/20px inherit);
		}
		.af-input {
		  height: 34px;
		  padding: 0 12px;
		}
		.af-textarea {
		  min-height: 168px;
		  padding: 10px 12px;
		  resize: vertical;
		}
		.af-textarea-sm {
		  min-height: 76px;
		}
		.af-input::placeholder, .af-textarea::placeholder {
		  color: var(--dsw-alias-label-dimmed);
		}
		.af-input:focus, .af-textarea:focus {
		  outline: none;
		  border-color: var(--dsh-plugin-accent);
		}
		.af-input[aria-invalid="true"], .af-textarea[aria-invalid="true"] {
		  border-color: var(--dsw-alias-state-error-primary);
		}
		.af-input:disabled, .af-textarea:disabled {
		  color: var(--dsw-alias-label-dimmed);
		}
		.af-mode-tabs {
		  display: inline-flex;
		  align-items: center;
		  gap: 2px;
		  padding: 2px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-mode-tab {
		  height: 24px;
		  padding: 0 8px;
		  border: 0;
		  border-radius: 6px;
		  background: transparent;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  font-family: inherit;
		  cursor: pointer;
		}
		.af-mode-tab[aria-selected="true"] {
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-primary);
		  box-shadow: 0 0 0 .5px var(--dsw-alias-border-l3);
		}

		/* 自绘下拉菜单（5.5，position: fixed 视口夹取 + 内置搜索框） */
		.af-select-wrap {
		  position: relative;
		}
		.af-select-trigger {
		  width: 100%;
		  height: 36px;
		  padding: 0 14px;
		  border: 0;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-module-platform);
		  color: var(--dsw-alias-label-primary);
		  font-size: 14px;
		  line-height: 22px;
		  font-family: inherit;
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 12px;
		  cursor: pointer;
		  text-align: left;
		  outline-offset: 2px;
		}
		.af-select-trigger:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		@media (hover: hover) {
		  .af-select-trigger:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-select-trigger-text {
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}
		.af-menu {
		  position: fixed;
		  z-index: 1050;
		  min-width: 144px;
		  padding: 4px;
		  border: 0;
		  border-radius: var(--dsw-radius-lg, 16px);
		  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
		  backdrop-filter: var(--dsw-menu-backdrop-filter, none);
		  box-shadow: var(--dsh-plugin-elevation-menu);
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  box-sizing: border-box;
		}
		.af-menu-search-wrap {
		  padding: 4px 4px 6px;
		  position: sticky;
		  top: 0;
		  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
		  z-index: 1;
		}
		.af-menu-search {
		  width: 100%;
		  height: 28px;
		  padding: 0 8px;
		  box-sizing: border-box;
		  border: .5px solid var(--dsw-alias-border-l4);
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-primary);
		  font-size: 12px;
		  font-family: inherit;
		  outline: none;
		}
		.af-menu-search:focus {
		  border-color: var(--dsh-plugin-accent);
		}
		.af-menu-empty {
		  padding: 10px 8px;
		  font-size: 12px;
		  color: var(--dsw-alias-label-tertiary);
		  text-align: center;
		}
		.af-menu-group-label {
		  padding: 6px 8px 4px;
		  font-size: 11px;
		  line-height: 16px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-menu-item {
		  width: 100%;
		  min-height: 34px;
		  padding: 6px 8px;
		  border: 0;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: transparent;
		  color: var(--dsw-alias-label-primary);
		  font-size: 13px;
		  line-height: 20px;
		  font-family: inherit;
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 10px;
		  text-align: left;
		  cursor: pointer;
		  outline-offset: -2px;
		}
		@media (hover: hover) {
		  .af-menu-item:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-menu-item-main {
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		}
		.af-menu-item-sub {
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-tertiary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}

		/* 工具筛选排 */
		.af-tool-presets {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		  flex-wrap: wrap;
		}
		.af-tool-groups {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		  padding: 12px 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l2);
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-tool-group {
		  display: flex;
		  align-items: flex-start;
		  gap: 10px;
		  flex-wrap: wrap;
		}
		.af-tool-group-label {
		  width: 68px;
		  flex-shrink: 0;
		  font-size: 12px;
		  line-height: 18px;
		  padding-top: 5px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-tool-group-items {
		  display: flex;
		  flex-wrap: wrap;
		  gap: 6px;
		  flex: 1;
		}
		.af-chip-toggle {
		  display: inline-flex;
		  align-items: center;
		  gap: 5px;
		  height: 28px;
		  padding: 0 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: transparent;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  cursor: pointer;
		  outline-offset: 2px;
		}
		@media (hover: hover) {
		  .af-chip-toggle:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover);
		    color: var(--dsw-alias-label-primary);
		  }
		}
		.af-chip-toggle:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		.af-chip-toggle[aria-pressed="true"] {
		  background: var(--dsw-alias-interactive-bg-hover);
		  border-color: var(--dsh-plugin-accent);
		  color: var(--dsh-plugin-accent);
		}
		.af-dirty-bar {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  flex-wrap: wrap;
		  gap: 8px 16px;
		  padding: 10px 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-state-warn-primary, #d97706);
		  background: var(--dsw-alias-state-warn-tertiary);
		  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
		  font-size: 13px;
		  line-height: 20px;
		}
		.af-dirty-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		}

		/* 抽屉、实时体检、模板库、Playground */
		.af-drawer {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		  padding: 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l2);
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-drawer-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-drawer-title {
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-drawer-list {
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		}
		.af-drawer-item {
		  display: flex;
		  align-items: flex-start;
		  justify-content: space-between;
		  gap: 12px;
		  padding: 8px 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-3);
		  border: .5px solid var(--dsw-alias-border-l2);
		}
		.af-drawer-item-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 3px;
		}
		.af-drawer-item-meta {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-drawer-item-preview {
		  font-size: 12px;
		  line-height: 17px;
		  color: var(--dsw-alias-label-secondary);
		  white-space: pre-wrap;
		  word-break: break-word;
		  max-height: 54px;
		  overflow: hidden;
		}
		.af-lint-box {
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l2);
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-lint-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  flex-wrap: wrap;
		  font-size: 12px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-lint-item {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  padding: 6px 8px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  font-size: 12px;
		  line-height: 18px;
		}
		.af-lint-warn {
		  background: var(--dsw-alias-state-warn-tertiary);
		  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
		}
		.af-lint-info {
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-secondary);
		}
		.af-starter-grid {
		  display: grid;
		  grid-template-columns: repeat(2, minmax(0, 1fr));
		  gap: 10px;
		}
		.af-starter-card {
		  display: flex;
		  flex-direction: column;
		  justify-content: space-between;
		  gap: 8px;
		  padding: 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l2);
		  background: var(--dsw-alias-bg-layer-3);
		}
		.af-code-pre {
		  margin: 0;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-3);
		  border: .5px solid var(--dsw-alias-border-l2);
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		  white-space: pre-wrap;
		  word-break: break-word;
		  max-height: 240px;
		  overflow-y: auto;
		}
		.af-editor-footer {
		  display: flex;
		  align-items: center;
		  justify-content: flex-end;
		  gap: 8px;
		  padding-top: 4px;
		}

		/* 轻提示（5.8） */
		.af-toast {
		  position: fixed;
		  top: 40px;
		  left: 50%;
		  transform: translate(-50%);
		  z-index: 1100;
		  pointer-events: none;
		  width: max-content;
		  max-width: min(640px, 100vw - 48px);
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  padding: 12px 16px;
		  border-radius: var(--dsw-radius-lg, 16px);
		  font-size: 14px;
		  line-height: 22px;
		  background: var(--dsw-alias-toast-bg);
		  color: var(--dsw-alias-toast-label);
		  box-shadow: var(--dsw-shadow-lv3);
		  animation: af-toast-in .16s ease-out, af-toast-out 1s ease-in var(--dsh-toast-hold, 3000ms) forwards;
		}
		@keyframes af-toast-in {
		  from { opacity: 0; transform: translate(-50%, -6px); }
		  to { opacity: 1; transform: translate(-50%, 0); }
		}
		@keyframes af-toast-out {
		  from { opacity: 1; }
		  to { opacity: 0; }
		}

		@media (width <= 767px) {
		  .af-shell {
		    padding-left: 20px;
		    padding-right: 20px;
		  }
		}
		@media (width <= 640px) {
		  .af-grid-2, .af-starter-grid {
		    grid-template-columns: 1fr;
		  }
		  .af-setting-main {
		    padding-right: 12px;
		  }
		}
		@media (pointer: coarse) {
		  .af-row {
		    min-height: 44px;
		  }
		}
		@media (prefers-reduced-motion: reduce) {
		  .af-switch-thumb,
		  .af-skeleton-box {
		    animation: none;
		    transition: none;
		  }
		  .af-toast {
		    animation: af-toast-out .01s linear var(--dsh-toast-hold, 3000ms) forwards;
		  }
		}
		`

		function useStyle() {
			useEffect(() => {
				if (typeof document === 'undefined') return
				let el = document.getElementById(STYLE_ID)
				if (!el) {
					el = document.createElement('style')
					el.id = STYLE_ID
					document.head.appendChild(el)
				}
				el.textContent = CSS
			}, [])
		}

		// ── api.js ─────────────────────────────────────────────
		/**
		 * GET（不传 body）或 POST（传 body）调面板 API，失败抛错。
		 *
		 * GET 请求在传统配置模式插件重启瞬间可能短暂撞上 404/502/503 或非 JSON 响应，
		 * 自动做短间隔退避重试，避免保存后界面闪烁报错。
		 */
		async function api(body, options) {
			const query = options && options.query ? '?' + options.query : ''
			const url = API + query
			const isGet = body === undefined
			const retryDelays = isGet ? [350, 700, 1200] : []
			let lastError
			for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
				try {
					const response = await fetch(url, isGet ? undefined : {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body),
					})
					const text = await response.text()
					let data
					try {
						data = text ? JSON.parse(text) : null
					} catch {
						const err = new Error('HTTP ' + response.status + ' — plugin may be reloading, please retry')
						err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503 || response.status === 200)
						throw err
					}
					if (!response.ok || !data || !data.ok) {
						const err = new Error((data && data.message) || ('HTTP ' + response.status))
						err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503)
						throw err
					}
					return data
				} catch (err) {
					lastError = err
					const transient = isGet && (err.retryable === true || err.name === 'TypeError')
					if (!transient || attempt >= retryDelays.length) throw lastError
					await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]))
				}
			}
			throw lastError
		}

		// ── helpers.js ─────────────────────────────────────────────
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

		// ── components.js ─────────────────────────────────────────────
		/** 统一线条图标集（1.75 线宽，chevron / check 对齐宿主 5.5 规格）。 */
		function Icon(props) {
			const size = props.size || 14
			if (props.name === 'chevron') {
				return h('svg', {
					width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
					fill: 'none', stroke: 'currentColor', strokeWidth: 1,
					strokeLinecap: 'round', strokeLinejoin: 'round',
					style: { flexShrink: 0 },
				}, h('path', { d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6' }))
			}
			if (props.name === 'menuCheck') {
				return h('svg', {
					width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
					fill: 'none', stroke: 'currentColor', strokeWidth: 1,
					strokeLinecap: 'round', strokeLinejoin: 'round',
					style: { flexShrink: 0 },
				}, h('path', { d: 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4' }))
			}
			const common = {
				width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true,
				fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
				strokeLinecap: 'round', strokeLinejoin: 'round',
				style: { flexShrink: 0 },
			}
			switch (props.name) {
				case 'plus':
					return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
				case 'edit':
					return h('svg', common, h('path', { d: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }))
				case 'copy':
					return h('svg', common,
						h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
						h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }),
					)
				case 'trash':
					return h('svg', common, h('path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6' }))
				case 'arrowLeft':
					return h('svg', common, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' }))
				case 'cpu':
					return h('svg', common,
						h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }),
						h('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }),
					)
				case 'check':
					return h('svg', common, h('path', { d: 'M20 6 9 17l-5-5' }))
				case 'minus':
					return h('svg', common, h('path', { d: 'M5 12h14' }))
				case 'close':
					return h('svg', common, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
				case 'search':
					return h('svg', common,
						h('circle', { cx: 11, cy: 11, r: 6.5 }),
						h('path', { d: 'M16 16l4.5 4.5' }),
					)
				case 'selectAll':
					return h('svg', common,
						h('rect', { x: 3, y: 3.5, width: 8, height: 8, rx: 2 }),
						h('path', { d: 'M5.5 7.5l1.5 1.5 2.5-3' }),
						h('path', { d: 'M14 5h7M14 9h7M3 16h18M3 20h18' }),
					)
				case 'refresh':
					return h('svg', common, h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6' }))
				case 'history':
					return h('svg', common,
						h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
						h('path', { d: 'M3 3v5h5M12 7v5l3 2' }),
					)
				case 'sparkles':
					return h('svg', common,
						h('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }),
					)
				case 'play':
					return h('svg', common, h('path', { d: 'M7 4l13 8-13 8V4z' }))
				case 'star':
					return h('svg', {
						...common,
						fill: props.filled ? 'currentColor' : 'none',
					}, h('path', { d: 'M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z' }))
				case 'pack':
					return h('svg', common,
						h('path', { d: 'M12 3v12M7 10l5 5 5-5M4 19h16' }),
					)
				case 'workflow':
					return h('svg', common,
						h('rect', { x: 3, y: 4, width: 6, height: 6, rx: 1.5 }),
						h('rect', { x: 15, y: 4, width: 6, height: 6, rx: 1.5 }),
						h('rect', { x: 9, y: 14, width: 6, height: 6, rx: 1.5 }),
						h('path', { d: 'M9 7h6M12 10v4' }),
					)
				case 'alert':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 9 }),
						h('path', { d: 'M12 8v4M12 16h.01' }),
					)
				case 'bot':
				default:
					return h('svg', {
						...common,
						strokeWidth: props.strokeWidth || 1.75,
					},
						h('path', { d: 'M12 8V4M10 4h4' }),
						h('rect', { x: 4, y: 8, width: 16, height: 12, rx: 3 }),
						h('path', { d: 'M2 14h2M20 14h2M9 13v2M15 13v2' }),
					)
			}
		}

		/** 侧边栏图标：简洁的智能体机器人轮廓。 */
		function PresetsIcon(props) {
			return h(Icon, { name: 'bot', size: (props && props.size) || 20, strokeWidth: 1.6 })
		}

		/** 轻提示（5.8）。 */
		function Toast(props) {
			const toast = props.toast
			if (!toast) return null
			const holdMs = Math.min(8000, Math.max(3000, toast.text.length * 80))
			return h('div', {
				key: toast.id,
				className: 'af-toast',
				role: 'alert',
				style: { '--dsh-toast-hold': holdMs + 'ms' },
				onAnimationEnd: (e) => {
					if (e.animationName === 'af-toast-out') props.onDone(toast.id)
				},
			},
				h(Icon, { name: 'check', size: 15 }),
				h('span', null, toast.text),
			)
		}

		/** 按钮（5.1）。 */
		function Button(props) {
			const variant = props.primary
				? ' af-btn-primary'
				: props.danger
					? ' af-btn-danger'
					: props.dangerGhost
						? ' af-btn-danger-ghost'
						: props.outline
							? ' af-btn-outline'
							: ' af-btn-ghost'
			const sizeClass = props.small ? ' af-btn-sm' : ''
			return h('button', {
				type: 'button',
				className: 'af-btn' + variant + sizeClass,
				disabled: props.disabled,
				'aria-busy': props.ariaBusy || undefined,
				onClick: props.onClick,
				title: props.title,
				'aria-label': props.ariaLabel,
			}, props.children)
		}

		/** 图标按钮（5.2）。 */
		function IconButton(props) {
			const cls = 'af-icon-btn'
				+ (props.danger ? ' af-icon-btn-danger' : '')
				+ (props.pressed ? ' af-icon-btn-pressed' : '')
			return h('button', {
				type: 'button',
				className: cls,
				disabled: props.disabled,
				'aria-label': props.label,
				'aria-pressed': props.pressed === undefined ? undefined : props.pressed,
				'aria-busy': props.ariaBusy || undefined,
				title: props.title || props.label,
				onClick: props.onClick,
			}, h(Icon, { name: props.icon, size: props.size || 15 }))
		}

		/** 拨动开关（5.4）。 */
		function Switch(props) {
			return h('button', {
				type: 'button',
				role: 'switch',
				className: 'af-switch',
				'aria-checked': Boolean(props.checked),
				'aria-label': props.label || 'Toggle',
				disabled: props.disabled,
				title: props.title,
				onClick: props.onChange,
			}, h('span', { className: 'af-switch-thumb' }))
		}

		/** 复选框。 */
		function Checkbox(props) {
			const checked = props.checked === true
			const mixed = props.mixed === true && !checked
			return h('button', {
				type: 'button',
				role: 'checkbox',
				className: 'af-check',
				'aria-checked': mixed ? 'mixed' : checked,
				'aria-label': props.label || 'Select',
				disabled: props.disabled,
				title: props.title,
				onClick: props.onChange,
			}, checked || mixed ? h(Icon, { name: mixed ? 'minus' : 'check', size: 10, strokeWidth: 2.5 }) : null)
		}

		/** 表单项。 */
		function Field(props) {
			return h('div', { className: 'af-field' },
				h('div', { className: 'af-field-head' },
					h('span', { className: 'af-field-label' }, props.label),
					props.meta ? h('span', { className: 'af-field-meta' }, props.meta) : null,
				),
				props.children,
				props.hint ? h('div', { className: 'af-field-hint' }, props.hint) : null,
			)
		}

		/**
		 * 自绘下拉菜单（5.5 升级版）：
		 * - 使用 position: fixed 视口夹取 + 捕获滚动重定位，绝不被溢出容器裁切；
		 * - 选项数超过 6 项时自动启用内置搜索框，数十个模型秒级过滤；
		 * - 键盘上下键循环、Esc 关闭并还回焦点、点击外部关闭。
		 */
		function OptionSelect(props) {
			const [open, setOpen] = useState(false)
			const [menuPos, setMenuPos] = useState(null)
			const [filter, setFilter] = useState('')
			const wrapRef = useRef(null)
			const triggerRef = useRef(null)
			const menuRef = useRef(null)
			const searchRef = useRef(null)
			const itemRefs = useRef([])

			const value = props.value || ''
			const topOptions = props.options || []
			const groups = props.groups || []
			const disabled = props.disabled === true

			const allFlat = [...topOptions]
			for (const g of groups) {
				for (const item of g.items || []) allFlat.push(item)
			}
			const searchable = props.searchable !== false && allFlat.length > 6
			const kw = filter.trim().toLowerCase()
			const matchesFilter = (item) => !kw
				|| String(item.label || '').toLowerCase().includes(kw)
				|| String(item.sub || '').toLowerCase().includes(kw)
				|| String(item.value || '').toLowerCase().includes(kw)

			const filteredTop = topOptions.filter(matchesFilter)
			const filteredGroups = groups
				.map((g) => ({ label: g.label, items: (g.items || []).filter(matchesFilter) }))
				.filter((g) => g.items.length > 0)
			const flatItems = [...filteredTop]
			for (const g of filteredGroups) {
				for (const item of g.items) flatItems.push(item)
			}
			const currentItem = allFlat.find((item) => item.value === value) || allFlat[0] || { value: '', label: '', sub: '' }

			const updatePosition = useCallback(() => {
				const trigger = triggerRef.current
				const menu = menuRef.current
				if (!trigger || !menu) return
				const margin = 12
				const vw = window.innerWidth
				const vh = window.innerHeight
				const tRect = trigger.getBoundingClientRect()
				const minWidth = Math.min(tRect.width, Math.max(144, vw - margin * 2))
				const maxHeight = Math.max(140, vh - 96)
				const mRect = menu.getBoundingClientRect()
				const menuW = Math.max(mRect.width || minWidth, minWidth)
				const menuH = Math.min(mRect.height || 260, maxHeight)

				let vpLeft = tRect.left
				let vpTop = tRect.bottom + 4
				if (vpTop + menuH > vh - margin && tRect.top - menuH - 4 >= margin) {
					vpTop = tRect.top - menuH - 4
				}
				vpLeft = Math.max(margin, Math.min(vpLeft, vw - menuW - margin))
				vpTop = Math.max(margin, Math.min(vpTop, vh - menuH - margin))

				setMenuPos({
					left: Math.round(vpLeft),
					top: Math.round(vpTop),
					width: Math.round(tRect.width),
					maxWidth: Math.round(vw - margin * 2),
					maxHeight: Math.round(maxHeight),
				})
			}, [])

			useLayoutEffect(() => {
				if (!open) {
					setMenuPos(null)
					setFilter('')
					return
				}
				updatePosition()
				let observer = null
				if (typeof ResizeObserver !== 'undefined') {
					observer = new ResizeObserver(updatePosition)
					if (triggerRef.current) observer.observe(triggerRef.current)
					if (menuRef.current) observer.observe(menuRef.current)
				}
				window.addEventListener('resize', updatePosition)
				window.addEventListener('scroll', updatePosition, true)
				return () => {
					if (observer) observer.disconnect()
					window.removeEventListener('resize', updatePosition)
					window.removeEventListener('scroll', updatePosition, true)
				}
			}, [open, updatePosition])

			useEffect(() => {
				if (!open) return
				const onPointerDown = (e) => {
					if (wrapRef.current && !wrapRef.current.contains(e.target)) {
						setOpen(false)
					}
				}
				document.addEventListener('mousedown', onPointerDown)
				return () => document.removeEventListener('mousedown', onPointerDown)
			}, [open])

			useEffect(() => {
				if (!open || !menuPos) return
				if (searchable && searchRef.current) {
					searchRef.current.focus()
					return
				}
				const activeIndex = Math.max(0, flatItems.findIndex((item) => item.value === value))
				const target = itemRefs.current[activeIndex]
				if (target && typeof target.focus === 'function') target.focus()
			}, [open, Boolean(menuPos)])

			const closeAndRestoreFocus = () => {
				setOpen(false)
				if (triggerRef.current) triggerRef.current.focus()
			}

			const onMenuKeyDown = (e) => {
				if (e.key === 'Escape') {
					e.preventDefault()
					e.stopPropagation()
					closeAndRestoreFocus()
					return
				}
				const count = flatItems.length
				if (!count) return
				const currentIdx = itemRefs.current.indexOf(document.activeElement)
				if (e.key === 'ArrowDown') {
					e.preventDefault()
					const next = currentIdx < 0 ? 0 : (currentIdx + 1) % count
					itemRefs.current[next]?.focus()
				} else if (e.key === 'ArrowUp') {
					e.preventDefault()
					const prev = currentIdx <= 0 ? count - 1 : currentIdx - 1
					itemRefs.current[prev]?.focus()
				} else if (e.key === 'Home' && document.activeElement !== searchRef.current) {
					e.preventDefault()
					itemRefs.current[0]?.focus()
				} else if (e.key === 'End' && document.activeElement !== searchRef.current) {
					e.preventDefault()
					itemRefs.current[count - 1]?.focus()
				} else if (e.key === 'Tab') {
					setOpen(false)
				}
			}

			let renderIndex = 0
			const renderOption = (item) => {
				const idx = renderIndex++
				const checked = item.value === value
				return h('button', {
					key: item.value || '__empty__',
					ref: (el) => { itemRefs.current[idx] = el },
					type: 'button',
					role: 'menuitemradio',
					'aria-checked': checked,
					className: 'af-menu-item',
					onClick: () => {
						props.onChange(item.value)
						closeAndRestoreFocus()
					},
				},
					h('span', { className: 'af-menu-item-main' },
						h('span', null, item.label),
						item.sub ? h('span', { className: 'af-menu-item-sub' }, item.sub) : null,
					),
					checked ? h(Icon, { name: 'menuCheck', size: 14 }) : null,
				)
			}

			itemRefs.current = []

			return h('div', { ref: wrapRef, className: 'af-select-wrap' },
				h('button', {
					ref: triggerRef,
					type: 'button',
					className: 'af-select-trigger',
					disabled,
					'aria-haspopup': 'menu',
					'aria-expanded': open,
					'aria-label': props.ariaLabel,
					onClick: () => { if (!disabled) setOpen((old) => !old) },
					onKeyDown: (e) => {
						if (!disabled && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
							if (!open) {
								e.preventDefault()
								setOpen(true)
							}
						}
					},
				},
					h('span', { className: 'af-select-trigger-text' },
						currentItem.sub ? currentItem.label + '（' + currentItem.sub + '）' : currentItem.label),
					h(Icon, { name: 'chevron', size: 14 }),
				),
				open
					? h('div', {
						ref: menuRef,
						role: 'menu',
						'aria-label': props.ariaLabel || 'Options',
						className: 'af-menu',
						onKeyDown: onMenuKeyDown,
						style: menuPos
							? {
								left: menuPos.left + 'px',
								top: menuPos.top + 'px',
								width: menuPos.width + 'px',
								maxWidth: menuPos.maxWidth + 'px',
								maxHeight: menuPos.maxHeight + 'px',
								visibility: 'visible',
							}
							: { left: 0, top: 0, visibility: 'hidden' },
					},
						searchable ? h('div', { className: 'af-menu-search-wrap' },
							h('input', {
								ref: searchRef,
								type: 'search',
								className: 'af-menu-search',
								value: filter,
								placeholder: t('selectSearchPh'),
								onChange: (e) => setFilter(e.target.value),
							}),
						) : null,
						filteredTop.map(renderOption),
						filteredGroups.map((group) => h('div', { key: group.label },
							group.label ? h('div', { className: 'af-menu-group-label' }, group.label) : null,
							group.items.map(renderOption),
						)),
						flatItems.length === 0 ? h('div', { className: 'af-menu-empty' }, t('noOptionsMatch')) : null,
					)
					: null,
			)
		}

		// ── editor.js ─────────────────────────────────────────────
		/** 编辑表单：新建、编辑、实时体检、结构化向导、Playground 试跑、历史回滚。 */
		function Editor(props) {
			const [draft, setDraft] = useState(props.initial)
			const [busy, setBusy] = useState(false)
			const [refreshingModels, setRefreshingModels] = useState(false)
			const [error, setError] = useState('')
			const [fieldErrors, setFieldErrors] = useState({})
			const [confirmDiscard, setConfirmDiscard] = useState(false)
			const [promptMode, setPromptMode] = useState('raw')
			const [structParts, setStructParts] = useState(() => parseStructuredPrompt(props.initial.systemPrompt || ''))
			const [historyOpen, setHistoryOpen] = useState(false)
			const [historyLoading, setHistoryLoading] = useState(false)
			const [historyItems, setHistoryItems] = useState([])
			const [historyError, setHistoryError] = useState('')
			const [playOpen, setPlayOpen] = useState(false)
			const [playTask, setPlayTask] = useState('')
			const [playReadOnly, setPlayReadOnly] = useState(true)
			const [playBusy, setPlayBusy] = useState(false)
			const [playResult, setPlayResult] = useState(null)
			const [playError, setPlayError] = useState('')
			const [playVars, setPlayVars] = useState({})
			const saveRef = useRef(null)
			const cancelRef = useRef(null)

			const dirty = isDraftDirty(draft, props.initial)
			const lint = useMemo(() => lintDraftClient(draft, props.platform), [draft.systemPrompt, draft.outputContract, draft.tools, props.platform])

			useEffect(() => {
				const onKeyDown = (e) => {
					if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
						e.preventDefault()
						saveRef.current?.()
					} else if (e.key === 'Escape' && !e.defaultPrevented) {
						cancelRef.current?.()
					}
				}
				window.addEventListener('keydown', onKeyDown)
				return () => window.removeEventListener('keydown', onKeyDown)
			}, [])

			const set = (key, value) => {
				setDraft((old) => ({ ...old, [key]: value }))
				setFieldErrors((old) => (old[key] ? { ...old, [key]: '' } : old))
				if (confirmDiscard) setConfirmDiscard(false)
			}

			const switchPromptMode = (nextMode) => {
				if (nextMode === promptMode) return
				if (nextMode === 'structured') {
					setStructParts(parseStructuredPrompt(draft.systemPrompt || ''))
				}
				setPromptMode(nextMode)
			}

			const updateStructPart = (key, value) => {
				const nextParts = { ...structParts, [key]: value }
				setStructParts(nextParts)
				set('systemPrompt', composeStructuredPrompt(nextParts))
			}

			const requestCancel = () => {
				if (busy) return
				if (dirty && !confirmDiscard) {
					setConfirmDiscard(true)
					return
				}
				props.onCancel()
			}

			const knownTools = props.knownTools || []
			const toolGroups = groupTools(knownTools)
			const availableModels = props.availableModels || []
			const modelGroups = groupModelsByProvider(availableModels)
			const discoveredMcp = (props.capabilities && Array.isArray(props.capabilities.mcpServers)) ? props.capabilities.mcpServers : []
			const selectedModel = draft.model
				? availableModels.find((m) => m.value === draft.model)
				: null
			const missingCurrentModel = Boolean(draft.model) && !selectedModel

			const modelTopOptions = [{ value: '', label: t('inheritMainModelFull'), sub: '' }]
			if (missingCurrentModel) {
				modelTopOptions.push({ value: draft.model, label: draft.model + ' (not found)', sub: draft.model })
			}
			const modelSelectGroups = modelGroups.length > 1
				? modelGroups.map((g) => ({
					label: g.providerName,
					items: g.models.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
				}))
				: [{
					label: '',
					items: availableModels.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
				}]

			const baseEfforts = selectedModel
				? (selectedModel.reasoningEfforts || [])
				: collectUnionEfforts(availableModels)
			const effortDisabled = busy || (Boolean(selectedModel) && baseEfforts.length === 0 && !draft.reasoningEffort)
			const effortOptions = [{ value: '', label: t('fieldEffortDefault'), sub: '' }]
			if (draft.reasoningEffort && !baseEfforts.some((e) => e.id === draft.reasoningEffort)) {
				effortOptions.push({ value: draft.reasoningEffort, label: draft.reasoningEffort + ' (unlisted)', sub: '' })
			}
			for (const e of baseEfforts) {
				effortOptions.push({ value: e.id, label: e.name || e.id, sub: '' })
			}

			const runtimeContextOptions = [
				{ value: '', label: t('runtimeAuto'), sub: '' },
				{ value: 'always', label: t('runtimeAlways'), sub: '' },
				{ value: 'never', label: t('runtimeNever'), sub: '' },
			]
			const personaModeOptions = [
				{ value: '', label: t('personaComplete'), sub: '' },
				{ value: 'append', label: t('personaAppend'), sub: '' },
			]

			const handleModelChange = (nextModel) => {
				const target = nextModel ? availableModels.find((m) => m.value === nextModel) : null
				setDraft((old) => {
					const next = { ...old, model: nextModel }
					if (target && Array.isArray(target.reasoningEfforts)) {
						if (old.reasoningEffort && !target.reasoningEfforts.some((e) => e.id === old.reasoningEffort)) {
							next.reasoningEffort = ''
						}
					}
					return next
				})
				if (confirmDiscard) setConfirmDiscard(false)
			}

			const handleRefreshModels = async () => {
				if (busy || refreshingModels || typeof props.onRefreshModels !== 'function') return
				setRefreshingModels(true)
				try {
					await props.onRefreshModels()
				} finally {
					setRefreshingModels(false)
				}
			}

			const toggleHistory = async () => {
				if (historyOpen) {
					setHistoryOpen(false)
					return
				}
				setHistoryOpen(true)
				setHistoryLoading(true)
				setHistoryError('')
				try {
					const res = await api({ action: 'getHistory', id: props.initial.id })
					setHistoryItems(Array.isArray(res.versions) ? res.versions : [])
				} catch (err) {
					setHistoryError(String(err.message || err))
				} finally {
					setHistoryLoading(false)
				}
			}

			const handleRollback = async (version) => {
				if (busy) return
				setBusy(true)
				setHistoryError('')
				try {
					await api({ action: 'rollback', id: props.initial.id, versionId: version.versionId, scope: version.scope })
					await props.onSaved((version.name || props.initial.name || props.initial.id))
				} catch (err) {
					setHistoryError(String(err.message || err))
					setBusy(false)
				}
			}

			const buildPresetPayload = () => {
				const trimmedId = draft.id.trim()
				const trimmedName = draft.name.trim()
				const trimmedDesc = draft.description.trim()
				const parsedTags = parseTagsText(draft.tagsText || '')
				const parsedMcp = parseMcpText(draft.mcpText || '')
				const preset = {
					id: trimmedId,
					name: trimmedName,
					description: trimmedDesc,
					systemPrompt: draft.systemPrompt,
					enabled: draft.enabled,
				}
				if (draft.model && draft.model.trim()) preset.model = draft.model.trim()
				if (draft.reasoningEffort && draft.reasoningEffort.trim()) preset.reasoningEffort = draft.reasoningEffort.trim()
				if (draft.runtimeContext && draft.runtimeContext !== 'auto') preset.runtimeContext = draft.runtimeContext
				if (draft.personaMode && draft.personaMode !== 'complete') preset.personaMode = draft.personaMode
				if (parsedTags.length > 0) preset.tags = parsedTags
				if (parsedMcp.length > 0) preset.mcp = parsedMcp
				if (draft.outputContract && draft.outputContract.trim()) preset.outputContract = draft.outputContract.trim()
				if (draft.tools.length > 0) preset.tools = draft.tools
				return preset
			}

			const runPlayground = async (live) => {
				if (playBusy) return
				setPlayBusy(true)
				setPlayError('')
				setPlayResult(null)
				try {
					const preset = buildPresetPayload()
					const res = await api({
						action: 'testRun',
						preset,
						taskScope: playTask,
						vars: playVars,
						readOnly: playReadOnly,
						live,
					})
					setPlayResult(res)
				} catch (err) {
					setPlayError(String(err.message || err))
				} finally {
					setPlayBusy(false)
				}
			}

			const pickTools = (candidates) => {
				if (busy) return
				const allowed = new Set(knownTools)
				set('tools', candidates.filter((tool) => allowed.has(tool)))
			}

			const addQuickFixTools = (extras) => {
				if (busy) return
				const allowed = new Set(knownTools)
				const merged = [...new Set([...draft.tools, ...extras.filter((tool) => allowed.has(tool))])]
				set('tools', merged)
			}

			const toggleTool = (tool) => {
				if (busy) return
				set('tools', draft.tools.includes(tool)
					? draft.tools.filter((item) => item !== tool)
					: [...draft.tools, tool])
			}

			const toggleMcpServer = (serverId) => {
				if (busy) return
				const list = parseMcpText(draft.mcpText || '')
				const next = list.includes(serverId) ? list.filter((s) => s !== serverId) : [...list, serverId]
				set('mcpText', next.join(', '))
			}

			const defaultShellTool = props.platform === 'win32' ? 'pwsh' : 'bash'

			const save = async () => {
				if (busy) return
				const errs = {}
				const trimmedId = draft.id.trim()
				const trimmedName = draft.name.trim()
				const trimmedDesc = draft.description.trim()
				if (!trimmedName) errs.name = t('errName')
				if (!trimmedId) errs.id = t('errId')
				else if (!/^[a-z][a-z0-9-]*$/.test(trimmedId)) errs.id = t('errIdFormat')
				if (!trimmedDesc) errs.description = t('errDesc')
				if (!draft.systemPrompt.trim()) errs.systemPrompt = t('errPrompt')
				const parsedTags = parseTagsText(draft.tagsText || '')
				if (parsedTags.some((tag) => tag.length > 32)) errs.tagsText = t('errTagLen')
				if (Object.keys(errs).length > 0) {
					setFieldErrors(errs)
					return
				}

				setBusy(true)
				setError('')
				setFieldErrors({})
				setConfirmDiscard(false)
				try {
					const preset = buildPresetPayload()
					const payload = { action: 'upsert', preset, originalId: draft.isNew ? null : props.initial.id }
					if (props.workspaceAvailable && (draft.scope === 'user' || draft.scope === 'workspace')) {
						payload.scope = draft.scope
					}
					await api(payload)
					await props.onSaved(trimmedName)
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			saveRef.current = save
			cancelRef.current = requestCancel

			const selectedMcpList = parseMcpText(draft.mcpText || '')

			return h('div', { className: 'af-shell' },
				h('div', { className: 'af-container' },
					h('div', { className: 'af-editor-bar' },
						h('div', { className: 'af-editor-left' },
							h(Button, { small: true, disabled: busy, onClick: requestCancel },
								h(Icon, { name: 'arrowLeft', size: 14 }),
								t('backToList'),
							),
							h('h2', { className: 'af-title' },
								draft.isNew ? t('createTitle') : t('editTitle', { name: draft.name || draft.id })),
						),
						h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
							h(Button, { outline: true, small: true, disabled: busy, onClick: () => setPlayOpen((v) => !v) },
								h(Icon, { name: 'play', size: 13 }),
								t('playgroundBtn'),
							),
							!draft.isNew && props.storageMode === 'files'
								? h(Button, { outline: true, small: true, disabled: busy, onClick: toggleHistory },
									h(Icon, { name: 'history', size: 13 }),
									t('historyBtn') + (props.historyCount > 0 ? '（' + props.historyCount + '）' : ''),
								)
								: null,
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, t('cancel')),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save, title: 'Ctrl/Cmd+S' },
								h(Icon, { name: 'check', size: 14 }),
								busy ? t('saving') : t('savePreset'),
							),
						),
					),
					confirmDiscard ? h('div', { className: 'af-dirty-bar', role: 'alert' },
						h('span', null, t('dirtyPrompt')),
						h('div', { className: 'af-dirty-actions' },
							h(Button, { small: true, outline: true, onClick: () => setConfirmDiscard(false) }, t('keepEditing')),
							h(Button, { small: true, danger: true, onClick: props.onCancel }, t('discardChanges')),
						),
					) : null,
					playOpen ? h('div', { className: 'af-drawer' },
						h('div', { className: 'af-drawer-head' },
							h('span', { className: 'af-drawer-title' }, t('playgroundTitle')),
							h(Button, { small: true, onClick: () => setPlayOpen(false) }, t('collapse')),
						),
						h('input', {
							className: 'af-input',
							value: playTask,
							disabled: playBusy,
							placeholder: t('playgroundTaskPh'),
							onChange: (e) => setPlayTask(e.target.value),
						}),
						lint.variables.length > 0 ? h('div', { className: 'af-grid-2' },
							lint.variables.map((v) => h('input', {
								key: v.name,
								className: 'af-input',
								value: playVars[v.name] || '',
								placeholder: '{{' + v.name + '}}' + (v.defaultValue !== undefined ? ' (' + v.defaultValue + ')' : ' *'),
								onChange: (e) => setPlayVars((old) => ({ ...old, [v.name]: e.target.value })),
							})),
						) : null,
						h('div', { className: 'af-drawer-head' },
							h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 } },
								h(Checkbox, { checked: playReadOnly, label: t('playgroundReadOnly'), onChange: () => setPlayReadOnly((v) => !v) }),
								h('span', null, t('playgroundReadOnly')),
							),
							h('div', { className: 'af-dirty-actions' },
								h(Button, { small: true, outline: true, disabled: playBusy, onClick: () => runPlayground(false) },
									playBusy ? t('playgroundRunning') : t('playgroundPreviewBtn')),
								h(Button, { small: true, primary: true, disabled: playBusy, onClick: () => runPlayground(true) },
									h(Icon, { name: 'play', size: 12 }),
									playBusy ? t('playgroundRunning') : t('playgroundLiveBtn')),
							),
						),
						playError ? h('div', { className: 'af-inline-error', role: 'alert' }, playError) : null,
						playResult ? h('div', { className: 'af-drawer-list' },
							playResult.message ? h('div', { className: 'af-tag af-tag-success' }, playResult.message) : null,
							playResult.notice ? h('div', { className: 'af-tag af-tag-warn' }, playResult.notice) : null,
							playResult.preview ? h('pre', { className: 'af-code-pre' },
								'Tools: ' + ((playResult.preview.effectiveTools || []).join(', ') || '(pure reasoning)') + '\n'
								+ 'Options: ' + JSON.stringify(playResult.preview.agentOptions) + '\n'
								+ 'Prompt tokens: ~' + (playResult.preview.lint ? playResult.preview.lint.promptTokens : 0) + '\n\n'
								+ playResult.preview.promptText,
							) : null,
						) : null,
					) : null,
					historyOpen ? h('div', { className: 'af-drawer' },
						h('div', { className: 'af-drawer-head' },
							h('span', { className: 'af-drawer-title' }, t('historyTitle')),
							h(Button, { small: true, onClick: () => setHistoryOpen(false) }, t('collapse')),
						),
						historyError ? h('div', { className: 'af-inline-error', role: 'alert' }, historyError) : null,
						historyLoading
							? h('div', { className: 'af-drawer-item-meta' }, '…')
							: historyItems.length === 0
								? h('div', { className: 'af-drawer-item-meta' }, t('historyEmpty'))
								: h('div', { className: 'af-drawer-list' },
									historyItems.map((ver) => h('div', { key: ver.scope + ':' + ver.versionId, className: 'af-drawer-item' },
										h('div', { className: 'af-drawer-item-main' },
											h('div', { className: 'af-row-title-line' },
												h('span', { className: 'af-row-name' }, ver.name),
												h('span', { className: 'af-code-badge' }, ver.versionId),
												h('span', { className: 'af-tag' }, ver.promptLength + ' chars'),
											),
											h('div', { className: 'af-drawer-item-meta' },
												ver.savedAt.replace('T', ' ').slice(0, 19) + (ver.model ? ' · ' + ver.model : '')),
											ver.promptPreview ? h('div', { className: 'af-drawer-item-preview' }, ver.promptPreview) : null,
										),
										h(Button, { small: true, outline: true, disabled: busy, onClick: () => handleRollback(ver) }, t('rollbackBtn')),
									)),
								),
					) : null,
					error ? h('div', { className: 'af-alert', role: 'alert' },
						h('div', { className: 'af-alert-body' },
							h(Icon, { name: 'alert', size: 15 }),
							h('span', null, error),
						),
					) : null,
					h('div', { className: 'af-editor-body' },
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('fieldName') },
								h('input', {
									className: 'af-input', value: draft.name, placeholder: t('fieldNamePh'),
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.name) || undefined,
									onChange: (e) => set('name', e.target.value),
								}),
								fieldErrors.name ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.name) : null),
							h(Field, {
								label: t('fieldId'),
								meta: draft.isNew && draft.name.trim()
									? h(Button, { small: true, disabled: busy, onClick: () => set('id', slugifyName(draft.name, props.existingIds)) }, t('slugFromName'))
									: null,
								hint: draft.isNew ? t('fieldIdHintNew') : t('fieldIdHintEdit'),
							},
								h('input', {
									className: 'af-input', value: draft.id,
									placeholder: 'researcher',
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.id) || undefined,
									onChange: (e) => set('id', e.target.value),
								}),
								fieldErrors.id ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.id) : null),
						),
						h(Field, {
							label: t('fieldDesc'),
							hint: t('fieldDescHint'),
						},
							h('input', {
								className: 'af-input', value: draft.description,
								placeholder: t('fieldDescPh'),
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.description) || undefined,
								onChange: (e) => set('description', e.target.value),
							}),
							fieldErrors.description ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.description) : null),
						h(Field, {
							label: t('fieldPrompt'),
							meta: h(React.Fragment, null,
								h('span', null, draft.systemPrompt.length + ' chars · ~' + lint.promptTokens + ' tok'),
								h('div', { className: 'af-mode-tabs', role: 'tablist' },
									h('button', {
										type: 'button', role: 'tab', className: 'af-mode-tab',
										'aria-selected': promptMode === 'raw',
										onClick: () => switchPromptMode('raw'),
									}, t('modeRaw')),
									h('button', {
										type: 'button', role: 'tab', className: 'af-mode-tab',
										'aria-selected': promptMode === 'structured',
										onClick: () => switchPromptMode('structured'),
									}, t('modeStructured')),
								),
							),
						},
							promptMode === 'raw'
								? h('textarea', {
									className: 'af-textarea',
									value: draft.systemPrompt,
									placeholder: t('fieldPromptPh'),
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.systemPrompt) || undefined,
									onChange: (e) => set('systemPrompt', e.target.value),
								})
								: h('div', { className: 'af-drawer' },
									h(Field, { label: t('structRole') },
										h('textarea', { className: 'af-textarea af-textarea-sm', value: structParts.role, disabled: busy, onChange: (e) => updateStructPart('role', e.target.value) })),
									h(Field, { label: t('structDuties') },
										h('textarea', { className: 'af-textarea af-textarea-sm', value: structParts.duties, disabled: busy, onChange: (e) => updateStructPart('duties', e.target.value) })),
									h(Field, { label: t('structWorkflow') },
										h('textarea', { className: 'af-textarea af-textarea-sm', value: structParts.workflow, disabled: busy, onChange: (e) => updateStructPart('workflow', e.target.value) })),
									h(Field, { label: t('structOutput') },
										h('textarea', { className: 'af-textarea af-textarea-sm', value: structParts.output, disabled: busy, onChange: (e) => updateStructPart('output', e.target.value) })),
									h(Field, { label: t('structForbidden') },
										h('textarea', { className: 'af-textarea af-textarea-sm', value: structParts.forbidden, disabled: busy, onChange: (e) => updateStructPart('forbidden', e.target.value) })),
								),
							fieldErrors.systemPrompt ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.systemPrompt) : null),
						h('div', { className: 'af-lint-box' },
							h('div', { className: 'af-lint-head' },
								h('span', null, t('linterTitle') + ' · ~' + lint.promptTokens + ' tokens'),
								lint.findings.length === 0
									? h('span', { className: 'af-tag af-tag-success' }, t('linterHealthy'))
									: h('span', { className: 'af-tag af-tag-warn' }, lint.findings.length + ' warning(s)'),
							),
							lint.variables.length > 0 ? h('div', { className: 'af-tools-row' },
								lint.variables.map((v) => h('span', { key: v.name, className: 'af-code-badge' },
									'{{' + v.name + (v.defaultValue !== undefined ? '|' + v.defaultValue : '') + '}}')),
							) : null,
							lint.findings.map((item) => h('div', { key: item.code, className: 'af-lint-item ' + (item.severity === 'warn' ? 'af-lint-warn' : 'af-lint-info') },
								h('span', null, item.message),
								item.quickFixTools
									? h(Button, { small: true, outline: true, disabled: busy, onClick: () => addQuickFixTools(item.quickFixTools) },
										t('quickFix') + ' (' + item.quickFixTools.join(', ') + ')')
									: null,
							)),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, {
								label: t('fieldModel'),
								meta: typeof props.onRefreshModels === 'function'
									? h(Button, { small: true, disabled: busy || refreshingModels, onClick: handleRefreshModels },
										h(Icon, { name: 'refresh', size: 12 }),
										refreshingModels ? t('refreshing') : t('refreshModels'),
									)
									: null,
								hint: t('fieldModelHint'),
							},
								h(OptionSelect, {
									value: draft.model || '',
									options: modelTopOptions,
									groups: modelSelectGroups,
									ariaLabel: t('fieldModel'),
									disabled: busy,
									onChange: handleModelChange,
								})),
							h(Field, {
								label: t('fieldEffort'),
								hint: effortDisabled && !busy ? t('fieldEffortNone') : t('fieldEffortHint'),
							},
								h(OptionSelect, {
									value: draft.reasoningEffort || '',
									options: effortOptions,
									ariaLabel: t('fieldEffort'),
									disabled: effortDisabled,
									onChange: (val) => set('reasoningEffort', val),
								})),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('fieldRuntime'), hint: t('fieldRuntimeHint') },
								h(OptionSelect, {
									value: draft.runtimeContext === 'auto' ? '' : (draft.runtimeContext || ''),
									options: runtimeContextOptions,
									ariaLabel: t('fieldRuntime'),
									disabled: busy,
									onChange: (val) => set('runtimeContext', val),
								})),
							h(Field, { label: t('fieldPersona'), hint: t('fieldPersonaHint') },
								h(OptionSelect, {
									value: draft.personaMode === 'complete' ? '' : (draft.personaMode || ''),
									options: personaModeOptions,
									ariaLabel: t('fieldPersona'),
									disabled: busy,
									onChange: (val) => set('personaMode', val),
								})),
						),
						props.workspaceAvailable ? h(Field, { label: t('fieldScope'), hint: t('fieldScopeHint') },
							h(OptionSelect, {
								value: draft.scope || 'user',
								options: [
									{ value: 'user', label: t('scopeUser'), sub: '' },
									{ value: 'workspace', label: t('scopeWorkspace'), sub: '' },
								],
								ariaLabel: t('fieldScope'),
								disabled: busy,
								onChange: (val) => set('scope', val || 'user'),
							})) : null,
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('fieldTags'), hint: t('fieldTagsHint') },
								h('input', {
									className: 'af-input',
									value: draft.tagsText || '',
									placeholder: t('fieldTagsPh'),
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.tagsText) || undefined,
									onChange: (e) => set('tagsText', e.target.value),
								}),
								fieldErrors.tagsText ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.tagsText) : null),
							h(Field, { label: t('fieldMcp'), hint: t('fieldMcpHint') },
								h('input', {
									className: 'af-input',
									value: draft.mcpText || '',
									placeholder: t('fieldMcpPh'),
									disabled: busy,
									onChange: (e) => set('mcpText', e.target.value),
								}),
								discoveredMcp.length > 0 ? h('div', { className: 'af-tools-row' },
									discoveredMcp.map((srv) => {
										const pressed = selectedMcpList.includes(srv.id)
										return h('button', {
											key: srv.id,
											type: 'button',
											className: 'af-chip-toggle',
											disabled: busy,
											'aria-pressed': pressed,
											onClick: () => toggleMcpServer(srv.id),
										}, pressed ? h(Icon, { name: 'check', size: 12 }) : null, srv.id)
									}),
								) : null),
						),
						h(Field, { label: t('fieldContract'), hint: t('fieldContractHint') },
							h('input', {
								className: 'af-input',
								value: draft.outputContract || '',
								placeholder: t('fieldContractPh'),
								disabled: busy,
								onChange: (e) => set('outputContract', e.target.value),
							})),
						h('div', { className: 'af-field' },
							h('div', { className: 'af-field-head', style: { flexWrap: 'wrap' } },
								h('span', { className: 'af-field-label' }, t('fieldTools', { n: draft.tools.length })),
								h('div', { className: 'af-tool-presets', role: 'group', 'aria-label': 'Tool templates' },
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => pickTools(['read', 'glob', 'grep', 'web_search', 'web_fetch']),
									}, t('tplReadonly')),
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => pickTools(['read', 'write', 'edit', 'glob', 'grep', defaultShellTool]),
									}, t('tplCoding')),
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => set('tools', []),
									}, t('tplClear')),
								),
							),
							h('div', { className: 'af-tool-groups' },
								toolGroups.map((group) => h('div', { key: group.label, className: 'af-tool-group' },
									h('div', { className: 'af-tool-group-label' }, group.label),
									h('div', { className: 'af-tool-group-items', role: 'group', 'aria-label': group.label },
										group.tools.map((tool) => {
											const pressed = draft.tools.includes(tool)
											return h('button', {
												key: tool,
												type: 'button',
												className: 'af-chip-toggle',
												disabled: busy,
												'aria-pressed': pressed,
												onClick: () => toggleTool(tool),
											},
												pressed ? h(Icon, { name: 'check', size: 12 }) : null,
												tool,
											)
										}),
									),
								)),
							),
							h('div', { className: 'af-field-hint' }, t('globGrepHint')),
						),
						h('div', { className: 'af-setting-row' },
							h('div', { className: 'af-setting-main' },
								h('span', { className: 'af-setting-title' }, t('enableRowTitle')),
								h('p', { className: 'af-setting-desc' }, t('enableRowDesc')),
							),
							h(Switch, {
								checked: draft.enabled,
								disabled: busy,
								label: t('enableRowTitle'),
								onChange: () => set('enabled', !draft.enabled),
							}),
						),
						h('div', { className: 'af-editor-footer' },
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, t('cancel')),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save },
								h(Icon, { name: 'check', size: 14 }),
								busy ? t('saving') : t('savePreset'),
							),
						),
					),
				),
			)
		}

		// ── panel.js ─────────────────────────────────────────────
		/** 管理列表行（4.1）。 */
		function PresetRow(props) {
			const p = props.preset
			const busy = props.busy === true
			const [confirming, setConfirming] = useState(false)
			const [error, setError] = useState('')

			const run = async (body, toastText) => {
				props.onBusy?.(true)
				setError('')
				try {
					await api(body)
					setConfirming(false)
					await props.onChanged()
					if (toastText) props.onToast?.(toastText)
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					props.onBusy?.(false)
				}
			}

			const matchedModel = p.model
				? (props.availableModels || []).find((m) => m.value === p.model)
				: null
			const matchedEffort = p.reasoningEffort && matchedModel && matchedModel.reasoningEfforts
				? matchedModel.reasoningEfforts.find((e) => e.id === p.reasoningEffort)
				: null

			const selectMode = props.selectMode === true
			const stats = props.stats
			return h('div', {
				className: 'af-row'
					+ (p.enabled ? '' : ' af-row-disabled')
					+ (selectMode && props.selected ? ' af-row-selected' : ''),
			},
				selectMode
					? h('div', { className: 'af-row-lead' },
						h(Checkbox, {
							checked: props.selected === true,
							disabled: busy,
							label: p.name,
							onChange: () => props.onToggleSelect?.(p.id),
						}),
					)
					: null,
				h('div', { className: 'af-row-main' },
					h('div', { className: 'af-row-title-line' },
						h('button', {
							type: 'button',
							className: 'af-row-hit',
							disabled: busy,
							onClick: () => props.onEdit(p),
						}, p.name),
						h('span', { className: 'af-code-badge' }, p.id),
						p.pinned ? h('span', { className: 'af-tag af-tag-warn' }, t('pinnedTag')) : null,
						h('span', { className: 'af-capsule', title: p.model || t('inheritMainModelFull') },
							h(Icon, { name: 'cpu', size: 12 }),
							matchedModel ? matchedModel.label : (p.model ? p.model : t('inheritMainModel')),
						),
						p.reasoningEffort
							? h('span', { className: 'af-capsule', title: t('effortPrefix') + p.reasoningEffort },
								t('effortPrefix') + (matchedEffort ? matchedEffort.name : p.reasoningEffort))
							: null,
						props.meta && props.meta.scope === 'workspace'
							? h('span', { className: 'af-tag af-tag-accent' },
								props.meta.overridesUser ? t('workspaceOverrideTag') : t('workspaceTag'))
							: null,
						stats && stats.dispatches > 0
							? h('span', { className: 'af-tag' }, t('runsBadge', { n: stats.dispatches, rate: stats.successRate ?? 100 }))
							: null,
						stats && stats.stale
							? h('span', { className: 'af-tag af-tag-warn' }, t('staleTag'))
							: null,
						...(Array.isArray(p.tags) ? p.tags.map((tag) => h('span', { key: 'tag-' + tag, className: 'af-tag' }, '#' + tag)) : []),
						!p.enabled ? h('span', { className: 'af-tag' }, t('disabledTag')) : null,
					),
					h('p', { className: 'af-row-desc' }, p.description),
					h('div', { className: 'af-tools-row' },
						p.tools && p.tools.length > 0
							? p.tools.map((tool) => h('span', { key: tool, className: 'af-tool-tag' }, tool))
							: h('span', { className: 'af-tool-tag af-tool-tag-muted' }, t('pureReasoningTag')),
						...(Array.isArray(p.mcp) ? p.mcp.map((m) => h('span', { key: 'mcp-' + m, className: 'af-tag af-tag-accent' }, 'mcp:' + m)) : []),
					),
					error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				),
				h('div', {
					className: 'af-row-end',
					onClick: (e) => e.stopPropagation(),
					onKeyDown: (e) => {
						if (e.key === 'Escape' && confirming && !busy) {
							e.stopPropagation()
							setConfirming(false)
						}
					},
				},
					h(IconButton, {
						icon: 'star',
						pressed: p.pinned === true,
						disabled: busy,
						label: p.pinned ? t('unpinBtn') : t('pinBtn'),
						onClick: () => run(
							{ action: 'setPinned', id: p.id, pinned: !p.pinned },
							(p.pinned ? t('unpinBtn') : t('pinBtn')) + ': ' + p.name,
						),
					}),
					h(IconButton, {
						icon: 'copy',
						disabled: busy,
						label: t('cloneBtn'),
						onClick: () => props.onClone?.(p),
					}),
					h(Switch, {
						checked: p.enabled,
						disabled: busy,
						label: (p.enabled ? t('disable') : t('enable')) + ' ' + p.name,
						onChange: () => run(
							{ action: 'setEnabled', ids: [p.id], enabled: !p.enabled },
							(p.enabled ? t('disable') : t('enable')) + ': ' + p.name,
						),
					}),
					confirming
						? h(React.Fragment, null,
							h(IconButton, {
								icon: 'check', danger: true, disabled: busy, ariaBusy: busy,
								label: 'Confirm delete ' + p.name,
								onClick: () => run({ action: 'delete', id: p.id }, 'Deleted: ' + p.name),
							}),
							h(IconButton, {
								icon: 'close', disabled: busy,
								label: t('cancel'),
								onClick: () => setConfirming(false),
							}),
						)
						: h(IconButton, {
							icon: 'trash', danger: true, disabled: busy,
							label: 'Delete ' + p.name,
							onClick: () => setConfirming(true),
						}),
				),
			)
		}

		/** 编排模式与策略设置行（4.2）。 */
		function OrchestrationRow(props) {
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const [customDraft, setCustomDraft] = useState(props.customPrompt || '')
			const enabled = props.enabled === true
			const policy = props.policy || 'balanced'
			const unavailable = props.unavailable === true

			useEffect(() => {
				setCustomDraft(props.customPrompt || '')
			}, [props.customPrompt])

			const saveOrch = async (nextEnabled, nextPolicy, nextCustom, toastText) => {
				setBusy(true)
				setError('')
				try {
					await api({
						action: 'setOrchestration',
						enabled: nextEnabled,
						policy: nextPolicy,
						customPrompt: nextCustom,
					})
					await props.onChanged()
					if (toastText) props.onToast?.(toastText)
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const statusClass = busy
				? 'af-tag af-tag-warn'
				: unavailable
					? 'af-tag'
					: enabled
						? 'af-tag af-tag-success'
						: 'af-tag'
			const statusText = busy ? t('orchSaving') : unavailable ? t('orchUnknown') : enabled ? t('orchOn') : t('orchOff')

			const policyOptions = [
				{ value: 'balanced', label: t('policyBalanced'), sub: '' },
				{ value: 'strict-review', label: t('policyStrict'), sub: '' },
				{ value: 'parallel-explore', label: t('policyParallel'), sub: '' },
				{ value: 'custom', label: t('policyCustom'), sub: '' },
			]

			return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
				h('div', { className: 'af-setting-row' },
					h('div', { className: 'af-setting-main' },
						h('div', { className: 'af-setting-title-row' },
							h('span', { className: 'af-setting-title' }, t('orchTitle')),
							h('span', { className: statusClass }, statusText),
						),
						h('p', { className: 'af-setting-desc' }, t('orchDesc')),
						error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
					),
					h(Switch, {
						checked: enabled,
						disabled: busy || props.loading || unavailable,
						label: t('orchTitle'),
						onChange: () => saveOrch(!enabled, policy, customDraft, !enabled ? t('orchToastOn') : t('orchToastOff')),
					}),
				),
				enabled ? h('div', { className: 'af-drawer' },
					h(Field, { label: t('policyLabel') },
						h(OptionSelect, {
							value: policy,
							options: policyOptions,
							ariaLabel: t('policyLabel'),
							disabled: busy || unavailable,
							searchable: false,
							onChange: (nextPolicy) => saveOrch(true, nextPolicy, customDraft, t('savePolicy')),
						}),
					),
					policy === 'custom' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
						h('textarea', {
							className: 'af-textarea af-textarea-sm',
							value: customDraft,
							disabled: busy,
							placeholder: t('policyCustomPh'),
							onChange: (e) => setCustomDraft(e.target.value),
						}),
						h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
							h(Button, {
								small: true, primary: true, disabled: busy,
								onClick: () => saveOrch(true, 'custom', customDraft, t('savePolicy')),
							}, t('savePolicy')),
						),
					) : null,
				) : null,
			)
		}

		/** Preset Pack 导入导出抽屉（安全审计 + 模型重映射）。 */
		function PackDrawer(props) {
			const [rawText, setRawText] = useState('')
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const [inspection, setInspection] = useState(null)
			const [conflictMode, setConflictMode] = useState('rename')
			const [modelMap, setModelMap] = useState({})
			const [stripHighRisk, setStripHighRisk] = useState(false)
			const fileInputRef = useRef(null)

			const availableModels = props.availableModels || []
			const remapOptions = [
				{ value: '', label: t('inheritMainModelFull'), sub: '' },
				...availableModels.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
			]

			const handleExport = async () => {
				setBusy(true)
				setError('')
				try {
					const res = await api({ action: 'exportPack', format: 'json', includeWorkflows: true })
					if (typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
						const blob = new Blob([res.content], { type: 'application/json;charset=utf-8' })
						const href = URL.createObjectURL(blob)
						const a = document.createElement('a')
						a.href = href
						a.download = res.filename || 'agent-presets-pack.json'
						document.body.appendChild(a)
						a.click()
						a.remove()
						URL.revokeObjectURL(href)
					}
					props.onToast?.(t('exportedToast', { file: res.filename || 'pack.json' }))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const handleInspect = async () => {
				setBusy(true)
				setError('')
				setInspection(null)
				try {
					const res = await api({ action: 'inspectImport', content: rawText })
					setInspection(res.inspection)
					const defaults = {}
					for (const m of res.inspection.unavailableModels || []) defaults[m] = ''
					setModelMap(defaults)
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const handleApplyImport = async () => {
				setBusy(true)
				setError('')
				try {
					const res = await api({
						action: 'applyImport',
						content: rawText,
						conflictMode,
						modelMap,
						stripHighRisk,
						importWorkflows: true,
					})
					setInspection(null)
					setRawText('')
					await props.onImported?.()
					props.onToast?.(t('importedToast', { n: (res.imported || []).length, s: (res.skipped || []).length }))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			return h('div', { className: 'af-drawer' },
				h('div', { className: 'af-drawer-head' },
					h('span', { className: 'af-drawer-title' }, t('packTitle')),
					h('div', { className: 'af-dirty-actions' },
						h(Button, { small: true, outline: true, disabled: busy || props.presetCount === 0, onClick: handleExport },
							h(Icon, { name: 'pack', size: 12 }), t('exportJsonBtn')),
						h(Button, { small: true, onClick: props.onClose }, t('collapse')),
					),
				),
				h('input', {
					ref: fileInputRef,
					type: 'file',
					accept: '.json,.md,text/markdown,application/json',
					style: { display: 'none' },
					onChange: (e) => {
						const file = e.target.files && e.target.files[0]
						if (!file) return
						const reader = new FileReader()
						reader.onload = () => { setRawText(String(reader.result || '')); setInspection(null) }
						reader.readAsText(file)
					},
				}),
				h('textarea', {
					className: 'af-textarea af-textarea-sm',
					value: rawText,
					disabled: busy,
					placeholder: t('importPh'),
					onChange: (e) => { setRawText(e.target.value); setInspection(null) },
				}),
				h('div', { className: 'af-drawer-head' },
					h(Button, { small: true, outline: true, disabled: busy, onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('uploadFileBtn')),
					h(Button, { small: true, primary: true, disabled: busy || !rawText.trim(), onClick: handleInspect }, t('inspectBtn')),
				),
				error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				inspection ? h('div', { className: 'af-drawer-list' },
					inspection.securityReport && inspection.securityReport.length > 0 ? h('div', { className: 'af-lint-box' },
						h('div', { className: 'af-lint-head' },
							h('span', { className: 'af-tag af-tag-warn' }, t('securityAuditTitle')),
						),
						inspection.securityReport.map((item) => h('div', { key: item.id, className: 'af-lint-item af-lint-warn' },
							h('span', null, item.name + ' (' + item.id + '): ' + item.flags.join(' / ')),
							h('span', { className: 'af-tag' }, item.risk.toUpperCase()),
						)),
						h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 } },
							h(Checkbox, { checked: stripHighRisk, label: t('stripHighRiskLabel'), onChange: () => setStripHighRisk((v) => !v) }),
							h('span', null, t('stripHighRiskLabel')),
						),
					) : null,
					inspection.unavailableModels && inspection.unavailableModels.length > 0 ? h('div', { className: 'af-lint-box' },
						h('div', { className: 'af-lint-head' }, h('span', null, t('modelRemapTitle'))),
						inspection.unavailableModels.map((missingModel) => h(Field, { key: missingModel, label: missingModel },
							h(OptionSelect, {
								value: modelMap[missingModel] || '',
								options: remapOptions,
								ariaLabel: missingModel,
								onChange: (val) => setModelMap((old) => ({ ...old, [missingModel]: val })),
							}),
						)),
					) : null,
					h('div', { className: 'af-grid-2' },
						h(Field, { label: t('conflictLabel') },
							h(OptionSelect, {
								value: conflictMode,
								searchable: false,
								options: [
									{ value: 'rename', label: t('conflictRename'), sub: '' },
									{ value: 'skip', label: t('conflictSkip'), sub: '' },
									{ value: 'overwrite', label: t('conflictOverwrite'), sub: '' },
								],
								ariaLabel: t('conflictLabel'),
								onChange: setConflictMode,
							}),
						),
						h('div', { style: { display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' } },
							h(Button, { primary: true, disabled: busy, onClick: handleApplyImport },
								t('confirmImportBtn', { n: inspection.presets.length })),
						),
					),
				) : null,
			)
		}

		/** 多智能体编排剧本抽屉（Workflow Playbooks）。 */
		function WorkflowDrawer(props) {
			const [creating, setCreating] = useState(false)
			const [wfId, setWfId] = useState('')
			const [wfName, setWfName] = useState('')
			const [wfDesc, setWfDesc] = useState('')
			const [stagesText, setStagesText] = useState('plan | architect | | 拆解需求与文件边界\nimplement | coder | plan | 按方案完成代码实现\nverify | reviewer,unit-tester | implement | 独立审查并补齐单测')
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')

			const saveWorkflow = async () => {
				setBusy(true)
				setError('')
				try {
					const stages = stagesText
						.split(/\r?\n/)
						.map((line) => line.trim())
						.filter(Boolean)
						.map((line) => {
							const parts = line.split('|').map((s) => s.trim())
							const presets = (parts[1] || '').split(',').map((s) => s.trim()).filter(Boolean)
							const dependsOn = (parts[2] || '').split(',').map((s) => s.trim()).filter(Boolean)
							return {
								id: parts[0] || '',
								presets,
								...(dependsOn.length > 0 ? { dependsOn } : {}),
								goal: parts[3] || '',
							}
						})
					await api({
						action: 'saveWorkflow',
						workflow: { id: wfId.trim(), name: wfName.trim(), description: wfDesc.trim(), stages },
						overwrite: true,
					})
					setCreating(false)
					setWfId('')
					setWfName('')
					setWfDesc('')
					await props.onChanged?.()
					props.onToast?.(t('workflowSavedToast', { name: wfName.trim() || wfId.trim() }))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const deleteWorkflow = async (id) => {
				setBusy(true)
				setError('')
				try {
					await api({ action: 'deleteWorkflow', id })
					await props.onChanged?.()
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const workflows = props.workflows || []
			return h('div', { className: 'af-drawer' },
				h('div', { className: 'af-drawer-head' },
					h('span', { className: 'af-drawer-title' }, t('workflowTitle')),
					h('div', { className: 'af-dirty-actions' },
						h(Button, { small: true, outline: true, disabled: busy, onClick: () => setCreating((v) => !v) },
							h(Icon, { name: 'plus', size: 12 }), t('workflowNew')),
						h(Button, { small: true, onClick: props.onClose }, t('collapse')),
					),
				),
				error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				creating ? h('div', { className: 'af-drawer-list' },
					h('div', { className: 'af-grid-2' },
						h('input', { className: 'af-input', value: wfId, placeholder: t('workflowIdPh'), onChange: (e) => setWfId(e.target.value) }),
						h('input', { className: 'af-input', value: wfName, placeholder: t('workflowNamePh'), onChange: (e) => setWfName(e.target.value) }),
					),
					h('input', { className: 'af-input', value: wfDesc, placeholder: t('workflowDescPh'), onChange: (e) => setWfDesc(e.target.value) }),
					h('textarea', { className: 'af-textarea af-textarea-sm', value: stagesText, placeholder: t('workflowStagesPh'), onChange: (e) => setStagesText(e.target.value) }),
					h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
						h(Button, { small: true, outline: true, disabled: busy, onClick: () => setCreating(false) }, t('cancel')),
						h(Button, { small: true, primary: true, disabled: busy, onClick: saveWorkflow }, t('workflowSaveBtn')),
					),
				) : null,
				workflows.length === 0
					? h('div', { className: 'af-drawer-item-meta' }, t('workflowEmpty'))
					: h('div', { className: 'af-drawer-list' },
						workflows.map((wf) => h('div', { key: wf.id, className: 'af-drawer-item' },
							h('div', { className: 'af-drawer-item-main' },
								h('div', { className: 'af-row-title-line' },
									h('span', { className: 'af-row-name' }, wf.name),
									h('span', { className: 'af-code-badge' }, wf.id),
								),
								h('div', { className: 'af-drawer-item-meta' }, wf.description),
								h('div', { className: 'af-tools-row' },
									(wf.stages || []).map((st) => h('span', { key: st.id, className: 'af-tool-tag' },
										st.id + ': ' + (st.presets || []).join('+'))),
								),
							),
							h(IconButton, { icon: 'trash', danger: true, disabled: busy, label: 'Delete ' + wf.id, onClick: () => deleteWorkflow(wf.id) }),
						)),
					),
			)
		}

		/** 加载骨架屏（6.3）。 */
		function SkeletonList() {
			return h('div', { className: 'af-list', 'aria-busy': true, 'aria-label': 'Loading' },
				[0, 1, 2].map((i) => h('div', { key: i, className: 'af-skeleton-row' },
					h('div', { className: 'af-skeleton-lines' },
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '36%' } }),
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '72%' } }),
					),
					h('div', { className: 'af-skeleton-box af-skeleton-switch' }),
				)),
			)
		}

		/** 精选模板库抽屉（按需导入，不破坏干净安装原则）。 */
		function StarterGallery(props) {
			const starters = props.starters || []
			return h('div', { className: 'af-drawer' },
				h('div', { className: 'af-drawer-head' },
					h('span', { className: 'af-drawer-title' }, t('starterTitle')),
					h('div', { className: 'af-dirty-actions' },
						starters.length > 0 ? h(Button, {
							small: true, primary: true, disabled: props.busy,
							onClick: () => props.onImport(starters.map((s) => s.id)),
						}, t('starterImportAll', { n: starters.length })) : null,
						h(Button, { small: true, onClick: props.onClose }, t('collapse')),
					),
				),
				h('div', { className: 'af-starter-grid' },
					starters.map((tpl) => h('div', { key: tpl.id, className: 'af-starter-card' },
						h('div', { className: 'af-drawer-item-main' },
							h('div', { className: 'af-row-title-line' },
								h('span', { className: 'af-row-name' }, tpl.name),
								h('span', { className: 'af-code-badge' }, tpl.id),
								tpl.category ? h('span', { className: 'af-tag' }, tpl.category) : null,
							),
							h('p', { className: 'af-row-desc' }, tpl.description),
							h('div', { className: 'af-tools-row' },
								tpl.tools && tpl.tools.length > 0
									? tpl.tools.map((tool) => h('span', { key: tool, className: 'af-tool-tag' }, tool))
									: h('span', { className: 'af-tool-tag af-tool-tag-muted' }, t('pureReasoningTag')),
							),
						),
						h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
							h(Button, {
								small: true, outline: true, disabled: props.busy,
								onClick: () => props.onImport([tpl.id]),
							}, h(Icon, { name: 'plus', size: 12 }), t('starterImportOne')),
						),
					)),
				),
			)
		}

		/** 主面板（6.2）。 */
		function Panel() {
			useStyle()
			const [state, setState] = useState({
				loading: true, loaded: false, presets: [], knownTools: [], availableModels: [],
				capabilities: null, starters: [], orchestration: false, orchestrationPolicy: 'balanced',
				customOrchestrationPrompt: '', platform: '', storageMode: 'config', presetMeta: {},
				telemetry: {}, workflows: [], trashCount: 0, workspaceAvailable: false, error: '',
			})
			const [editing, setEditing] = useState(null)
			const [toast, setToast] = useState(null)
			const toastSeqRef = useRef(0)
			const searchInputRef = useRef(null)
			const [selected, setSelected] = useState(() => new Set())
			const [busy, setBusy] = useState(false)
			const [bulkError, setBulkError] = useState('')
			const [bulkConfirming, setBulkConfirming] = useState(false)
			const [selectMode, setSelectMode] = useState(false)
			const [query, setQuery] = useState('')
			const [statusFilter, setStatusFilter] = useState('all')
			const [tagFilter, setTagFilter] = useState('')
			const [galleryOpen, setGalleryOpen] = useState(false)
			const [packOpen, setPackOpen] = useState(false)
			const [workflowOpen, setWorkflowOpen] = useState(false)
			const [trashOpen, setTrashOpen] = useState(false)
			const [trashLoading, setTrashLoading] = useState(false)
			const [trashItems, setTrashItems] = useState([])
			const [trashError, setTrashError] = useState('')

			const showToast = useCallback((text) => {
				toastSeqRef.current += 1
				setToast({ id: toastSeqRef.current, text })
			}, [])

			const clearToast = useCallback((id) => {
				setToast((old) => (old && old.id === id ? null : old))
			}, [])

			const reload = useCallback(async (options) => {
				setState((old) => (old.loaded ? old : { ...old, loading: true }))
				try {
					// GET 严格保持裸路径 /api/agent-presets/presets（不拼 ?query），
					// 完全兼容 DSH connection.fetch 精确路径匹配；强制刷新模型走 POST action。
					if (options && options.refreshModels) {
						const refreshed = await api({ action: 'refreshModels' })
						setState((old) => ({
							...old,
							availableModels: Array.isArray(refreshed.availableModels) ? refreshed.availableModels : old.availableModels,
						}))
						return
					}
					const data = await api()
					const lang = getLang()
					const starters = (data.startersByLang && Array.isArray(data.startersByLang[lang]))
						? data.startersByLang[lang]
						: (Array.isArray(data.starters) ? data.starters : [])
					setState({
						loading: false,
						loaded: true,
						presets: data.presets,
						knownTools: data.knownTools,
						availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
						capabilities: data.capabilities || null,
						starters,
						orchestration: data.orchestration === true,
						orchestrationPolicy: typeof data.orchestrationPolicy === 'string' ? data.orchestrationPolicy : 'balanced',
						customOrchestrationPrompt: typeof data.customOrchestrationPrompt === 'string' ? data.customOrchestrationPrompt : '',
						platform: typeof data.platform === 'string' ? data.platform : '',
						storageMode: typeof data.storageMode === 'string' ? data.storageMode : 'config',
						presetMeta: data.presetMeta && typeof data.presetMeta === 'object' ? data.presetMeta : {},
						telemetry: data.telemetry && typeof data.telemetry === 'object' ? data.telemetry : {},
						workflows: Array.isArray(data.workflows) ? data.workflows : [],
						trashCount: typeof data.trashCount === 'number' ? data.trashCount : 0,
						workspaceAvailable: data.workspaceAvailable === true,
						error: '',
					})
				} catch (err) {
					setState((old) => ({ ...old, loading: false, loaded: true, error: String(err.message || err) }))
				}
			}, [])

			useEffect(() => { reload() }, [reload])

			useEffect(() => {
				const onKey = (e) => {
					if (editing) return
					const tag = document.activeElement && document.activeElement.tagName
					const typing = tag === 'INPUT' || tag === 'TEXTAREA'
					if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
						if (searchInputRef.current) {
							e.preventDefault()
							searchInputRef.current.focus()
						}
					}
				}
				window.addEventListener('keydown', onKey)
				return () => window.removeEventListener('keydown', onKey)
			}, [editing])

			const loadTrash = useCallback(async () => {
				setTrashLoading(true)
				setTrashError('')
				try {
					const res = await api({ action: 'listTrash' })
					setTrashItems(Array.isArray(res.items) ? res.items : [])
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setTrashLoading(false)
				}
			}, [])

			const toggleTrash = useCallback(() => {
				setTrashOpen((old) => {
					const next = !old
					if (next) void loadTrash()
					return next
				})
			}, [loadTrash])

			const restoreTrashItem = useCallback(async (item) => {
				setBusy(true)
				setTrashError('')
				try {
					await api({ action: 'restoreTrash', trashId: item.trashId })
					await reload()
					await loadTrash()
					showToast(t('restoreBtn') + ': ' + (item.name || item.id))
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, loadTrash, showToast])

			const purgeTrashItem = useCallback(async (trashId) => {
				setBusy(true)
				setTrashError('')
				try {
					await api(trashId ? { action: 'purgeTrash', trashId } : { action: 'purgeTrash' })
					await reload()
					await loadTrash()
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, loadTrash])

			const importStarters = useCallback(async (ids) => {
				setBusy(true)
				setBulkError('')
				try {
					const res = await api({ action: 'importStarters', ids, lang: getLang() })
					setGalleryOpen(false)
					await reload()
					showToast(t('starterImportedToast', { n: (res.imported || ids).length }))
				} catch (err) {
					setBulkError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, showToast])

			const allTags = useMemo(() => {
				const set = new Set()
				for (const p of state.presets) {
					for (const tag of p.tags || []) set.add(tag)
				}
				return [...set].sort()
			}, [state.presets])

			const keyword = query.trim().toLowerCase()
			const visiblePresets = useMemo(() => {
				const filtered = state.presets.filter((p) => {
					if (statusFilter === 'enabled' && p.enabled === false) return false
					if (statusFilter === 'disabled' && p.enabled !== false) return false
					if (statusFilter === 'workspace' && (!state.presetMeta[p.id] || state.presetMeta[p.id].scope !== 'workspace')) return false
					if (statusFilter === 'pure' && Array.isArray(p.tools) && p.tools.length > 0) return false
					if (tagFilter && !(p.tags || []).includes(tagFilter)) return false
					if (keyword !== '') {
						return [p.id, p.name, p.description, p.model || '', ...(p.tools || []), ...(p.tags || []), ...(p.mcp || [])]
							.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword))
					}
					return true
				})
				return filtered.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))
			}, [state.presets, state.presetMeta, statusFilter, tagFilter, keyword])

			const selectedIds = visiblePresets.map((p) => p.id).filter((id) => selected.has(id))
			const selectedCount = selectedIds.length
			const allSelected = visiblePresets.length > 0 && selectedCount === visiblePresets.length

			const toggleSelect = useCallback((id) => {
				setBulkConfirming(false)
				setSelected((old) => {
					const next = new Set(old)
					if (next.has(id)) next.delete(id)
					else next.add(id)
					return next
				})
			}, [])

			const toggleSelectAll = useCallback(() => {
				setBulkConfirming(false)
				setSelected((old) => {
					const ids = visiblePresets.map((p) => p.id)
					const all = ids.length > 0 && ids.every((id) => old.has(id))
					if (!all) return new Set([...old, ...ids])
					const next = new Set(old)
					for (const id of ids) next.delete(id)
					return next
				})
			}, [visiblePresets])

			const exitSelectMode = useCallback(() => {
				setBulkConfirming(false)
				setBulkError('')
				setSelected(new Set())
				setSelectMode(false)
			}, [])

			const runBulk = useCallback(async (body, toastText) => {
				setBusy(true)
				setBulkError('')
				try {
					await api(body)
					setBulkConfirming(false)
					setSelected(new Set())
					await reload()
					if (toastText) showToast(toastText)
				} catch (err) {
					setBulkError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, showToast])

			const toastNode = h(Toast, { toast, onDone: clearToast })

			if (editing) {
				const editMeta = editing.isNew ? null : state.presetMeta[editing.id]
				return h(React.Fragment, null,
					h(Editor, {
						initial: editing,
						existingIds: state.presets.map((p) => p.id),
						knownTools: state.knownTools,
						availableModels: state.availableModels,
						capabilities: state.capabilities,
						platform: state.platform,
						storageMode: state.storageMode,
						workspaceAvailable: state.workspaceAvailable,
						historyCount: editMeta && typeof editMeta.historyCount === 'number' ? editMeta.historyCount : 0,
						onRefreshModels: () => reload({ refreshModels: true }),
						onCancel: () => setEditing(null),
						onSaved: async (savedName) => {
							setEditing(null)
							await reload()
							showToast(t('savedToast', { name: savedName }))
						},
					}),
					toastNode,
				)
			}

			const enabledCount = state.presets.filter((p) => p.enabled !== false).length
			const existingIds = state.presets.map((p) => p.id)
			const createPreset = () => setEditing(blankDraft(existingIds))
			const hasWorkspacePresets = state.presets.some((p) => state.presetMeta[p.id] && state.presetMeta[p.id].scope === 'workspace')

			return h('div', { className: 'af-shell' },
				toastNode,
				h('div', { className: 'af-container' },
					h('div', { className: 'af-header' },
						h('div', { className: 'af-header-left' },
							h('div', { className: 'af-title-row' },
								h('h1', { className: 'af-title' }, t('pageTitle')),
								!state.loading && !state.error
									? h('span', { className: 'af-tag af-tag-accent' }, t('countSummary', { total: state.presets.length, enabled: enabledCount }))
									: null,
								state.storageMode === 'files'
									? h('span', { className: 'af-tag af-tag-success' }, t('hotStoreBadge'))
									: null,
							),
							h('p', { className: 'af-subtitle' }, t('pageSubtitle')),
						),
						h('div', { className: 'af-header-actions' },
							state.storageMode === 'files' && state.trashCount > 0
								? h(IconButton, {
									icon: 'history',
									pressed: trashOpen,
									disabled: state.loading || busy,
									label: t('trashBtn', { n: state.trashCount }),
									onClick: toggleTrash,
								})
								: null,
							h(IconButton, {
								icon: 'workflow',
								pressed: workflowOpen,
								disabled: state.loading || Boolean(state.error),
								label: t('workflowBtn') + (state.workflows.length > 0 ? ' (' + state.workflows.length + ')' : ''),
								onClick: () => setWorkflowOpen((v) => !v),
							}),
							h(IconButton, {
								icon: 'pack',
								pressed: packOpen,
								disabled: state.loading || Boolean(state.error),
								label: t('packBtn'),
								onClick: () => setPackOpen((v) => !v),
							}),
							h(IconButton, {
								icon: 'sparkles',
								pressed: galleryOpen,
								disabled: state.loading || Boolean(state.error),
								label: t('starterGallery'),
								onClick: () => setGalleryOpen((v) => !v),
							}),
							h(Button, {
								primary: true,
								disabled: state.loading || Boolean(state.error),
								onClick: createPreset,
							},
								h(Icon, { name: 'plus', size: 14 }),
								t('newPreset'),
							),
						),
					),
					packOpen ? h(PackDrawer, {
						availableModels: state.availableModels,
						presetCount: state.presets.length,
						onImported: reload,
						onToast: showToast,
						onClose: () => setPackOpen(false),
					}) : null,
					workflowOpen ? h(WorkflowDrawer, {
						workflows: state.workflows,
						onChanged: reload,
						onToast: showToast,
						onClose: () => setWorkflowOpen(false),
					}) : null,
					galleryOpen ? h(StarterGallery, {
						starters: state.starters,
						busy,
						onImport: importStarters,
						onClose: () => setGalleryOpen(false),
					}) : null,
					trashOpen ? h('div', { className: 'af-drawer' },
						h('div', { className: 'af-drawer-head' },
							h('span', { className: 'af-drawer-title' }, t('trashTitle')),
							h('div', { className: 'af-dirty-actions' },
								trashItems.length > 0
									? h(Button, { small: true, dangerGhost: true, disabled: busy, onClick: () => purgeTrashItem() }, t('purgeAll'))
									: null,
								h(Button, { small: true, onClick: () => setTrashOpen(false) }, t('collapse')),
							),
						),
						trashError ? h('div', { className: 'af-inline-error', role: 'alert' }, trashError) : null,
						trashLoading
							? h('div', { className: 'af-drawer-item-meta' }, '…')
							: trashItems.length === 0
								? h('div', { className: 'af-drawer-item-meta' }, t('trashEmpty'))
								: h('div', { className: 'af-drawer-list' },
									trashItems.map((item) => h('div', { key: item.trashId, className: 'af-drawer-item' },
										h('div', { className: 'af-drawer-item-main' },
											h('div', { className: 'af-row-title-line' },
												h('span', { className: 'af-row-name' }, item.name),
												h('span', { className: 'af-code-badge' }, item.id),
												item.scope === 'workspace' ? h('span', { className: 'af-tag af-tag-accent' }, t('workspaceTag')) : null,
											),
											h('div', { className: 'af-drawer-item-meta' },
												item.deletedAt.replace('T', ' ').slice(0, 19) + (item.description ? ' · ' + item.description : '')),
										),
										h('div', { className: 'af-dirty-actions' },
											h(Button, { small: true, outline: true, disabled: busy, onClick: () => restoreTrashItem(item) }, t('restoreBtn')),
											h(IconButton, { icon: 'trash', danger: true, disabled: busy, label: 'Purge', onClick: () => purgeTrashItem(item.trashId) }),
										),
									)),
								),
					) : null,
					h(OrchestrationRow, {
						enabled: state.orchestration,
						policy: state.orchestrationPolicy,
						customPrompt: state.customOrchestrationPrompt,
						loading: state.loading,
						unavailable: Boolean(state.error),
						onChanged: reload,
						onToast: showToast,
					}),
					state.error ? h('div', { className: 'af-alert', role: 'alert' },
						h('div', { className: 'af-alert-body' },
							h(Icon, { name: 'alert', size: 15 }),
							h('span', null, state.error),
						),
						h(Button, { outline: true, small: true, disabled: state.loading, onClick: () => reload() },
							h(Icon, { name: 'refresh', size: 13 }),
							t('retry'),
						),
					) : null,
					!state.loaded && state.loading
						? h(SkeletonList)
						: state.error && state.presets.length === 0
							? null
							: !state.error && state.presets.length === 0
								? h('div', { className: 'af-empty' },
									h('p', { className: 'af-empty-text' }, t('emptyText')),
									h('div', { className: 'af-empty-actions' },
										h(Button, { primary: true, onClick: createPreset },
											h(Icon, { name: 'plus', size: 14 }),
											t('newPreset'),
										),
										h(Button, { outline: true, onClick: () => setGalleryOpen(true) },
											h(Icon, { name: 'sparkles', size: 14 }),
											t('starterGallery'),
										),
									),
								)
								: h('div', null,
								state.presets.length > 0
									? h('div', { className: 'af-section-head' },
										selectMode
											? h('div', { className: 'af-section-left' },
												h(Checkbox, {
													checked: allSelected,
													mixed: selectedCount > 0 && !allSelected,
													disabled: busy,
													label: t('selectAll'),
													title: allSelected ? t('unselectAll') : t('selectAll'),
													onChange: toggleSelectAll,
												}),
												h('h2', { className: 'af-section-title' }, t('sectionTitle')),
											)
											: h('h2', { className: 'af-section-title' }, t('sectionTitle')),
										h('div', { className: 'af-search' },
											h(Icon, { name: 'search', size: 13 }),
											h('input', {
												ref: searchInputRef,
												type: 'search',
												className: 'af-search-input',
												value: query,
												placeholder: t('searchPlaceholder'),
												'aria-label': t('searchPlaceholder'),
												disabled: busy,
												onChange: (e) => setQuery(e.target.value),
											}),
											query !== ''
												? h('button', {
													type: 'button',
													className: 'af-search-clear',
													'aria-label': t('clearSearch'),
													onClick: () => setQuery(''),
												}, h(Icon, { name: 'close', size: 11 }))
												: null,
										),
										h(IconButton, {
											icon: 'selectAll',
											label: selectMode ? t('exitBulkSelect') : t('bulkSelect'),
											pressed: selectMode,
											disabled: busy,
											onClick: () => (selectMode ? exitSelectMode() : setSelectMode(true)),
										}),
									)
									: null,
								state.presets.length > 0 ? h('div', { className: 'af-filter-row', role: 'group', 'aria-label': 'Filters' },
									[
										{ id: 'all', label: t('filterAll') },
										{ id: 'enabled', label: t('filterEnabled') },
										{ id: 'disabled', label: t('filterDisabled') },
										...(hasWorkspacePresets ? [{ id: 'workspace', label: t('filterWorkspace') }] : []),
										{ id: 'pure', label: t('filterPure') },
									].map((item) => h('button', {
										key: item.id,
										type: 'button',
										className: 'af-filter-pill',
										'aria-pressed': statusFilter === item.id,
										onClick: () => setStatusFilter(item.id),
									}, item.label)),
									allTags.map((tag) => h('button', {
										key: 'tag-' + tag,
										type: 'button',
										className: 'af-filter-pill',
										'aria-pressed': tagFilter === tag,
										onClick: () => setTagFilter((old) => (old === tag ? '' : tag)),
									}, '#' + tag)),
								) : null,
								selectMode && selectedCount > 0
									? h('div', { className: 'af-bulk-bar' },
										h('span', { className: 'af-bulk-bar-text' },
											bulkConfirming
												? t(state.storageMode === 'files' ? 'bulkDeleteConfirm' : 'bulkDeleteConfirmLegacy', { n: selectedCount })
												: t('bulkSelected', { n: selectedCount })),
										bulkConfirming
											? h('div', { className: 'af-bulk-actions' },
												h(IconButton, {
													icon: 'check', danger: true, disabled: busy, ariaBusy: busy,
													label: 'Confirm bulk delete',
													onClick: () => runBulk({ action: 'delete', ids: selectedIds }, 'Deleted ' + selectedCount),
												}),
												h(IconButton, {
													icon: 'close', disabled: busy,
													label: t('cancel'),
													onClick: () => setBulkConfirming(false),
												}),
											)
											: h('div', { className: 'af-bulk-actions' },
												h(Button, {
													small: true, outline: true, disabled: busy,
													onClick: () => runBulk({ action: 'setEnabled', ids: selectedIds, enabled: true }, t('enable') + ' ' + selectedCount),
												}, t('enable')),
												h(Button, {
													small: true, outline: true, disabled: busy,
													onClick: () => runBulk({ action: 'setEnabled', ids: selectedIds, enabled: false }, t('disable') + ' ' + selectedCount),
												}, t('disable')),
												h(IconButton, {
													icon: 'trash', danger: true, disabled: busy,
													label: 'Delete selected',
													onClick: () => setBulkConfirming(true),
												}),
												h(Button, { small: true, disabled: busy, onClick: exitSelectMode }, t('exitBulk')),
											),
									)
									: null,
								bulkError ? h('div', { className: 'af-inline-error', role: 'alert' }, bulkError) : null,
								visiblePresets.length === 0
									? h('div', { className: 'af-empty-search' },
										h('p', { className: 'af-empty-text' },
											query.trim() !== ''
												? t('noSearchMatch', { q: query.trim() })
												: t('noFilterMatch')),
										h(Button, {
											outline: true, small: true,
											onClick: () => { setQuery(''); setStatusFilter('all'); setTagFilter('') },
										}, query.trim() !== '' ? t('clearSearch') : t('resetFilters')),
									)
									: h('div', { className: 'af-list' },
										visiblePresets.map((p) => h(PresetRow, {
											key: p.id, preset: p,
											meta: state.presetMeta[p.id],
											stats: state.telemetry[p.id],
											availableModels: state.availableModels,
											busy,
											selectMode,
											selected: selected.has(p.id),
											onToggleSelect: toggleSelect,
											onBusy: setBusy,
											onClone: (preset) => {
												setEditing(clonePresetToDraft(preset, existingIds, state.presetMeta[preset.id]))
												showToast(t('cloneToast', { name: preset.name }))
											},
											onEdit: (preset) => setEditing({
												...preset,
												model: preset.model || '',
												reasoningEffort: preset.reasoningEffort || '',
												runtimeContext: preset.runtimeContext || '',
												personaMode: preset.personaMode || '',
												tagsText: Array.isArray(preset.tags) ? preset.tags.join(', ') : '',
												mcpText: Array.isArray(preset.mcp) ? preset.mcp.join(', ') : '',
												outputContract: preset.outputContract || '',
												scope: (state.presetMeta[preset.id] && state.presetMeta[preset.id].scope) || 'user',
												tools: preset.tools || [],
												isNew: false,
											}),
											onChanged: reload,
											onToast: showToast,
										})),
									),
							),
				),
			)
		}

		return {
			inject: ['slots'],
			apply(ctx) {
				try {
					activeLocaleService = (typeof ctx.get === 'function' ? ctx.get('locale') : null) || null
				} catch {
					activeLocaleService = null
				}
				ctx.slots.inject('sidebar.panellist', () =>
					ctx.slots.register({
						name: 'sidebar.panellist', id: 'agent-presets', order: 30,
						label: () => t('sidebarLabel'),
					}, PresetsIcon))
				ctx.slots.inject('main', () =>
					ctx.slots.register({ name: 'main', key: 'agent-presets' }, Panel))
			},
		}
	},
})
