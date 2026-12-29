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
		let lastLangRaw
		let lastLangVal = 'zh'

		function getLang() {
			try {
				const svc = activeLocaleService
				const fromService = svc && (
					(typeof svc.current === 'function' ? svc.current() : svc.current)
					|| svc.locale
					|| svc.language
				)
				const raw = fromService
					|| (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang)
					|| (typeof navigator !== 'undefined' && navigator.language)
					|| 'zh'
				if (raw === lastLangRaw) return lastLangVal
				lastLangRaw = raw
				const s = typeof raw === 'string' ? raw : String(raw)
				const c0 = s.charCodeAt(0)
				const c1 = s.charCodeAt(1)
				lastLangVal = (c0 === 101 || c0 === 69) && (c1 === 110 || c1 === 78) ? 'en' : 'zh'
				return lastLangVal
			} catch {
				return 'zh'
			}
		}

		const I18N = {
			zh: {
				sidebarLabel: '智能体预设',
				pageTitle: '智能体预设',
				pageSubtitle: '把常用子智能体与固定协作团队存成可复用模板，主会话一键派发并实时生效。',
				tabPresets: '子智能体',
				tabTeams: '预设团队',
				newPreset: '新建预设',
				newTeam: '新建团队',
				packBtn: '导入 / 导出',
				trashBtn: '回收站（{n}）',
				orchLabel: '主动派单',
				orchTooltip: '默认关闭（仅在点名或独立专项任务时派发）。开启后，遇到复杂任务主会话会更积极地拆给你的预设和团队，不自己硬扛。',
				orchToastOn: '已开启主动派单',
				orchToastOff: '已关闭主动派单',
				retry: '重试',
				filterAll: '全部',
				filterEnabled: '已启用',
				filterDisabled: '已停用',
				searchPresetsPh: '搜索子智能体',
				searchTeamsPh: '搜索预设团队',
				clearSearch: '清空搜索',
				bulkSelect: '批量选择',
				exitBulkSelect: '退出批量',
				selectAll: '全选',
				unselectAll: '取消全选',
				bulkSelected: '已选 {n} 项',
				enable: '启用',
				disable: '停用',
				deleteBtn: '删除',
				confirmDelete: '确认删除',
				cancel: '取消',
				close: '关闭',
				savePreset: '保存预设',
				saveTeam: '保存团队',
				saving: '保存中…',
				backToList: '返回',
				emptyPresets: '还没有子智能体预设。新建第一个常用角色，或直接导入已有预设包。',
				emptyTeams: '还没有预设团队。把已有的子智能体预设拉进同一个团队，对话里一句话即可召唤全队。',
				emptyTeamsNeedPresets: '先创建至少 1 个子智能体预设，就能在这里点选拉人组队。',
				goCreatePreset: '去新建子智能体',
				noSearchMatch: '没有找到匹配「{q}」的条目。',
				noFilterMatch: '当前筛选条件下没有条目。',
				resetFilters: '重置筛选',
				inheritMainModel: '继承主模型',
				inheritMainModelFull: '继承主会话模型（默认）',
				effortPrefix: '思考 ',
				pureReasoningMeta: '纯推理',
				toolsCountMeta: '{n} 工具',
				skillsCountMeta: '{n} Skill',
				mcpCountMeta: '{n} MCP',
				disabledTag: '已停用',
				workspaceMeta: '项目级',
				workspaceOverrideMeta: '项目覆盖',
				cloneBtn: '复制',
				cloneToast: '已基于「{name}」创建副本草稿',
				deletedToast: '已删除：{name}',
				bulkDeletedToast: '已删除 {n} 项',
				enabledToast: '已启用：{name}',
				disabledToast: '已停用：{name}',
				createPresetTitle: '新建子智能体',
				editPresetTitle: '编辑：{name}',
				createTeamTitle: '新建预设团队',
				editTeamTitle: '编辑团队：{name}',
				dirtyTitle: '放弃未保存的修改？',
				dirtyDesc: '返回列表将丢失当前表单中尚未保存的更改。',
				keepEditing: '继续编辑',
				discardChanges: '放弃修改',
				deletePresetTitle: '删除预设「{name}」？',
				deletePresetDescFiles: '删除后预设会移入回收站，可随时恢复。',
				deletePresetDescLegacy: '删除后无法恢复，请确认操作。',
				deletePresetTeamWarn: '注意：该预设正被以下预设团队引用，删除后对应团队会标黄提示成员缺失：{teams}',
				deleteTeamTitle: '删除预设团队「{name}」？',
				deleteTeamDescFiles: '删除后团队会移入回收站，成员对应的子智能体预设不会被删除。',
				deleteTeamDescLegacy: '删除后无法恢复；成员对应的子智能体预设不会被删除。',
				bulkDeleteTitle: '删除选中的 {n} 项？',
				bulkDeleteDescFiles: '删除的条目将移入回收站，可随时恢复。',
				bulkDeleteDescLegacy: '删除后无法恢复，请确认操作。',
				fieldName: '显示名称',
				fieldNamePh: '例如 代码审查员',
				fieldId: '预设 ID',
				fieldIdHintNew: '主会话凭此 ID 派活，仅含小写字母、数字和连字符。',
				fieldIdHintEdit: '修改 ID 会自动同步更新引用它的预设团队。',
				slugFromName: '按名称生成',
				fieldDesc: '用途说明',
				fieldDescHint: '给主模型看的一句话说明，决定什么时候派发给它。',
				fieldDescPh: '例如：只读审查代码改动，重点排查逻辑漏洞与安全隐患',
				fieldPrompt: '系统提示词',
				fieldPromptPh: '你是……。职责：……。输出格式：……。边界：……。',
				fieldModel: '指定模型',
				fieldModelHint: '留空默认继承主会话模型。',
				refreshModels: '刷新',
				refreshing: '刷新中…',
				fieldEffort: '思考强度',
				fieldEffortDefault: '跟随默认',
				fieldEffortNone: '当前模型未提供可选思考强度。',
				fieldEffortHint: '留空跟随模型或主会话默认设置。',
				fieldTools: '工具白名单（已选 {n} 项）',
				tplReadonly: '只读搜集',
				tplCoding: '代码开发',
				tplClear: '纯推理',
				globGrepHint: 'glob 与 grep 共用同一插件，选其一两者同时生效。',
				fieldMcp: 'MCP 白名单',
				fieldMcpHint: '勾选已发现的 MCP Server 或输入名称（逗号分隔），留空不额外授权。',
				fieldMcpPh: '例如：github, context7',
				fieldMcpEmpty: '未检测到已启用的 MCP Server，仍可手动输入名称或前缀。',
				fieldSkills: '使用 Skill（.dsh/skills/*/SKILL.md）',
				fieldSkillsHint: '仅扫描当前项目与全局 .dsh/skills 下的技能，勾选后启动子智能体时自动按所选方式加载。',
				fieldSkillsEmpty: '未在 .dsh/skills/*/SKILL.md 中发现本地技能。',
				skillsModeLabel: '技能加载方式',
				skillsModeInline: '内联注入（默认，最稳）',
				skillsModeProgressive: '渐进式按需加载（省 token）',
				skillsModeHintInline: '启动时直接将已选 SKILL.md 正文拼入系统提示词，遵从率最稳。',
				skillsModeHintProgressive: '仅注入精选元数据目录，子智能体按需调用 load_preset_skill 读取正文（严格白名单只读，上限 64KB）。',
				teamWriteScopesPh: '咨询性写范围（非文件锁，逗号分隔，如 src/auth, test/auth）',
				teamWriteScopesHint: '咨询性写范围声明，非文件锁；仅用于并行写冲突告警。',
				teamMemberSourceDrifted: '源预设已更新（{fields}）',
				teamMemberSourceDriftedSimple: '源预设已更新',
				teamMemberSyncBtn: '同步源预设',
				teamMemberSyncedToast: '已同步成员「{name}」',
				teamDriftedBadge: '源有更新（{n}）',
				fieldScope: '存储位置',
				fieldScopeHint: '项目级保存在当前仓库 .dsh/ 目录，可提交 Git 共享。',
				scopeUser: '全局（当前 Profile）',
				scopeWorkspace: '当前项目（.dsh/，可提交 Git）',
				enablePresetTitle: '启用此预设',
				enablePresetDesc: '停用后主会话清单中不再出现，也无法被派发。',
				enableTeamTitle: '启用此团队',
				enableTeamDesc: '停用后主会话无法通过 dispatch_preset_team 派发此团队。',
				teamNameLabel: '团队名称',
				teamNamePh: '例如 发版评审团',
				teamIdLabel: '团队 ID',
				teamIdHint: '主会话凭此 ID 一键拉起整支团队。',
				teamDescLabel: '适用场景',
				teamDescPh: '例如：发版前并行检查代码质量、安全隐患与单测覆盖',
				teamModeLabel: '协作方式',
				teamModeParallel: '同时并行',
				teamModeStaged: '分阶段 1-2-3',
				teamModeHintParallel: '所有成员一键并行拉起，最适合配合 DSH 原生智能体团队自由协作。',
				teamModeHintStaged: '按阶段顺序分波次推进，同一阶段内的成员自动并行。',
				teamNotesLabel: '团队协作说明（可选）',
				teamNotesPh: '例如：所有成员完成后汇总阻断项，未修复前禁止放行。',
				teamPoolTitle: '已有子智能体（点选加入）',
				teamPoolSearchPh: '过滤已有预设',
				teamPoolEmpty: '暂无可用预设，请先新建子智能体。',
				teamPoolAddedCount: '已在队 ×{n}',
				teamAddBtn: '加入',
				teamRosterTitle: '团队编成（{n} 名成员）',
				teamRosterEmpty: '从左侧点选已有子智能体加入此团队。',
				teamStageTitle: '阶段 {n}',
				teamStageParallelHint: '{n} 人并行',
				teamAddStage: '新增阶段',
				teamAliasPh: '队内称呼（可选，同角色多开时区分）',
				teamRolePh: '队内分工（可选，例如：负责只读审查逻辑与安全）',
				teamMoveUp: '上移',
				teamMoveDown: '下移',
				teamRemoveMember: '移除成员',
				teamMemberMissing: '原预设已删除',
				teamMemberDisabled: '原预设已停用',
				teamDegradedBadge: '成员异常（{n}）',
				teamExportBtn: '导出团队包',
				teamModeTagParallel: '并行 · {n} 人',
						teamModeTagStaged: '{s} 阶段 · {n} 人',
				teamNewMember: '新建成员',
				teamDeleteStage: '删除阶段',
				teamDeleteStageHasMembers: '该阶段还有成员，不能删除',
				teamMemberEditTitle: '编辑成员',
				teamMemberEditBtn: '编辑',
				teamMemberSaveAsPreset: '另存为子智能体',
				teamMemberSavedAsPreset: '已另存为子智能体「{name}」',
				teamMemberName: '成员名称',
				teamMemberNamePh: '例如 代码审查员',
				teamMemberTools: '成员工具白名单',
				teamMemberToolsHint: '仅影响此内嵌成员',
				teamMemberSaveBtn: '保存成员',
				teamMemberDegraded: '成员信息不完整',
				teamMemberRemoveBtn: '移除',
				savedPresetToast: '已保存预设「{name}」',
				savedTeamToast: '已保存团队「{name}」',
				packTitle: '导入 / 导出预设包',
				exportAllBtn: '导出全部（JSON）',
				uploadFileBtn: '选择 .json / .md 文件',
				importPh: '粘贴预设包 JSON 或单个 Markdown（---）预设/团队全文…',
				inspectBtn: '预检内容',
				confirmImportBtn: '确认导入',
				conflictLabel: '重名冲突策略',
				conflictRename: '自动重命名（安全）',
				conflictSkip: '跳过已有 ID',
				conflictOverwrite: '覆盖已有项',
				stripHighRiskLabel: '安全降权：剥离导入预设里的终端、写入与 MCP 权限',
				securityAuditTitle: '高风险权限提醒：请确认来源可信后再导入',
				modelRemapTitle: '本机模型重映射',
				packSummary: '检出 {p} 个子智能体、{t} 个预设团队',
				importedToast: '导入完成：预设 {p} 个，团队 {t} 个',
				exportedToast: '已导出：{file}',
				trashTitle: '回收站',
				trashEmpty: '回收站是空的。',
				trashKindPreset: '预设',
				trashKindTeam: '团队',
				purgeAll: '清空回收站',
				restoreBtn: '恢复',
				restoredToast: '已恢复：{name}',
				purgedToast: '已清空回收站',
				selectSearchPh: '筛选选项…',
				noOptionsMatch: '无匹配项',
				errName: '请填写显示名称',
				errId: '请填写 ID',
				errIdFormat: '需以小写字母开头，仅含小写字母、数字或连字符',
				errDesc: '请填写说明',
				errPrompt: '请填写系统提示词',
				errTeamMembers: '请至少从左侧加入 1 名子智能体成员',
				groupFs: '文件读写',
				groupSearch: '代码搜索',
				groupWeb: '联网搜集',
				groupShell: '终端执行',
				groupTodo: '任务清单',
				groupOther: '其他',
				composerBtnLabel: '点将：召唤子智能体或预设团队',
				composerEmptyPresets: '暂无已启用的子智能体预设',
				composerEmptyTeams: '暂无已启用的预设团队',
				composerPresetPrefix: '请派发子智能体「{name}」（{id}）处理以下任务：',
				composerTeamPrefix: '请调用预设团队「{name}」（{id}）协作处理以下任务：',
				composerInsertedToast: '已填入召唤指令：{name}',
				composerCopiedToast: '已复制召唤指令（Ctrl+V 粘贴）：{name}',
				composerKbdHint: '↑↓ 选 · 回车填入 · Tab 切换',
				bulkEditModelBtn: '换模型 / 思考',
				bulkEditTitle: '批量修改模型与思考强度（已选 {n} 项）',
				bulkKeepUnchanged: '保持原样不修改',
				bulkEffortInherit: '清空（跟随默认）',
				bulkApplyBtn: '应用到 {n} 项',
				bulkPatchedToast: '已批量更新 {n} 项预设',
				bulkPatchNoChange: '请至少修改模型或思考强度其中一项',
				starterBtn: '模板库',
				starterOpenBtn: '从模板库导入',
				starterTitle: '模板库 · 精选子智能体模板',
				starterSearchPh: '搜索模板名称、ID、说明、分类或标签',
				starterCatLabel: '分类',
				starterCatAll: '全部分类',
				starterHideImported: '隐藏已导入',
				starterImportedTag: '已导入',
				starterEmpty: '没有匹配的模板。',
				starterEmptyAll: '模板库暂无可用模板。',
				starterRiskSafe: '纯推理 / 只读',
				starterRiskWrite: '可写文件',
				starterRiskHigh: '终端 / 联网',
				starterRiskOther: '其他权限',
				starterPreviewEmpty: '点击左侧模板查看详情。',
				starterToolsLabel: '工具白名单',
				starterRuntimeLabel: '运行时上下文',
				starterRuntimeAuto: '自动注入',
				starterRuntimeAlways: '始终注入',
				starterRuntimeNever: '不注入',
				starterEffortCleared: '导入时清空',
				starterSelectOne: '选择模板「{name}」',
				starterScopeLabel: '落盘位置',
				starterScopeUser: '全局',
				starterScopeWorkspace: '当前项目',
				starterScopeUnavailable: '当前环境不支持项目级存储，只能保存到全局。',
				starterEffortLabel: '推理档位',
				starterEffortKeep: '保留模板档位',
				starterEffortInherit: '继承宿主默认',
				starterEffortHint: '继承会清空模板自带的推理档位，兼容不支持该参数的第三方 OpenAI 网关。',
				starterConflictLabel: 'ID 冲突时',
				starterConflictSkip: '跳过',
				starterConflictCopy: '另存副本',
				starterImportBtn: '导入所选（{n}）',
				starterDilutionHint: '启用中的预设将达 {total} 个（建议不超过 12 个）。预设越多，主会话越难判断该派给谁，建议只导入眼下需要的。',
				starterImportedToast: '模板导入完成：成功 {p} 个，跳过 {s} 个',
				starterTabLabel: '模板库类型',
				starterTabPresets: '精选预设（{n}）',
				starterTabTeams: '预设团队（{n}）',
				starterTeamModeLabel: '协作模式',
				starterTeamModeParallel: '并行',
				starterTeamModeStaged: '分阶段',
				starterTeamMemberCount: '{n} 名成员',
				starterTeamMembersLabel: '成员（{n}）',
				starterTeamStageLabel: '第 {n} 波',
				starterTeamMissingTag: '待补齐',
				starterTeamAutoFill: '导入时将自动补齐 {missing} 个缺失子智能体，复用 {reused} 个现有预设。',
				starterTeamEmpty: '没有匹配的团队模板。',
				starterTeamEmptyAll: '模板库暂无可用团队模板。',
				starterTeamPreviewEmpty: '点击左侧团队模板查看详情。',
				starterTeamSelectOne: '选择团队模板「{name}」',
				starterTeamImportBtn: '导入所选团队（{n}）',
				starterTeamImportedToast: '团队导入完成：成功 {p} 个，跳过 {s} 个',
				starterTeamOpenBtn: '从模板库导入团队',
				settingsBtn: '插件设置',
				settingsTitle: '插件设置',
				settingsSave: '保存设置',
				settingsSavedToast: '设置已保存',
				settingsSectionBehavior: '派单与使用习惯',
				settingsSectionDefaults: '新建预设默认值',
				settingsSectionStats: '使用统计',
				settingsSectionStorage: '存储与目录',
				settingsDefaultScope: '默认保存位置',
				settingsDefaultScopeHint: '新建子智能体时默认选中的保存位置。',
				settingsDefaultModel: '新预设默认模型',
				settingsDefaultEffort: '新预设默认思考强度',
				settingsShowUsage: '在列表显示使用次数',
				settingsShowUsageHint: '展示每个预设的派发次数和长期未用标记，方便清理吃灰预设。',
				settingsProjectRecent: '按当前项目记住常用预设',
				settingsProjectRecentHint: '开启后，不同项目的聊天框快捷点将会各自记住该项目的常用预设。',
				settingsStatsSummary: '已记录 {n} 次派发',
				settingsStatsClear: '清空统计',
				settingsStatsClearedToast: '使用统计已清空',
				settingsStorageModeLabel: '当前存储模式',
				settingsUserDirLabel: '全局预设目录',
				settingsWorkspaceDirLabel: '当前项目目录',
				settingsNotAvailable: '未挂载',
				settingsCopyPath: '复制路径',
				settingsPathCopied: '路径已复制',
				sortLabel: '排序方式',
				sortDefault: '默认',
				sortMostUsed: '最常用',
				sortRecent: '最近使用',
				usageCount: '已用 {n} 次',
				usageStale: '30天未用',
				usageLowRate: '成功率 {r}%',
				teamCloneBtn: '复制团队',
				teamCloneToast: '已基于「{name}」创建团队副本草稿',
				bulkPatchedTeamsToast: '已批量更新 {n} 个团队的成员模型',
				starterSyncTime: '云端模板同步时间：{time}',
				starterSyncNever: '尚未同步云端模板',
				starterRefresh: '刷新云端模板',
				starterRetry: '重试',
				starterCloudError: '云端模板加载失败：{msg}',
				starterImportNowBtn: '立即导入此模板',
				starterToolCompatWarning: '部分模板工具当前宿主不支持，已自动忽略：{tools}',
				settingsTemplateSourceLabel: '云端模板源 URL',
				settingsTemplateSourceHint: '留空使用默认 GitHub Raw / jsDelivr 镜像源。',
				settingsTemplateSourcePh: 'https://raw.githubusercontent.com/KeyboardPrince/dsh-agent-presets/main/templates/catalog.json',
				workspaceBadge: '本项目',
				modelEffortsTag: '档位: {list}',
				modelEffortsNoneTag: '无思考档位',
				fieldEffortSupported: '该模型支持档位：{list}',
				fieldEffortSupportedDef: '该模型支持档位：{list}（默认 {def}）',
				fieldEffortInheritHint: '按主会话模型自动适配（本机可见档位：{list}；不兼容时自动降级）',
				toolEditLabel: '编辑文件（edit / apply_patch）',
				mcpModeLabel: 'MCP 权限模式',
				mcpModeHint: '推荐新建预设默认禁用全部 MCP，按需切换到白名单授权。',
				mcpModeNone: '禁用全部',
				mcpModeAllowlist: '仅白名单',
				mcpModeUnrestricted: '不限制',
				mcpModeNoneHint: '运行期锁死全部外部 MCP 工具及 MCP 资源工具。',
				mcpModeUnrestrictedHint: '不限制宿主已连接的全局 MCP 工具（兼容老预设行为）。',
				advancedRuntimeTitle: '高级 / 运行策略',
				advancedRuntimeHint: '缺省跟随全局设置；仅在 DSH 0.4.0+ 宿主按分层策略生效。',
				optFollowGlobal: '跟随全局',
				optFollowDefault: '跟随默认',
				optEnable: '开启',
				optDisable: '关闭',
				optAuto: '自动',
				fieldCompaction: '自动压缩',
				fieldCompactionHint: '关闭时将整组不挂载压缩与裁剪插件（同时关闭溢出自动恢复）。',
				fieldTimeContext: '时间感知',
				fieldTimeContextHint: '在每步注入当前时间上下文（独立于运行时环境信息）。',
				fieldSubagentControl: '子智能体控制工具',
				fieldSubagentControlHint: '单人默认关、团队派发默认开；开启后可调用 send_message / list_agents / wait_agent。',
				fieldLoadProjectInstructions: '项目指令文件（AGENTS.md）',
				fieldLoadProjectInstructionsHint: '自动模式在包含文件、搜索或终端工具时加载工作区指令文件。',
				fieldTimeoutMs: '运行超时（毫秒）',
				fieldTimeoutMsHint: '可选正整数（上限 3600000）；到期尝试中断运行中子智能体。',
				fieldTimeoutMsPh: '留空不限时，例如 300000',
				settingsSectionRuntime: '子智能体运行默认值',
				settingsSectionAdvanced: '高级',
				settingsCompactionEnabled: '默认启用自动压缩',
				settingsCompactionEnabledHint: '为 DSH 0.4.0+ 子智能体挂载压缩隔离组；关闭自动压缩将同时关闭溢出自动恢复。',
				settingsCompactionThreshold: '自动压缩触发比例（{p}%）',
				settingsCompactionThresholdHint: '范围 50%～90%（步进 5%）。实际触发点为 min(窗口×比例, 窗口−32K)，关闭自动压缩将同时关闭溢出自动恢复。',
				settingsTimeContextEnabled: '默认启用时间感知',
				settingsTimeContextEnabledHint: '默认关闭。开启后子智能体会收到当前时间上下文，可在单个预设里单独覆盖。',
				settingsKeepRegistered: '启动时常驻注册已用预设与绑定快照',
				settingsKeepRegisteredHint: '默认关闭（保持宿主模式列表清爽）。开启后启动时同步复苏启用预设、历史变体与团队快照，便于跨重启直开冷子会话。',
				starterSourceBundled: '内置快照',
				starterSourceCloudCache: '本地缓存',
				starterSourceCloud: '云端最新',
				starterRevBadge: 'r{rev}',
				starterCheckUpdate: '检查更新',
				starterFallbackBanner: '未能拉取云端更新，已回退本地可用模板库：{reason}',
				starterIgnoredMcpWarning: '以下模板声明的 MCP 授权未自动导入（请按需在编辑器配置）：{items}',
				usageCompletionRate: '完成率 {r}%',
				usageLaunchRate: '启动率 {r}%',
				usageTruncated: '截断 {n}',
			},
			en: {
				sidebarLabel: 'Agent Presets',
				pageTitle: 'Agent Presets',
				pageSubtitle: 'Save reusable subagents and preset teams for one-call dispatch with live hot reload.',
				tabPresets: 'Subagents',
				tabTeams: 'Preset Teams',
				newPreset: 'New Preset',
				newTeam: 'New Team',
				packBtn: 'Import / Export',
				trashBtn: 'Trash ({n})',
				orchLabel: 'Auto-Dispatch',
				orchTooltip: 'Off by default (dispatches when named or for isolated specialist work). When on, the main session proactively delegates complex tasks to your presets and teams.',
				orchToastOn: 'Auto-Dispatch enabled',
				orchToastOff: 'Auto-Dispatch disabled',
				retry: 'Retry',
				filterAll: 'All',
				filterEnabled: 'Enabled',
				filterDisabled: 'Disabled',
				searchPresetsPh: 'Search subagents',
				searchTeamsPh: 'Search teams',
				clearSearch: 'Clear search',
				bulkSelect: 'Bulk select',
				exitBulkSelect: 'Done',
				selectAll: 'Select all',
				unselectAll: 'Deselect all',
				bulkSelected: '{n} selected',
				enable: 'Enable',
				disable: 'Disable',
				deleteBtn: 'Delete',
				confirmDelete: 'Confirm Delete',
				cancel: 'Cancel',
				close: 'Close',
				savePreset: 'Save Preset',
				saveTeam: 'Save Team',
				saving: 'Saving…',
				backToList: 'Back',
				emptyPresets: 'No subagent presets yet. Create your first role or import an existing pack.',
				emptyTeams: 'No preset teams yet. Combine existing subagent presets into a reusable team for one-call dispatch.',
				emptyTeamsNeedPresets: 'Create at least one subagent preset first to assemble a team here.',
				goCreatePreset: 'Create Subagent',
				noSearchMatch: 'No items match "{q}".',
				noFilterMatch: 'No items match the current filter.',
				resetFilters: 'Reset filters',
				inheritMainModel: 'Inherit Main',
				inheritMainModelFull: 'Inherit main session model (default)',
				effortPrefix: 'Effort ',
				pureReasoningMeta: 'Pure reasoning',
				toolsCountMeta: '{n} tools',
				skillsCountMeta: '{n} skills',
				mcpCountMeta: '{n} MCP',
				disabledTag: 'Disabled',
				workspaceMeta: 'Workspace',
				workspaceOverrideMeta: 'Workspace override',
				cloneBtn: 'Duplicate',
				cloneToast: 'Created draft copy from "{name}"',
				deletedToast: 'Deleted: {name}',
				bulkDeletedToast: 'Deleted {n} item(s)',
				enabledToast: 'Enabled: {name}',
				disabledToast: 'Disabled: {name}',
				createPresetTitle: 'New Subagent',
				editPresetTitle: 'Edit: {name}',
				createTeamTitle: 'New Preset Team',
				editTeamTitle: 'Edit Team: {name}',
				dirtyTitle: 'Discard unsaved changes?',
				dirtyDesc: 'Returning to the list will lose all unsaved changes in this form.',
				keepEditing: 'Keep Editing',
				discardChanges: 'Discard',
				deletePresetTitle: 'Delete preset "{name}"?',
				deletePresetDescFiles: 'The preset will move to Trash and can be restored anytime.',
				deletePresetDescLegacy: 'This action cannot be undone.',
				deletePresetTeamWarn: 'Warning: this preset is used by teams ({teams}). Deleting it will mark those teams as degraded.',
				deleteTeamTitle: 'Delete team "{name}"?',
				deleteTeamDescFiles: 'The team will move to Trash. Member subagent presets will remain untouched.',
				deleteTeamDescLegacy: 'This cannot be undone. Member subagent presets will remain untouched.',
				bulkDeleteTitle: 'Delete {n} selected item(s)?',
				bulkDeleteDescFiles: 'Deleted items will move to Trash and can be restored anytime.',
				bulkDeleteDescLegacy: 'This action cannot be undone.',
				fieldName: 'Display Name',
				fieldNamePh: 'e.g. Code Reviewer',
				fieldId: 'Preset ID',
				fieldIdHintNew: 'Used for dispatch; lowercase letters, digits, and hyphens only.',
				fieldIdHintEdit: 'Renaming automatically updates all preset teams referencing this ID.',
				slugFromName: 'Slugify',
				fieldDesc: 'Description',
				fieldDescHint: 'One-line summary shown to the main session for routing.',
				fieldDescPh: 'e.g. Read-only code audit focused on bugs and security issues',
				fieldPrompt: 'System Prompt',
				fieldPromptPh: 'You are... Responsibilities... Output format... Boundaries...',
				fieldModel: 'Model',
				fieldModelHint: 'Leave empty to inherit the main session model.',
				refreshModels: 'Refresh',
				refreshing: 'Refreshing…',
				fieldEffort: 'Reasoning Effort',
				fieldEffortDefault: 'Default',
				fieldEffortNone: 'Selected model does not advertise custom effort levels.',
				fieldEffortHint: 'Leave empty to follow model or session default.',
				fieldTools: 'Tool Allowlist ({n} selected)',
				tplReadonly: 'Read-only',
				tplCoding: 'Coding',
				tplClear: 'Pure reasoning',
				globGrepHint: 'glob and grep share one plugin; enabling either activates both.',
				fieldMcp: 'MCP Allowlist',
				fieldMcpHint: 'Select discovered MCP servers or type comma-separated names.',
				fieldMcpPh: 'e.g. github, context7',
				fieldMcpEmpty: 'No enabled MCP servers detected; you can still enter names manually.',
				fieldSkills: 'Skills (.dsh/skills/*/SKILL.md)',
				fieldSkillsHint: 'Scans project and global .dsh/skills only; selected SKILL.md files load according to the selected mode.',
				fieldSkillsEmpty: 'No local skills found in .dsh/skills/*/SKILL.md.',
				skillsModeLabel: 'Skill loading mode',
				skillsModeInline: 'Inline (default, safest)',
				skillsModeProgressive: 'Progressive (saves tokens)',
				skillsModeHintInline: 'Injects full SKILL.md bodies into the prompt at startup for highest reliability.',
				skillsModeHintProgressive: 'Injects only metadata; subagents call load_preset_skill on demand (strict allowlist, read-only, 64KB cap).',
				teamWriteScopesPh: 'Advisory writeScopes (not a lock, e.g. src/auth, test/auth)',
				teamWriteScopesHint: 'Advisory write scope declaration (not a file lock), used for parallel write conflict warnings.',
				teamMemberSourceDrifted: 'Source preset updated ({fields})',
				teamMemberSourceDriftedSimple: 'Source preset updated',
				teamMemberSyncBtn: 'Sync from source',
				teamMemberSyncedToast: 'Synced member "{name}"',
				teamDriftedBadge: 'Source updates ({n})',
				fieldScope: 'Storage Scope',
				fieldScopeHint: 'Workspace items live in .dsh/ for Git sharing.',
				scopeUser: 'Global (Profile)',
				scopeWorkspace: 'Workspace (.dsh/, Git-friendly)',
				enablePresetTitle: 'Enable this preset',
				enablePresetDesc: 'Disabled presets are hidden from the main session catalog.',
				enableTeamTitle: 'Enable this team',
				enableTeamDesc: 'Disabled teams cannot be dispatched via dispatch_preset_team.',
				teamNameLabel: 'Team Name',
				teamNamePh: 'e.g. Release Review Squad',
				teamIdLabel: 'Team ID',
				teamIdHint: 'Used by the main session to launch this team in one call.',
				teamDescLabel: 'Purpose',
				teamDescPh: 'e.g. Parallel audit of code quality, security, and test coverage before release',
				teamModeLabel: 'Collaboration Mode',
				teamModeParallel: 'Parallel',
				teamModeStaged: 'Staged 1-2-3',
				teamModeHintParallel: 'Launches all members concurrently; pairs naturally with native Agent Teams.',
				teamModeHintStaged: 'Runs in ordered waves; members in the same stage execute in parallel.',
				teamNotesLabel: 'Team Notes (optional)',
				teamNotesPh: 'e.g. Hold release if any blocker is reported.',
				teamPoolTitle: 'Available Subagents (click to add)',
				teamPoolSearchPh: 'Filter subagents',
				teamPoolEmpty: 'No subagents available yet. Create a preset first.',
				teamPoolAddedCount: 'In team x{n}',
				teamAddBtn: 'Add',
				teamRosterTitle: 'Team Roster ({n} members)',
				teamRosterEmpty: 'Pick existing subagent presets on the left to build your team.',
				teamStageTitle: 'Stage {n}',
				teamStageParallelHint: '{n} parallel',
				teamAddStage: 'Add Stage',
				teamAliasPh: 'Team alias (optional, differentiates duplicate roles)',
				teamRolePh: 'Role in team (optional, e.g. focus on auth & race conditions)',
				teamMoveUp: 'Move up',
				teamMoveDown: 'Move down',
				teamRemoveMember: 'Remove member',
				teamMemberMissing: 'Preset deleted',
				teamMemberDisabled: 'Preset disabled',
				teamDegradedBadge: 'Needs attention ({n})',
				teamExportBtn: 'Export team pack',
				teamModeTagParallel: 'Parallel · {n} members',
						teamModeTagStaged: '{s} stages · {n} members',
				teamNewMember: 'New Member',
				teamDeleteStage: 'Delete stage',
				teamDeleteStageHasMembers: 'Cannot delete a stage that still has members',
				teamMemberEditTitle: 'Edit Member',
				teamMemberEditBtn: 'Edit',
				teamMemberSaveAsPreset: 'Save as subagent',
				teamMemberSavedAsPreset: 'Saved as subagent "{name}"',
				teamMemberName: 'Member name',
				teamMemberNamePh: 'e.g. Code Reviewer',
				teamMemberTools: 'Member tool allowlist',
				teamMemberToolsHint: 'Applies to this inline member only',
				teamMemberSaveBtn: 'Save member',
				teamMemberDegraded: 'Member needs attention',
				teamMemberRemoveBtn: 'Remove',
				savedPresetToast: 'Saved preset "{name}"',
				savedTeamToast: 'Saved team "{name}"',
				packTitle: 'Import / Export Pack',
				exportAllBtn: 'Export All (JSON)',
				uploadFileBtn: 'Choose .json / .md',
				importPh: 'Paste a JSON pack or a single Markdown (---) preset/team…',
				inspectBtn: 'Inspect',
				confirmImportBtn: 'Confirm Import',
				conflictLabel: 'On ID Conflict',
				conflictRename: 'Auto-rename (safe)',
				conflictSkip: 'Skip existing',
				conflictOverwrite: 'Overwrite existing',
				stripHighRiskLabel: 'Strip high-risk shell, file-write, and MCP permissions on import',
				securityAuditTitle: 'Elevated permissions detected: verify source trust before importing',
				modelRemapTitle: 'Remap Unavailable Models',
				packSummary: 'Detected {p} subagent(s) and {t} team(s)',
				importedToast: 'Imported {p} preset(s) and {t} team(s)',
				exportedToast: 'Exported: {file}',
				trashTitle: 'Trash',
				trashEmpty: 'Trash is empty.',
				trashKindPreset: 'Preset',
				trashKindTeam: 'Team',
				purgeAll: 'Empty Trash',
				restoreBtn: 'Restore',
				restoredToast: 'Restored: {name}',
				purgedToast: 'Trash emptied',
				selectSearchPh: 'Filter options…',
				noOptionsMatch: 'No matches',
				errName: 'Display name is required',
				errId: 'ID is required',
				errIdFormat: 'Must start with a lowercase letter and use only a-z, 0-9, or hyphens',
				errDesc: 'Description is required',
				errPrompt: 'System prompt is required',
				errTeamMembers: 'Add at least 1 subagent member from the left',
				groupFs: 'Files',
				groupSearch: 'Search',
				groupWeb: 'Web',
				groupShell: 'Terminal',
				groupTodo: 'Tasks',
				groupOther: 'Other',
				composerBtnLabel: 'Summon subagent or preset team',
				composerEmptyPresets: 'No enabled subagent presets',
				composerEmptyTeams: 'No enabled preset teams',
				composerPresetPrefix: 'Dispatch preset subagent "{name}" ({id}) for this task: ',
				composerTeamPrefix: 'Dispatch preset team "{name}" ({id}) for this task: ',
				composerInsertedToast: 'Inserted summon prompt: {name}',
				composerCopiedToast: 'Copied summon prompt (paste with Ctrl+V): {name}',
				composerKbdHint: '↑↓ Select · Enter · Tab',
				bulkEditModelBtn: 'Model / Effort',
				bulkEditTitle: 'Batch update model & effort ({n} selected)',
				bulkKeepUnchanged: 'Keep unchanged',
				bulkEffortInherit: 'Clear (use default)',
				bulkApplyBtn: 'Apply to {n}',
				bulkPatchedToast: 'Updated {n} presets',
				bulkPatchNoChange: 'Change at least model or reasoning effort first',
				starterBtn: 'Template Gallery',
				starterOpenBtn: 'Browse Templates',
				starterTitle: 'Template Gallery · Starter Subagents',
				starterSearchPh: 'Search templates by name, ID, description, category, or tag',
				starterCatLabel: 'Category',
				starterCatAll: 'All categories',
				starterHideImported: 'Hide imported',
				starterImportedTag: 'Imported',
				starterEmpty: 'No templates match the current filter.',
				starterEmptyAll: 'No templates are available right now.',
				starterRiskSafe: 'Read-only',
				starterRiskWrite: 'Writes files',
				starterRiskHigh: 'Shell / Web',
				starterRiskOther: 'Other access',
				starterPreviewEmpty: 'Select a template on the left to preview it.',
				starterToolsLabel: 'Tool allowlist',
				starterRuntimeLabel: 'Runtime context',
				starterRuntimeAuto: 'Auto',
				starterRuntimeAlways: 'Always',
				starterRuntimeNever: 'Never',
				starterEffortCleared: 'cleared on import',
				starterSelectOne: 'Select template "{name}"',
				starterScopeLabel: 'Save to',
				starterScopeUser: 'Global',
				starterScopeWorkspace: 'Workspace',
				starterScopeUnavailable: 'Workspace storage is unavailable here, so presets will be saved globally.',
				starterEffortLabel: 'Reasoning effort',
				starterEffortKeep: 'Keep template effort',
				starterEffortInherit: 'Inherit host default',
				starterEffortHint: 'Inheriting clears the template effort, for third-party OpenAI gateways that reject it.',
				starterConflictLabel: 'On ID conflict',
				starterConflictSkip: 'Skip',
				starterConflictCopy: 'Save a copy',
				starterImportBtn: 'Import selected ({n})',
				starterDilutionHint: 'This brings enabled presets to {total} (12 or fewer recommended). Too many presets dilute routing accuracy, so import only what you need now.',
				starterImportedToast: 'Templates imported: {p} added, {s} skipped',
				starterTabLabel: 'Template type',
				starterTabPresets: 'Curated ({n})',
				starterTabTeams: 'Preset teams ({n})',
				starterTeamModeLabel: 'Mode',
				starterTeamModeParallel: 'Parallel',
				starterTeamModeStaged: 'Staged',
				starterTeamMemberCount: '{n} members',
				starterTeamMembersLabel: 'Members ({n})',
				starterTeamStageLabel: 'Wave {n}',
				starterTeamMissingTag: 'Auto-fill',
				starterTeamAutoFill: 'Import will auto-fill {missing} missing subagents and reuse {reused} existing presets.',
				starterTeamEmpty: 'No team templates match the current filter.',
				starterTeamEmptyAll: 'No team templates are available right now.',
				starterTeamPreviewEmpty: 'Select a team template on the left to preview it.',
				starterTeamSelectOne: 'Select team template "{name}"',
				starterTeamImportBtn: 'Import selected teams ({n})',
				starterTeamImportedToast: 'Teams imported: {p} added, {s} skipped',
				starterTeamOpenBtn: 'Browse Team Templates',
				settingsBtn: 'Settings',
				settingsTitle: 'Plugin Settings',
				settingsSave: 'Save Settings',
				settingsSavedToast: 'Settings saved',
				settingsSectionBehavior: 'Dispatch & Habits',
				settingsSectionDefaults: 'New Preset Defaults',
				settingsSectionStats: 'Usage Statistics',
				settingsSectionStorage: 'Storage & Paths',
				settingsDefaultScope: 'Default save location',
				settingsDefaultScopeHint: 'Pre-selected scope when creating a new subagent preset.',
				settingsDefaultModel: 'Default model for new presets',
				settingsDefaultEffort: 'Default reasoning effort',
				settingsShowUsage: 'Show usage counts in list',
				settingsShowUsageHint: 'Display dispatch counts and 30-day inactive markers to spot unused presets.',
				settingsProjectRecent: 'Remember recent presets per project',
				settingsProjectRecentHint: 'Keep separate composer quick-pick recents for each workspace project.',
				settingsStatsSummary: '{n} dispatches recorded',
				settingsStatsClear: 'Clear stats',
				settingsStatsClearedToast: 'Usage statistics cleared',
				settingsStorageModeLabel: 'Storage mode',
				settingsUserDirLabel: 'Global presets folder',
				settingsWorkspaceDirLabel: 'Workspace presets folder',
				settingsNotAvailable: 'Not mounted',
				settingsCopyPath: 'Copy path',
				settingsPathCopied: 'Path copied',
				sortLabel: 'Sort order',
				sortDefault: 'Default',
				sortMostUsed: 'Most used',
				sortRecent: 'Recent',
				usageCount: 'Used {n}x',
				usageStale: 'Inactive 30d',
				usageLowRate: '{r}% ok',
				teamCloneBtn: 'Duplicate team',
				teamCloneToast: 'Created team copy draft from "{name}"',
				bulkPatchedTeamsToast: 'Updated member models for {n} teams',
				starterSyncTime: 'Cloud templates synced: {time}',
				starterSyncNever: 'Cloud templates not synced yet',
				starterRefresh: 'Refresh cloud templates',
				starterRetry: 'Retry',
				starterCloudError: 'Failed to load cloud templates: {msg}',
				starterImportNowBtn: 'Import this template now',
				starterToolCompatWarning: 'Some template tools are unsupported by this host and were ignored: {tools}',
				settingsTemplateSourceLabel: 'Cloud template source URL',
				settingsTemplateSourceHint: 'Leave empty for the default GitHub Raw / jsDelivr mirrors.',
				settingsTemplateSourcePh: 'https://raw.githubusercontent.com/KeyboardPrince/dsh-agent-presets/main/templates/catalog.json',
				workspaceBadge: 'Project',
				modelEffortsTag: 'Effort: {list}',
				modelEffortsNoneTag: 'No effort tiers',
				fieldEffortSupported: 'Supported tiers: {list}',
				fieldEffortSupportedDef: 'Supported tiers: {list} (default {def})',
				fieldEffortInheritHint: 'Follows main model (available tiers: {list}; auto-downgrades if unsupported)',
				toolEditLabel: 'Edit files (edit / apply_patch)',
				mcpModeLabel: 'MCP access mode',
				mcpModeHint: 'Recommended: disable all MCP by default for new presets and allowlist only what is needed.',
				mcpModeNone: 'Disable all',
				mcpModeAllowlist: 'Allowlist only',
				mcpModeUnrestricted: 'Unrestricted',
				mcpModeNoneHint: 'Blocks all external MCP tools and MCP resource tools at runtime.',
				mcpModeUnrestrictedHint: 'Allows all host-connected MCP tools (legacy compatibility behavior).',
				advancedRuntimeTitle: 'Advanced / Runtime Policy',
				advancedRuntimeHint: 'Defaults follow global settings; layered mounts apply on DSH 0.4.0+ hosts.',
				optFollowGlobal: 'Follow global',
				optFollowDefault: 'Follow default',
				optEnable: 'On',
				optDisable: 'Off',
				optAuto: 'Auto',
				fieldCompaction: 'Auto compaction',
				fieldCompactionHint: 'Turning this off omits the entire compaction group (also disables overflow auto-recovery).',
				fieldTimeContext: 'Time context',
				fieldTimeContextHint: 'Injects current time context per step (independent of runtime environment context).',
				fieldSubagentControl: 'Subagent control tools',
				fieldSubagentControlHint: 'Off by default for solo presets and on for team members (send_message / list_agents / wait_agent).',
				fieldLoadProjectInstructions: 'Project instructions (AGENTS.md)',
				fieldLoadProjectInstructionsHint: 'Auto mode loads workspace instructions when file, search, or shell tools are enabled.',
				fieldTimeoutMs: 'Run timeout (ms)',
				fieldTimeoutMsHint: 'Optional positive integer up to 3600000 ms; interrupts the child agent when expired.',
				fieldTimeoutMsPh: 'Leave empty for no limit, e.g. 300000',
				settingsSectionRuntime: 'Subagent Runtime Defaults',
				settingsSectionAdvanced: 'Advanced',
				settingsCompactionEnabled: 'Enable auto compaction by default',
				settingsCompactionEnabledHint: 'Mounts the compaction isolate group on DSH 0.4.0+ subagents; disabling auto compaction also disables overflow auto-recovery.',
				settingsCompactionThreshold: 'Compaction threshold ratio ({p}%)',
				settingsCompactionThresholdHint: 'Range 50% to 90% (step 5%). Actual trigger is min(window * ratio, window - 32K). Disabling auto compaction also disables overflow auto-recovery.',
				settingsTimeContextEnabled: 'Enable time context by default',
				settingsTimeContextEnabledHint: 'Off by default. Provides current time context to subagents; can be overridden per preset.',
				settingsKeepRegistered: 'Keep presets & session bindings registered on startup',
				settingsKeepRegisteredHint: 'Off by default to keep host mode list clean. When enabled, restores enabled presets, variants, and team snapshots on startup for cold child resume.',
				starterSourceBundled: 'Bundled snapshot',
				starterSourceCloudCache: 'Local cache',
				starterSourceCloud: 'Cloud latest',
				starterRevBadge: 'r{rev}',
				starterCheckUpdate: 'Check updates',
				starterFallbackBanner: 'Could not reach cloud updates; fell back to local catalog: {reason}',
				starterIgnoredMcpWarning: 'Template MCP permissions were not auto-imported (configure manually if needed): {items}',
				usageCompletionRate: '{r}% done',
				usageLaunchRate: '{r}% launch',
				usageTruncated: '{n} truncated',
			},
		}

		const T_VAR_RE = /\{(\w+)\}/g

		function t(key, vars) {
			const lang = getLang()
			const dict = I18N[lang] || I18N.zh
			const raw = dict[key] !== undefined ? dict[key] : (I18N.zh[key] !== undefined ? I18N.zh[key] : key)
			if (!vars) return raw
			return raw.replace(T_VAR_RE, (match, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : match))
		}

		// ── styles.js ─────────────────────────────────────────────
		const API = '/api/agent-presets/presets'
		const STYLE_ID = 'dsh-agent-presets-css'

		/**
		 * 严格遵循 dsh-plugin-ui-spec.md（@deepseek-ai/dsh 0.2.2-rc.5）与 gemini-frontend-design 纪律：
		 * - 变量层仅挂 .af-shell，绝不污染 :root；
		 * - 字面色仅允许出现在 .af-shell 顶部兜底登记块（浅色真值），其余 100% 走宿主 --dsw-alias-*；
		 * - 所有 999px / 50% 圆角成对声明 corner-shape: round；严禁 6/7/9/10px 遗留字面圆角；
		 * - 结构性描边统一 .5px；z-index 严格分档（组件内 1–40 / 下拉与 Tooltip 100 / 对话框 1000 / 轻提示 1100）；
		 * - 3 档正文字号（14/20、13/20、12/18，豁免 20/28 页标题）+ tabular-nums；严禁 transition: all。
		 */
		const CSS = `
		.af-shell {
		  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
		  --dsh-plugin-danger: var(--dsw-alias-state-error-primary, #ec1313);
		  --dsh-plugin-warn: var(--dsw-alias-state-warn-primary, #d97706);
		  --dsh-plugin-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);
		  --dsh-plugin-scrim: var(--dsw-alias-bg-mask-1, #0000003d);
		  --dsh-plugin-elevation-menu: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);
		  --dsh-plugin-elevation-dialog: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);
		  --dsh-plugin-motion: var(--ds-transition-duration-fast, .1s);
		  --dsh-plugin-ease: var(--ds-ease-in-out, cubic-bezier(.4, 0, .2, 1));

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
		  gap: 20px;
		}
		.af-num {
		  font-variant-numeric: tabular-nums;
		}

		/* 页头（6.2） */
		.af-header {
		  display: flex;
		  align-items: flex-start;
		  justify-content: space-between;
		  gap: 16px;
		  padding-top: 28px;
		  flex-wrap: wrap;
		}
		[data-platform="darwin"] .af-header {
		  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
		}
		.af-header-left {
		  flex: 1 1 260px;
		  min-width: 0;
		}
		.af-title {
		  margin: 0;
		  font-size: 20px;
		  line-height: 28px;
		  font-weight: 500;
		  letter-spacing: -0.01em;
		  color: var(--dsw-alias-label-primary);
		}
		.af-subtitle {
		  margin: 4px 0 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  max-width: 64ch;
		}
		.af-header-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  white-space: nowrap;
		}

		/* 主页签栏（6.1）+ 右侧极简编排开关 */
		.af-tabbar-row {
		  display: flex;
		  align-items: flex-end;
		  justify-content: space-between;
		  gap: 16px;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		  flex-wrap: wrap;
		}
		.af-tabs {
		  display: flex;
		  align-items: flex-end;
		  gap: 22px;
		}
		.af-tab {
		  position: relative;
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  padding: 7px 1px 9px;
		  border: 0;
		  background: transparent;
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  font-family: inherit;
		  color: var(--dsw-alias-label-tertiary);
		  cursor: pointer;
		  outline-offset: 2px;
		  border-radius: var(--dsw-radius-xs, 4px);
		  transition: color var(--dsh-plugin-motion) var(--dsh-plugin-ease);
		}
		.af-tab[aria-selected="true"] {
		  color: var(--dsw-alias-label-primary);
		}
		.af-tab::after {
		  content: "";
		  position: absolute;
		  left: 0;
		  right: 0;
		  bottom: -1px;
		  height: 2px;
		  border-radius: 2px 2px 0 0;
		  background: transparent;
		}
		.af-tab[aria-selected="true"]::after {
		  background: var(--dsw-alias-label-primary);
		}
		@media (hover: hover) {
		  .af-tab:hover {
		    color: var(--dsw-alias-label-primary);
		  }
		}
		.af-tab-count {
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 400;
		  color: var(--dsw-alias-label-tertiary);
		  font-variant-numeric: tabular-nums;
		}
		.af-tab[aria-selected="true"] .af-tab-count {
		  color: var(--dsw-alias-label-secondary);
		}
		.af-orch-inline {
		  position: relative;
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  padding-bottom: 8px;
		}
		.af-orch-label {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  cursor: default;
		}
		.af-orch-tooltip {
		  position: absolute;
		  top: calc(100% + 2px);
		  right: 0;
		  z-index: 100;
		  width: max-content;
		  max-width: min(260px, calc(100vw - 32px));
		  padding: 8px 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: .5px solid var(--dsw-alias-border-primary);
		  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-secondary));
		  color: var(--dsw-alias-label-primary);
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 400;
		  white-space: normal;
		  word-break: break-word;
		  text-align: left;
		  pointer-events: none;
		  opacity: 0;
		  visibility: hidden;
		  transition: opacity var(--dsh-plugin-motion) var(--dsh-plugin-ease);
		}
		.af-orch-inline:hover .af-orch-tooltip,
		.af-orch-inline:focus-within .af-orch-tooltip {
		  opacity: 1;
		  visibility: visible;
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
		  line-height: 20px;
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
		  background: var(--dsh-plugin-danger);
		  color: var(--dsh-plugin-on-accent);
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
		    color: var(--dsh-plugin-danger);
		  }
		  .af-btn-danger:hover:not(:disabled) {
		    opacity: .9;
		  }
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
		    color: var(--dsh-plugin-danger);
		  }
		}

		/* 宿主原生 5.3 分段控件（滑动指示块） */
		.af-seg {
		  position: relative;
		  display: inline-grid;
		  grid-auto-flow: column;
		  grid-auto-columns: 1fr;
		  gap: 2px;
		  padding: 4px;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-seg-thumb {
		  position: absolute;
		  top: 4px;
		  left: 4px;
		  height: calc(100% - 8px);
		  width: calc((100% - 8px - 2px * (var(--af-seg-count, 2) - 1)) / var(--af-seg-count, 2));
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: 0;
		  pointer-events: none;
		  background: var(--dsw-alias-bg-layer-1);
		  box-shadow: var(--dsw-elevation-soft);
		  transform: translateX(calc(var(--af-seg-index, 0) * (100% + 2px)));
		  transition: transform .16s ease;
		}
		.af-seg-btn {
		  position: relative;
		  z-index: 1;
		  height: 28px;
		  padding: 0 14px;
		  border: 0;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: transparent;
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  font-family: inherit;
		  color: var(--dsw-alias-label-secondary);
		  cursor: pointer;
		  white-space: nowrap;
		  outline-offset: -2px;
		  transition: color .12s ease;
		}
		.af-seg-btn[aria-selected="true"] {
		  color: var(--dsw-alias-label-primary);
		}
		@media (hover: hover) {
		  .af-seg-btn:hover {
		    color: var(--dsw-alias-label-primary);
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
		  transition: background-color .12s ease, border-color .12s ease;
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

		/* 工具栏（分段筛选 + 搜索框 + 批量） */
		.af-toolbar {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 12px;
		  flex-wrap: wrap;
		}
		.af-toolbar-left {
		  display: inline-flex;
		  align-items: center;
		  gap: 10px;
		}
		.af-toolbar-right {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  margin-left: auto;
		}
		.af-search {
		  position: relative;
		  display: inline-flex;
		  align-items: center;
		  width: 220px;
		  max-width: 100%;
		  height: 34px;
		  padding: 0 10px;
		  gap: 6px;
		  border: .5px solid var(--dsw-alias-border-l4);
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-tertiary);
		  box-sizing: border-box;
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
		  font-size: 13px;
		  line-height: 20px;
		  font-family: inherit;
		  outline: none;
		}
		.af-search-input::placeholder {
		  color: var(--dsw-alias-label-dimmed);
		}
		.af-search-input::-webkit-search-cancel-button,
		.af-search-input::-webkit-search-decoration {
		  display: none;
		}
		.af-kbd {
		  display: inline-flex;
		  align-items: center;
		  justify-content: center;
		  min-width: 16px;
		  height: 16px;
		  padding: 0 4px;
		  border: 0;
		  border-radius: var(--dsw-radius-xs, 4px);
		  background: var(--dsw-alias-tooltip-key-bg, var(--dsw-alias-bg-layer-2));
		  color: var(--dsw-alias-label-tertiary);
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 16px;
		  pointer-events: none;
		}
		.af-search-clear {
		  display: inline-flex;
		  align-items: center;
		  justify-content: center;
		  flex-shrink: 0;
		  width: 18px;
		  height: 18px;
		  padding: 0;
		  border: 0;
		  border-radius: var(--dsw-radius-xs, 4px);
		  background: transparent;
		  color: var(--dsw-alias-label-tertiary);
		  cursor: pointer;
		}
		@media (hover: hover) {
		  .af-search-clear:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		    color: var(--dsw-alias-label-primary);
		  }
		}

		/* 批量栏 */
		.af-bulk-bar {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  flex-wrap: wrap;
		  gap: 8px 16px;
		  margin: 0 -8px;
		  padding: 8px 14px;
		  border-radius: var(--dsw-radius-xl, 20px);
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-bulk-bar-text {
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  font-variant-numeric: tabular-nums;
		}
		.af-bulk-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		}

		/* 管理列表行（4.1 精密纯排版，零胶囊灾难） */
		.af-list {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-row {
		  position: relative;
		  display: flex;
		  align-items: center;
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
		.af-row-disabled {
		  opacity: .58;
		}
		.af-row-selected {
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-row-lead {
		  position: relative;
		  z-index: 1;
		  display: inline-flex;
		  align-items: center;
		  gap: 10px;
		  flex-shrink: 0;
		}
		.af-glyph {
		  display: grid;
		  place-items: center;
		  width: 40px;
		  height: 40px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-secondary);
		  flex-shrink: 0;
		}
		.af-glyph-team {
		  display: grid;
		  grid-template-columns: repeat(2, 1fr);
		  grid-template-rows: repeat(2, 1fr);
		  gap: 3px;
		  padding: 7px;
		  box-sizing: border-box;
		}
		.af-glyph-dot {
		  border-radius: var(--dsw-radius-xs, 4px);
		  background: var(--dsw-alias-border-l4);
		}
		.af-glyph-dot-on {
		  background: var(--dsw-alias-label-secondary);
		}
		.af-glyph-dot-warn {
		  background: var(--dsh-plugin-warn);
		}
		.af-row-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-row-head {
		  display: flex;
		  align-items: baseline;
		  gap: 8px;
		  min-width: 0;
		  flex-wrap: wrap;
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
		.af-row-hit::after {
		  content: "";
		  position: absolute;
		  inset: 0;
		  border-radius: var(--dsw-radius-xl, 20px);
		}
		.af-row-slug {
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-status-warn {
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 500;
		  color: var(--dsh-plugin-warn);
		}
		.af-status-muted {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-row-desc {
		  margin: 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}
		.af-row-meta {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		  font-variant-numeric: tabular-nums;
		}
		.af-row-end {
		  position: relative;
		  z-index: 1;
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  flex-shrink: 0;
		}
		.af-row-hover-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  transition: opacity var(--dsh-plugin-motion) var(--dsh-plugin-ease);
		}
		@media (hover: hover) {
		  .af-row-hover-actions {
		    opacity: 0;
		  }
		  .af-row:hover .af-row-hover-actions,
		  .af-row:focus-within .af-row-hover-actions {
		    opacity: 1;
		  }
		}
		@media (hover: none) {
		  .af-row-hover-actions {
		    opacity: 1;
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
		.af-setting-title {
		  font-size: 14px;
		  line-height: 20px;
		  font-weight: 400;
		  color: var(--dsw-alias-label-primary);
		}
		.af-setting-desc {
		  margin: 0;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}

		/* 提示条 / 空态 / 骨架屏（6.3） */
		.af-alert {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 10px;
		  padding: 10px 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsh-plugin-danger);
		  background: var(--dsw-alias-state-error-tertiary);
		  color: var(--dsh-plugin-danger);
		  font-size: 13px;
		  line-height: 20px;
		}
		.af-alert-body {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  min-width: 0;
		}
		.af-warn-banner {
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsh-plugin-warn);
		  background: var(--dsw-alias-state-warn-tertiary);
		  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
		  font-size: 13px;
		  line-height: 20px;
		}
		.af-inline-error {
		  margin-top: 4px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsh-plugin-danger);
		}
		.af-empty {
		  padding: 36px 0;
		  display: flex;
		  flex-direction: column;
		  align-items: flex-start;
		  gap: 12px;
		}
		.af-empty-text {
		  margin: 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-empty-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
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
		.af-skeleton-glyph {
		  width: 40px;
		  height: 40px;
		  border-radius: var(--dsw-radius-md, 12px);
		  flex-shrink: 0;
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

		/* 编辑器（极简分区，零套娃卡片） */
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
		  display: inline-flex;
		  align-items: center;
		  gap: 10px;
		  min-width: 0;
		}
		.af-editor-actions {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		}
		.af-editor-body {
		  display: flex;
		  flex-direction: column;
		  gap: 20px;
		}
		.af-divider {
		  height: 0;
		  border: 0;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		  margin: 0;
		}
		.af-grid-2 {
		  display: grid;
		  grid-template-columns: repeat(2, minmax(0, 1fr));
		  gap: 14px;
		}
		/* 双列表单的头部统一 28px（与 .af-btn-sm 等高）：
		   否则带 meta 按钮的那一列头部更高，两列的控件与提示就会错位。 */
		.af-grid-2 > .af-field > .af-field-head {
		  min-height: 28px;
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
		  font-variant-numeric: tabular-nums;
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
		  font-size: 13px;
		  line-height: 20px;
		  font-family: inherit;
		}
		.af-input {
		  height: 34px;
		  padding: 0 12px;
		}
		.af-input-sm {
		  height: 30px;
		  padding: 0 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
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
		  border-color: var(--dsh-plugin-danger);
		}
		.af-input:disabled, .af-textarea:disabled {
		  color: var(--dsw-alias-label-dimmed);
		}

		/* 自绘下拉菜单（5.5，z-index 严格为 100） */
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
		  font-size: 13px;
		  line-height: 20px;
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
		  z-index: 100;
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
		  line-height: 18px;
		  font-family: inherit;
		  outline: none;
		}
		.af-menu-search:focus {
		  border-color: var(--dsh-plugin-accent);
		}
		.af-menu-empty {
		  padding: 10px 8px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		  text-align: center;
		}
		.af-menu-group-label {
		  padding: 6px 8px 4px;
		  font-size: 12px;
		  line-height: 18px;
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
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}

		/* 工具与 Skill 勾选矩阵（轻平铺，无冗余重盒） */
		.af-tool-presets {
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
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
		.af-chip-meta {
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-tertiary);
		  font-variant-numeric: tabular-nums;
		}

		/* Skill 列表（.dsh/skills 目录） */
		.af-skill-list {
		  display: flex;
		  flex-direction: column;
		  max-height: 264px;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		}
		.af-skill-item {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  padding: 8px 6px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		  cursor: pointer;
		}
		@media (hover: hover) {
		  .af-skill-item:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-skill-item-checked {
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-skill-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-skill-head {
		  display: flex;
		  align-items: baseline;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-skill-name {
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-skill-desc {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}

		/* 双栏可视化拉人组队器（无套娃卡片，.5px 分隔线分层） */
		.af-team-builder {
		  display: grid;
		  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		  gap: 24px;
		  align-items: start;
		}
		.af-team-col {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		  min-width: 0;
		}
		.af-team-col-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		}
		.af-team-col-title {
		  font-size: 14px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-pool-list {
		  display: flex;
		  flex-direction: column;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		  max-height: 420px;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		}
		.af-pool-item {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 10px;
		  padding: 10px 4px;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		}
		.af-pool-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-roster-stage {
		  display: flex;
		  flex-direction: column;
		  gap: 6px;
		  padding-bottom: 12px;
		}
		.af-roster-stage-drop {
		  border-top: 2px solid var(--dsh-plugin-accent);
		}
		.af-roster-stage-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  padding: 6px 0;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-secondary);
		}

		.af-roster-stage-active > .af-roster-stage-head {
		  color: var(--dsh-plugin-accent);
		  border-bottom-color: var(--dsh-plugin-accent);
		}
		.af-roster-stage-actions {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		}
		.af-roster-item-actions {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		  flex-wrap: wrap;
		}
		.af-roster-member-meta {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-roster-drift {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  flex-wrap: wrap;
		  padding: 6px 10px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: .5px solid var(--dsh-plugin-warn);
		  background: var(--dsw-alias-state-warn-tertiary);
		  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
		  font-size: 12px;
		  line-height: 18px;
		}
		.af-team-col-actions {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		}
		.af-member-editor {
		  display: flex;
		  flex-direction: column;
		  gap: 12px;
		}
		.af-roster-item {
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		  padding: 10px 4px;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		}
		.af-roster-item-top {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		}
		.af-roster-item-title {
		  display: inline-flex;
		  align-items: baseline;
		  gap: 8px;
		  min-width: 0;
		  flex-wrap: wrap;
		}
		.af-roster-item-controls {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  flex-shrink: 0;
		}
		.af-stage-pills {
		  display: inline-flex;
		  align-items: center;
		  gap: 2px;
		}
		.af-stage-btn {
		  min-width: 24px;
		  height: 24px;
		  padding: 0 6px;
		  border: .5px solid var(--dsw-alias-border-l3);
		  border-radius: var(--dsw-radius-xs, 4px);
		  background: transparent;
		  color: var(--dsw-alias-label-tertiary);
		  font-size: 12px;
		  line-height: 18px;
		  font-family: inherit;
		  font-variant-numeric: tabular-nums;
		  cursor: pointer;
		}
		.af-stage-btn[aria-pressed="true"] {
		  border-color: var(--dsh-plugin-accent);
		  color: var(--dsh-plugin-accent);
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-roster-inputs {
		  display: grid;
		  grid-template-columns: repeat(2, minmax(0, 1fr));
		  gap: 8px;
		}

		/* 宿主原生 5.7 模态对话框（z-index 1000） */
		.af-dialog-root {
		  position: fixed;
		  inset: 0;
		  z-index: 1000;
		  display: flex;
		  align-items: center;
		  justify-content: center;
		  padding: max(24px, var(--dsh-frame-overlay-top, calc(var(--dsh-frame-chrome-top, 0px) + 24px))) 24px;
		  box-sizing: border-box;
		}
		.af-dialog-scrim {
		  position: absolute;
		  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
		  background: var(--dsh-plugin-scrim);
		  animation: af-fade-in var(--ds-transition-duration, .2s) var(--dsh-plugin-ease);
		}
		.af-dialog-panel {
		  position: relative;
		  z-index: 1;
		  display: flex;
		  flex-direction: column;
		  width: min(440px, 100%);
		  max-height: calc(100dvh - var(--dsh-frame-chrome-top, 0px) - 48px);
		  padding: 0 0 24px;
		  border: 0;
		  border-radius: var(--dsw-radius-panel, 28px);
		  background: var(--dsw-alias-bg-layer-2);
		  box-shadow: var(--dsh-plugin-elevation-dialog);
		  overflow: hidden;
		  animation: af-dialog-in var(--ds-transition-duration, .2s) var(--dsh-plugin-ease);
		}
		.af-dialog-panel-wide {
		  width: min(600px, 100%);
		}
		.af-dialog-panel:focus {
		  outline: none;
		}
		.af-dialog-head {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  padding: 22px 14px 12px 24px;
		  flex-shrink: 0;
		}
		.af-dialog-title {
		  margin: 0;
		  font-size: 16px;
		  line-height: 24px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-dialog-body {
		  display: flex;
		  flex-direction: column;
		  gap: 14px;
		  min-width: 0;
		  min-height: 0;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  padding: 8px 24px 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-dialog-footer {
		  display: flex;
		  align-items: center;
		  justify-content: flex-end;
		  gap: 8px;
		  padding: 20px 24px 0;
		  flex-shrink: 0;
		}
		.af-dialog-footer .af-btn {
		  min-width: 72px;
		}
		.af-dialog-confirm {
		  min-width: 136px;
		}
		@keyframes af-fade-in {
		  from { opacity: 0; }
		  to { opacity: 1; }
		}
		@keyframes af-dialog-in {
		  from { opacity: 0; transform: translateY(6px); }
		  to { opacity: 1; transform: translateY(0); }
		}

		/* 弹窗内清爽列表行（无套娃边框盒） */
		.af-dialog-list {
		  display: flex;
		  flex-direction: column;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		}
		.af-dialog-row {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 12px;
		  padding: 10px 0;
		  border-bottom: .5px solid var(--dsw-alias-border-l2);
		}
		.af-dialog-row-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}

		/* 模板库（Starter Gallery：左列表多选 + 右只读预览） */
		.af-dialog-panel:has(.af-starter) {
		  width: min(920px, 100%);
		}
		.af-starter {
		  display: flex;
		  flex-direction: column;
		  gap: 14px;
		  min-width: 0;
		  flex-shrink: 0;
		}
		.af-starter-filters {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  flex-wrap: wrap;
		}
		.af-starter-search {
		  flex: 1 1 220px;
		  width: auto;
		}
		.af-starter-cat {
		  flex: 0 1 200px;
		  min-width: 160px;
		}
		.af-starter-cat .af-select-trigger {
		  height: 34px;
		}
		.af-starter-switch {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		  cursor: default;
		}
		.af-starter-main {
		  display: grid;
		  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		  gap: 16px;
		  align-items: stretch;
		  height: clamp(260px, 44dvh, 460px);
		  min-height: 0;
		}
		.af-starter-list {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		  min-height: 0;
		  min-width: 0;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  padding-right: 4px;
		}
		.af-starter-card {
		  position: relative;
		  display: flex;
		  align-items: flex-start;
		  gap: 10px;
		  flex-shrink: 0;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-xl, 20px);
		  cursor: pointer;
		}
		@media (hover: hover) {
		  .af-starter-card:hover {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-starter-card-checked {
		  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
		}
		.af-starter-card-active {
		  box-shadow: inset 0 0 0 .5px var(--dsh-plugin-accent);
		}
		.af-starter-card-check {
		  position: relative;
		  z-index: 1;
		  flex-shrink: 0;
		}
		.af-starter-card-main {
		  flex: 1;
		  min-width: 0;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-starter-card-head {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  min-width: 0;
		  flex-wrap: wrap;
		}
		.af-starter-card-hit {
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
		.af-starter-card-hit::after {
		  content: "";
		  position: absolute;
		  inset: 0;
		  border-radius: var(--dsw-radius-xl, 20px);
		}
		.af-starter-card-desc {
		  margin: 0;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		  display: -webkit-box;
		  -webkit-box-orient: vertical;
		  -webkit-line-clamp: 2;
		  overflow: hidden;
		}
		.af-starter-card-meta {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}
		.af-starter-badge {
		  display: inline-flex;
		  align-items: center;
		  height: 18px;
		  padding: 0 6px;
		  border-radius: var(--dsw-radius-xs, 4px);
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 500;
		  white-space: nowrap;
		}
		.af-starter-badge-safe {
		  color: var(--dsw-alias-state-success-primary);
		  background: var(--dsw-alias-state-success-tertiary);
		}
		.af-starter-badge-write,
		.af-starter-badge-other {
		  color: var(--dsw-alias-state-warn-label, var(--dsh-plugin-warn));
		  background: var(--dsw-alias-state-warn-tertiary);
		}
		.af-starter-badge-high {
		  color: var(--dsh-plugin-danger);
		  background: var(--dsw-alias-state-error-tertiary);
		}
		.af-starter-preview {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		  min-height: 0;
		  min-width: 0;
		  overflow-y: auto;
		  scrollbar-gutter: stable;
		  padding: 2px 4px 2px 16px;
		  border-left: .5px solid var(--dsw-alias-border-l2);
		}
		.af-starter-preview-head {
		  display: flex;
		  flex-direction: column;
		  gap: 4px;
		}
		.af-starter-preview-title {
		  font-size: 14px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}
		.af-starter-preview-desc {
		  margin: 0;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-starter-preview-empty {
		  display: flex;
		  align-items: center;
		  justify-content: center;
		  height: 100%;
		  font-size: 13px;
		  line-height: 20px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-starter-meta {
		  display: flex;
		  flex-direction: column;
		  gap: 4px;
		  margin: 0;
		}
		.af-starter-meta-row {
		  display: grid;
		  grid-template-columns: 96px minmax(0, 1fr);
		  gap: 8px;
		  font-size: 12px;
		  line-height: 18px;
		}
		.af-starter-meta-row dt {
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-starter-meta-row dd {
		  margin: 0;
		  color: var(--dsw-alias-label-secondary);
		  overflow-wrap: anywhere;
		}
		.af-starter-pre {
		  margin: 0;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-secondary);
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 18px;
		  white-space: pre-wrap;
		  overflow-wrap: anywhere;
		}
		.af-starter-empty {
		  display: flex;
		  flex-direction: column;
		  align-items: flex-start;
		  gap: 10px;
		  padding: 24px 12px;
		}
		.af-starter-options {
		  display: grid;
		  grid-template-columns: repeat(3, minmax(0, 1fr));
		  gap: 14px;
		  padding-top: 12px;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		}
		.af-starter-choice {
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  flex-wrap: wrap;
		}
		.af-starter-choice-btn {
		  height: 28px;
		  padding: 0 10px;
		  border: .5px solid var(--dsw-alias-border-l3);
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: transparent;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		  font-family: inherit;
		  cursor: pointer;
		  outline-offset: 2px;
		}
		.af-starter-choice-btn[aria-pressed="true"] {
		  border-color: var(--dsh-plugin-accent);
		  color: var(--dsh-plugin-accent);
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-starter-choice-btn:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		@media (hover: hover) {
		  .af-starter-choice-btn:hover:not(:disabled) {
		    background: var(--dsw-alias-interactive-bg-hover);
		  }
		}
		.af-starter-note {
		  display: flex;
		  align-items: flex-start;
		  gap: 8px;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-interactive-bg-hover);
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		}

		/* 模板库双 Tab 与团队模板卡片 */
		.af-starter-tabs {
		  display: flex;
		  align-items: center;
		}
		.af-starter-badge-parallel {
		  color: var(--dsw-alias-state-business-primary, var(--dsh-plugin-accent));
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-starter-badge-staged {
		  color: var(--dsw-alias-state-warn-label, var(--dsh-plugin-warn));
		  background: var(--dsw-alias-state-warn-tertiary);
		}
		.af-starter-stage {
		  display: flex;
		  flex-direction: column;
		  gap: 6px;
		}
		.af-starter-stage-label {
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-starter-member {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		  padding: 8px 10px;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-3);
		}
		.af-starter-member-head {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-starter-member-name {
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}

		/* 轻提示（5.8，z-index 1100） */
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
		  line-height: 20px;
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

		/* 对话框快捷点将（conversation.input.left） */
		.af-composer-wrap {
		  position: relative;
		  display: inline-flex;
		  align-items: center;
		}
		.af-composer-menu {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		  overflow: hidden;
		}
		.af-composer-head {
		  display: flex;
		  flex-direction: column;
		  gap: 6px;
		  padding: 4px;
		  flex-shrink: 0;
		}
		.af-composer-list {
		  flex: 1 1 auto;
		  min-height: 0;
		  overflow-y: auto;
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.af-menu-item-active {
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-composer-row-top {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 6px;
		  min-width: 0;
		}
		.af-composer-row-name {
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}
		.af-composer-badges {
		  display: inline-flex;
		  align-items: center;
		  gap: 4px;
		  flex-shrink: 0;
		}
		.af-composer-badge {
		  display: inline-flex;
		  align-items: center;
		  padding: 0 5px;
		  height: 18px;
		  border-radius: var(--dsw-radius-xs, 4px);
		  border: .5px solid var(--dsw-alias-border-primary);
		  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-secondary));
		  color: var(--dsw-alias-label-secondary);
		  font-size: 11px;
		  line-height: 16px;
		  white-space: nowrap;
		}
		.af-composer-badge-model {
		  max-width: 96px;
		  overflow: hidden;
		  text-overflow: ellipsis;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-composer-footer {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  margin-top: 2px;
		  padding: 6px 8px 4px;
		  border-top: .5px solid var(--dsw-alias-border-primary);
		  flex-shrink: 0;
		}
		.af-composer-kbd {
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-tertiary);
		  white-space: nowrap;
		  overflow: hidden;
		  text-overflow: ellipsis;
		}
		.af-composer-orch {
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  flex-shrink: 0;
		}
		.af-composer-orch-label {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		}

		.af-editor-footer {
		  display: flex;
		  align-items: center;
		  justify-content: flex-end;
		  gap: 8px;
		  padding-top: 4px;
		}

		@media (width <= 767px) {
		  .af-shell {
		    padding-left: 20px;
		    padding-right: 20px;
		  }
		  .af-team-builder {
		    grid-template-columns: 1fr;
		  }
		  .af-starter-main {
		    grid-template-columns: 1fr;
		    height: auto;
		  }
		  .af-starter-list {
		    max-height: 200px;
		  }
		  .af-starter-preview {
		    max-height: 260px;
		    padding-left: 0;
		    border-left: 0;
		  }
		  .af-starter-options {
		    grid-template-columns: 1fr;
		  }
		}
		.af-settings-section {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		  padding: 12px 14px;
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-2);
		  border: .5px solid var(--dsw-alias-border-l4);
		}
		.af-settings-section-title {
		  margin: 0;
		  font-size: 12px;
		  font-weight: 600;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-settings-row {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 12px;
		}
		.af-settings-row-info {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		  min-width: 0;
		}
		.af-settings-row-title {
		  font-size: 13px;
		  font-weight: 500;
		  line-height: 18px;
		  color: var(--dsw-alias-label-primary);
		}
		.af-settings-row-desc {
		  font-size: 12px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-settings-path {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  padding: 6px 8px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-3);
		}
		.af-settings-path-text {
		  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-secondary);
		  overflow: hidden;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		  min-width: 0;
		}
		.af-usage-stale {
		  display: inline-flex;
		  align-items: center;
		  padding: 0 5px;
		  height: 16px;
		  margin-left: 6px;
		  border-radius: var(--dsw-radius-xs, 4px);
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-label-tertiary);
		  background: var(--dsw-alias-bg-module-platform);
		}
		.af-usage-warn {
		  display: inline-flex;
		  align-items: center;
		  padding: 0 5px;
		  height: 16px;
		  margin-left: 6px;
		  border-radius: var(--dsw-radius-xs, 4px);
		  font-size: 11px;
		  line-height: 16px;
		  color: var(--dsw-alias-state-warn, var(--dsw-alias-label-secondary));
		  background: var(--dsw-alias-bg-module-platform);
		}
		.af-composer-badge-project {
		  color: var(--dsh-plugin-accent);
		}
		@media (width <= 640px) {
		  .af-grid-2, .af-roster-inputs {
		    grid-template-columns: 1fr;
		  }
		  .af-setting-main {
		    padding-right: 12px;
		  }
		  .af-search {
		    width: 100%;
		  }
		}
		@media (pointer: coarse) {
		  .af-row {
		    min-height: 44px;
		  }
		}
		@media (prefers-reduced-motion: reduce) {
		  .af-switch-thumb,
		  .af-seg-thumb,
		  .af-seg-btn,
		  .af-tab,
		  .af-row-hover-actions,
		  .af-skeleton-box,
		  .af-dialog-scrim,
		  .af-dialog-panel {
		    animation: none;
		    transition: none;
		  }
		  .af-toast {
		    animation: af-toast-out .01s linear var(--dsh-toast-hold, 3000ms) forwards;
		  }
		}

		/* v2 云端模板同步条与团队内嵌成员摘要 */
		.af-starter-sync {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 8px;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-starter-preview-actions {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		}
		.af-starter-member-tools {
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-tertiary);
		}

		/* 高级运行策略折叠区与阈值滑块（遵守 dsh-plugin-ui-spec.md） */
		.af-advanced-details {
		  border: .5px solid var(--dsw-alias-border-l3);
		  border-radius: var(--dsw-radius-md, 12px);
		  background: var(--dsw-alias-bg-layer-2);
		  padding: 0 14px;
		}
		.af-advanced-summary {
		  padding: 12px 0;
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-secondary);
		  cursor: pointer;
		  user-select: none;
		  outline-offset: 2px;
		}
		.af-advanced-body {
		  display: flex;
		  flex-direction: column;
		  gap: 12px;
		  padding: 4px 0 14px;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		}
		.af-range-row {
		  display: flex;
		  align-items: center;
		  gap: 12px;
		}
		.af-range-input {
		  flex: 1;
		  min-width: 0;
		  accent-color: var(--dsh-plugin-accent);
		  cursor: pointer;
		}
		.af-range-input:disabled {
		  opacity: .4;
		  cursor: not-allowed;
		}
		.af-range-value {
		  flex-shrink: 0;
		  min-width: 40px;
		  text-align: right;
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-primary);
		}

		/* 对话内原生 action-cards 交互面板（严格遵守 dsh-plugin-ui-spec.md） */
		.af-card {
		  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
		  --dsh-plugin-danger: var(--dsw-alias-state-error-primary, #ec1313);
		  --dsh-plugin-warn: var(--dsw-alias-state-warn-primary, #d97706);
		  --dsh-plugin-success: var(--dsw-alias-state-success-primary, #16a34a);
		  --dsh-plugin-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);
		  --dsh-plugin-motion: var(--ds-transition-duration-fast, .1s);
		  --dsh-plugin-ease: var(--ds-ease-in-out, cubic-bezier(.4, 0, .2, 1));

		  display: flex;
		  flex-direction: column;
		  gap: 12px;
		  padding: 14px;
		  border-radius: var(--dsw-radius-lg, 16px);
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: var(--dsw-alias-bg-layer-1);
		  color: var(--dsw-alias-label-primary);
		  font-family: inherit;
		  font-size: 13px;
		  line-height: 20px;
		}
		.af-card-summary {
		  display: flex;
		  flex-direction: column;
		  gap: 4px;
		}
		.af-card-candidates {
		  display: flex;
		  align-items: center;
		  flex-wrap: wrap;
		  gap: 8px;
		}
		.af-card-form {
		  display: flex;
		  flex-direction: column;
		  gap: 10px;
		}
		.af-card-row-head {
		  display: flex;
		  align-items: center;
		  gap: 8px;
		  flex-wrap: wrap;
		}
		.af-card-badge {
		  display: inline-flex;
		  align-items: center;
		  height: 20px;
		  padding: 0 8px;
		  border-radius: 999px;
		  corner-shape: round;
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-secondary);
		  font-size: 11px;
		  line-height: 16px;
		  font-weight: 500;
		  white-space: nowrap;
		}
		.af-card-source-badge {
		  color: var(--dsw-alias-state-business-primary);
		  border-color: var(--dsw-alias-border-l2);
		}
		.af-card-id-row {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		}
		.af-card-id-row .af-input {
		  flex: 1;
		  min-width: 0;
		}
		.af-card-model-box {
		  display: flex;
		  flex-direction: column;
		  gap: 6px;
		}
		.af-card-tools {
		  display: flex;
		  flex-wrap: wrap;
		  gap: 6px;
		}
		.af-card-tool-chip {
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  min-height: 28px;
		  padding: 2px 8px;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: var(--dsw-alias-bg-layer-2);
		  cursor: pointer;
		}
		.af-card-tool-chip-on {
		  border-color: var(--dsw-alias-border-l4);
		  background: var(--dsw-alias-interactive-bg-hover);
		}
		.af-card-tool-name {
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-primary);
		}
		.af-card-risk {
		  display: inline-flex;
		  align-items: center;
		  padding: 0 6px;
		  height: 16px;
		  border-radius: 999px;
		  corner-shape: round;
		  font-size: 10px;
		  line-height: 16px;
		  font-weight: 500;
		}
		.af-card-risk-high {
		  color: var(--dsh-plugin-danger);
		  background: var(--dsw-alias-state-error-tertiary);
		}
		.af-card-risk-write {
		  color: var(--dsh-plugin-warn);
		  background: var(--dsw-alias-state-warn-tertiary);
		}
		.af-card-toggles {
		  display: flex;
		  flex-wrap: wrap;
		  gap: 10px;
		}
		.af-card-details {
		  border: .5px solid var(--dsw-alias-border-l3);
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-2);
		  padding: 0 10px;
		}
		.af-card-details-summary {
		  padding: 8px 0;
		  font-size: 12px;
		  line-height: 18px;
		  font-weight: 500;
		  color: var(--dsw-alias-label-secondary);
		  cursor: pointer;
		  user-select: none;
		  outline-offset: 2px;
		}
		.af-card-details .af-textarea {
		  margin-bottom: 10px;
		}
		.af-card-raw-wrap {
		  display: flex;
		  flex-direction: column;
		  align-items: flex-start;
		  gap: 8px;
		  padding-bottom: 10px;
		}
		.af-card-raw-pre {
		  width: 100%;
		  box-sizing: border-box;
		  margin: 0;
		  padding: 8px 10px;
		  max-height: 220px;
		  overflow: auto;
		  border-radius: var(--dsw-radius-sm, 8px);
		  border: .5px solid var(--dsw-alias-border-l2);
		  background: var(--dsw-alias-bg-layer-3);
		  color: var(--dsw-alias-label-secondary);
		  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
		  font-size: 12px;
		  line-height: 18px;
		  white-space: pre-wrap;
		  word-break: break-word;
		}
		.af-card-members {
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		}
		.af-card-member {
		  display: flex;
		  flex-direction: column;
		  gap: 8px;
		  padding: 10px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l3);
		  background: var(--dsw-alias-bg-layer-2);
		}
		.af-card-member-head {
		  display: flex;
		  align-items: center;
		  gap: 6px;
		}
		.af-card-status {
		  display: flex;
		  align-items: center;
		  justify-content: space-between;
		  gap: 10px;
		  flex-wrap: wrap;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsw-alias-border-l3);
		}
		.af-card-status-created {
		  border-color: var(--dsh-plugin-success);
		  background: var(--dsw-alias-state-success-tertiary, var(--dsw-alias-bg-layer-2));
		  color: var(--dsw-alias-label-primary);
		}
		.af-card-status-muted {
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-tertiary);
		}
		.af-card-status-main {
		  display: inline-flex;
		  align-items: center;
		  flex-wrap: wrap;
		  gap: 8px;
		  color: var(--dsh-plugin-success);
		}
		.af-card-status-title {
		  font-weight: 500;
		}
		.af-card-status-name {
		  color: var(--dsw-alias-label-primary);
		  font-weight: 500;
		}
		.af-card-error-box {
		  display: flex;
		  flex-direction: column;
		  gap: 6px;
		  padding: 10px 12px;
		  border-radius: var(--dsw-radius-md, 12px);
		  border: .5px solid var(--dsh-plugin-danger);
		  background: var(--dsw-alias-state-error-tertiary);
		}
		.af-card-error-title {
		  font-size: 13px;
		  line-height: 20px;
		  font-weight: 500;
		  color: var(--dsh-plugin-danger);
		}
		.af-card-error-desc {
		  margin: 0;
		  font-size: 12px;
		  line-height: 18px;
		  color: var(--dsw-alias-label-secondary);
		}
		.af-card-check-row {
		  display: inline-flex;
		  align-items: center;
		  gap: 8px;
		  margin-top: 6px;
		  font-size: 12px;
		  line-height: 18px;
		  cursor: pointer;
		}
		.af-card-footer {
		  display: flex;
		  align-items: center;
		  justify-content: flex-end;
		  gap: 8px;
		  padding-top: 4px;
		  border-top: .5px solid var(--dsw-alias-border-l2);
		}
		`

		function useStyle() {
			useEffect(() => {
				if (typeof document === 'undefined') return
				let el = document.getElementById(STYLE_ID)
				if (!el) {
					el = document.createElement('style')
					el.id = STYLE_ID
					el.textContent = CSS
					document.head.appendChild(el)
				} else if (el.textContent !== CSS) {
					el.textContent = CSS
				}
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

		function formatToolChipLabel(tool) {
			return tool === 'edit' ? t('toolEditLabel') : tool
		}

		function triBoolToDraft(val) {
			return val === true ? 'true' : (val === false ? 'false' : '')
		}

		function draftToTriBool(val) {
			return val === 'true' ? true : (val === 'false' ? false : undefined)
		}

		function inferPresetMcpMode(preset) {
			if (preset && (preset.mcpMode === 'none' || preset.mcpMode === 'allowlist' || preset.mcpMode === 'unrestricted')) {
				return preset.mcpMode
			}
			return Array.isArray(preset && preset.mcp) && preset.mcp.length > 0 ? 'allowlist' : 'unrestricted'
		}

		/** 空白子智能体草稿（新建默认 mcpMode='none' 引导最小权限）。 */
		function blankDraft(existingIds) {
			const taken = new Set(existingIds || [])
			let id
			do {
				id = 'p-' + Math.random().toString(36).slice(2, 8)
			} while (taken.has(id))
			return {
				id, name: '', description: '', systemPrompt: '',
				model: '', reasoningEffort: '',
				mcpMode: 'none', mcpText: '', skills: [], skillsMode: 'inline',
				tools: ['read', 'glob', 'grep'], enabled: true, isNew: true,
				compaction: '', timeContext: '', subagentControl: '',
				loadProjectInstructions: '', timeoutMs: '',
				_legacy: {},
			}
		}

		/** 已有预设转编辑草稿（无损暂存界面已隐藏的旧字段，保存时不丢数据）。 */
		function presetToDraft(preset, meta) {
			const legacy = {}
			if (preset.runtimeContext) legacy.runtimeContext = preset.runtimeContext
			if (preset.personaMode) legacy.personaMode = preset.personaMode
			if (Array.isArray(preset.tags) && preset.tags.length > 0) legacy.tags = preset.tags.slice()
			if (Array.isArray(preset.extraPlugins) && preset.extraPlugins.length > 0) legacy.extraPlugins = preset.extraPlugins
			if (preset.pinned === true) legacy.pinned = true
			return {
				id: preset.id,
				name: preset.name || '',
				description: preset.description || '',
				systemPrompt: preset.systemPrompt || '',
				model: preset.model || '',
				reasoningEffort: preset.reasoningEffort || '',
				mcpMode: inferPresetMcpMode(preset),
				mcpText: Array.isArray(preset.mcp) ? preset.mcp.join(', ') : '',
				skills: Array.isArray(preset.skills) ? preset.skills.slice() : [],
				skillsMode: preset.skillsMode === 'progressive' ? 'progressive' : 'inline',
				tools: Array.isArray(preset.tools) ? preset.tools.slice() : [],
				enabled: preset.enabled !== false,
				compaction: preset.compaction === 'auto' || preset.compaction === 'off' ? preset.compaction : '',
				timeContext: triBoolToDraft(preset.timeContext),
				subagentControl: triBoolToDraft(preset.subagentControl),
				loadProjectInstructions: preset.loadProjectInstructions === true
					? 'true'
					: (preset.loadProjectInstructions === false
						? 'false'
						: (preset.loadProjectInstructions === 'auto' ? 'auto' : '')),
				timeoutMs: Number.isInteger(preset.timeoutMs) && preset.timeoutMs > 0 ? String(preset.timeoutMs) : '',
				isNew: false,
				_legacy: legacy,
			}
		}

		/** 克隆已有预设为新草稿。 */
		function clonePresetToDraft(preset, existingIds, meta) {
			const taken = new Set(existingIds || [])
			let nextId = preset.id + '-copy'
			let seq = 2
			while (taken.has(nextId)) nextId = preset.id + '-copy-' + seq++
			const base = presetToDraft(preset, meta)
			return {
				...base,
				id: nextId,
				name: preset.name + (getLang() === 'en' ? ' (Copy)' : ' 副本'),
				isNew: true,
			}
		}

		/** 空白预设团队草稿。 */
		function blankTeamDraft(existingTeamIds) {
			const taken = new Set(existingTeamIds || [])
			let id
			do {
				id = 'team-' + Math.random().toString(36).slice(2, 6)
			} while (taken.has(id))
			return {
				id,
				name: '',
				description: '',
				mode: 'parallel',
				notes: '',
				enabled: true,
				members: [],
				isNew: true,
			}
		}

		function teamMemberToDraft(m) {
			return {
				memberId: m.memberId || '',
				name: m.name || '',
				description: m.description || '',
				systemPrompt: m.systemPrompt || '',
				tools: Array.isArray(m.tools) ? m.tools.slice() : [],
				model: m.model || '',
				reasoningEffort: m.reasoningEffort || '',
				skills: Array.isArray(m.skills) ? m.skills.slice() : [],
				skillsMode: m.skillsMode === 'progressive' ? 'progressive' : 'inline',
				mcp: Array.isArray(m.mcp) ? m.mcp.slice() : [],
				mcpMode: m.mcpMode === 'none' || m.mcpMode === 'allowlist' || m.mcpMode === 'unrestricted' ? m.mcpMode : '',
				runtimeContext: m.runtimeContext || '',
				personaMode: m.personaMode || '',
				compaction: m.compaction === 'auto' || m.compaction === 'off' ? m.compaction : '',
				timeContext: triBoolToDraft(m.timeContext),
				subagentControl: triBoolToDraft(m.subagentControl),
				loadProjectInstructions: m.loadProjectInstructions === true
					? 'true'
					: (m.loadProjectInstructions === false
						? 'false'
						: (m.loadProjectInstructions === 'auto' ? 'auto' : '')),
				timeoutMs: Number.isInteger(m.timeoutMs) && m.timeoutMs > 0 ? String(m.timeoutMs) : '',
				enabled: m.enabled !== false,
				extraPlugins: Array.isArray(m.extraPlugins) ? m.extraPlugins : [],
				sourcePresetId: m.sourcePresetId || m.presetId || '',
				sourcePresetHash: m.sourcePresetHash || '',
				writeScopesText: Array.isArray(m.writeScopes) ? m.writeScopes.join(', ') : '',
				degraded: m.degraded === true,
				alias: m.alias || '',
				roleInTeam: m.roleInTeam || '',
				stage: m.stage || 1,
			}
		}

		function teamToDraft(team) {
			return {
				id: team.id,
				name: team.name || '',
				description: team.description || '',
				mode: team.mode === 'staged' ? 'staged' : 'parallel',
				notes: team.notes || '',
				enabled: team.enabled !== false,
				members: Array.isArray(team.members) ? team.members.map(teamMemberToDraft) : [],
				isNew: false,
			}
		}

		/** 克隆已有团队为新草稿（team id 自动避撞）。 */
		function cloneTeamToDraft(team, existingTeamIds) {
			const taken = new Set(existingTeamIds || [])
			let nextId = team.id + '-copy'
			let seq = 2
			while (taken.has(nextId)) nextId = team.id + '-copy-' + seq++
			const base = teamToDraft(team)
			return {
				...base,
				id: nextId,
				name: (team.name || '') + (getLang() === 'en' ? ' (Copy)' : ' 副本'),
				isNew: true,
			}
		}

		function deleteStageFromDraft(draft, stage, activeStage, stageCount) {
			const nextCount = Math.max(1, stageCount - 1)
			return {
				draft: {
					...draft,
					members: (draft.members || []).map((m) => ((m.stage || 1) > stage ? { ...m, stage: (m.stage || 1) - 1 } : m)),
				},
				activeStage: Math.min(activeStage, Math.max(1, nextCount)),
			}
		}

		function fnv1aHash(str) {
			let h = 2166136261
			for (let i = 0; i < str.length; i++) {
				h ^= str.charCodeAt(i)
				h = Math.imul(h, 16777619)
			}
			return (h >>> 0).toString(36)
		}

		/** 从名称确定性推导合法 slug ID：ASCII 词转 kebab-case；纯 CJK 用 FNV-1a 短 hash（打字不跳变），并自动避撞。 */
		function autoSlugifyName(name, existingIds, prefix) {
			const taken = new Set(existingIds || [])
			const raw = String(name == null ? '' : name).trim()
			if (raw === '') return ''
			const p = typeof prefix === 'string' && prefix !== '' ? prefix : 'agent'
			let ascii = raw.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
			let base
			if (ascii === '' || !/[a-z]/.test(ascii)) {
				base = p + '-' + fnv1aHash(raw)
			} else {
				if (!/^[a-z]/.test(ascii)) ascii = p + '-' + ascii
				base = ascii
			}
			base = base.slice(0, 32).replace(/-+$/, '')
			let candidate = base
			let seq = 2
			while (taken.has(candidate)) candidate = base.slice(0, 28) + '-' + seq++
			return candidate
		}

		/** 从名称推导合法 slug ID。 */
		function slugifyName(name, existingIds, prefix) {
			const taken = new Set(existingIds || [])
			let base = String(name || '')
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-+|-+$/g, '')
			if (!base || !/^[a-z]/.test(base)) base = (prefix || 'agent') + '-' + (base || Math.random().toString(36).slice(2, 6))
			let candidate = base.slice(0, 32).replace(/-+$/, '')
			let seq = 2
			while (taken.has(candidate)) {
				candidate = base.slice(0, 28) + '-' + seq++
			}
			return candidate
		}

		function parseWriteScopesText(text) {
			if (typeof text !== 'string') return []
			const seen = new Set()
			const result = []
			for (const part of text.split(/[,，、\r\n]+/)) {
				const item = part.trim()
				if (!item || seen.has(item)) continue
				seen.add(item)
				result.push(item)
			}
			return result
		}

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

		function sameOrderedStrings(a, b) {
			const len = a.length
			if (len !== b.length) return false
			for (let i = 0; i < len; i++) {
				if (a[i] !== b[i]) return false
			}
			return true
		}

		function sameUnorderedStrings(a, b) {
			const listA = a || []
			const listB = b || []
			const len = listA.length
			if (len !== listB.length) return false
			if (len === 0) return true
			let orderedMatch = true
			for (let i = 0; i < len; i++) {
				if (listA[i] !== listB[i]) { orderedMatch = false; break }
			}
			if (orderedMatch) return true
			const counts = new Map()
			for (let i = 0; i < len; i++) counts.set(listA[i], (counts.get(listA[i]) || 0) + 1)
			for (let i = 0; i < len; i++) {
				const prev = counts.get(listB[i])
				if (!prev) return false
				if (prev === 1) counts.delete(listB[i])
				else counts.set(listB[i], prev - 1)
			}
			return counts.size === 0
		}

		function isDraftDirty(draft, initial) {
			if (!draft || !initial) return false
			if (draft.id !== initial.id) return true
			if (draft.name !== initial.name) return true
			if (draft.description !== initial.description) return true
			if (draft.systemPrompt !== initial.systemPrompt) return true
			if ((draft.model || '') !== (initial.model || '')) return true
			if ((draft.reasoningEffort || '') !== (initial.reasoningEffort || '')) return true
			if ((draft.mcpMode || '') !== (initial.mcpMode || '')) return true
			if ((draft.compaction || '') !== (initial.compaction || '')) return true
			if ((draft.timeContext || '') !== (initial.timeContext || '')) return true
			if ((draft.subagentControl || '') !== (initial.subagentControl || '')) return true
			if ((draft.loadProjectInstructions || '') !== (initial.loadProjectInstructions || '')) return true
			if (String(draft.timeoutMs || '') !== String(initial.timeoutMs || '')) return true
			if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
			if ((draft.mcpText || '') !== (initial.mcpText || '')
				&& !sameOrderedStrings(parseMcpText(draft.mcpText || ''), parseMcpText(initial.mcpText || ''))) return true
			if (!sameUnorderedStrings(draft.skills, initial.skills)) return true
			if ((draft.skillsMode || 'inline') !== (initial.skillsMode || 'inline')) return true
			return !sameUnorderedStrings(draft.tools, initial.tools)
		}

		function isTeamDraftDirty(draft, initial) {
			if (!draft || !initial) return false
			if (draft.id !== initial.id) return true
			if (draft.name !== initial.name) return true
			if (draft.description !== initial.description) return true
			if (draft.mode !== initial.mode) return true
			if ((draft.notes || '') !== (initial.notes || '')) return true
			if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
			const a = draft.members || []
			const b = initial.members || []
			if (a.length !== b.length) return true
			for (let i = 0; i < a.length; i++) {
				if (!a[i] || !b[i]) return true
				if (JSON.stringify(teamMemberToDraft(a[i])) !== JSON.stringify(teamMemberToDraft(b[i]))) return true
			}
			return false
		}

		function buildModelMap(availableModels) {
			const map = new Map()
			if (Array.isArray(availableModels)) {
				for (let i = 0; i < availableModels.length; i++) {
					const m = availableModels[i]
					if (m && m.value) map.set(m.value, m)
				}
			}
			return map
		}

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

		/** 识别子智能体能力原型，供前导视觉标使用（pure / readonly / coding / mcp）。 */
		function detectPresetArchetype(preset) {
			const tools = Array.isArray(preset.tools) ? preset.tools : []
			const mcp = Array.isArray(preset.mcp) ? preset.mcp : []
			if (tools.some((x) => x === 'write' || x === 'edit' || x === 'pwsh' || x === 'bash')) return 'coding'
			if (mcp.length > 0) return 'mcp'
			if (tools.length > 0) return 'readonly'
			return 'pure'
		}

		/** 生成子智能体纯排版单行元数据（用 · 分隔，彻底告别胶囊风暴）。 */
		function formatPresetMetaLine(preset, availableModels, meta) {
			const parts = []
			const matchedModel = preset.model
				? (availableModels instanceof Map
					? (availableModels.get(preset.model) || null)
					: (availableModels || []).find((m) => m.value === preset.model))
				: null
			const modelLabel = matchedModel ? matchedModel.label : (preset.model || t('inheritMainModel'))
			if (preset.reasoningEffort) {
				const eff = matchedModel && matchedModel.reasoningEfforts
					? matchedModel.reasoningEfforts.find((e) => e.id === preset.reasoningEffort)
					: null
				parts.push(modelLabel + ' (' + t('effortPrefix') + (eff ? eff.name : preset.reasoningEffort) + ')')
			} else {
				parts.push(modelLabel)
			}
			const tools = Array.isArray(preset.tools) ? preset.tools : []
			parts.push(tools.length > 0 ? t('toolsCountMeta', { n: tools.length }) : t('pureReasoningMeta'))
			if (Array.isArray(preset.skills) && preset.skills.length > 0) {
				parts.push(t('skillsCountMeta', { n: preset.skills.length }))
			}
			if (Array.isArray(preset.mcp) && preset.mcp.length > 0) {
				parts.push(t('mcpCountMeta', { n: preset.mcp.length }))
			}
			if (meta && meta.scope === 'workspace') {
				parts.push(meta.overridesUser ? t('workspaceOverrideMeta') : t('workspaceMeta'))
			}
			return parts.join(' · ')
		}

		/** 生成预设团队纯排版流程摘要（并行：A + B + C；分阶段：阶段1: A → 阶段2: B + C）。 */
		function formatTeamFlowLine(team, presets, health, meta) {
			let members
			if (health && Array.isArray(health.members)) {
				members = health.members
			} else {
				members = (team.members || []).map((m) => ({
					...m,
					displayName: m.alias || m.name || m.sourcePresetId || m.memberId,
				}))
			}
			const parts = []
			if (team.mode === 'staged') {
				const byStage = new Map()
				for (const m of members) {
					const st = m.stage || 1
					if (!byStage.has(st)) byStage.set(st, [])
					byStage.get(st).push(m.displayName)
				}
				const stages = [...byStage.entries()].sort((a, b) => a[0] - b[0])
				parts.push(t('teamModeTagStaged', { s: stages.length, n: members.length }))
				parts.push(stages.map(([st, names]) => t('teamStageTitle', { n: st }) + ': ' + names.join(' + ')).join(' → '))
			} else {
				parts.push(t('teamModeTagParallel', { n: members.length }))
				parts.push(members.map((m) => m.displayName).join(' + '))
			}
			if (meta && meta.scope === 'workspace') {
				parts.push(meta.overridesUser ? t('workspaceOverrideMeta') : t('workspaceMeta'))
			}
			return parts.join(' · ')
		}

		/** 模板库界面偏好：跨弹窗开关、跨重启保留；localStorage 不可用时静默降级为内存态。 */
		const STARTER_PREF_KEY = 'dsh-agent-presets:starter-prefs'

		function readStarterPrefs() {
			try {
				if (typeof window === 'undefined' || !window.localStorage) return {}
				const raw = window.localStorage.getItem(STARTER_PREF_KEY)
				const parsed = raw ? JSON.parse(raw) : null
				return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
			} catch {
				return {}
			}
		}

		function writeStarterPrefs(next) {
			try {
				if (typeof window === 'undefined' || !window.localStorage) return false
				window.localStorage.setItem(STARTER_PREF_KEY, JSON.stringify(next))
				return true
			} catch {
				return false
			}
		}

		function collectEffortIds(efforts) {
			if (!Array.isArray(efforts) || efforts.length === 0) return []
			const out = []
			const seen = new Set()
			for (const e of efforts) {
				const id = typeof e === 'string' ? e : (e && typeof e.id === 'string' ? e.id : '')
				if (!id || seen.has(id)) continue
				seen.add(id)
				out.push(id)
			}
			return out
		}

		function formatModelSub(m) {
			if (!m) return ''
			const ids = collectEffortIds(m.reasoningEfforts)
			const tag = ids.length > 0 ? t('modelEffortsTag', { list: ids.join('/') }) : t('modelEffortsNoneTag')
			return m.value + ' · ' + tag
		}

		function formatEffortHint(selectedModel, unionEfforts) {
			if (selectedModel) {
				const ids = collectEffortIds(selectedModel.reasoningEfforts)
				if (ids.length === 0) return t('fieldEffortNone')
				if (selectedModel.defaultReasoningEffort) {
					return t('fieldEffortSupportedDef', { list: ids.join(' / '), def: selectedModel.defaultReasoningEffort })
				}
				return t('fieldEffortSupported', { list: ids.join(' / ') })
			}
			const uIds = collectEffortIds(unionEfforts)
			if (uIds.length > 0) return t('fieldEffortInheritHint', { list: uIds.join(' / ') })
			return t('fieldEffortHint')
		}

		async function copyText(text) {
			if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
				try {
					await navigator.clipboard.writeText(text)
					return true
				} catch { /* fallback below */ }
			}
			try {
				if (typeof document !== 'undefined') {
					const ta = document.createElement('textarea')
					ta.value = text
					ta.style.position = 'fixed'
					ta.style.opacity = '0'
					document.body.appendChild(ta)
					ta.select()
					document.execCommand('copy')
					document.body.removeChild(ta)
					return true
				}
			} catch { /* ignore */ }
			return false
		}

		// ── components.js ─────────────────────────────────────────────
		/** 统一线条图标集（1.75 线宽，chevron / menuCheck 对齐宿主 5.5 规格）。 */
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
				fill: 'none', stroke: 'currentColor', strokeWidth: props.strokeWidth || 1.75,
				strokeLinecap: 'round', strokeLinejoin: 'round',
				style: { flexShrink: 0 },
			}
			switch (props.name) {
				case 'plus':
					return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
				case 'copy':
					return h('svg', common,
						h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
						h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }),
					)
				case 'trash':
					return h('svg', common, h('path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6' }))
				case 'arrowLeft':
					return h('svg', common, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' }))
				case 'arrowUp':
					return h('svg', common, h('path', { d: 'M12 19V5M5 12l7-7 7 7' }))
				case 'arrowDown':
					return h('svg', common, h('path', { d: 'M12 5v14M19 12l-7 7-7-7' }))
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
				case 'pack':
					return h('svg', common, h('path', { d: 'M12 3v12M7 10l5 5 5-5M4 19h16' }))
				case 'terminal':
					return h('svg', common, h('path', { d: 'M4 17l6-5-6-5M12 19h8' }))
				case 'compass':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 9 }),
						h('polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' }),
					)
				case 'plug':
					return h('svg', common, h('path', { d: 'M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8Z' }))
				case 'sparkles':
					return h('svg', common, h('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }))
				case 'info':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 9 }),
						h('path', { d: 'M12 16v-4M12 8h.01' }),
					)
				case 'alert':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 9 }),
						h('path', { d: 'M12 8v4M12 16h.01' }),
					)
				case 'settings':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 3 }),
						h('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z' }),
					)
				case 'bot':
				default:
					return h('svg', common,
						h('path', { d: 'M12 8V4M10 4h4' }),
						h('rect', { x: 4, y: 8, width: 16, height: 12, rx: 3 }),
						h('path', { d: 'M2 14h2M20 14h2M9 13v2M15 13v2' }),
					)
			}
		}

		/** 侧边栏图标。 */
		function PresetsIcon(props) {
			return h(Icon, { name: 'bot', size: (props && props.size) || 20, strokeWidth: 1.6 })
		}

		/** 单子智能体前导视觉标（40×40，按能力原型区分）。 */
		function LeadGlyph(props) {
			const iconName = props.archetype === 'coding'
				? 'terminal'
				: props.archetype === 'readonly'
					? 'compass'
					: props.archetype === 'mcp'
						? 'plug'
						: 'sparkles'
			return h('span', { className: 'af-glyph', 'aria-hidden': true },
				h(Icon, { name: iconName, size: 17, strokeWidth: 1.6 }),
			)
		}

		/** 预设团队前导叠层徽标（40×40 2×2 成员格，一眼区分多人小队与异常态）。 */
		function TeamLeadGlyph(props) {
			const count = Math.min(4, Math.max(1, props.memberCount || 1))
			const degraded = props.degraded === true
			return h('span', { className: 'af-glyph af-glyph-team', 'aria-hidden': true },
				[0, 1, 2, 3].map((idx) => h('span', {
					key: idx,
					className: 'af-glyph-dot' + (idx < count ? (degraded && idx === count - 1 ? ' af-glyph-dot-warn' : ' af-glyph-dot-on') : ''),
				})),
			)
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
			const extra = props.className ? ' ' + props.className : ''
			return h('button', {
				type: 'button',
				className: 'af-btn' + variant + sizeClass + extra,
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

		/** 宿主原生 5.3 滑动指示块分段控件（支持方向键循环）。 */
		function SegmentedControl(props) {
			const options = props.options || []
			const activeIdx = Math.max(0, options.findIndex((o) => o.value === props.value))
			const btnRefs = useRef([])
			const onKeyDown = (e) => {
				if (!options.length || props.disabled) return
				let next = -1
				if (e.key === 'ArrowRight') next = (activeIdx + 1) % options.length
				else if (e.key === 'ArrowLeft') next = (activeIdx - 1 + options.length) % options.length
				if (next >= 0) {
					e.preventDefault()
					props.onChange(options[next].value)
					btnRefs.current[next]?.focus()
				}
			}
			return h('div', {
				className: 'af-seg',
				role: 'tablist',
				'aria-label': props.ariaLabel || 'Options',
				style: { '--af-seg-count': String(Math.max(1, options.length)), '--af-seg-index': String(activeIdx) },
				onKeyDown,
			},
				h('span', { className: 'af-seg-thumb', 'aria-hidden': true }),
				options.map((opt, idx) => h('button', {
					key: opt.value,
					ref: (el) => { btnRefs.current[idx] = el },
					type: 'button',
					role: 'tab',
					className: 'af-seg-btn',
					'aria-selected': idx === activeIdx,
					tabIndex: idx === activeIdx ? 0 : -1,
					disabled: props.disabled,
					onClick: () => { if (!props.disabled) props.onChange(opt.value) },
				}, opt.label)),
			)
		}

		/** 宿主原生 5.7 模态对话框（打开入焦点、Tab 焦点陷阱、Esc 关闭并归还焦点）。 */
		function ModalDialog(props) {
			const panelRef = useRef(null)
			const openerRef = useRef(null)
			const onCloseRef = useRef(props.onClose)
			onCloseRef.current = props.onClose

			useEffect(() => {
				openerRef.current = typeof document !== 'undefined' ? document.activeElement : null
				const panel = panelRef.current
				if (panel) {
					const first = panel.querySelector('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]')
					if (first && typeof first.focus === 'function') first.focus()
					else panel.focus()
				}
				const onKeyDown = (e) => {
					if (e.key === 'Escape') {
						e.preventDefault()
						e.stopPropagation()
						onCloseRef.current?.()
						return
					}
					if (e.key === 'Tab' && panelRef.current) {
						const focusables = [...panelRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
						if (focusables.length === 0) return
						const firstEl = focusables[0]
						const lastEl = focusables[focusables.length - 1]
						if (e.shiftKey && document.activeElement === firstEl) {
							e.preventDefault()
							lastEl.focus()
						} else if (!e.shiftKey && document.activeElement === lastEl) {
							e.preventDefault()
							firstEl.focus()
						}
					}
				}
				window.addEventListener('keydown', onKeyDown, true)
				return () => {
					window.removeEventListener('keydown', onKeyDown, true)
					if (openerRef.current && typeof openerRef.current.focus === 'function') {
						openerRef.current.focus()
					}
				}
			}, [])

			return h('div', { className: 'af-dialog-root' },
				h('div', {
					className: 'af-dialog-scrim',
					onClick: () => { if (!props.busy) props.onClose?.() },
				}),
				h('div', {
					ref: panelRef,
					role: 'dialog',
					'aria-modal': true,
					'aria-label': props.title,
					tabIndex: -1,
					className: 'af-dialog-panel' + (props.wide ? ' af-dialog-panel-wide' : ''),
				},
					h('div', { className: 'af-dialog-head' },
						h('h2', { className: 'af-dialog-title' }, props.title),
						h(IconButton, { icon: 'close', label: t('close'), disabled: props.busy, onClick: props.onClose }),
					),
					h('div', { className: 'af-dialog-body' }, props.children),
					props.footer ? h('div', { className: 'af-dialog-footer' }, props.footer) : null,
				),
			)
		}

		/** 下拉菜单高度上限（px）：超出即内部滚动，避免长列表顶满视口、盖住对话框页脚。 */
		const MENU_MAX_HEIGHT = 320

		/** 自绘下拉菜单（5.5，z-index 100，视口 12px 夹取 + 内置搜索框）。 */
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

			let currentItem = null
			let firstItem = null
			for (let i = 0; i < topOptions.length; i++) {
				const item = topOptions[i]
				if (!firstItem) firstItem = item
				if (item.value === value) { currentItem = item; break }
			}
			if (!currentItem) {
				outer: for (let g = 0; g < groups.length; g++) {
					const list = groups[g].items || []
					for (let i = 0; i < list.length; i++) {
						const item = list[i]
						if (!firstItem) firstItem = item
						if (item.value === value) { currentItem = item; break outer }
					}
				}
			}
			if (!currentItem) currentItem = firstItem || { value: '', label: '', sub: '' }

			let searchable = false
			let filteredTop = []
			let filteredGroups = []
			let flatItems = []
			if (open) {
				let totalCount = topOptions.length
				for (let g = 0; g < groups.length; g++) totalCount += (groups[g].items || []).length
				searchable = props.searchable !== false && totalCount > 6
				const kw = filter.trim().toLowerCase()
				const matchesFilter = (item) => !kw
					|| String(item.label || '').toLowerCase().includes(kw)
					|| String(item.sub || '').toLowerCase().includes(kw)
					|| String(item.value || '').toLowerCase().includes(kw)

				filteredTop = kw ? topOptions.filter(matchesFilter) : topOptions
				filteredGroups = kw
					? groups.map((g) => ({ label: g.label, items: (g.items || []).filter(matchesFilter) })).filter((g) => g.items.length > 0)
					: groups.filter((g) => Array.isArray(g.items) && g.items.length > 0)
				flatItems = filteredTop.slice()
				for (let g = 0; g < filteredGroups.length; g++) {
					const list = filteredGroups[g].items
					for (let i = 0; i < list.length; i++) flatItems.push(list[i])
				}
			}

			const updatePosition = useCallback(() => {
				const trigger = triggerRef.current
				const menu = menuRef.current
				if (!trigger || !menu) return
				const margin = 12
				const vw = window.innerWidth
				const vh = window.innerHeight
				const tRect = trigger.getBoundingClientRect()
				const minWidth = Math.min(tRect.width, Math.max(144, vw - margin * 2))
				const maxHeight = Math.max(140, Math.min(vh - 96, MENU_MAX_HEIGHT))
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

				const next = {
					left: Math.round(vpLeft),
					top: Math.round(vpTop),
					width: Math.round(tRect.width),
					maxWidth: Math.round(vw - margin * 2),
					maxHeight: Math.round(maxHeight),
				}
				setMenuPos((prev) => (
					prev && prev.left === next.left && prev.top === next.top
						&& prev.width === next.width && prev.maxWidth === next.maxWidth && prev.maxHeight === next.maxHeight
						? prev
						: next
				))
			}, [])

			useLayoutEffect(() => {
				if (!open) {
					setMenuPos(null)
					setFilter('')
					return
				}
				updatePosition()
				let rafId = 0
				const scheduleUpdate = () => {
					if (rafId) return
					rafId = typeof requestAnimationFrame === 'function'
						? requestAnimationFrame(() => { rafId = 0; updatePosition() })
						: (updatePosition(), 0)
				}
				let observer = null
				if (typeof ResizeObserver !== 'undefined') {
					observer = new ResizeObserver(scheduleUpdate)
					if (triggerRef.current) observer.observe(triggerRef.current)
					if (menuRef.current) observer.observe(menuRef.current)
				}
				window.addEventListener('resize', scheduleUpdate)
				window.addEventListener('scroll', scheduleUpdate, true)
				return () => {
					if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
					if (observer) observer.disconnect()
					window.removeEventListener('resize', scheduleUpdate)
					window.removeEventListener('scroll', scheduleUpdate, true)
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
						currentItem.sub ? currentItem.label + ' (' + currentItem.sub + ')' : currentItem.label),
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
		/** 极简子智能体编辑器：核心 7 项 + 使用 Skill（.dsh/skills）+ 启停。 */
		function Editor(props) {
			const [draft, setDraft] = useState(props.initial)
			const [busy, setBusy] = useState(false)
			const [refreshingModels, setRefreshingModels] = useState(false)
			const [error, setError] = useState('')
			const [fieldErrors, setFieldErrors] = useState({})
			const [confirmDiscard, setConfirmDiscard] = useState(false)
			const [idTouched, setIdTouched] = useState(!props.initial.isNew)
			const saveRef = useRef(null)
			const cancelRef = useRef(null)

			const dirty = useMemo(() => isDraftDirty(draft, props.initial), [draft, props.initial])

			useEffect(() => {
				const onKeyDown = (e) => {
					if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
						e.preventDefault()
						saveRef.current?.()
					} else if (e.key === 'Escape' && !e.defaultPrevented && !confirmDiscard) {
						cancelRef.current?.()
					}
				}
				window.addEventListener('keydown', onKeyDown)
				return () => window.removeEventListener('keydown', onKeyDown)
			}, [confirmDiscard])

			const set = (key, value) => {
				setDraft((old) => ({ ...old, [key]: value }))
				setFieldErrors((old) => (old[key] ? { ...old, [key]: '' } : old))
			}

			const handleNameChange = (e) => {
				const nextName = e.target.value
				setDraft((old) => {
					const next = { ...old, name: nextName }
					if (old.isNew && !idTouched && nextName.trim() !== '') next.id = autoSlugifyName(nextName, props.existingIds || [], 'agent')
					return next
				})
				setFieldErrors((old) => (old.name ? { ...old, name: '' } : old))
			}

			const requestCancel = () => {
				if (busy) return
				if (dirty) {
					setConfirmDiscard(true)
					return
				}
				props.onCancel()
			}

			const lang = getLang()
			const knownTools = props.knownTools || []
			const toolGroups = useMemo(() => groupTools(knownTools), [knownTools, lang])
			const availableModels = props.availableModels || []
			const modelMap = useMemo(() => buildModelMap(availableModels), [availableModels])
			const modelGroups = useMemo(() => groupModelsByProvider(availableModels), [availableModels])
			const discoveredMcp = (props.capabilities && Array.isArray(props.capabilities.mcpServers)) ? props.capabilities.mcpServers : []
			const availableSkills = Array.isArray(props.availableSkills) ? props.availableSkills : []
			const selectedModel = draft.model ? (modelMap.get(draft.model) || null) : null
			const missingCurrentModel = Boolean(draft.model) && !selectedModel

			const modelTopOptions = useMemo(() => {
				const opts = [{ value: '', label: t('inheritMainModelFull'), sub: '' }]
				if (missingCurrentModel) {
					opts.push({ value: draft.model, label: draft.model + ' (not found)', sub: draft.model })
				}
				return opts
			}, [missingCurrentModel, draft.model, lang])

			const modelSelectGroups = useMemo(() => (
				modelGroups.length > 1
					? modelGroups.map((g) => ({
						label: g.providerName,
						items: g.models.map((m) => ({ value: m.value, label: m.label, sub: formatModelSub(m) })),
					}))
					: [{
						label: '',
						items: availableModels.map((m) => ({ value: m.value, label: m.label, sub: formatModelSub(m) })),
					}]
			), [modelGroups, availableModels, lang])

			const unionEfforts = useMemo(() => collectUnionEfforts(availableModels), [availableModels])
			const baseEfforts = selectedModel ? (selectedModel.reasoningEfforts || []) : unionEfforts
			const effortDisabled = busy || (Boolean(selectedModel) && baseEfforts.length === 0 && !draft.reasoningEffort)
			const effortOptions = useMemo(() => {
				const opts = [{ value: '', label: t('fieldEffortDefault'), sub: '' }]
				if (draft.reasoningEffort && !baseEfforts.some((e) => e.id === draft.reasoningEffort)) {
					opts.push({ value: draft.reasoningEffort, label: draft.reasoningEffort, sub: '' })
				}
				for (const e of baseEfforts) {
					opts.push({ value: e.id, label: e.name || e.id, sub: '' })
				}
				return opts
			}, [baseEfforts, draft.reasoningEffort, lang])

			const selectedMcpList = useMemo(() => parseMcpText(draft.mcpText || ''), [draft.mcpText])
			const selectedMcpSet = useMemo(() => new Set(selectedMcpList), [selectedMcpList])
			const selectedToolsSet = useMemo(() => new Set(draft.tools || []), [draft.tools])
			const availableSkillSet = useMemo(() => new Set(availableSkills.map((s) => s.id)), [availableSkills])
			const selectedSkills = Array.isArray(draft.skills) ? draft.skills : []
			const selectedSkillSet = useMemo(() => new Set(selectedSkills), [selectedSkills])
			const missingSkills = useMemo(() => selectedSkills.filter((id) => !availableSkillSet.has(id)), [selectedSkills, availableSkillSet])

			const handleModelChange = (nextModel) => {
				const target = nextModel ? (modelMap.get(nextModel) || null) : null
				setDraft((old) => {
					const next = { ...old, model: nextModel }
					if (target && Array.isArray(target.reasoningEfforts)) {
						if (old.reasoningEffort && !target.reasoningEfforts.some((e) => e.id === old.reasoningEffort)) {
							next.reasoningEffort = ''
						}
					}
					return next
				})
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

			const pickTools = (candidates) => {
				if (busy) return
				const allowed = new Set(knownTools)
				set('tools', candidates.filter((tool) => allowed.has(tool)))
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

			const toggleSkill = (skillId) => {
				if (busy) return
				const cur = Array.isArray(draft.skills) ? draft.skills : []
				set('skills', cur.includes(skillId) ? cur.filter((s) => s !== skillId) : [...cur, skillId])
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
				if (Object.keys(errs).length > 0) {
					setFieldErrors(errs)
					return
				}

				setBusy(true)
				setError('')
				setFieldErrors({})
				try {
					const legacy = draft._legacy || {}
					const preset = {
						id: trimmedId,
						name: trimmedName,
						description: trimmedDesc,
						systemPrompt: draft.systemPrompt,
						enabled: draft.enabled,
					}
					if (draft.model && draft.model.trim()) preset.model = draft.model.trim()
					if (draft.reasoningEffort && draft.reasoningEffort.trim()) preset.reasoningEffort = draft.reasoningEffort.trim()
					if (draft.tools.length > 0) preset.tools = draft.tools
					const mcpMode = draft.mcpMode === 'none' || draft.mcpMode === 'allowlist' || draft.mcpMode === 'unrestricted'
						? draft.mcpMode
						: 'unrestricted'
					preset.mcpMode = mcpMode
					const parsedMcp = parseMcpText(draft.mcpText || '')
					if (mcpMode === 'allowlist' && parsedMcp.length > 0) preset.mcp = parsedMcp
					if (draft.compaction === 'auto' || draft.compaction === 'off') preset.compaction = draft.compaction
					const tc = draftToTriBool(draft.timeContext)
					if (tc !== undefined) preset.timeContext = tc
					const sc = draftToTriBool(draft.subagentControl)
					if (sc !== undefined) preset.subagentControl = sc
					if (draft.loadProjectInstructions === 'auto') preset.loadProjectInstructions = 'auto'
					else if (draft.loadProjectInstructions === 'true') preset.loadProjectInstructions = true
					else if (draft.loadProjectInstructions === 'false') preset.loadProjectInstructions = false
					const rawTimeout = String(draft.timeoutMs || '').trim()
					if (rawTimeout !== '') {
						const parsedTimeout = Number(rawTimeout)
						if (Number.isInteger(parsedTimeout) && parsedTimeout > 0 && parsedTimeout <= 3600000) {
							preset.timeoutMs = parsedTimeout
						}
					}
					if (Array.isArray(draft.skills) && draft.skills.length > 0) preset.skills = draft.skills
					if (draft.skillsMode === 'progressive') preset.skillsMode = 'progressive'
					if (legacy.runtimeContext) preset.runtimeContext = legacy.runtimeContext
					if (legacy.personaMode) preset.personaMode = legacy.personaMode
					if (Array.isArray(legacy.tags) && legacy.tags.length > 0) preset.tags = legacy.tags
					if (Array.isArray(legacy.extraPlugins) && legacy.extraPlugins.length > 0) preset.extraPlugins = legacy.extraPlugins
					if (legacy.pinned === true) preset.pinned = true

					const payload = { action: 'upsert', preset, originalId: draft.isNew ? null : props.initial.id, returnState: true }
					const res = await api(payload)
					await props.onSaved(trimmedName, res.state)
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			saveRef.current = save
			cancelRef.current = requestCancel

			return h('div', { className: 'af-shell' },
				confirmDiscard ? h(ModalDialog, {
					title: t('dirtyTitle'),
					onClose: () => setConfirmDiscard(false),
					footer: h(React.Fragment, null,
						h(Button, { outline: true, onClick: () => setConfirmDiscard(false) }, t('keepEditing')),
						h(Button, { danger: true, className: 'af-dialog-confirm', onClick: props.onCancel }, t('discardChanges')),
					),
				}, h('p', { style: { margin: 0 } }, t('dirtyDesc'))) : null,
				h('div', { className: 'af-container' },
					h('div', { className: 'af-editor-bar' },
						h('div', { className: 'af-editor-left' },
							h(Button, { small: true, disabled: busy, onClick: requestCancel },
								h(Icon, { name: 'arrowLeft', size: 14 }),
								t('backToList'),
							),
							h('h1', { className: 'af-title' },
								draft.isNew ? t('createPresetTitle') : t('editPresetTitle', { name: draft.name || draft.id })),
						),
						h('div', { className: 'af-editor-actions' },
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, t('cancel')),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save, title: 'Ctrl/Cmd+S' },
								h(Icon, { name: 'check', size: 14 }),
								busy ? t('saving') : t('savePreset'),
							),
						),
					),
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
									onChange: handleNameChange,
								}),
								fieldErrors.name ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.name) : null,
							),
							h(Field, {
								label: t('fieldId'),
								meta: draft.isNew && draft.name.trim()
									? h(Button, { small: true, disabled: busy, onClick: () => { setIdTouched(true); set('id', autoSlugifyName(draft.name, props.existingIds, 'agent')) } }, t('slugFromName'))
									: null,
								hint: draft.isNew ? t('fieldIdHintNew') : t('fieldIdHintEdit'),
							},
								h('input', {
									className: 'af-input', value: draft.id, placeholder: 'reviewer',
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.id) || undefined,
									onChange: (e) => { setIdTouched(true); set('id', e.target.value) },
								}),
								fieldErrors.id ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.id) : null,
							),
						),
						h(Field, { label: t('fieldDesc'), hint: t('fieldDescHint') },
							h('input', {
								className: 'af-input', value: draft.description, placeholder: t('fieldDescPh'),
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.description) || undefined,
								onChange: (e) => set('description', e.target.value),
							}),
							fieldErrors.description ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.description) : null,
						),
						h(Field, {
							label: t('fieldPrompt'),
							meta: h('span', null, draft.systemPrompt.length + ' chars'),
						},
							h('textarea', {
								className: 'af-textarea',
								value: draft.systemPrompt,
								placeholder: t('fieldPromptPh'),
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.systemPrompt) || undefined,
								onChange: (e) => set('systemPrompt', e.target.value),
							}),
							fieldErrors.systemPrompt ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.systemPrompt) : null,
						),
						h('hr', { className: 'af-divider' }),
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
								}),
							),
							h(Field, {
								label: t('fieldEffort'),
								hint: formatEffortHint(selectedModel, unionEfforts),
							},
								h(OptionSelect, {
									value: draft.reasoningEffort || '',
									options: effortOptions,
									ariaLabel: t('fieldEffort'),
									disabled: effortDisabled,
									onChange: (val) => set('reasoningEffort', val),
								}),
							),
						),
						h('div', { className: 'af-field' },
							h('div', { className: 'af-field-head' },
								h('span', { className: 'af-field-label' }, t('fieldTools', { n: draft.tools.length })),
								h('div', { className: 'af-tool-presets', role: 'group', 'aria-label': 'Tool presets' },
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
											const pressed = selectedToolsSet.has(tool)
											return h('button', {
												key: tool,
												type: 'button',
												className: 'af-chip-toggle',
												disabled: busy,
												'aria-pressed': pressed,
												onClick: () => toggleTool(tool),
											}, pressed ? h(Icon, { name: 'check', size: 12 }) : null, formatToolChipLabel(tool))
										}),
									),
								)),
							),
							h('div', { className: 'af-field-hint' }, t('globGrepHint')),
						),
						h(Field, {
							label: t('mcpModeLabel'),
							hint: draft.mcpMode === 'none'
								? t('mcpModeNoneHint')
								: (draft.mcpMode === 'unrestricted' ? t('mcpModeUnrestrictedHint') : t('mcpModeHint')),
						},
							h(SegmentedControl, {
								value: draft.mcpMode || 'unrestricted',
								ariaLabel: t('mcpModeLabel'),
								disabled: busy,
								options: [
									{ value: 'none', label: t('mcpModeNone') },
									{ value: 'allowlist', label: t('mcpModeAllowlist') },
									{ value: 'unrestricted', label: t('mcpModeUnrestricted') },
								],
								onChange: (val) => set('mcpMode', val),
							}),
						),
						draft.mcpMode === 'allowlist' ? h(Field, { label: t('fieldMcp'), hint: t('fieldMcpHint') },
							h('input', {
								className: 'af-input',
								value: draft.mcpText || '',
								placeholder: t('fieldMcpPh'),
								disabled: busy,
								onChange: (e) => set('mcpText', e.target.value),
							}),
							discoveredMcp.length > 0 ? h('div', { className: 'af-tool-group-items', style: { marginTop: 8 } },
								discoveredMcp.map((srv) => {
									const pressed = selectedMcpSet.has(srv.id)
									const metaBits = []
									if (srv.transport) metaBits.push(srv.transport)
									if (typeof srv.toolCount === 'number' && srv.toolCount > 0) metaBits.push(srv.toolCount + ' tools')
									return h('button', {
										key: srv.id,
										type: 'button',
										className: 'af-chip-toggle',
										disabled: busy,
										'aria-pressed': pressed,
										title: metaBits.length > 0 ? (srv.id + ' (' + metaBits.join(' · ') + ')') : srv.id,
										onClick: () => toggleMcpServer(srv.id),
									},
										pressed ? h(Icon, { name: 'check', size: 12 }) : null,
										srv.id,
										typeof srv.toolCount === 'number' && srv.toolCount > 0
											? h('span', { className: 'af-chip-meta' }, String(srv.toolCount))
											: null,
									)
								}),
							) : h('div', { className: 'af-field-hint', style: { marginTop: 6 } }, t('fieldMcpEmpty')),
						) : null,
						h('details', { className: 'af-advanced-details' },
							h('summary', { className: 'af-advanced-summary' }, t('advancedRuntimeTitle')),
							h('div', { className: 'af-advanced-body' },
								h('div', { className: 'af-field-hint', style: { marginTop: 0 } }, t('advancedRuntimeHint')),
								h('div', { className: 'af-grid-2' },
									h(Field, { label: t('fieldCompaction'), hint: t('fieldCompactionHint') },
										h(OptionSelect, {
											value: draft.compaction || '',
											searchable: false,
											disabled: busy,
											ariaLabel: t('fieldCompaction'),
											options: [
												{ value: '', label: t('optFollowGlobal'), sub: '' },
												{ value: 'auto', label: t('optEnable'), sub: '' },
												{ value: 'off', label: t('optDisable'), sub: '' },
											],
											onChange: (val) => set('compaction', val),
										}),
									),
									h(Field, { label: t('fieldTimeContext'), hint: t('fieldTimeContextHint') },
										h(OptionSelect, {
											value: draft.timeContext || '',
											searchable: false,
											disabled: busy,
											ariaLabel: t('fieldTimeContext'),
											options: [
												{ value: '', label: t('optFollowGlobal'), sub: '' },
												{ value: 'true', label: t('optEnable'), sub: '' },
												{ value: 'false', label: t('optDisable'), sub: '' },
											],
											onChange: (val) => set('timeContext', val),
										}),
									),
								),
								h('div', { className: 'af-grid-2' },
									h(Field, { label: t('fieldSubagentControl'), hint: t('fieldSubagentControlHint') },
										h(OptionSelect, {
											value: draft.subagentControl || '',
											searchable: false,
											disabled: busy,
											ariaLabel: t('fieldSubagentControl'),
											options: [
												{ value: '', label: t('optFollowDefault'), sub: '' },
												{ value: 'true', label: t('optEnable'), sub: '' },
												{ value: 'false', label: t('optDisable'), sub: '' },
											],
											onChange: (val) => set('subagentControl', val),
										}),
									),
									h(Field, { label: t('fieldLoadProjectInstructions'), hint: t('fieldLoadProjectInstructionsHint') },
										h(OptionSelect, {
											value: draft.loadProjectInstructions || '',
											searchable: false,
											disabled: busy,
											ariaLabel: t('fieldLoadProjectInstructions'),
											options: [
												{ value: '', label: t('optAuto'), sub: '' },
												{ value: 'true', label: t('optEnable'), sub: '' },
												{ value: 'false', label: t('optDisable'), sub: '' },
											],
											onChange: (val) => set('loadProjectInstructions', val),
										}),
									),
								),
								h(Field, { label: t('fieldTimeoutMs'), hint: t('fieldTimeoutMsHint') },
									h('input', {
										type: 'number',
										min: 1,
										max: 3600000,
										step: 1000,
										className: 'af-input',
										value: draft.timeoutMs || '',
										placeholder: t('fieldTimeoutMsPh'),
										disabled: busy,
										onChange: (e) => set('timeoutMs', e.target.value),
									}),
								),
							),
						),
						h(Field, { label: t('fieldSkills'), hint: t('fieldSkillsHint') },
							(availableSkills.length > 0 || missingSkills.length > 0 || draft.skillsMode === 'progressive')
								? h('div', { style: { marginBottom: 8 } },
									h(SegmentedControl, {
										value: draft.skillsMode === 'progressive' ? 'progressive' : 'inline',
										ariaLabel: t('skillsModeLabel'),
										disabled: busy,
										options: [
											{ value: 'inline', label: t('skillsModeInline') },
											{ value: 'progressive', label: t('skillsModeProgressive') },
										],
										onChange: (val) => set('skillsMode', val),
									}),
									h('div', { className: 'af-field-hint', style: { marginTop: 4 } },
										draft.skillsMode === 'progressive' ? t('skillsModeHintProgressive') : t('skillsModeHintInline')),
								)
								: null,
							availableSkills.length === 0 && missingSkills.length === 0
								? h('div', { className: 'af-field-hint', style: { marginTop: 0 } }, t('fieldSkillsEmpty'))
								: h('div', { className: 'af-skill-list' },
									availableSkills.map((sk) => {
										const checked = selectedSkillSet.has(sk.id)
										const showSlug = Boolean(sk.name && sk.name !== sk.id)
										const resDirs = []
										if (sk.resources && sk.resources.hasScripts) resDirs.push('scripts')
										if (sk.resources && sk.resources.hasReferences) resDirs.push('references')
										if (sk.resources && sk.resources.hasAssets) resDirs.push('assets')
										return h('div', {
											key: sk.id,
											className: 'af-skill-item' + (checked ? ' af-skill-item-checked' : ''),
											onClick: (e) => {
												if (busy || e.target?.closest?.('input,button')) return
												toggleSkill(sk.id)
											},
										},
											h(Checkbox, {
												checked,
												disabled: busy,
												label: sk.name || sk.id,
												onChange: () => toggleSkill(sk.id),
											}),
											h('div', { className: 'af-skill-main' },
												h('div', { className: 'af-skill-head' },
													h('span', { className: 'af-skill-name' }, sk.name || sk.id),
													showSlug ? h('span', { className: 'af-row-slug' }, sk.id) : null,
													sk.scope === 'workspace'
														? h('span', { className: 'af-status-muted' }, sk.overridesUser ? t('workspaceOverrideMeta') : t('workspaceMeta'))
														: null,
													resDirs.length > 0
														? h('span', { className: 'af-status-muted' }, resDirs.join(' · '))
														: null,
												),
												sk.description ? h('span', { className: 'af-skill-desc', title: sk.description }, sk.description) : null,
											),
										)
									}),
									missingSkills.map((id) => h('div', { key: 'missing-' + id, className: 'af-skill-item' },
										h(Checkbox, {
											checked: true,
											disabled: busy,
											label: id,
											onChange: () => toggleSkill(id),
										}),
										h('div', { className: 'af-skill-main' },
											h('div', { className: 'af-skill-head' },
												h('span', { className: 'af-row-slug' }, id),
												h('span', { className: 'af-status-warn' }, 'SKILL.md not found'),
											),
										),
									)),
								),
						),
						h('div', { className: 'af-setting-row' },
							h('div', { className: 'af-setting-main' },
								h('span', { className: 'af-setting-title' }, t('enablePresetTitle')),
								h('p', { className: 'af-setting-desc' }, t('enablePresetDesc')),
							),
							h(Switch, {
								checked: draft.enabled,
								disabled: busy,
								label: t('enablePresetTitle'),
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

		// ── teams.js ─────────────────────────────────────────────
		/** 预设团队列表行（4.1 纯排版，前导 2×2 团队格 + 内联流程线 + 缺人标黄）。 */
		function TeamRow(props) {
			const team = props.team
			const busy = props.busy === true
			const selectMode = props.selectMode === true
			const health = props.health || { healthy: true, missingPresets: [], disabledPresets: [], memberCount: (team.members || []).length }
			const issueCount = (health.missingPresets ? health.missingPresets.length : 0) + (health.disabledPresets ? health.disabledPresets.length : 0)
			const degraded = health.healthy === false && issueCount > 0
			const driftedCount = typeof health.sourceDriftedCount === 'number' ? health.sourceDriftedCount : 0
			const flowLine = formatTeamFlowLine(team, props.presets, health, props.meta)

			return h('div', {
				className: 'af-row' + (team.enabled === false ? ' af-row-disabled' : '') + (selectMode && props.selected ? ' af-row-selected' : ''),
			},
				h('div', { className: 'af-row-lead' },
					selectMode ? h(Checkbox, {
						checked: props.selected === true,
						disabled: busy,
						label: team.name,
						onChange: () => props.onToggleSelect?.(team.id),
					}) : null,
					h(TeamLeadGlyph, { memberCount: (team.members || []).length, degraded }),
				),
				h('div', { className: 'af-row-main' },
					h('div', { className: 'af-row-head' },
						h('button', {
							type: 'button',
							className: 'af-row-hit',
							disabled: busy,
							onClick: () => props.onEdit(team),
						}, team.name),
						h('span', { className: 'af-row-slug' }, team.id),
						degraded ? h('span', { className: 'af-status-warn' }, t('teamDegradedBadge', { n: issueCount })) : null,
						!degraded && driftedCount > 0 ? h('span', { className: 'af-status-muted' }, t('teamDriftedBadge', { n: driftedCount })) : null,
						team.enabled === false ? h('span', { className: 'af-status-muted' }, t('disabledTag')) : null,
					),
					h('p', { className: 'af-row-desc' }, team.description),
					h('div', { className: 'af-row-meta' }, flowLine + (typeof props.usageCount === 'number' && props.usageCount > 0 ? ' · ' + t('usageCount', { n: props.usageCount }) : '')),
				),
				h('div', {
					className: 'af-row-end',
					onClick: (e) => e.stopPropagation(),
				},
					h('div', { className: 'af-row-hover-actions' },
						h(IconButton, {
							icon: 'copy',
							disabled: busy,
							label: t('teamCloneBtn'),
							onClick: () => props.onClone?.(team),
						}),
						h(IconButton, {
							icon: 'pack',
							disabled: busy,
							label: t('teamExportBtn'),
							onClick: () => props.onExportTeam?.(team),
						}),
						h(IconButton, {
							icon: 'trash',
							danger: true,
							disabled: busy,
							label: t('deleteBtn') + ' ' + team.name,
							onClick: () => props.onRequestDelete?.(team),
						}),
					),
					h(Switch, {
						checked: team.enabled !== false,
						disabled: busy,
						label: (team.enabled !== false ? t('disable') : t('enable')) + ' ' + team.name,
						onChange: () => props.onToggleEnabled?.(team),
					}),
				),
			)
		}
		const MemoTeamRow = typeof React.memo === 'function' ? React.memo(TeamRow) : TeamRow

		/** 成员编辑弹窗（MemberEditorModal）：编辑内嵌成员的 name / roleInTeam / alias / model / reasoningEffort / tools / systemPrompt。 */
		function MemberEditorModal(props) {
			const member = props.member || {}
			const availableModels = props.availableModels || []
			const knownTools = props.knownTools || []
			const [name, setName] = useState(member.name || '')
			const [alias, setAlias] = useState(member.alias || '')
			const [roleInTeam, setRoleInTeam] = useState(member.roleInTeam || '')
			const [model, setModel] = useState(member.model || '')
			const [reasoningEffort, setReasoningEffort] = useState(member.reasoningEffort || '')
			const [tools, setTools] = useState(Array.isArray(member.tools) ? member.tools.slice() : [])
			const [systemPrompt, setSystemPrompt] = useState(member.systemPrompt || '')
			const [mcpMode, setMcpMode] = useState(member.mcpMode || '')
			const [skillsMode, setSkillsMode] = useState(member.skillsMode === 'progressive' ? 'progressive' : 'inline')
			const [compaction, setCompaction] = useState(member.compaction || '')
			const [timeContext, setTimeContext] = useState(
				member.timeContext === 'true' || member.timeContext === 'false' ? member.timeContext : triBoolToDraft(member.timeContext),
			)
			const [subagentControl, setSubagentControl] = useState(
				member.subagentControl === 'true' || member.subagentControl === 'false' ? member.subagentControl : triBoolToDraft(member.subagentControl),
			)
			const [loadProjectInstructions, setLoadProjectInstructions] = useState(
				member.loadProjectInstructions === 'true' || member.loadProjectInstructions === 'false' || member.loadProjectInstructions === 'auto'
					? member.loadProjectInstructions
					: (member.loadProjectInstructions === true ? 'true' : (member.loadProjectInstructions === false ? 'false' : '')),
			)
			const [timeoutMs, setTimeoutMs] = useState(member.timeoutMs ? String(member.timeoutMs) : '')

			const lang = getLang()
			const modelOptions = useMemo(() => {
				const opts = [{ value: '', label: t('inheritMainModelFull'), sub: '' }]
				for (const m of availableModels) opts.push({ value: m.value, label: m.label || m.value, sub: formatModelSub(m) })
				if (model && !availableModels.some((m) => m.value === model)) opts.push({ value: model, label: model + ' (not found)', sub: model })
				return opts
			}, [availableModels, model, lang])
			const effortOptions = useMemo(() => {
				const opts = [{ value: '', label: t('fieldEffortDefault'), sub: '' }]
				for (const e of collectUnionEfforts(availableModels)) opts.push({ value: e.id, label: e.name || e.id, sub: '' })
				if (reasoningEffort && !opts.some((o) => o.value === reasoningEffort)) opts.push({ value: reasoningEffort, label: reasoningEffort, sub: '' })
				return opts
			}, [availableModels, reasoningEffort, lang])

			const toggleTool = (tool) => setTools((old) => old.includes(tool) ? old.filter((x) => x !== tool) : [...old, tool])
			const submit = () => props.onSave({
				...member,
				name: name.trim(),
				alias: alias.trim(),
				roleInTeam: roleInTeam.trim(),
				model: model.trim(),
				reasoningEffort: reasoningEffort.trim(),
				tools,
				systemPrompt,
				mcpMode,
				skillsMode,
				compaction,
				timeContext,
				subagentControl,
				loadProjectInstructions,
				timeoutMs: String(timeoutMs || '').trim(),
			})

			return h(ModalDialog, {
				title: t('teamMemberEditTitle'),
				wide: true,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					h(Button, { outline: true, onClick: props.onClose }, t('cancel')),
					h(Button, { primary: true, onClick: submit }, t('teamMemberSaveBtn')),
				),
			}, h('div', { className: 'af-member-editor' },
				h(Field, { label: t('teamMemberName') },
					h('input', { className: 'af-input', value: name, placeholder: t('teamMemberNamePh'), onChange: (e) => setName(e.target.value) }),
				),
				h('div', { className: 'af-grid-2' },
					h(Field, { label: t('teamAliasPh') },
						h('input', { className: 'af-input', value: alias, placeholder: t('teamAliasPh'), onChange: (e) => setAlias(e.target.value) }),
					),
					h(Field, { label: t('teamRolePh') },
						h('input', { className: 'af-input', value: roleInTeam, placeholder: t('teamRolePh'), onChange: (e) => setRoleInTeam(e.target.value) }),
					),
				),
				h('div', { className: 'af-grid-2' },
					h(Field, { label: t('fieldModel') },
						h(OptionSelect, { value: model, options: modelOptions, ariaLabel: t('fieldModel'), onChange: setModel }),
					),
					h(Field, { label: t('fieldEffort') },
						h(OptionSelect, { value: reasoningEffort, options: effortOptions, ariaLabel: t('fieldEffort'), onChange: setReasoningEffort }),
					),
				),
				h(Field, { label: t('teamMemberTools'), hint: t('teamMemberToolsHint') },
					h('div', { className: 'af-tool-group-items' },
						knownTools.map((tool) => h('button', {
							key: tool, type: 'button', className: 'af-chip-toggle',
							'aria-pressed': tools.includes(tool),
							onClick: () => toggleTool(tool),
						}, tools.includes(tool) ? h(Icon, { name: 'check', size: 12 }) : null, formatToolChipLabel(tool))),
					),
				),
				h(Field, { label: t('fieldPrompt') },
					h('textarea', { className: 'af-textarea', value: systemPrompt, placeholder: t('fieldPromptPh'), onChange: (e) => setSystemPrompt(e.target.value) }),
				),
				h('details', { className: 'af-advanced-details' },
					h('summary', { className: 'af-advanced-summary' }, t('advancedRuntimeTitle')),
					h('div', { className: 'af-advanced-body' },
						h(Field, { label: t('skillsModeLabel') },
							h(OptionSelect, {
								value: skillsMode,
								searchable: false,
								ariaLabel: t('skillsModeLabel'),
								options: [
									{ value: 'inline', label: t('skillsModeInline'), sub: '' },
									{ value: 'progressive', label: t('skillsModeProgressive'), sub: '' },
								],
								onChange: setSkillsMode,
							}),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('mcpModeLabel') },
								h(OptionSelect, {
									value: mcpMode,
									searchable: false,
									ariaLabel: t('mcpModeLabel'),
									options: [
										{ value: '', label: t('optFollowDefault'), sub: '' },
										{ value: 'none', label: t('mcpModeNone'), sub: '' },
										{ value: 'allowlist', label: t('mcpModeAllowlist'), sub: '' },
										{ value: 'unrestricted', label: t('mcpModeUnrestricted'), sub: '' },
									],
									onChange: setMcpMode,
								}),
							),
							h(Field, { label: t('fieldCompaction') },
								h(OptionSelect, {
									value: compaction,
									searchable: false,
									ariaLabel: t('fieldCompaction'),
									options: [
										{ value: '', label: t('optFollowGlobal'), sub: '' },
										{ value: 'auto', label: t('optEnable'), sub: '' },
										{ value: 'off', label: t('optDisable'), sub: '' },
									],
									onChange: setCompaction,
								}),
							),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('fieldTimeContext') },
								h(OptionSelect, {
									value: timeContext,
									searchable: false,
									ariaLabel: t('fieldTimeContext'),
									options: [
										{ value: '', label: t('optFollowGlobal'), sub: '' },
										{ value: 'true', label: t('optEnable'), sub: '' },
										{ value: 'false', label: t('optDisable'), sub: '' },
									],
									onChange: setTimeContext,
								}),
							),
							h(Field, { label: t('fieldSubagentControl') },
								h(OptionSelect, {
									value: subagentControl,
									searchable: false,
									ariaLabel: t('fieldSubagentControl'),
									options: [
										{ value: '', label: t('optFollowDefault'), sub: '' },
										{ value: 'true', label: t('optEnable'), sub: '' },
										{ value: 'false', label: t('optDisable'), sub: '' },
									],
									onChange: setSubagentControl,
								}),
							),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('fieldLoadProjectInstructions') },
								h(OptionSelect, {
									value: loadProjectInstructions,
									searchable: false,
									ariaLabel: t('fieldLoadProjectInstructions'),
									options: [
										{ value: '', label: t('optAuto'), sub: '' },
										{ value: 'true', label: t('optEnable'), sub: '' },
										{ value: 'false', label: t('optDisable'), sub: '' },
									],
									onChange: setLoadProjectInstructions,
								}),
							),
							h(Field, { label: t('fieldTimeoutMs') },
								h('input', {
									type: 'number', min: 1, max: 3600000, step: 1000,
									className: 'af-input', value: timeoutMs, placeholder: t('fieldTimeoutMsPh'),
									onChange: (e) => setTimeoutMs(e.target.value),
								}),
							),
						),
					),
				),
			))
		}

		/** 双栏可视化拉人组队器（TeamEditor）：左栏点选已有预设，右栏编排成员与并行/分阶段 1-2-3。 */
		function TeamEditor(props) {
			const [draft, setDraft] = useState(props.initial)
			const [poolQuery, setPoolQuery] = useState('')
			const [extraStageCount, setExtraStageCount] = useState(1)
			const [dragIndex, setDragIndex] = useState(-1)
			const [dropStage, setDropStage] = useState(0)
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const [fieldErrors, setFieldErrors] = useState({})
			const [confirmDiscard, setConfirmDiscard] = useState(false)
			const [idTouched, setIdTouched] = useState(!props.initial.isNew)
			const [activeStage, setActiveStage] = useState(1)
			const [editingMemberIndex, setEditingMemberIndex] = useState(-1)
			const [syncingMemberId, setSyncingMemberId] = useState('')
			const [syncedMemberIds, setSyncedMemberIds] = useState(() => new Set())
			const saveRef = useRef(null)
			const cancelRef = useRef(null)

			const dirty = useMemo(() => isTeamDraftDirty(draft, props.initial), [draft, props.initial])

			useEffect(() => {
				const onKeyDown = (e) => {
					if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
						e.preventDefault()
						saveRef.current?.()
					} else if (e.key === 'Escape' && !e.defaultPrevented && !confirmDiscard) {
						cancelRef.current?.()
					}
				}
				window.addEventListener('keydown', onKeyDown)
				return () => window.removeEventListener('keydown', onKeyDown)
			}, [confirmDiscard])

			const presets = Array.isArray(props.presets) ? props.presets : []
			const presetMap = useMemo(() => new Map(presets.map((p) => [p.id, p])), [presets])
			const modelMap = useMemo(() => buildModelMap(props.availableModels), [props.availableModels])

			const memberCountByPreset = useMemo(() => {
				const map = {}
				for (const m of draft.members || []) {
					const key = m.sourcePresetId || m.name || ''
					map[key] = (map[key] || 0) + 1
				}
				return map
			}, [draft.members])

			const filteredPool = useMemo(() => {
				const kw = poolQuery.trim().toLowerCase()
				if (!kw) return presets
				return presets.filter((p) =>
					p.id.toLowerCase().includes(kw)
					|| p.name.toLowerCase().includes(kw)
					|| (p.description || '').toLowerCase().includes(kw))
			}, [presets, poolQuery])

			const set = (key, value) => {
				setDraft((old) => ({ ...old, [key]: value }))
				setFieldErrors((old) => (old[key] ? { ...old, [key]: '' } : old))
			}

			const handleNameChange = (e) => {
				const nextName = e.target.value
				setDraft((old) => {
					const next = { ...old, name: nextName }
					if (old.isNew && !idTouched && nextName.trim() !== '') next.id = autoSlugifyName(nextName, props.existingTeamIds || [], 'team')
					return next
				})
				setFieldErrors((old) => (old.name ? { ...old, name: '' } : old))
			}

			const requestCancel = () => {
				if (busy) return
				if (dirty) {
					setConfirmDiscard(true)
					return
				}
				props.onCancel()
			}

			const maxMemberStage = (draft.members || []).reduce((acc, m) => Math.max(acc, m.stage || 1), 1)
			const stageCount = Math.max(maxMemberStage, extraStageCount, draft.mode === 'staged' ? 2 : 1)
			const stageList = useMemo(() => {
				const list = []
				for (let s = 1; s <= stageCount; s++) list.push(s)
				return list
			}, [stageCount])

			const addMemberFromPreset = async (preset, targetStage) => {
				if (busy) return
				const full = typeof props.onLoadFullPreset === 'function' ? await props.onLoadFullPreset(preset) : preset
				const sourceHash = typeof props.getSourceHash === 'function' ? (props.getSourceHash(preset.id) || '') : ''
				setDraft((old) => {
					const used = new Set((old.members || []).map((m) => m.memberId).filter(Boolean))
					let seq = (old.members || []).length + 1
					let memberId = 'm' + seq
					while (used.has(memberId)) {
						seq++
						memberId = 'm' + seq
					}
					const nextMember = {
						...teamMemberToDraft(full),
						memberId,
						alias: '',
						roleInTeam: '',
						writeScopesText: '',
						stage: old.mode === 'staged' ? (targetStage || 1) : 1,
						sourcePresetId: preset.id,
						sourcePresetHash: sourceHash,
						degraded: false,
					}
					return { ...old, members: [...(old.members || []), nextMember] }
				})
				setFieldErrors((old) => (old.members ? { ...old, members: '' } : old))
			}

			const syncMemberFromSource = async (m, idx) => {
				if (busy || syncingMemberId || draft.isNew || !m.sourcePresetId) return
				setSyncingMemberId(m.memberId)
				setError('')
				try {
					const res = await api({
						action: 'syncTeamMemberFromSource',
						teamId: draft.id,
						memberId: m.memberId,
						returnState: true,
					})
					if (res && res.member) {
						const nextDraftMember = {
							...teamMemberToDraft(res.member),
							alias: m.alias || '',
							roleInTeam: m.roleInTeam || '',
							stage: m.stage || res.member.stage || 1,
							writeScopesText: m.writeScopesText || '',
						}
						updateMember(idx, nextDraftMember)
						setSyncedMemberIds((old) => {
							const next = new Set(old)
							next.add(m.memberId)
							return next
						})
					}
					if (res && res.state && typeof props.onStatePatch === 'function') {
						await props.onStatePatch(res.state)
					}
					props.onToast?.(t('teamMemberSyncedToast', { name: m.name || m.alias || m.memberId }))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setSyncingMemberId('')
				}
			}

			const addBlankMember = () => {
				if (busy) return
				const used = new Set((draft.members || []).map((m) => m.memberId).filter(Boolean))
				let seq = (draft.members || []).length + 1
				let memberId = 'm' + seq
				while (used.has(memberId)) { seq++; memberId = 'm' + seq }
				const blank = {
					memberId, name: '', description: '', systemPrompt: '', tools: [], model: '', reasoningEffort: '',
					skills: [], mcp: [], runtimeContext: '', personaMode: '', enabled: true, extraPlugins: [],
					sourcePresetId: '', degraded: false, alias: '', roleInTeam: '',
					stage: draft.mode === 'staged' ? activeStage : 1,
				}
				setDraft((old) => ({ ...old, members: [...(old.members || []), blank] }))
				setEditingMemberIndex((draft.members || []).length)
			}

			const deleteStage = (st) => {
				if (busy || stageCount <= 1) return
				if ((draft.members || []).some((m) => (m.stage || 1) === st)) return
				const nextCount = Math.max(1, stageCount - 1)
				const res = deleteStageFromDraft(draft, st, activeStage, stageCount)
				setDraft(res.draft)
				setExtraStageCount(nextCount)
				setActiveStage(res.activeStage)
			}

			const saveMemberAsPreset = async (m) => {
				if (busy) return
				try {
					const res = typeof props.onSaveMemberAsPreset === 'function'
						? await props.onSaveMemberAsPreset(m)
						: await api({ action: 'saveMemberAsPreset', member: m, returnState: true })
					if (res && res.ok === false) throw new Error(res.message || 'saveMemberAsPreset failed')
					props.onToast?.(t('teamMemberSavedAsPreset', { name: (res && res.preset && (res.preset.name || res.preset.id)) || m.name || m.memberId }))
				} catch (err) {
					setError(String(err.message || err))
				}
			}

			const updateMember = (idx, patch) => {
				setDraft((old) => {
					const next = (old.members || []).slice()
					if (!next[idx]) return old
					next[idx] = { ...next[idx], ...patch }
					return { ...old, members: next }
				})
			}

			const removeMember = (idx) => {
				setDraft((old) => ({ ...old, members: (old.members || []).filter((_, i) => i !== idx) }))
			}

			const moveMember = (idx, delta) => {
				setDraft((old) => {
					const next = (old.members || []).slice()
					const target = idx + delta
					if (target < 0 || target >= next.length) return old
					const tmp = next[idx]
					next[idx] = next[target]
					next[target] = tmp
					return { ...old, members: next }
				})
			}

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
				if (!Array.isArray(draft.members) || draft.members.length === 0) errs.members = t('errTeamMembers')
				if (Object.keys(errs).length > 0) {
					setFieldErrors(errs)
					return
				}

				setBusy(true)
				setError('')
				setFieldErrors({})
				try {
					const team = {
						id: trimmedId,
						name: trimmedName,
						description: trimmedDesc,
						enabled: draft.enabled,
						mode: draft.mode === 'staged' ? 'staged' : 'parallel',
						members: draft.members.map((m) => {
							const item = {
								memberId: m.memberId,
								name: m.name || '',
								description: m.description || '',
								systemPrompt: m.systemPrompt || '',
								stage: draft.mode === 'staged' ? (m.stage || 1) : 1,
							}
							if (Array.isArray(m.tools) && m.tools.length > 0) item.tools = m.tools.slice()
							if (m.model && m.model.trim()) item.model = m.model.trim()
							if (m.reasoningEffort && m.reasoningEffort.trim()) item.reasoningEffort = m.reasoningEffort.trim()
							if (Array.isArray(m.skills) && m.skills.length > 0) item.skills = m.skills.slice()
							if (m.skillsMode === 'progressive') item.skillsMode = 'progressive'
							if (Array.isArray(m.mcp) && m.mcp.length > 0) item.mcp = m.mcp.slice()
							if (m.mcpMode === 'none' || m.mcpMode === 'allowlist' || m.mcpMode === 'unrestricted') item.mcpMode = m.mcpMode
							if (m.runtimeContext && m.runtimeContext.trim()) item.runtimeContext = m.runtimeContext.trim()
							if (m.personaMode && m.personaMode.trim()) item.personaMode = m.personaMode.trim()
							if (m.compaction === 'auto' || m.compaction === 'off') item.compaction = m.compaction
							const mTc = m.timeContext === true || m.timeContext === false ? m.timeContext : draftToTriBool(m.timeContext)
							if (mTc !== undefined) item.timeContext = mTc
							const mSc = m.subagentControl === true || m.subagentControl === false ? m.subagentControl : draftToTriBool(m.subagentControl)
							if (mSc !== undefined) item.subagentControl = mSc
							if (m.loadProjectInstructions === 'auto') item.loadProjectInstructions = 'auto'
							else if (m.loadProjectInstructions === true || m.loadProjectInstructions === 'true') item.loadProjectInstructions = true
							else if (m.loadProjectInstructions === false || m.loadProjectInstructions === 'false') item.loadProjectInstructions = false
							const mTimeout = Number(String(m.timeoutMs || '').trim())
							if (Number.isInteger(mTimeout) && mTimeout > 0 && mTimeout <= 3600000) item.timeoutMs = mTimeout
							if (m.enabled === false) item.enabled = false
							if (Array.isArray(m.extraPlugins) && m.extraPlugins.length > 0) item.extraPlugins = m.extraPlugins
							if (m.sourcePresetId && m.sourcePresetId.trim()) item.sourcePresetId = m.sourcePresetId.trim()
							if (m.sourcePresetHash && m.sourcePresetHash.trim()) item.sourcePresetHash = m.sourcePresetHash.trim()
							const parsedWriteScopes = parseWriteScopesText(m.writeScopesText || '')
							if (parsedWriteScopes.length > 0) item.writeScopes = parsedWriteScopes
							if (m.degraded === true) item.degraded = true
							if (m.alias && m.alias.trim()) item.alias = m.alias.trim()
							if (m.roleInTeam && m.roleInTeam.trim()) item.roleInTeam = m.roleInTeam.trim()
							return item
						}),
					}
					if (draft.notes && draft.notes.trim()) team.notes = draft.notes.trim()
					const payload = { action: 'upsertTeam', team, originalId: draft.isNew ? null : props.initial.id, returnState: true }
					const res = await api(payload)
					await props.onSaved(trimmedName, res.state)
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			saveRef.current = save
			cancelRef.current = requestCancel

			const healthMembersMap = useMemo(() => {
				const map = new Map()
				const list = props.health && Array.isArray(props.health.members) ? props.health.members : []
				for (const hm of list) {
					if (hm && hm.memberId) map.set(hm.memberId, hm)
				}
				return map
			}, [props.health])

			const renderMemberCard = (m, idx) => {
				const isDegraded = m.degraded === true || typeof m.systemPrompt !== 'string' || m.systemPrompt.trim() === ''
				const isDisabled = m.enabled === false
				const samePresetCount = memberCountByPreset[m.sourcePresetId || m.name || ''] || 1
				const hm = healthMembersMap.get(m.memberId)
				const isDrifted = Boolean(!draft.isNew && hm && hm.sourceDrifted === true && !syncedMemberIds.has(m.memberId))
				const driftFieldsText = hm && Array.isArray(hm.sourceDriftFields) && hm.sourceDriftFields.length > 0
					? hm.sourceDriftFields.join(', ')
					: ''
				return h('div', {
					key: m.memberId || ('idx-' + idx),
					className: 'af-roster-item',
					draggable: draft.mode === 'staged' && !busy,
					onDragStart: () => setDragIndex(idx),
					onDragEnd: () => { setDragIndex(-1); setDropStage(0) },
				},
					h('div', { className: 'af-roster-item-top' },
						h('div', { className: 'af-roster-item-title' },
							h('span', { className: 'af-skill-name' }, m.name || m.alias || m.sourcePresetId || m.memberId),
							h('span', { className: 'af-row-slug' }, m.sourcePresetId || m.memberId),
							isDegraded ? h('span', { className: 'af-status-warn' }, t('teamMemberDegraded')) : null,
							isDisabled ? h('span', { className: 'af-status-warn' }, t('teamMemberDisabled')) : null,
						),
						h('div', { className: 'af-roster-item-controls' },
							draft.mode === 'staged' ? h('div', { className: 'af-stage-pills', role: 'group', 'aria-label': 'Stage' },
								stageList.map((st) => h('button', {
									key: st,
									type: 'button',
									className: 'af-stage-btn',
									'aria-pressed': (m.stage || 1) === st,
									disabled: busy,
									onClick: () => updateMember(idx, { stage: st }),
								}, String(st))),
							) : h(React.Fragment, null,
								h(IconButton, { icon: 'arrowUp', size: 13, disabled: busy || idx === 0, label: t('teamMoveUp'), onClick: () => moveMember(idx, -1) }),
								h(IconButton, { icon: 'arrowDown', size: 13, disabled: busy || idx === draft.members.length - 1, label: t('teamMoveDown'), onClick: () => moveMember(idx, 1) }),
							),
							h(IconButton, { icon: 'close', size: 13, danger: true, disabled: busy, label: t('teamRemoveMember'), onClick: () => removeMember(idx) }),
						),
					),
					h('div', { className: 'af-roster-member-meta' }, formatPresetMetaLine(m, modelMap, null)),
					isDrifted ? h('div', { className: 'af-roster-drift', role: 'status' },
						h('span', null, driftFieldsText ? t('teamMemberSourceDrifted', { fields: driftFieldsText }) : t('teamMemberSourceDriftedSimple')),
						h(Button, {
							small: true,
							outline: true,
							disabled: busy || Boolean(syncingMemberId),
							ariaBusy: syncingMemberId === m.memberId,
							onClick: () => syncMemberFromSource(m, idx),
						}, t('teamMemberSyncBtn')),
					) : null,
					h('div', { className: samePresetCount > 1 ? 'af-roster-inputs' : undefined },
						samePresetCount > 1 ? h('input', {
							className: 'af-input af-input-sm',
							value: m.alias || '',
							disabled: busy,
							placeholder: t('teamAliasPh'),
							onChange: (e) => updateMember(idx, { alias: e.target.value }),
						}) : null,
						h('input', {
							className: 'af-input af-input-sm',
							value: m.roleInTeam || '',
							disabled: busy,
							placeholder: t('teamRolePh'),
							onChange: (e) => updateMember(idx, { roleInTeam: e.target.value }),
						}),
					),
					h('input', {
						className: 'af-input af-input-sm',
						value: m.writeScopesText || '',
						disabled: busy,
						placeholder: t('teamWriteScopesPh'),
						title: t('teamWriteScopesHint'),
						onChange: (e) => updateMember(idx, { writeScopesText: e.target.value }),
					}),
					h('div', { className: 'af-roster-item-actions' },
						h(Button, { small: true, outline: true, disabled: busy, onClick: () => setEditingMemberIndex(idx) }, t('teamMemberEditBtn')),
						h(Button, { small: true, outline: true, disabled: busy, onClick: () => saveMemberAsPreset(m) }, t('teamMemberSaveAsPreset')),
						h(Button, { small: true, outline: true, disabled: busy, onClick: () => removeMember(idx) }, t('teamMemberRemoveBtn')),
					),
				)
			}

			return h('div', { className: 'af-shell' },
				confirmDiscard ? h(ModalDialog, {
					title: t('dirtyTitle'),
					onClose: () => setConfirmDiscard(false),
					footer: h(React.Fragment, null,
						h(Button, { outline: true, onClick: () => setConfirmDiscard(false) }, t('keepEditing')),
						h(Button, { danger: true, className: 'af-dialog-confirm', onClick: props.onCancel }, t('discardChanges')),
					),
				}, h('p', { style: { margin: 0 } }, t('dirtyDesc'))) : null,
				editingMemberIndex >= 0 && (draft.members || [])[editingMemberIndex] ? h(MemberEditorModal, {
					member: draft.members[editingMemberIndex],
					knownTools: props.knownTools || [],
					availableModels: props.availableModels || [],
					onClose: () => setEditingMemberIndex(-1),
					onSave: (next) => { updateMember(editingMemberIndex, next); setEditingMemberIndex(-1) },
				}) : null,
				h('div', { className: 'af-container' },
					h('div', { className: 'af-editor-bar' },
						h('div', { className: 'af-editor-left' },
							h(Button, { small: true, disabled: busy, onClick: requestCancel },
								h(Icon, { name: 'arrowLeft', size: 14 }),
								t('backToList'),
							),
							h('h1', { className: 'af-title' },
								draft.isNew ? t('createTeamTitle') : t('editTeamTitle', { name: draft.name || draft.id })),
						),
						h('div', { className: 'af-editor-actions' },
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, t('cancel')),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save, title: 'Ctrl/Cmd+S' },
								h(Icon, { name: 'check', size: 14 }),
								busy ? t('saving') : t('saveTeam'),
							),
						),
					),
					error ? h('div', { className: 'af-alert', role: 'alert' },
						h('div', { className: 'af-alert-body' },
							h(Icon, { name: 'alert', size: 15 }),
							h('span', null, error),
						),
					) : null,
					h('div', { className: 'af-editor-body' },
						h('div', { className: 'af-grid-2' },
							h(Field, { label: t('teamNameLabel') },
								h('input', {
									className: 'af-input', value: draft.name, placeholder: t('teamNamePh'),
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.name) || undefined,
									onChange: handleNameChange,
								}),
								fieldErrors.name ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.name) : null,
							),
							h(Field, {
								label: t('teamIdLabel'),
								meta: draft.isNew && draft.name.trim()
									? h(Button, { small: true, disabled: busy, onClick: () => { setIdTouched(true); set('id', autoSlugifyName(draft.name, props.existingTeamIds, 'team')) } }, t('slugFromName'))
									: null,
								hint: t('teamIdHint'),
							},
								h('input', {
									className: 'af-input', value: draft.id, placeholder: 'release-review',
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.id) || undefined,
									onChange: (e) => { setIdTouched(true); set('id', e.target.value) },
								}),
								fieldErrors.id ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.id) : null,
							),
						),
						h(Field, { label: t('teamDescLabel') },
							h('input', {
								className: 'af-input', value: draft.description, placeholder: t('teamDescPh'),
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.description) || undefined,
								onChange: (e) => set('description', e.target.value),
							}),
							fieldErrors.description ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.description) : null,
						),
						h(Field, {
							label: t('teamModeLabel'),
							hint: draft.mode === 'staged' ? t('teamModeHintStaged') : t('teamModeHintParallel'),
						},
							h(SegmentedControl, {
								value: draft.mode,
								ariaLabel: t('teamModeLabel'),
								disabled: busy,
								options: [
									{ value: 'parallel', label: t('teamModeParallel') },
									{ value: 'staged', label: t('teamModeStaged') },
								],
								onChange: (val) => set('mode', val),
							}),
						),
						h('hr', { className: 'af-divider' }),
						h('div', { className: 'af-team-builder' },
							h('div', { className: 'af-team-col' },
								h('div', { className: 'af-team-col-head' },
									h('span', { className: 'af-team-col-title' }, t('teamPoolTitle')),
								),
								h('div', { className: 'af-search', style: { width: '100%' } },
									h(Icon, { name: 'search', size: 13 }),
									h('input', {
										type: 'search',
										className: 'af-search-input',
										value: poolQuery,
										placeholder: t('teamPoolSearchPh'),
										onChange: (e) => setPoolQuery(e.target.value),
									}),
								),
								presets.length === 0
									? h('div', { className: 'af-field-hint' }, t('teamPoolEmpty'))
									: h('div', { className: 'af-pool-list' },
										filteredPool.map((p) => {
											const addedN = memberCountByPreset[p.id] || 0
											return h('div', { key: p.id, className: 'af-pool-item' },
												h('div', { className: 'af-pool-main' },
													h('div', { className: 'af-skill-head' },
														h('span', { className: 'af-skill-name' }, p.name),
														h('span', { className: 'af-row-slug' }, p.id),
														addedN > 0 ? h('span', { className: 'af-status-muted af-num' }, t('teamPoolAddedCount', { n: addedN })) : null,
														p.enabled === false ? h('span', { className: 'af-status-warn' }, t('disabledTag')) : null,
													),
													h('span', { className: 'af-skill-desc' }, formatPresetMetaLine(p, modelMap, null)),
												),
												h(Button, {
													small: true,
													outline: true,
													disabled: busy,
													onClick: () => addMemberFromPreset(p, draft.mode === 'staged' ? activeStage : 1),
												}, h(Icon, { name: 'plus', size: 12 }), t('teamAddBtn')),
											)
										}),
									),
							),
							h('div', { className: 'af-team-col' },
								h('div', { className: 'af-team-col-head' },
									h('span', { className: 'af-team-col-title af-num' }, t('teamRosterTitle', { n: (draft.members || []).length })),
									h('div', { className: 'af-team-col-actions' },
										h(Button, { small: true, outline: true, disabled: busy, onClick: addBlankMember }, h(Icon, { name: 'plus', size: 12 }), t('teamNewMember')),
										draft.mode === 'staged'
											? h(Button, {
												small: true,
												outline: true,
												disabled: busy || stageCount >= 10,
												onClick: () => setExtraStageCount(stageCount + 1),
											}, h(Icon, { name: 'plus', size: 12 }), t('teamAddStage'))
											: null,
									),
								),
								fieldErrors.members ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.members) : null,
								(draft.members || []).length === 0
									? h('div', { className: 'af-field-hint' }, t('teamRosterEmpty'))
									: draft.mode === 'staged'
										? stageList.map((st) => {
											const indexed = (draft.members || [])
												.map((m, idx) => ({ m, idx }))
												.filter(({ m }) => (m.stage || 1) === st)
											return h('div', {
												key: 'stage-' + st,
												className: 'af-roster-stage' + (dropStage === st ? ' af-roster-stage-drop' : '') + (activeStage === st ? ' af-roster-stage-active' : ''),
												onClick: () => setActiveStage(st),
												onDragOver: (e) => { e.preventDefault(); if (dropStage !== st) setDropStage(st) },
												onDragLeave: () => { if (dropStage === st) setDropStage(0) },
												onDrop: (e) => {
													e.preventDefault()
													if (dragIndex >= 0) updateMember(dragIndex, { stage: st })
													setDragIndex(-1)
													setDropStage(0)
												},
											},
												h('div', { className: 'af-roster-stage-head' },
												h('span', null, t('teamStageTitle', { n: st })),
												h('div', { className: 'af-roster-stage-actions' },
													indexed.length > 1 ? h('span', { className: 'af-num' }, t('teamStageParallelHint', { n: indexed.length })) : null,
													stageCount > 1 ? h(IconButton, {
														icon: 'trash', size: 13, danger: true,
														disabled: busy || indexed.length > 0,
														label: t('teamDeleteStage'),
														title: indexed.length > 0 ? t('teamDeleteStageHasMembers') : t('teamDeleteStage'),
														onClick: () => deleteStage(st),
													}) : null,
												),
											),
												indexed.map(({ m, idx }) => renderMemberCard(m, idx)),
											)
										})
										: h('div', { className: 'af-skill-list' },
											(draft.members || []).map((m, idx) => renderMemberCard(m, idx)),
										),
							),
						),
						h('hr', { className: 'af-divider' }),
						h(Field, { label: t('teamNotesLabel') },
							h('textarea', {
								className: 'af-textarea af-textarea-sm',
								value: draft.notes || '',
								placeholder: t('teamNotesPh'),
								disabled: busy,
								onChange: (e) => set('notes', e.target.value),
							}),
						),
						h('div', { className: 'af-setting-row' },
							h('div', { className: 'af-setting-main' },
								h('span', { className: 'af-setting-title' }, t('enableTeamTitle')),
								h('p', { className: 'af-setting-desc' }, t('enableTeamDesc')),
							),
							h(Switch, {
								checked: draft.enabled,
								disabled: busy,
								label: t('enableTeamTitle'),
								onChange: () => set('enabled', !draft.enabled),
							}),
						),
						h('div', { className: 'af-editor-footer' },
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, t('cancel')),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save },
								h(Icon, { name: 'check', size: 14 }),
								busy ? t('saving') : t('saveTeam'),
							),
						),
					),
				),
			)
		}

		// ── composer-picker.js ─────────────────────────────────────────────
		/**
		 * 对话输入框快捷点将按钮（挂载到 DSH 原生槽位 `conversation.input.left`）。
		 *
		 * - 极克制的 28×28 图标钮（5.2），点开宿主 5.5 磨砂浮层（z-index 100）；
		 * - 支持切换「子智能体 | 预设团队」并即时搜索；
		 * - 点选后优先调用宿主传入的插字回调，其次写入当前对话框 textarea/contenteditable 并聚焦，
		 *   最后兜底复制到剪贴板并弹轻提示，绝不侵入宿主发送流程。
		 */
		async function insertIntoComposer(text, slotProps) {
			if (slotProps) {
				for (const fnName of ['insertText', 'appendText', 'onInsertText', 'setInputValue']) {
					if (typeof slotProps[fnName] === 'function') {
						try {
							slotProps[fnName](text)
							return 'inserted'
						} catch { /* fallback to DOM */ }
					}
				}
			}
			if (typeof document !== 'undefined') {
				const candidates = [
					...document.querySelectorAll('textarea:not([disabled]):not([readonly])'),
					...document.querySelectorAll('[contenteditable="true"]'),
				].filter((el) => {
					if (!el || el.closest('.af-shell') || el.closest('.af-composer-menu')) return false
					const rect = el.getBoundingClientRect()
					return rect.width > 80 && rect.height > 16
				})
				const target = candidates[candidates.length - 1]
				if (target) {
					try {
						if (target.tagName === 'TEXTAREA') {
							const prev = target.value || ''
							const next = prev && !/\s$/.test(prev) ? prev + '\n' + text : prev + text
							const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
							if (setter) setter.call(target, next)
							else target.value = next
							target.dispatchEvent(new Event('input', { bubbles: true }))
							target.focus()
							target.setSelectionRange(next.length, next.length)
							return 'inserted'
						}
						target.focus()
						if (typeof document.execCommand === 'function') {
							document.execCommand('insertText', false, text)
							return 'inserted'
						}
						target.textContent = (target.textContent || '') + text
						target.dispatchEvent(new Event('input', { bubbles: true }))
						return 'inserted'
					} catch { /* fallback to clipboard */ }
				}
			}
			if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
				try {
					// 必须 await：写入是异步的，失败会 reject，不能误报为已复制。
					await navigator.clipboard.writeText(text)
					return 'copied'
				} catch { /* ignore */ }
			}
			return 'failed'
		}

		const COMPOSER_RECENT_KEY = 'dsh-agent-presets:composer-recent'

		function hashWorkspaceKey(str) {
			let h = 2166136261
			for (let i = 0; i < str.length; i++) {
				h ^= str.charCodeAt(i)
				h = Math.imul(h, 16777619)
			}
			return (h >>> 0).toString(36)
		}

		function composerRecentKey(workspaceKey, projectScoped) {
			if (projectScoped !== false && workspaceKey) {
				return COMPOSER_RECENT_KEY + ':' + hashWorkspaceKey(workspaceKey)
			}
			return COMPOSER_RECENT_KEY
		}

		function readComposerRecent(workspaceKey, projectScoped) {
			try {
				if (typeof localStorage === 'undefined') return { presets: [], teams: [] }
				const key = composerRecentKey(workspaceKey, projectScoped)
				const raw = localStorage.getItem(key)
				if (!raw) return { presets: [], teams: [] }
				const parsed = JSON.parse(raw)
				return {
					presets: Array.isArray(parsed?.presets) ? parsed.presets.filter((x) => typeof x === 'string') : [],
					teams: Array.isArray(parsed?.teams) ? parsed.teams.filter((x) => typeof x === 'string') : [],
				}
			} catch {
				return { presets: [], teams: [] }
			}
		}

		function recordComposerRecent(kind, id, workspaceKey, projectScoped) {
			try {
				if (typeof localStorage === 'undefined' || !id) return
				const key = composerRecentKey(workspaceKey, projectScoped)
				const cur = readComposerRecent(workspaceKey, projectScoped)
				const list = cur[kind] || []
				const next = [id, ...list.filter((x) => x !== id)].slice(0, 12)
				cur[kind] = next
				localStorage.setItem(key, JSON.stringify(cur))
				return cur
			} catch {
				return null
			}
		}

		function shortModelName(model) {
			if (!model || typeof model !== 'string') return ''
			const parts = model.split('/')
			return parts[parts.length - 1] || model
		}

		function ComposerPicker(props) {
			useStyle()
			const [open, setOpen] = useState(false)
			const [loading, setLoading] = useState(false)
			const [tab, setTab] = useState('presets')
			const [query, setQuery] = useState('')
			const [presets, setPresets] = useState([])
			const [teams, setTeams] = useState([])
			const [orchestration, setOrchestration] = useState(false)
			const [orchBusy, setOrchBusy] = useState(false)
			const [workspaceKey, setWorkspaceKey] = useState('')
			const [projectScopedRecent, setProjectScopedRecent] = useState(true)
			const [recent, setRecent] = useState(() => readComposerRecent('', true))
			const [activeIdx, setActiveIdx] = useState(0)
			const [menuPos, setMenuPos] = useState(null)
			const [toast, setToast] = useState(null)
			const wrapRef = useRef(null)
			const btnRef = useRef(null)
			const menuRef = useRef(null)
			const listRef = useRef(null)
			const searchRef = useRef(null)
			const toastSeq = useRef(0)
			const revRef = useRef(null)
			const hasLoadedRef = useRef(false)

			const showToast = useCallback((text) => {
				setToast({ id: ++toastSeq.current, text })
			}, [])
			const clearToast = useCallback((id) => {
				setToast((cur) => (cur && cur.id === id ? null : cur))
			}, [])

			const loadCatalog = useCallback(async () => {
				if (!hasLoadedRef.current) setLoading(true)
				try {
					const queryStr = revRef.current !== null ? 'view=composer&ifRev=' + revRef.current : 'view=composer'
					const data = await api(undefined, { query: queryStr })
					if (data.unchanged === true) return
					if (typeof data.rev === 'number') revRef.current = data.rev
					hasLoadedRef.current = true
					setPresets((data.presets || []).filter((p) => p.enabled !== false))
					setTeams((data.teams || []).filter((tm) => tm.enabled !== false))
					if (typeof data.orchestration === 'boolean') setOrchestration(data.orchestration)
					const nextWs = typeof data.workspaceKey === 'string' ? data.workspaceKey : ''
					const nextScoped = data.projectScopedRecent !== false
					setWorkspaceKey(nextWs)
					setProjectScopedRecent(nextScoped)
					setRecent(readComposerRecent(nextWs, nextScoped))
				} catch {
					// 静默兜底，不干扰主对话
				} finally {
					setLoading(false)
				}
			}, [])

			const toggleOrchestration = useCallback(async () => {
				if (orchBusy) return
				const next = !orchestration
				setOrchBusy(true)
				try {
					const res = await api({ action: 'setOrchestration', enabled: next })
					setOrchestration(next)
					if (typeof res?.rev === 'number') revRef.current = res.rev
					else revRef.current = null
					showToast(next ? t('orchToastOn') : t('orchToastOff'))
				} catch {
					// 静默兜底，不打断主对话
				} finally {
					setOrchBusy(false)
				}
			}, [orchBusy, orchestration, showToast])

			const updatePos = useCallback(() => {
				const btn = btnRef.current
				const menu = menuRef.current
				if (!btn || !menu) return
				const margin = 12
				const vw = window.innerWidth
				const vh = window.innerHeight
				const bRect = btn.getBoundingClientRect()
				const mRect = menu.getBoundingClientRect()
				const menuW = Math.min(320, vw - margin * 2)
				const menuH = Math.min(mRect.height || 280, Math.max(180, vh - 96))
				let left = bRect.left
				let top = bRect.top - menuH - 6
				if (top < margin) top = bRect.bottom + 6
				left = Math.max(margin, Math.min(left, vw - menuW - margin))
				top = Math.max(margin, Math.min(top, vh - menuH - margin))
				// 宿主输入框表面可能带 transform / backdrop-filter，会为 position:fixed 后代建立包含块，
				// 此时 left/top 相对该包含块而非视口。用当前样式位移反推包含块原点，把视口坐标换算回去。
				const curLeft = parseFloat(menu.style.left)
				const curTop = parseFloat(menu.style.top)
				const originX = mRect.left - (Number.isFinite(curLeft) ? curLeft : 0)
				const originY = mRect.top - (Number.isFinite(curTop) ? curTop : 0)
				left = Math.round(left - originX)
				top = Math.round(top - originY)
				const next = { left, top, width: Math.round(menuW), maxHeight: Math.round(Math.max(180, vh - 96)) }
				setMenuPos((prev) => (
					prev && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.maxHeight === next.maxHeight
						? prev
						: next
				))
			}, [])

			useLayoutEffect(() => {
				if (!open) {
					setMenuPos(null)
					setQuery('')
					return
				}
				updatePos()
				let observer = null
				if (typeof ResizeObserver !== 'undefined') {
					observer = new ResizeObserver(updatePos)
					if (menuRef.current) observer.observe(menuRef.current)
				}
				window.addEventListener('resize', updatePos)
				return () => {
					if (observer) observer.disconnect()
					window.removeEventListener('resize', updatePos)
				}
			}, [open, updatePos])

			useEffect(() => {
				if (!open) return
				void loadCatalog()
				const onDown = (e) => {
					if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
				}
				const onKey = (e) => {
					if (e.key === 'Escape') {
						e.preventDefault()
						setOpen(false)
						btnRef.current?.focus()
					}
				}
				document.addEventListener('mousedown', onDown)
				window.addEventListener('keydown', onKey)
				return () => {
					document.removeEventListener('mousedown', onDown)
					window.removeEventListener('keydown', onKey)
				}
			}, [open, loadCatalog])

			useEffect(() => {
				if (open && menuPos && searchRef.current) {
					searchRef.current.focus()
				}
			}, [open, Boolean(menuPos)])

			const kw = query.trim().toLowerCase()
			const filteredPresets = useMemo(() => {
				const matched = !kw
					? presets
					: presets.filter((p) => p.id.toLowerCase().includes(kw) || p.name.toLowerCase().includes(kw) || (p.description || '').toLowerCase().includes(kw) || (p.model || '').toLowerCase().includes(kw))
				const recentRank = new Map((recent.presets || []).map((id, i) => [id, i]))
				return matched.slice().sort((a, b) => {
					const pinDiff = (b.pinned === true ? 1 : 0) - (a.pinned === true ? 1 : 0)
					if (pinDiff !== 0) return pinDiff
					const ra = recentRank.has(a.id) ? recentRank.get(a.id) : 9999
					const rb = recentRank.has(b.id) ? recentRank.get(b.id) : 9999
					if (ra !== rb) return ra - rb
					const wsDiff = (b.scope === 'workspace' ? 1 : 0) - (a.scope === 'workspace' ? 1 : 0)
					if (wsDiff !== 0) return wsDiff
					const da = typeof a.dispatches === 'number' ? a.dispatches : 0
					const db = typeof b.dispatches === 'number' ? b.dispatches : 0
					return db - da
				})
			}, [presets, kw, recent.presets])
			const filteredTeams = useMemo(() => {
				const matched = !kw
					? teams
					: teams.filter((tm) => tm.id.toLowerCase().includes(kw) || tm.name.toLowerCase().includes(kw) || (tm.description || '').toLowerCase().includes(kw))
				const recentRank = new Map((recent.teams || []).map((id, i) => [id, i]))
				return matched.slice().sort((a, b) => {
					const ra = recentRank.has(a.id) ? recentRank.get(a.id) : 9999
					const rb = recentRank.has(b.id) ? recentRank.get(b.id) : 9999
					return ra - rb
				})
			}, [teams, kw, recent.teams])

			const activeList = tab === 'presets' ? filteredPresets : filteredTeams

			useEffect(() => {
				setActiveIdx(activeList.length > 0 ? 0 : -1)
			}, [open, tab, kw, activeList.length])

			useEffect(() => {
				if (!open || activeIdx < 0 || !listRef.current) return
				const el = listRef.current.querySelector('[data-idx="' + activeIdx + '"]')
				if (el && typeof el.scrollIntoView === 'function') {
					el.scrollIntoView({ block: 'nearest' })
				}
			}, [open, activeIdx])

			const pickPreset = useCallback(async (p) => {
				const updated = recordComposerRecent('presets', p.id, workspaceKey, projectScopedRecent)
				if (updated) setRecent(updated)
				const text = t('composerPresetPrefix', { name: p.name, id: p.id })
				const res = await insertIntoComposer(text, props)
				setOpen(false)
				if (res === 'copied') showToast(t('composerCopiedToast', { name: p.name }))
				else if (res === 'inserted') showToast(t('composerInsertedToast', { name: p.name }))
			}, [props, showToast, workspaceKey, projectScopedRecent])

			const pickTeam = useCallback(async (tm) => {
				const updated = recordComposerRecent('teams', tm.id, workspaceKey, projectScopedRecent)
				if (updated) setRecent(updated)
				const text = t('composerTeamPrefix', { name: tm.name, id: tm.id })
				const res = await insertIntoComposer(text, props)
				setOpen(false)
				if (res === 'copied') showToast(t('composerCopiedToast', { name: tm.name }))
				else if (res === 'inserted') showToast(t('composerInsertedToast', { name: tm.name }))
			}, [props, showToast, workspaceKey, projectScopedRecent])

			const handleMenuKeyDown = useCallback((e) => {
				if (e.key === 'Tab') {
					e.preventDefault()
					setTab((cur) => (cur === 'presets' ? 'teams' : 'presets'))
					return
				}
				if (activeList.length === 0) return
				if (e.key === 'ArrowDown') {
					e.preventDefault()
					setActiveIdx((i) => (i + 1) % activeList.length)
				} else if (e.key === 'ArrowUp') {
					e.preventDefault()
					setActiveIdx((i) => (i <= 0 ? activeList.length - 1 : i - 1))
				} else if (e.key === 'Enter') {
					e.preventDefault()
					const item = activeList[activeIdx >= 0 ? activeIdx : 0]
					if (!item) return
					if (tab === 'presets') void pickPreset(item)
					else void pickTeam(item)
				}
			}, [activeList, activeIdx, tab, pickPreset, pickTeam])

			return h('span', { ref: wrapRef, className: 'af-composer-wrap' },
				h(Toast, { toast, onDone: clearToast }),
				h('button', {
					ref: btnRef,
					type: 'button',
					className: 'af-icon-btn' + (open ? ' af-icon-btn-pressed' : ''),
					'aria-label': t('composerBtnLabel'),
					'aria-haspopup': 'menu',
					'aria-expanded': open,
					title: t('composerBtnLabel'),
					onClick: () => setOpen((v) => !v),
				}, h(Icon, { name: 'bot', size: 16, strokeWidth: 1.65 })),
				open ? h('div', {
					ref: menuRef,
					role: 'menu',
					'aria-label': t('composerBtnLabel'),
					className: 'af-menu af-composer-menu',
					onKeyDown: handleMenuKeyDown,
					style: menuPos
						? { left: menuPos.left + 'px', top: menuPos.top + 'px', width: menuPos.width + 'px', maxHeight: menuPos.maxHeight + 'px', visibility: 'visible' }
						: { left: 0, top: 0, visibility: 'hidden' },
				},
					h('div', { className: 'af-composer-head' },
						h(SegmentedControl, {
							value: tab,
							ariaLabel: t('composerBtnLabel'),
							options: [
								{ value: 'presets', label: t('tabPresets') + ' ' + presets.length },
								{ value: 'teams', label: t('tabTeams') + ' ' + teams.length },
							],
							onChange: setTab,
						}),
						h('input', {
							ref: searchRef,
							type: 'search',
							className: 'af-menu-search',
							value: query,
							placeholder: tab === 'presets' ? t('searchPresetsPh') : t('searchTeamsPh'),
							onChange: (e) => setQuery(e.target.value),
						}),
					),
					h('div', { ref: listRef, className: 'af-composer-list' },
						loading
							? h('div', { className: 'af-menu-empty' }, '…')
							: tab === 'presets'
								? (filteredPresets.length === 0
									? h('div', { className: 'af-menu-empty' }, t('composerEmptyPresets'))
									: filteredPresets.map((p, idx) => {
										const caps = Array.isArray(p.caps) ? p.caps : []
										const mShort = shortModelName(p.model)
										return h('button', {
											key: p.id,
											'data-idx': idx,
											type: 'button',
											role: 'menuitem',
											className: 'af-menu-item' + (idx === activeIdx ? ' af-menu-item-active' : ''),
											onMouseEnter: () => setActiveIdx(idx),
											onClick: () => pickPreset(p),
										},
											h('span', { className: 'af-menu-item-main' },
												h('span', { className: 'af-composer-row-top' },
													h('span', { className: 'af-composer-row-name' }, (p.pinned ? '★ ' : '') + p.name),
													p.scope === 'workspace' || caps.length > 0 || mShort ? h('span', { className: 'af-composer-badges' },
														p.scope === 'workspace' ? h('span', { className: 'af-composer-badge af-composer-badge-project' }, t('workspaceBadge')) : null,
														caps.slice(0, 2).map((c) => h('span', { key: c, className: 'af-composer-badge' }, c)),
														mShort ? h('span', { className: 'af-composer-badge af-composer-badge-model' }, mShort) : null,
													) : null,
												),
												h('span', { className: 'af-menu-item-sub' }, p.id + (p.description ? ' · ' + p.description : '')),
											),
										)
									}))
								: (filteredTeams.length === 0
									? h('div', { className: 'af-menu-empty' }, t('composerEmptyTeams'))
									: filteredTeams.map((tm, idx) => h('button', {
										key: tm.id,
										'data-idx': idx,
										type: 'button',
										role: 'menuitem',
										className: 'af-menu-item' + (idx === activeIdx ? ' af-menu-item-active' : ''),
										onMouseEnter: () => setActiveIdx(idx),
										onClick: () => pickTeam(tm),
									},
										h('span', { className: 'af-menu-item-main' },
											h('span', { className: 'af-composer-row-top' },
												h('span', { className: 'af-composer-row-name' }, tm.name),
												h('span', { className: 'af-composer-badges' },
													h('span', { className: 'af-composer-badge' }, (tm.members || []).length + 'p · ' + (tm.mode === 'staged' ? '1-2-3' : '∥')),
												),
											),
											h('span', { className: 'af-menu-item-sub' }, tm.id + (tm.description ? ' · ' + tm.description : '')),
										),
									))),
					),
					h('div', { className: 'af-composer-footer' },
						h('span', { className: 'af-composer-kbd' }, t('composerKbdHint')),
						h('span', { className: 'af-composer-orch' },
							h('span', { className: 'af-composer-orch-label' }, t('orchLabel')),
							h(Switch, {
								checked: orchestration,
								disabled: orchBusy,
								label: t('orchLabel'),
								onChange: toggleOrchestration,
							}),
						),
					),
				) : null,
			)
		}

		// ── action-card.js ─────────────────────────────────────────────
		/**
		 * DSH 0.4.0+ 对话内原生 `action-cards` 交互面板（Client 端）。
		 *
		 * 严格遵循零打包 / 零 JSX / 零外部依赖约束：
		 * - 纯 `React.createElement`（外层提供 `h` 与 React hooks）；
		 * - 独立提供同构纯 JS `normalizeCardDraftForClient` 与 `stripUndefinedForJson`；
		 * - 样式依赖 `useStyle()` 注入，保证未打开管理面板时主对话内卡片也完整styled。
		 */

		const PRESET_ACTION_CARD_ACTION = 'dsh_agent_presets_create'
		const ACTION_CARD_LOCALE_NS = 'agentPresetsCard'
		const ACTION_CARD_MAX_CANDIDATES = 3
		const ACTION_CARD_KNOWN_TOOLS = [
			'read', 'read_image', 'write', 'edit',
			'glob', 'grep',
			'web_search', 'web_fetch',
			'pwsh', 'bash',
			'todo_write',
		]
		const ACTION_CARD_TOOL_SET = new Set(ACTION_CARD_KNOWN_TOOLS)
		const ACTION_CARD_HIGH_TOOLS = new Set(['pwsh', 'bash'])
		const ACTION_CARD_WRITE_TOOLS = new Set(['write', 'edit'])
		const ACTION_CARD_WILDCARD_MCP = new Set(['*', 'mcp__*', 'mcp__*__*'])
		const ACTION_CARD_ID_RE = /^[a-z][a-z0-9-]*$/
		const ACTION_CARD_MEMBER_ID_RE = /^[A-Za-z0-9._-]+$/
		const ACTION_CARD_MAX_TIMEOUT_MS = 3600000
		const ACTION_CARD_PRESET_KEYS = [
			'id', 'name', 'description', 'systemPrompt', 'system_prompt',
			'tools', 'model', 'reasoningEffort', 'reasoning_effort',
			'mcp', 'mcpMode', 'mcp_mode', 'skills', 'skillsMode', 'skills_mode', 'tags',
			'runtimeContext', 'runtime_context', 'personaMode', 'persona_mode',
			'compaction', 'timeContext', 'time_context',
			'subagentControl', 'subagent_control',
			'loadProjectInstructions', 'load_project_instructions',
			'timeoutMs', 'timeout_ms', 'enabled', 'extraPlugins', 'extra_plugins',
		]

		const ACTION_CARD_LOCALE_DICTS = {
			zh: {
				candidateLabel: '候选方案',
				candidateN: '方案 {n}',
				truncatedWarn: '提案包含超过 {max} 个候选方案，当前仅展示前 {max} 个。',
				strippedExtraPluginsWarn: '出于安全考虑，已忽略提案中的 extraPlugins 字段。',
				droppedToolsWarn: '已过滤当前不支持的工具：{tools}',
				badDataTitle: '无法解析提案内容',
				badDataDesc: '模型输出的卡片数据缺少可识别的预设或团队结构，请查看原始 JSON 或先忽略后重试。',
				rawJsonSummary: '查看原始 details JSON',
				copyJson: '复制 JSON',
				copiedJson: '已复制',
				dismiss: '暂不需要',
				confirm: '确认创建',
				confirmImport: '确认导入并保存',
				confirming: '创建中…',
				sourceBundled: '内置精选',
				sourceCustom: '按需新建',
				undo: '撤销创建',
				undoing: '撤销中…',
				typePreset: '子智能体预设',
				typeTeam: '预设团队',
				createdTitle: '已创建并热生效',
				dismissedStatus: '已忽略此提案。',
				undoneStatus: '已撤销创建（已移入回收站）。',
				undoneExternalStatus: '对应预设或团队已在面板中被删除，卡片已同步为已撤销。',
				fieldName: '名称',
				fieldId: 'ID',
				fieldDesc: '一句话用途',
				fieldModel: '模型（留空继承主模型）',
				fieldModelPh: '例如 provider/model，留空继承',
				fieldModelPick: '选择已发现模型',
				fieldEffort: '思考强度',
				fieldEffortDefault: '跟随默认',
				fieldTools: '工具权限',
				toolEditLabel: 'edit / apply_patch',
				riskHigh: '高危',
				riskWrite: '写入',
				fieldMcpMode: 'MCP 权限',
				mcpNone: '禁用全部',
				mcpAllowlist: '仅白名单',
				mcpUnrestricted: '不限制',
				fieldMcpList: 'MCP 白名单（逗号分隔）',
				fieldCompaction: '自动压缩',
				fieldTimeContext: '时间感知',
				optGlobal: '跟随全局',
				optOn: '开启',
				optOff: '关闭',
				promptSummary: '查看 / 编辑系统提示词（{n} 字）',
				teamModeLabel: '协作模式',
				teamParallel: '同时并行',
				teamStaged: '分阶段',
				teamNotesLabel: '协作说明（可选）',
				teamMembersTitle: '内嵌成员（{n} 名）',
				memberNameLabel: '成员名称',
				memberRoleLabel: '队内分工',
				memberStageLabel: '阶段',
				memberPromptSummary: '查看 / 编辑成员提示词（{n} 字）',
				slugify: '生成 ID',
				idConflictMsg: '目标 ID 已存在。请直接修改上方 ID 后重试，或勾选下方选项覆盖已有同名项。',
				overwriteLabel: '覆盖已有同名项',
				highRiskWarn: '该草案包含终端执行或全通配 MCP 等高危权限，请确认风险后再创建。',
				highRiskServerMsg: '安全审计检测到高危风险（可能涉及终端命令、通配 MCP、凭据外传或提示注入特征）。确认无误后请勾选下方复选框重试。',
				confirmHighRiskLabel: '我已核查内容与权限，确认仍要创建',
				errValidation: '字段校验未通过，请检查名称、合法 ID（小写字母开头）、用途与提示词是否完整。',
				errPayloadTooLarge: '提交内容超过 128KB 上限，请精简提示词后再试。',
				errAccessDenied: '当前连接没有全局修改权限，无法创建或撤销预设。',
				errReadOnly: '当前会话为只读模式，无法写入预设。',
				errModifiedAfterCreate: '该预设或团队在创建后已被手动修改，为防误删已拒绝自动撤销。请前往管理面板处理。',
				errNotCreated: '当前卡片尚未创建成功，无法执行撤销。',
				errUnavailable: '该操作当前不可用，请检查插件状态或刷新后重试。',
				errTransport: '暂时无法确认操作结果，请检查网络或刷新后查看卡片状态再重试。',
				errUnknown: '操作未完成（{reason}）。',
				saveCopyFail: '复制失败',
			},
			en: {
				candidateLabel: 'Candidates',
				candidateN: 'Option {n}',
				truncatedWarn: 'More than {max} candidates were proposed; showing only the first {max}.',
				strippedExtraPluginsWarn: 'For safety, extraPlugins entries were ignored.',
				droppedToolsWarn: 'Filtered unsupported tools: {tools}',
				badDataTitle: 'Unable to parse proposal',
				badDataDesc: 'The card payload does not contain a recognizable preset or team structure. Inspect the raw JSON or dismiss it.',
				rawJsonSummary: 'Show raw details JSON',
				copyJson: 'Copy JSON',
				copiedJson: 'Copied',
				dismiss: 'Not now',
				confirm: 'Create',
				confirmImport: 'Create & Import',
				confirming: 'Creating…',
				sourceBundled: 'Bundled',
				sourceCustom: 'Custom',
				undo: 'Undo',
				undoing: 'Undoing…',
				typePreset: 'Subagent Preset',
				typeTeam: 'Preset Team',
				createdTitle: 'Created and active',
				dismissedStatus: 'This proposal was dismissed.',
				undoneStatus: 'Creation undone (moved to Trash).',
				undoneExternalStatus: 'The item was already removed externally; card synced to undone.',
				fieldName: 'Name',
				fieldId: 'ID',
				fieldDesc: 'Purpose',
				fieldModel: 'Model (empty inherits main)',
				fieldModelPh: 'e.g. provider/model',
				fieldModelPick: 'Pick a discovered model',
				fieldEffort: 'Reasoning effort',
				fieldEffortDefault: 'Default',
				fieldTools: 'Tool permissions',
				toolEditLabel: 'edit / apply_patch',
				riskHigh: 'High risk',
				riskWrite: 'Write',
				fieldMcpMode: 'MCP access',
				mcpNone: 'None',
				mcpAllowlist: 'Allowlist',
				mcpUnrestricted: 'Unrestricted',
				fieldMcpList: 'MCP allowlist (comma-separated)',
				fieldCompaction: 'Auto compaction',
				fieldTimeContext: 'Time context',
				optGlobal: 'Global default',
				optOn: 'On',
				optOff: 'Off',
				promptSummary: 'View / edit system prompt ({n} chars)',
				teamModeLabel: 'Mode',
				teamParallel: 'Parallel',
				teamStaged: 'Staged',
				teamNotesLabel: 'Team notes (optional)',
				teamMembersTitle: 'Embedded members ({n})',
				memberNameLabel: 'Member name',
				memberRoleLabel: 'Role in team',
				memberStageLabel: 'Stage',
				memberPromptSummary: 'View / edit member prompt ({n} chars)',
				slugify: 'Slugify',
				idConflictMsg: 'This ID already exists. Change the ID above or tick overwrite below and try again.',
				overwriteLabel: 'Overwrite existing item with the same ID',
				highRiskWarn: 'This draft includes shell execution or wildcard MCP access. Review carefully before creating.',
				highRiskServerMsg: 'Security audit flagged high-risk permissions or patterns (shell, wildcard MCP, credential exfil, or prompt injection). Tick the box below to confirm if trusted.',
				confirmHighRiskLabel: 'I reviewed the prompt and permissions and confirm creation',
				errValidation: 'Validation failed. Check name, valid ID (lowercase letter start), purpose, and prompt.',
				errPayloadTooLarge: 'Payload exceeds the 128KB limit. Shorten the prompt and retry.',
				errAccessDenied: 'This connection lacks global access to create or undo presets.',
				errReadOnly: 'This session is read-only and cannot write presets.',
				errModifiedAfterCreate: 'This item was modified externally after creation. Undo refused to protect your edits.',
				errNotCreated: 'Nothing was created by this card yet.',
				errUnavailable: 'This action is currently unavailable.',
				errTransport: 'Could not confirm the result. Check the card state before retrying.',
				errUnknown: 'Action did not complete ({reason}).',
				saveCopyFail: 'Copy failed',
			},
		}

		let cachedCardModelsPromise = null
		let cachedCardModels = null

		function loadCardModelsOnce() {
			if (Array.isArray(cachedCardModels)) return Promise.resolve(cachedCardModels)
			if (cachedCardModelsPromise) return cachedCardModelsPromise
			cachedCardModelsPromise = api(undefined, { query: 'view=panel' })
				.then((res) => {
					const list = Array.isArray(res && res.availableModels) ? res.availableModels : []
					cachedCardModels = list
					return list
				})
				.catch(() => {
					cachedCardModelsPromise = null
					return []
				})
			return cachedCardModelsPromise
		}

		function cardIsPlainObject(value) {
			return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
		}

		/** 递归清洗对象中的 `undefined` 属性，满足 Typert `z.json()` 契约（M18）。 */
		function stripUndefinedForJson(value) {
			if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
			if (typeof value === 'number') return Number.isFinite(value) ? value : null
			if (Array.isArray(value)) {
				const out = []
				for (let i = 0; i < value.length; i++) {
					if (value[i] === undefined) continue
					out.push(stripUndefinedForJson(value[i]))
				}
				return out
			}
			if (typeof value === 'object') {
				const out = {}
				const keys = Object.keys(value)
				for (let i = 0; i < keys.length; i++) {
					const k = keys[i]
					if (value[k] === undefined) continue
					out[k] = stripUndefinedForJson(value[k])
				}
				return out
			}
			return undefined
		}

		function cardFnv1a(str) {
			let hash = 2166136261
			for (let i = 0; i < str.length; i++) {
				hash ^= str.charCodeAt(i)
				hash = Math.imul(hash, 16777619)
			}
			return (hash >>> 0).toString(36)
		}

		function cardSlugify(rawId, rawName, fallbackTitle, prefix) {
			const direct = typeof rawId === 'string' ? rawId.trim().toLowerCase() : ''
			if (ACTION_CARD_ID_RE.test(direct)) return direct
			const seed = direct || String(rawName || fallbackTitle || '').trim()
			if (!seed) return prefix + '-draft'
			let ascii = seed.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
			if (!ascii || !/[a-z]/.test(ascii)) return (prefix + '-' + cardFnv1a(seed)).slice(0, 32)
			if (!/^[a-z]/.test(ascii)) ascii = prefix + '-' + ascii
			return ascii.slice(0, 32).replace(/-+$/, '') || (prefix + '-' + cardFnv1a(seed))
		}

		function cardStringList(raw) {
			const out = []
			const seen = new Set()
			const items = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(/[,，、\s]+/) : [])
			for (let i = 0; i < items.length; i++) {
				if (typeof items[i] !== 'string') continue
				const v = items[i].trim()
				if (!v || seen.has(v)) continue
				seen.add(v)
				out.push(v)
			}
			return out
		}

		function cardFilterTools(raw) {
			const tools = []
			const droppedTools = []
			const seen = new Set()
			const droppedSeen = new Set()
			const items = cardStringList(raw)
			for (let i = 0; i < items.length; i++) {
				const name = items[i]
				if (ACTION_CARD_TOOL_SET.has(name)) {
					if (!seen.has(name)) { seen.add(name); tools.push(name) }
				} else if (!droppedSeen.has(name)) {
					droppedSeen.add(name)
					droppedTools.push(name)
				}
			}
			return { tools, droppedTools }
		}

		function cardHasExtraPlugins(obj) {
			return (Array.isArray(obj.extraPlugins) && obj.extraPlugins.length > 0)
				|| (Array.isArray(obj.extra_plugins) && obj.extra_plugins.length > 0)
				|| (Boolean(obj.extraPlugins) && !Array.isArray(obj.extraPlugins))
				|| (Boolean(obj.extra_plugins) && !Array.isArray(obj.extra_plugins))
		}

		function cardHasAnyPresetKey(obj) {
			return ACTION_CARD_PRESET_KEYS.some((k) => Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined)
		}

		function cardNormalizeMcp(raw) {
			const mcp = cardStringList(raw.mcp)
			const modeRaw = raw.mcpMode !== undefined ? raw.mcpMode : raw.mcp_mode
			const mcpMode = modeRaw === 'none' || modeRaw === 'allowlist' || modeRaw === 'unrestricted'
				? modeRaw
				: (mcp.length > 0 ? 'allowlist' : 'none')
			return { mcp, mcpMode }
		}

		function cardNormalizePreset(raw, title, idx) {
			const strippedExtraPlugins = cardHasExtraPlugins(raw)
			const name = typeof raw.name === 'string' && raw.name.trim() !== ''
				? raw.name.trim()
				: (title || ('Preset ' + (idx + 1)))
			const description = typeof raw.description === 'string' && raw.description.trim() !== ''
				? raw.description.trim()
				: (title || name)
			const systemPrompt = typeof raw.systemPrompt === 'string'
				? raw.systemPrompt
				: (typeof raw.system_prompt === 'string' ? raw.system_prompt : '')
			const id = cardSlugify(raw.id, name, title, 'preset')
			const tf = cardFilterTools(raw.tools)
			const mc = cardNormalizeMcp(raw)
			const eff = raw.reasoningEffort !== undefined ? raw.reasoningEffort : raw.reasoning_effort
			const tcRaw = raw.timeContext !== undefined ? raw.timeContext : raw.time_context
			const timeContext = tcRaw === true || tcRaw === 'true' ? 'true' : (tcRaw === false || tcRaw === 'false' ? 'false' : '')
			const compaction = raw.compaction === 'auto' || raw.compaction === 'off' ? raw.compaction : ''
			const scRaw = raw.subagentControl !== undefined ? raw.subagentControl : raw.subagent_control
			const subagentControl = scRaw === true || scRaw === 'true' ? true : (scRaw === false || scRaw === 'false' ? false : undefined)
			const lpiRaw = raw.loadProjectInstructions !== undefined ? raw.loadProjectInstructions : raw.load_project_instructions
			const loadProjectInstructions = lpiRaw === 'auto' || lpiRaw === true || lpiRaw === false ? lpiRaw : undefined
			const tmsRaw = raw.timeoutMs !== undefined ? raw.timeoutMs : raw.timeout_ms
			const timeoutNum = Number(tmsRaw)
			const timeoutMs = Number.isInteger(timeoutNum) && timeoutNum > 0 && timeoutNum <= ACTION_CARD_MAX_TIMEOUT_MS ? timeoutNum : undefined
			const skills = cardStringList(raw.skills)
			const smRaw = raw.skillsMode !== undefined ? raw.skillsMode : raw.skills_mode
			const skillsMode = smRaw === 'progressive' || smRaw === 'inline' ? smRaw : undefined
			const tags = cardStringList(raw.tags).map((x) => x.toLowerCase())
			return {
				kind: 'preset',
				droppedTools: tf.droppedTools,
				strippedExtraPlugins,
				preset: {
					id,
					name,
					description,
					systemPrompt,
					model: typeof raw.model === 'string' ? raw.model.trim() : '',
					reasoningEffort: typeof eff === 'string' ? eff.trim() : '',
					tools: tf.tools,
					mcpMode: mc.mcpMode,
					mcpText: mc.mcp.join(', '),
					compaction,
					timeContext,
					skills,
					skillsMode,
					tags,
					runtimeContext: typeof raw.runtimeContext === 'string' ? raw.runtimeContext : (typeof raw.runtime_context === 'string' ? raw.runtime_context : undefined),
					personaMode: typeof raw.personaMode === 'string' ? raw.personaMode : (typeof raw.persona_mode === 'string' ? raw.persona_mode : undefined),
					subagentControl,
					loadProjectInstructions,
					timeoutMs,
					enabled: raw.enabled !== false,
				},
			}
		}

		function cardNormalizeTeam(raw, title, idx) {
			const rawMembers = Array.isArray(raw.members) ? raw.members.filter(cardIsPlainObject) : []
			if (rawMembers.length === 0) return null
			const mode = raw.mode === 'staged' ? 'staged' : 'parallel'
			const name = typeof raw.name === 'string' && raw.name.trim() !== ''
				? raw.name.trim()
				: (title || ('Team ' + (idx + 1)))
			const description = typeof raw.description === 'string' && raw.description.trim() !== ''
				? raw.description.trim()
				: (title || name)
			const id = cardSlugify(raw.id, name, title, 'team')
			let strippedExtraPlugins = cardHasExtraPlugins(raw)
			const droppedSet = new Set()
			const usedIds = new Set()
			const members = []
			for (let i = 0; i < rawMembers.length; i++) {
				const m = rawMembers[i]
				if (cardHasExtraPlugins(m)) strippedExtraPlugins = true
				const rawMid = typeof m.memberId === 'string' ? m.memberId.trim() : (typeof m.member_id === 'string' ? m.member_id.trim() : '')
				let memberId = ACTION_CARD_MEMBER_ID_RE.test(rawMid) ? rawMid : ('m' + (i + 1))
				if (usedIds.has(memberId)) {
					let seq = i + 1
					while (usedIds.has('m' + seq)) seq++
					memberId = 'm' + seq
				}
				usedIds.add(memberId)
				const tf = cardFilterTools(m.tools)
				for (let j = 0; j < tf.droppedTools.length; j++) droppedSet.add(tf.droppedTools[j])
				const mc = cardNormalizeMcp(m)
				const eff = m.reasoningEffort !== undefined ? m.reasoningEffort : m.reasoning_effort
				const tcRaw = m.timeContext !== undefined ? m.timeContext : m.time_context
				const timeContext = tcRaw === true || tcRaw === 'true' ? true : (tcRaw === false || tcRaw === 'false' ? false : undefined)
				const scRaw = m.subagentControl !== undefined ? m.subagentControl : m.subagent_control
				const subagentControl = scRaw === true || scRaw === 'true' ? true : (scRaw === false || scRaw === 'false' ? false : undefined)
				const lpiRaw = m.loadProjectInstructions !== undefined ? m.loadProjectInstructions : m.load_project_instructions
				const loadProjectInstructions = lpiRaw === 'auto' || lpiRaw === true || lpiRaw === false ? lpiRaw : undefined
				const tmsRaw = m.timeoutMs !== undefined ? m.timeoutMs : m.timeout_ms
				const timeoutNum = Number(tmsRaw)
				const timeoutMs = Number.isInteger(timeoutNum) && timeoutNum > 0 && timeoutNum <= ACTION_CARD_MAX_TIMEOUT_MS ? timeoutNum : undefined
				const st = Number(m.stage)
				const stage = mode === 'staged' && Number.isInteger(st) && st >= 1 && st <= 20 ? st : 1
				members.push({
					memberId,
					name: typeof m.name === 'string' && m.name.trim() !== '' ? m.name.trim() : (typeof m.alias === 'string' && m.alias.trim() !== '' ? m.alias.trim() : ('Member ' + (i + 1))),
					description: typeof m.description === 'string' ? m.description.trim() : '',
					systemPrompt: typeof m.systemPrompt === 'string' ? m.systemPrompt : (typeof m.system_prompt === 'string' ? m.system_prompt : ''),
					tools: tf.tools,
					model: typeof m.model === 'string' ? m.model.trim() : '',
					reasoningEffort: typeof eff === 'string' ? eff.trim() : '',
					mcpMode: mc.mcpMode,
					mcp: mc.mcp,
					skills: cardStringList(m.skills),
					skillsMode: m.skillsMode === 'progressive' || m.skills_mode === 'progressive' ? 'progressive' : ((m.skillsMode === 'inline' || m.skills_mode === 'inline') ? 'inline' : undefined),
					runtimeContext: typeof m.runtimeContext === 'string' ? m.runtimeContext : (typeof m.runtime_context === 'string' ? m.runtime_context : undefined),
					personaMode: typeof m.personaMode === 'string' ? m.personaMode : (typeof m.persona_mode === 'string' ? m.persona_mode : undefined),
					compaction: m.compaction === 'auto' || m.compaction === 'off' ? m.compaction : undefined,
					timeContext,
					subagentControl,
					loadProjectInstructions,
					timeoutMs,
					enabled: m.enabled !== false,
					stage,
					alias: typeof m.alias === 'string' ? m.alias.trim() : '',
					roleInTeam: typeof m.roleInTeam === 'string' ? m.roleInTeam.trim() : (typeof m.role_in_team === 'string' ? m.role_in_team.trim() : ''),
				})
			}
			return {
				kind: 'team',
				droppedTools: [...droppedSet],
				strippedExtraPlugins,
				team: {
					id,
					name,
					description,
					mode,
					notes: typeof raw.notes === 'string' ? raw.notes : '',
					enabled: raw.enabled !== false,
					members,
				},
			}
		}

		const ACTION_CARD_SOURCE_META_KINDS = new Set(['bundled', 'custom'])

		function cardExtractSourceMeta(entry) {
			if (!cardIsPlainObject(entry) || !cardIsPlainObject(entry.sourceMeta)) return undefined
			const raw = entry.sourceMeta
			const kind = typeof raw.kind === 'string' && ACTION_CARD_SOURCE_META_KINDS.has(raw.kind) ? raw.kind : null
			if (!kind) return undefined
			const meta = { kind }
			if (typeof raw.templateId === 'string' && raw.templateId.trim() !== '') meta.templateId = raw.templateId.trim()
			return meta
		}

		function cardSourceBadgeLabel(sourceMeta, tr) {
			if (!sourceMeta || !sourceMeta.kind) return ''
			if (sourceMeta.kind === 'bundled') return tr('sourceBundled')
			if (sourceMeta.kind === 'custom') return tr('sourceCustom')
			return ''
		}

		/** 同构纯 JS 归一化 `proposal.details`（供 Client 初始化表单与单测使用）。 */
		function normalizeCardDraftForClient(rawDetails, fallbackTitle) {
			if (!cardIsPlainObject(rawDetails)) {
				return { candidates: [], truncated: false, totalCandidates: 0 }
			}
			const title = typeof fallbackTitle === 'string' ? fallbackTitle.trim() : ''
			const rawList = Array.isArray(rawDetails.candidates) ? rawDetails.candidates : [rawDetails]
			const totalCandidates = rawList.length
			const truncated = totalCandidates > ACTION_CARD_MAX_CANDIDATES
			const candidates = []
			for (let i = 0; i < rawList.length && candidates.length < ACTION_CARD_MAX_CANDIDATES; i++) {
				const entry = rawList[i]
				if (!cardIsPlainObject(entry)) continue
				const sourceMeta = cardExtractSourceMeta(entry)
				let norm = null
				if (entry.kind === 'team' || cardIsPlainObject(entry.team)) {
					norm = cardNormalizeTeam(cardIsPlainObject(entry.team) ? entry.team : entry, title, i)
				} else if (entry.kind === 'preset' || cardIsPlainObject(entry.preset)) {
					const target = cardIsPlainObject(entry.preset) ? entry.preset : entry
					if (cardHasAnyPresetKey(target)) norm = cardNormalizePreset(target, title, i)
				} else if (Array.isArray(entry.members)) {
					norm = cardNormalizeTeam(entry, title, i)
				} else if (cardHasAnyPresetKey(entry)) {
					norm = cardNormalizePreset(entry, title, i)
				}
				if (norm) {
					if (sourceMeta) norm.sourceMeta = sourceMeta
					candidates.push(norm)
				}
			}
			return { candidates, truncated, totalCandidates }
		}

		function buildDraftPayloadFromCandidate(candidate) {
			if (!candidate) return null
			if (candidate.kind === 'team') {
				const tm = candidate.team
				return stripUndefinedForJson({
					kind: 'team',
					team: {
						id: tm.id.trim(),
						name: tm.name.trim(),
						description: tm.description.trim(),
						mode: tm.mode === 'staged' ? 'staged' : 'parallel',
						notes: tm.notes && tm.notes.trim() !== '' ? tm.notes.trim() : undefined,
						enabled: tm.enabled !== false,
						members: (tm.members || []).map((m) => ({
							memberId: m.memberId,
							name: m.name.trim(),
							description: m.description && m.description.trim() !== '' ? m.description.trim() : undefined,
							systemPrompt: m.systemPrompt,
							tools: Array.isArray(m.tools) ? m.tools : [],
							model: m.model && m.model.trim() !== '' ? m.model.trim() : undefined,
							reasoningEffort: m.reasoningEffort && m.reasoningEffort.trim() !== '' ? m.reasoningEffort.trim() : undefined,
							mcpMode: m.mcpMode || 'none',
							mcp: m.mcpMode === 'allowlist' && Array.isArray(m.mcp) && m.mcp.length > 0 ? m.mcp : undefined,
							skills: Array.isArray(m.skills) && m.skills.length > 0 ? m.skills : undefined,
							skillsMode: m.skillsMode === 'progressive' ? 'progressive' : undefined,
							runtimeContext: m.runtimeContext || undefined,
							personaMode: m.personaMode || undefined,
							compaction: m.compaction || undefined,
							timeContext: typeof m.timeContext === 'boolean' ? m.timeContext : undefined,
							subagentControl: typeof m.subagentControl === 'boolean' ? m.subagentControl : undefined,
							loadProjectInstructions: m.loadProjectInstructions !== undefined ? m.loadProjectInstructions : undefined,
							timeoutMs: m.timeoutMs || undefined,
							enabled: m.enabled !== false,
							stage: tm.mode === 'staged' ? (m.stage || 1) : 1,
							alias: m.alias && m.alias.trim() !== '' ? m.alias.trim() : undefined,
							roleInTeam: m.roleInTeam && m.roleInTeam.trim() !== '' ? m.roleInTeam.trim() : undefined,
						})),
					},
				})
			}
			const p = candidate.preset
			const mcpList = cardStringList(p.mcpText)
			return stripUndefinedForJson({
				kind: 'preset',
				preset: {
					id: p.id.trim(),
					name: p.name.trim(),
					description: p.description.trim(),
					systemPrompt: p.systemPrompt,
					model: p.model && p.model.trim() !== '' ? p.model.trim() : undefined,
					reasoningEffort: p.reasoningEffort && p.reasoningEffort.trim() !== '' ? p.reasoningEffort.trim() : undefined,
					tools: Array.isArray(p.tools) ? p.tools : [],
					mcpMode: p.mcpMode || 'none',
					mcp: p.mcpMode === 'allowlist' && mcpList.length > 0 ? mcpList : undefined,
					skills: Array.isArray(p.skills) && p.skills.length > 0 ? p.skills : undefined,
					skillsMode: p.skillsMode === 'progressive' ? 'progressive' : undefined,
					tags: Array.isArray(p.tags) && p.tags.length > 0 ? p.tags : undefined,
					runtimeContext: p.runtimeContext || undefined,
					personaMode: p.personaMode || undefined,
					compaction: p.compaction === 'auto' || p.compaction === 'off' ? p.compaction : undefined,
					timeContext: p.timeContext === 'true' ? true : (p.timeContext === 'false' ? false : undefined),
					subagentControl: typeof p.subagentControl === 'boolean' ? p.subagentControl : undefined,
					loadProjectInstructions: p.loadProjectInstructions !== undefined ? p.loadProjectInstructions : undefined,
					timeoutMs: p.timeoutMs || undefined,
					enabled: p.enabled !== false,
				},
			})
		}

		function candidateHasLocalHighRisk(candidate) {
			if (!candidate) return false
			const checkOne = (tools, mcp) => {
				const list = Array.isArray(tools) ? tools : []
				if (list.some((x) => ACTION_CARD_HIGH_TOOLS.has(x))) return true
				const mList = Array.isArray(mcp) ? mcp : cardStringList(mcp)
				return mList.some((m) => ACTION_CARD_WILDCARD_MCP.has(String(m).trim()))
			}
			if (candidate.kind === 'team') {
				return (candidate.team.members || []).some((m) => checkOne(m.tools, m.mcpMode === 'allowlist' ? m.mcp : []))
			}
			return checkOne(candidate.preset.tools, candidate.preset.mcpMode === 'allowlist' ? candidate.preset.mcpText : '')
		}

		function cardTranslate(injectedT, key, vars) {
			const lang = getLang()
			const fallbackDict = ACTION_CARD_LOCALE_DICTS[lang] || ACTION_CARD_LOCALE_DICTS.zh
			let raw = typeof injectedT === 'function' ? injectedT(key, vars) : key
			if (!raw || raw === key) {
				raw = fallbackDict[key] !== undefined ? fallbackDict[key] : (ACTION_CARD_LOCALE_DICTS.zh[key] || key)
				if (!vars) return raw
				return raw.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m))
			}
			return raw
		}

		function formatCardRefusalMessage(reason, tr) {
			switch (reason) {
				case 'id-conflict': return tr('idConflictMsg')
				case 'high-risk-review-required': return tr('highRiskServerMsg')
				case 'validation-failed': return tr('errValidation')
				case 'payload-too-large': return tr('errPayloadTooLarge')
				case 'access-denied': return tr('errAccessDenied')
				case 'read-only': return tr('errReadOnly')
				case 'modified-after-create': return tr('errModifiedAfterCreate')
				case 'not-created': return tr('errNotCreated')
				case 'unavailable':
				case 'closing':
				case 'not-live-root':
				case 'unknown':
					return tr('errUnavailable')
				default:
					return tr('errUnknown', { reason: reason || 'unknown' })
			}
		}

		/** 对话内原生 action-card 正文组件（严禁提前 return 后再调用 hook）。 */
		function PresetActionCardBody(props) {
			useStyle()
			const proposal = props.proposal || {}
			const parsed = useMemo(
				() => normalizeCardDraftForClient(proposal.details, proposal.title),
				[proposal.cardId, proposal.details, proposal.title],
			)
			const [drafts, setDrafts] = useState(() => parsed.candidates)
			const [activeIdx, setActiveIdx] = useState(0)
			const [overwrite, setOverwrite] = useState(false)
			const [confirmHighRisk, setConfirmHighRisk] = useState(false)
			const [needsConflictBox, setNeedsConflictBox] = useState(false)
			const [needsHighRiskBox, setNeedsHighRiskBox] = useState(false)
			const [busyVerb, setBusyVerb] = useState('')
			const [errorMsg, setErrorMsg] = useState('')
			const [copyState, setCopyState] = useState('')
			const [models, setModels] = useState(() => (Array.isArray(cachedCardModels) ? cachedCardModels : []))
			const [localDecision, setLocalDecision] = useState(null)

			useEffect(() => {
				setDrafts(parsed.candidates)
				setActiveIdx(0)
				setOverwrite(false)
				setConfirmHighRisk(false)
				setNeedsConflictBox(false)
				setNeedsHighRiskBox(false)
				setErrorMsg('')
				setLocalDecision(null)
			}, [proposal.cardId])

			const effectiveDecision = props.decision || localDecision
			const phase = effectiveDecision && effectiveDecision.phase ? effectiveDecision.phase : ''

			useEffect(() => {
				if (phase || parsed.candidates.length === 0 || models.length > 0) return
				let alive = true
				loadCardModelsOnce().then((list) => {
					if (alive && Array.isArray(list) && list.length > 0) setModels(list)
				})
				return () => { alive = false }
			}, [phase, parsed.candidates.length, models.length])

			const tr = useCallback((key, vars) => cardTranslate(props.t, key, vars), [props.t])

			const activeCandidate = drafts[activeIdx] || drafts[0] || null
			const hasLocalHighRisk = useMemo(() => candidateHasLocalHighRisk(activeCandidate), [activeCandidate])
			const modelOptions = useMemo(() => {
				const opts = [{ value: '', label: tr('fieldEffortDefault'), sub: '' }]
				for (let i = 0; i < models.length; i++) {
					const m = models[i]
					if (m && m.value) opts.push({ value: m.value, label: m.label || m.value, sub: m.value })
				}
				return opts
			}, [models, tr])

			const effortOptions = useMemo(() => {
				const base = ['low', 'medium', 'high', 'max']
				const opts = [{ value: '', label: tr('fieldEffortDefault'), sub: '' }]
				const seen = new Set()
				const selModel = activeCandidate && activeCandidate.kind === 'preset' && activeCandidate.preset.model
					? models.find((m) => m && m.value === activeCandidate.preset.model)
					: null
				const list = selModel && Array.isArray(selModel.reasoningEfforts) && selModel.reasoningEfforts.length > 0
					? selModel.reasoningEfforts
					: base
				for (let i = 0; i < list.length; i++) {
					const item = list[i]
					const id = typeof item === 'string' ? item : (item && item.id ? item.id : '')
					if (!id || seen.has(id)) continue
					seen.add(id)
					opts.push({ value: id, label: typeof item === 'object' && item.name ? item.name : id, sub: '' })
				}
				return opts
			}, [activeCandidate, models, tr])

			const updateActivePreset = useCallback((patch) => {
				setDrafts((old) => old.map((cand, idx) => (
					idx === activeIdx && cand.kind === 'preset'
						? { ...cand, preset: { ...cand.preset, ...patch } }
						: cand
				)))
				if (Object.prototype.hasOwnProperty.call(patch, 'id')) {
					setOverwrite(false)
					setNeedsConflictBox(false)
				}
				setErrorMsg('')
			}, [activeIdx])

			const updateActiveTeam = useCallback((patch) => {
				setDrafts((old) => old.map((cand, idx) => (
					idx === activeIdx && cand.kind === 'team'
						? { ...cand, team: { ...cand.team, ...patch } }
						: cand
				)))
				if (Object.prototype.hasOwnProperty.call(patch, 'id')) {
					setOverwrite(false)
					setNeedsConflictBox(false)
				}
				setErrorMsg('')
			}, [activeIdx])

			const updateActiveMember = useCallback((memberIdx, patch) => {
				setDrafts((old) => old.map((cand, idx) => {
					if (idx !== activeIdx || cand.kind !== 'team') return cand
					const nextMembers = cand.team.members.map((m, mi) => (mi === memberIdx ? { ...m, ...patch } : m))
					return { ...cand, team: { ...cand.team, members: nextMembers } }
				}))
				setErrorMsg('')
			}, [activeIdx])

			const runVerb = useCallback(async (verb, payload) => {
				if (busyVerb || typeof props.act !== 'function') return
				setBusyVerb(verb)
				setErrorMsg('')
				try {
					const cleanPayload = payload === undefined ? undefined : stripUndefinedForJson(payload)
					const res = await props.act(verb, cleanPayload)
					if (!res) {
						setErrorMsg(tr('errTransport'))
						return
					}
					if (res.status === 'settled' && res.decision) {
						setLocalDecision(res.decision)
						setNeedsConflictBox(false)
						setNeedsHighRiskBox(false)
						return
					}
					if (res.status === 'refused') {
						if (res.reason === 'id-conflict') setNeedsConflictBox(true)
						if (res.reason === 'high-risk-review-required') setNeedsHighRiskBox(true)
						setErrorMsg(formatCardRefusalMessage(res.reason, tr))
						return
					}
					if (res.status === 'unconfirmed') {
						setErrorMsg(tr('errTransport'))
					}
				} catch {
					setErrorMsg(tr('errTransport'))
				} finally {
					setBusyVerb('')
				}
			}, [busyVerb, props.act, tr])

			const handleConfirm = useCallback(() => {
				const draftPayload = buildDraftPayloadFromCandidate(activeCandidate)
				if (!draftPayload) {
					setErrorMsg(tr('errValidation'))
					return
				}
				const payload = { draft: draftPayload }
				if (overwrite) payload.overwrite = true
				if (confirmHighRisk) payload.confirmHighRisk = true
				void runVerb('confirm', payload)
			}, [activeCandidate, overwrite, confirmHighRisk, runVerb, tr])

			const handleCopyRaw = useCallback(async () => {
				let text = ''
				try { text = JSON.stringify(proposal.details, null, 2) } catch { text = String(proposal.details) }
				const ok = await copyText(text)
				setCopyState(ok ? tr('copiedJson') : tr('saveCopyFail'))
			}, [proposal.details, tr])

			// 1. 已创建态
			if (phase === 'created') {
				const data = effectiveDecision.data || {}
				const isTeam = data.entryType === 'team'
				return h('div', { className: 'af-card' },
					props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
					h('div', { className: 'af-card-status af-card-status-created', role: 'status' },
						h('div', { className: 'af-card-status-main' },
							h(Icon, { name: 'check', size: 15 }),
							h('span', { className: 'af-card-status-title' }, tr('createdTitle')),
							h('span', { className: 'af-card-badge' }, isTeam ? tr('typeTeam') : tr('typePreset')),
							h('span', { className: 'af-card-status-name' }, data.name || data.presetId || ''),
							data.presetId ? h('span', { className: 'af-row-slug' }, data.presetId) : null,
						),
						h(Button, {
							small: true,
							outline: true,
							disabled: Boolean(busyVerb),
							ariaBusy: busyVerb === 'undo',
							onClick: () => runVerb('undo'),
						}, busyVerb === 'undo' ? tr('undoing') : tr('undo')),
					),
					errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
				)
			}

			// 2. 已忽略 / 已撤销态
			if (phase === 'dismissed' || phase === 'undone') {
				const data = effectiveDecision.data || {}
				const text = phase === 'dismissed'
					? tr('dismissedStatus')
					: (data.reason === 'deleted-external' ? tr('undoneExternalStatus') : tr('undoneStatus'))
				return h('div', { className: 'af-card' },
					props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
					h('div', { className: 'af-card-status af-card-status-muted', role: 'status' },
						h('span', null, text),
						data.presetId ? h('span', { className: 'af-row-slug' }, data.presetId) : null,
					),
				)
			}

			// 3. 坏数据兜底（绝不白屏且不只返回空 fallback）
			if (!activeCandidate) {
				let prettyJson = ''
				try { prettyJson = JSON.stringify(proposal.details, null, 2) } catch { prettyJson = String(proposal.details) }
				return h('div', { className: 'af-card' },
					props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
					h('div', { className: 'af-card-error-box', role: 'alert' },
						h('div', { className: 'af-card-error-title' }, tr('badDataTitle')),
						h('p', { className: 'af-card-error-desc' }, tr('badDataDesc')),
						h('details', { className: 'af-card-details' },
							h('summary', { className: 'af-card-details-summary' }, tr('rawJsonSummary')),
							h('div', { className: 'af-card-raw-wrap' },
								h('pre', { className: 'af-card-raw-pre' }, prettyJson),
								h(Button, { small: true, outline: true, onClick: handleCopyRaw }, copyState || tr('copyJson')),
							),
						),
					),
					errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
					h('div', { className: 'af-card-footer' },
						h(Button, {
							small: true,
							outline: true,
							disabled: Boolean(busyVerb),
							onClick: () => runVerb('dismiss'),
						}, tr('dismiss')),
					),
				)
			}

			// 4. 待确认可编辑态
			const toggleTool = (tools, toolName, applyFn) => {
				const has = tools.includes(toolName)
				const next = has ? tools.filter((x) => x !== toolName) : [...tools, toolName]
				applyFn(next)
			}

			const renderToolGrid = (tools, disabled, onUpdateTools) => h('div', { className: 'af-card-tools' },
				ACTION_CARD_KNOWN_TOOLS.map((tool) => {
					const checked = tools.includes(tool)
					const isHigh = ACTION_CARD_HIGH_TOOLS.has(tool)
					const isWrite = ACTION_CARD_WRITE_TOOLS.has(tool)
					return h('label', {
						key: tool,
						className: 'af-card-tool-chip' + (checked ? ' af-card-tool-chip-on' : ''),
					},
						h(Checkbox, {
							checked,
							disabled,
							label: tool,
							onChange: () => toggleTool(tools, tool, onUpdateTools),
						}),
						h('span', { className: 'af-card-tool-name' }, tool === 'edit' ? tr('toolEditLabel') : tool),
						isHigh ? h('span', { className: 'af-card-risk af-card-risk-high' }, tr('riskHigh')) : null,
						!isHigh && isWrite ? h('span', { className: 'af-card-risk af-card-risk-write' }, tr('riskWrite')) : null,
					)
				}),
			)

			const isBusy = Boolean(busyVerb)
			const showHighRiskBanner = hasLocalHighRisk || needsHighRiskBox

			return h('div', { className: 'af-card' },
				props.summary ? h('div', { className: 'af-card-summary' }, props.summary) : null,
				drafts.length > 1 ? h('div', { className: 'af-card-candidates' },
					h(SegmentedControl, {
						value: String(activeIdx),
						ariaLabel: tr('candidateLabel'),
						disabled: isBusy,
						options: drafts.map((c, idx) => ({
							value: String(idx),
							label: (c.kind === 'team' ? c.team.name : c.preset.name) || tr('candidateN', { n: idx + 1 }),
						})),
						onChange: (val) => {
							setActiveIdx(Number(val))
							setOverwrite(false)
							setNeedsConflictBox(false)
							setNeedsHighRiskBox(false)
							setErrorMsg('')
						},
					}),
				) : null,
				parsed.truncated ? h('div', { className: 'af-warn-banner', role: 'status' }, tr('truncatedWarn', { max: ACTION_CARD_MAX_CANDIDATES })) : null,
				activeCandidate.strippedExtraPlugins ? h('div', { className: 'af-warn-banner', role: 'status' }, tr('strippedExtraPluginsWarn')) : null,
				activeCandidate.droppedTools && activeCandidate.droppedTools.length > 0
					? h('div', { className: 'af-warn-banner', role: 'status' }, tr('droppedToolsWarn', { tools: activeCandidate.droppedTools.join(', ') }))
					: null,
				activeCandidate.kind === 'preset'
					? h('div', { className: 'af-card-form' },
						h('div', { className: 'af-card-row-head' },
							h('span', { className: 'af-card-badge' }, tr('typePreset')),
							activeCandidate.sourceMeta ? h('span', { className: 'af-card-badge af-card-source-badge' }, cardSourceBadgeLabel(activeCandidate.sourceMeta, tr)) : null,
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: tr('fieldName') },
								h('input', {
									className: 'af-input',
									value: activeCandidate.preset.name,
									disabled: isBusy,
									onChange: (e) => updateActivePreset({ name: e.target.value }),
								}),
							),
							h(Field, { label: tr('fieldId') },
								h('div', { className: 'af-card-id-row' },
									h('input', {
										className: 'af-input af-input-mono',
										value: activeCandidate.preset.id,
										disabled: isBusy,
										onChange: (e) => updateActivePreset({ id: e.target.value }),
									}),
									h(Button, {
										small: true,
										outline: true,
										disabled: isBusy,
										onClick: () => updateActivePreset({ id: cardSlugify('', activeCandidate.preset.name, proposal.title, 'preset') }),
									}, tr('slugify')),
								),
							),
						),
						h(Field, { label: tr('fieldDesc') },
							h('input', {
								className: 'af-input',
								value: activeCandidate.preset.description,
								disabled: isBusy,
								onChange: (e) => updateActivePreset({ description: e.target.value }),
							}),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: tr('fieldModel') },
								h('div', { className: 'af-card-model-box' },
									h('input', {
										className: 'af-input af-input-mono',
										value: activeCandidate.preset.model,
										disabled: isBusy,
										placeholder: tr('fieldModelPh'),
										onChange: (e) => updateActivePreset({ model: e.target.value }),
									}),
									models.length > 0 ? h(OptionSelect, {
										value: activeCandidate.preset.model,
										options: modelOptions,
										disabled: isBusy,
										searchable: modelOptions.length > 6,
										ariaLabel: tr('fieldModelPick'),
										onChange: (val) => updateActivePreset({ model: val }),
									}) : null,
								),
							),
							h(Field, { label: tr('fieldEffort') },
								h(OptionSelect, {
									value: activeCandidate.preset.reasoningEffort,
									options: effortOptions,
									disabled: isBusy,
									ariaLabel: tr('fieldEffort'),
									onChange: (val) => updateActivePreset({ reasoningEffort: val }),
								}),
							),
						),
						h(Field, { label: tr('fieldTools') },
							renderToolGrid(activeCandidate.preset.tools, isBusy, (next) => updateActivePreset({ tools: next })),
						),
						h('div', { className: 'af-card-toggles' },
							h(Field, { label: tr('fieldMcpMode') },
								h(SegmentedControl, {
									value: activeCandidate.preset.mcpMode,
									ariaLabel: tr('fieldMcpMode'),
									disabled: isBusy,
									options: [
										{ value: 'none', label: tr('mcpNone') },
										{ value: 'allowlist', label: tr('mcpAllowlist') },
										{ value: 'unrestricted', label: tr('mcpUnrestricted') },
									],
									onChange: (val) => updateActivePreset({ mcpMode: val }),
								}),
							),
							h(Field, { label: tr('fieldCompaction') },
								h(SegmentedControl, {
									value: activeCandidate.preset.compaction || '',
									ariaLabel: tr('fieldCompaction'),
									disabled: isBusy,
									options: [
										{ value: '', label: tr('optGlobal') },
										{ value: 'auto', label: tr('optOn') },
										{ value: 'off', label: tr('optOff') },
									],
									onChange: (val) => updateActivePreset({ compaction: val }),
								}),
							),
							h(Field, { label: tr('fieldTimeContext') },
								h(SegmentedControl, {
									value: activeCandidate.preset.timeContext || '',
									ariaLabel: tr('fieldTimeContext'),
									disabled: isBusy,
									options: [
										{ value: '', label: tr('optGlobal') },
										{ value: 'true', label: tr('optOn') },
										{ value: 'false', label: tr('optOff') },
									],
									onChange: (val) => updateActivePreset({ timeContext: val }),
								}),
							),
						),
						activeCandidate.preset.mcpMode === 'allowlist'
							? h(Field, { label: tr('fieldMcpList') },
								h('input', {
									className: 'af-input af-input-mono',
									value: activeCandidate.preset.mcpText,
									disabled: isBusy,
									placeholder: 'github, context7',
									onChange: (e) => updateActivePreset({ mcpText: e.target.value }),
								}),
							)
							: null,
						h('details', { className: 'af-card-details' },
							h('summary', { className: 'af-card-details-summary' }, tr('promptSummary', { n: activeCandidate.preset.systemPrompt.length })),
							h('textarea', {
								className: 'af-textarea af-textarea-sm',
								value: activeCandidate.preset.systemPrompt,
								disabled: isBusy,
								onChange: (e) => updateActivePreset({ systemPrompt: e.target.value }),
							}),
						),
					)
					: h('div', { className: 'af-card-form' },
						h('div', { className: 'af-card-row-head' },
							h('span', { className: 'af-card-badge' }, tr('typeTeam')),
							activeCandidate.sourceMeta ? h('span', { className: 'af-card-badge af-card-source-badge' }, cardSourceBadgeLabel(activeCandidate.sourceMeta, tr)) : null,
						),
						h('div', { className: 'af-grid-2' },
							h(Field, { label: tr('fieldName') },
								h('input', {
									className: 'af-input',
									value: activeCandidate.team.name,
									disabled: isBusy,
									onChange: (e) => updateActiveTeam({ name: e.target.value }),
								}),
							),
							h(Field, { label: tr('fieldId') },
								h('div', { className: 'af-card-id-row' },
									h('input', {
										className: 'af-input af-input-mono',
										value: activeCandidate.team.id,
										disabled: isBusy,
										onChange: (e) => updateActiveTeam({ id: e.target.value }),
									}),
									h(Button, {
										small: true,
										outline: true,
										disabled: isBusy,
										onClick: () => updateActiveTeam({ id: cardSlugify('', activeCandidate.team.name, proposal.title, 'team') }),
									}, tr('slugify')),
								),
							),
						),
						h(Field, { label: tr('fieldDesc') },
							h('input', {
								className: 'af-input',
								value: activeCandidate.team.description,
								disabled: isBusy,
								onChange: (e) => updateActiveTeam({ description: e.target.value }),
							}),
						),
						h(Field, { label: tr('teamModeLabel') },
							h(SegmentedControl, {
								value: activeCandidate.team.mode,
								ariaLabel: tr('teamModeLabel'),
								disabled: isBusy,
								options: [
									{ value: 'parallel', label: tr('teamParallel') },
									{ value: 'staged', label: tr('teamStaged') },
								],
								onChange: (val) => updateActiveTeam({ mode: val }),
							}),
						),
						h(Field, { label: tr('teamNotesLabel') },
							h('input', {
								className: 'af-input',
								value: activeCandidate.team.notes,
								disabled: isBusy,
								onChange: (e) => updateActiveTeam({ notes: e.target.value }),
							}),
						),
						h('div', { className: 'af-card-members' },
							h('div', { className: 'af-field-label' }, tr('teamMembersTitle', { n: activeCandidate.team.members.length })),
							activeCandidate.team.members.map((m, mi) => {
								const hasHigh = m.tools.some((x) => ACTION_CARD_HIGH_TOOLS.has(x))
								const hasWrite = m.tools.some((x) => ACTION_CARD_WRITE_TOOLS.has(x))
								return h('div', { key: m.memberId + '-' + mi, className: 'af-card-member' },
									h('div', { className: 'af-card-member-head' },
										h('span', { className: 'af-row-slug' }, m.memberId),
										hasHigh ? h('span', { className: 'af-card-risk af-card-risk-high' }, tr('riskHigh')) : null,
										!hasHigh && hasWrite ? h('span', { className: 'af-card-risk af-card-risk-write' }, tr('riskWrite')) : null,
									),
									h('div', { className: 'af-grid-2' },
										h(Field, { label: tr('memberNameLabel') },
											h('input', {
												className: 'af-input',
												value: m.name,
												disabled: isBusy,
												onChange: (e) => updateActiveMember(mi, { name: e.target.value }),
											}),
										),
										activeCandidate.team.mode === 'staged'
											? h(Field, { label: tr('memberStageLabel') },
												h('input', {
													type: 'number',
													min: 1,
													max: 20,
													className: 'af-input af-num',
													value: String(m.stage || 1),
													disabled: isBusy,
													onChange: (e) => updateActiveMember(mi, { stage: Math.max(1, Math.min(20, Number(e.target.value) || 1)) }),
												}),
											)
											: h(Field, { label: tr('memberRoleLabel') },
												h('input', {
													className: 'af-input',
													value: m.roleInTeam || '',
													disabled: isBusy,
													onChange: (e) => updateActiveMember(mi, { roleInTeam: e.target.value }),
												}),
											),
									),
									activeCandidate.team.mode === 'staged'
										? h(Field, { label: tr('memberRoleLabel') },
											h('input', {
												className: 'af-input',
												value: m.roleInTeam || '',
												disabled: isBusy,
												onChange: (e) => updateActiveMember(mi, { roleInTeam: e.target.value }),
											}),
										)
										: null,
									renderToolGrid(m.tools, isBusy, (next) => updateActiveMember(mi, { tools: next })),
									h('details', { className: 'af-card-details' },
										h('summary', { className: 'af-card-details-summary' }, tr('memberPromptSummary', { n: m.systemPrompt.length })),
										h('textarea', {
											className: 'af-textarea af-textarea-sm',
											value: m.systemPrompt,
											disabled: isBusy,
											onChange: (e) => updateActiveMember(mi, { systemPrompt: e.target.value }),
										}),
									),
								)
							}),
						),
					),
				showHighRiskBanner ? h('div', { className: 'af-warn-banner', role: 'status' },
					h('div', null, needsHighRiskBox ? tr('highRiskServerMsg') : tr('highRiskWarn')),
					h('label', { className: 'af-card-check-row' },
						h(Checkbox, {
							checked: confirmHighRisk,
							disabled: isBusy,
							label: tr('confirmHighRiskLabel'),
							onChange: () => setConfirmHighRisk((v) => !v),
						}),
						h('span', null, tr('confirmHighRiskLabel')),
					),
				) : null,
				needsConflictBox ? h('div', { className: 'af-warn-banner', role: 'status' },
					h('div', null, tr('idConflictMsg')),
					h('label', { className: 'af-card-check-row' },
						h(Checkbox, {
							checked: overwrite,
							disabled: isBusy,
							label: tr('overwriteLabel'),
							onChange: () => setOverwrite((v) => !v),
						}),
						h('span', null, tr('overwriteLabel')),
					),
				) : null,
				errorMsg ? h('div', { className: 'af-inline-error', role: 'alert' }, errorMsg) : null,
				h('div', { className: 'af-card-footer' },
					h(Button, {
						small: true,
						outline: true,
						disabled: isBusy,
						onClick: () => runVerb('dismiss'),
					}, tr('dismiss')),
					h(Button, {
						small: true,
						primary: true,
						disabled: isBusy,
						ariaBusy: busyVerb === 'confirm',
						onClick: handleConfirm,
					}, busyVerb === 'confirm'
						? tr('confirming')
						: (activeCandidate.sourceMeta && activeCandidate.sourceMeta.kind === 'bundled'
							? tr('confirmImport')
							: tr('confirm'))),
				),
			)
		}

		// ── panel.js ─────────────────────────────────────────────
		/** 精简子智能体列表行（4.1 纯排版，零胶囊风暴，桌面悬停显操作 / 触屏常显）。 */
		function PresetRow(props) {
			const p = props.preset
			const busy = props.busy === true
			const selectMode = props.selectMode === true
			const archetype = detectPresetArchetype(p)
			const metaLine = formatPresetMetaLine(p, props.availableModels, props.meta)
			const usage = props.showUsageStats !== false ? props.usage : null
			const fullMetaLine = usage && usage.dispatches > 0
				? metaLine + ' · ' + t('usageCount', { n: usage.dispatches })
				: metaLine
			const toolsTip = Array.isArray(p.tools) && p.tools.length > 0 ? p.tools.join(', ') : t('pureReasoningMeta')

			return h('div', {
				className: 'af-row'
					+ (p.enabled === false ? ' af-row-disabled' : '')
					+ (selectMode && props.selected ? ' af-row-selected' : ''),
			},
				h('div', { className: 'af-row-lead' },
					selectMode ? h(Checkbox, {
						checked: props.selected === true,
						disabled: busy,
						label: p.name,
						onChange: () => props.onToggleSelect?.(p.id),
					}) : null,
					h(LeadGlyph, { archetype }),
				),
				h('div', { className: 'af-row-main' },
					h('div', { className: 'af-row-head' },
						h('button', {
							type: 'button',
							className: 'af-row-hit',
							disabled: busy,
							onClick: () => props.onEdit(p),
						}, p.name),
						h('span', { className: 'af-row-slug' }, p.id),
						p.enabled === false ? h('span', { className: 'af-status-muted' }, t('disabledTag')) : null,
					),
					h('p', { className: 'af-row-desc' }, p.description),
					h('div', { className: 'af-row-meta', title: toolsTip },
						fullMetaLine,
						usage && usage.settled > 0 && typeof usage.completionRate === 'number'
							? h('span', { className: usage.completionRate < 70 ? 'af-usage-warn' : 'af-usage-stale' }, t('usageCompletionRate', { r: usage.completionRate }))
							: null,
						usage && usage.maxTokensCount > 0
							? h('span', { className: 'af-usage-warn' }, t('usageTruncated', { n: usage.maxTokensCount }))
							: null,
						usage && usage.stale ? h('span', { className: 'af-usage-stale' }, t('usageStale')) : null,
						usage && !(usage.settled > 0) && typeof usage.launchSuccessRate === 'number' && usage.dispatches >= 3 && usage.launchSuccessRate < 70
							? h('span', { className: 'af-usage-warn' }, t('usageLaunchRate', { r: usage.launchSuccessRate }))
							: null,
					),
				),
				h('div', {
					className: 'af-row-end',
					onClick: (e) => e.stopPropagation(),
				},
					h('div', { className: 'af-row-hover-actions' },
						h(IconButton, {
							icon: 'copy',
							disabled: busy,
							label: t('cloneBtn'),
							onClick: () => props.onClone?.(p),
						}),
						h(IconButton, {
							icon: 'trash',
							danger: true,
							disabled: busy,
							label: t('deleteBtn') + ' ' + p.name,
							onClick: () => props.onRequestDelete?.(p),
						}),
					),
					h(Switch, {
						checked: p.enabled !== false,
						disabled: busy,
						label: (p.enabled !== false ? t('disable') : t('enable')) + ' ' + p.name,
						onChange: () => props.onToggleEnabled?.(p),
					}),
				),
			)
		}
		const MemoPresetRow = typeof React.memo === 'function' ? React.memo(PresetRow) : PresetRow

		/** 宿主 5.7 导入 / 导出预设包对话框（支持预设 + 自包含团队包 + 权限审计 + 模型重映射）。 */
		function PackDialog(props) {
			const [rawText, setRawText] = useState('')
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const [inspection, setInspection] = useState(null)
			const [conflictMode, setConflictMode] = useState('rename')
			const [modelMap, setModelMap] = useState({})
			const [stripHighRisk, setStripHighRisk] = useState(false)
			const fileInputRef = useRef(null)

			const lang = getLang()
			const availableModels = props.availableModels || []
			const remapOptions = useMemo(() => [
				{ value: '', label: t('inheritMainModelFull'), sub: '' },
				...availableModels.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
			], [availableModels, lang])

			const handleExportAll = async () => {
				setBusy(true)
				setError('')
				try {
					const res = await api({ action: 'exportPack', format: 'json', includeTeams: true })
					triggerDownload(res.content, res.filename || 'agent-presets-pack.json')
					props.onToast?.(t('exportedToast', { file: res.filename || 'agent-presets-pack.json' }))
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
					// 含高危项（如任意 extraPlugins 插件行）时默认勾选剥离，防止无意导入越权插件
					setStripHighRisk(res.inspection?.hasHighRisk === true)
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
						importTeams: true,
						returnState: true,
					})
					await props.onImported?.(res.state)
					props.onToast?.(t('importedToast', {
						p: (res.imported || []).length,
						t: (res.importedTeams || []).length,
					}))
					props.onClose?.()
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			return h(ModalDialog, {
				title: t('packTitle'),
				wide: true,
				busy,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					h(Button, { outline: true, disabled: busy || (props.presetCount === 0 && props.teamCount === 0), onClick: handleExportAll },
						h(Icon, { name: 'pack', size: 13 }), t('exportAllBtn')),
					h(Button, { outline: true, disabled: busy, onClick: props.onClose }, t('close')),
					inspection
						? h(Button, { primary: true, className: 'af-dialog-confirm', disabled: busy, ariaBusy: busy, onClick: handleApplyImport }, t('confirmImportBtn'))
						: h(Button, { primary: true, disabled: busy || !rawText.trim(), ariaBusy: busy, onClick: handleInspect }, t('inspectBtn')),
				),
			},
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
				h('div', { style: { display: 'flex', justifyContent: 'flex-start' } },
					h(Button, { small: true, outline: true, disabled: busy, onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('uploadFileBtn')),
				),
				h('textarea', {
					className: 'af-textarea af-textarea-sm',
					value: rawText,
					disabled: busy,
					placeholder: t('importPh'),
					onChange: (e) => { setRawText(e.target.value); setInspection(null) },
				}),
				error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				inspection ? h(React.Fragment, null,
					h('div', { className: 'af-num' }, t('packSummary', {
						p: (inspection.presets || []).length,
						t: (inspection.teams || []).length,
					})),
					inspection.securityReport && inspection.securityReport.length > 0 ? h('div', { className: 'af-warn-banner' },
						h('div', { style: { fontWeight: 500, marginBottom: 4 } }, t('securityAuditTitle')),
						inspection.securityReport.map((item) => h('div', { key: item.id, style: { fontSize: 12 } },
							item.name + ' (' + item.id + '): ' + item.flags.join(' / '))),
						h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12 } },
							h(Checkbox, { checked: stripHighRisk, label: t('stripHighRiskLabel'), onChange: () => setStripHighRisk((v) => !v) }),
							h('span', null, t('stripHighRiskLabel')),
						),
					) : null,
					inspection.unavailableModels && inspection.unavailableModels.length > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
						h('div', { className: 'af-field-label' }, t('modelRemapTitle')),
						inspection.unavailableModels.map((missingModel) => h(Field, { key: missingModel, label: missingModel },
							h(OptionSelect, {
								value: modelMap[missingModel] || '',
								options: remapOptions,
								ariaLabel: missingModel,
								onChange: (val) => setModelMap((old) => ({ ...old, [missingModel]: val })),
							}),
						)),
					) : null,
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
				) : null,
			)
		}

		/** 宿主 5.7 回收站对话框（同时支持恢复已删预设与已删团队）。 */
		function TrashDialog(props) {
			const [items, setItems] = useState([])
			const [loading, setLoading] = useState(true)
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')

			const load = useCallback(async () => {
				setLoading(true)
				setError('')
				try {
					const res = await api({ action: 'listTrash' })
					setItems(Array.isArray(res.items) ? res.items : [])
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setLoading(false)
				}
			}, [])

			useEffect(() => { void load() }, [load])

			const handleRestore = async (item) => {
				setBusy(true)
				setError('')
				try {
					const res = await api({ action: 'restoreTrash', trashId: item.trashId, returnState: true })
					await props.onChanged?.(res.state)
					await load()
					props.onToast?.(t('restoredToast', { name: item.name || item.id }))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const handlePurge = async (trashId) => {
				setBusy(true)
				setError('')
				try {
					const res = await api(trashId ? { action: 'purgeTrash', trashId, returnState: true } : { action: 'purgeTrash', returnState: true })
					await props.onChanged?.(res.state)
					await load()
					if (!trashId) props.onToast?.(t('purgedToast'))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			return h(ModalDialog, {
				title: t('trashTitle'),
				wide: true,
				busy,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					items.length > 0 ? h(Button, { dangerGhost: true, disabled: busy, onClick: () => handlePurge() }, t('purgeAll')) : null,
					h(Button, { outline: true, disabled: busy, onClick: props.onClose }, t('close')),
				),
			},
				error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				loading
					? h('div', null, '…')
					: items.length === 0
						? h('div', null, t('trashEmpty'))
						: h('div', { className: 'af-dialog-list' },
							items.map((item) => h('div', { key: item.trashId, className: 'af-dialog-row' },
								h('div', { className: 'af-dialog-row-main' },
									h('div', { className: 'af-row-head' },
										h('span', { className: 'af-skill-name' }, item.name || item.id),
										h('span', { className: 'af-row-slug' }, item.id),
										h('span', { className: 'af-status-muted' },
											item.kind === 'team' ? t('trashKindTeam') : t('trashKindPreset')),
									),
									h('span', { className: 'af-row-meta' },
										(item.deletedAt || '').replace('T', ' ').slice(0, 19) + (item.description ? ' · ' + item.description : '')),
								),
								h('div', { style: { display: 'inline-flex', gap: 6, flexShrink: 0 } },
									h(Button, { small: true, outline: true, disabled: busy, onClick: () => handleRestore(item) }, t('restoreBtn')),
									h(IconButton, { icon: 'trash', danger: true, disabled: busy, label: t('deleteBtn'), onClick: () => handlePurge(item.trashId) }),
								),
							)),
						),
			)
		}

		/** 模板库工具风险分级（绿：纯推理 / 只读；琥珀：可写文件；红：终端或联网）。 */
		const STARTER_TOOLS_READONLY = ['read', 'read_image', 'glob', 'grep', 'todo_write']
		const STARTER_TOOLS_WRITE = ['write', 'edit']
		const STARTER_TOOLS_HIGH = ['pwsh', 'bash', 'shell', 'web_search', 'web_fetch']
		const STARTER_CATEGORY_ALL = '__all__'
		const STARTER_ROUTING_SOFT_LIMIT = 12

		function starterRiskLevel(tools) {
			const list = Array.isArray(tools) ? tools : []
			if (list.some((x) => STARTER_TOOLS_HIGH.includes(x))) return 'high'
			if (list.some((x) => STARTER_TOOLS_WRITE.includes(x))) return 'write'
			return list.every((x) => STARTER_TOOLS_READONLY.includes(x)) ? 'safe' : 'other'
		}

		function starterRuntimeText(runtimeContext) {
			if (runtimeContext === 'always') return t('starterRuntimeAlways')
			if (runtimeContext === 'never') return t('starterRuntimeNever')
			if (runtimeContext === 'auto') return t('starterRuntimeAuto')
			return t('fieldEffortDefault')
		}

		/** 模板卡片的三级风险徽章。 */
		function StarterRiskBadge(props) {
			const level = starterRiskLevel(props.tools)
			const label = level === 'high'
				? t('starterRiskHigh')
				: level === 'write'
					? t('starterRiskWrite')
					: level === 'other'
						? t('starterRiskOther')
						: t('starterRiskSafe')
			return h('span', { className: 'af-starter-badge af-starter-badge-' + level }, label)
		}

		/** 模板库底部的二选一按钮组（单项可禁用并带禁用原因）。 */
		function StarterChoice(props) {
			return h('div', { className: 'af-starter-choice', role: 'group', 'aria-label': props.label },
				(props.options || []).map((opt) => h('button', {
					key: opt.value,
					type: 'button',
					className: 'af-starter-choice-btn',
					'aria-pressed': props.value === opt.value,
					disabled: props.disabled || opt.disabled === true,
					title: opt.disabled === true ? opt.reason : undefined,
					onClick: () => props.onChange(opt.value),
				}, opt.label)),
			)
		}

		/** 团队模板协作模式徽章（并行 / 分阶段）。 */
		function StarterModeBadge(props) {
			const staged = props.mode === 'staged'
			return h('span', { className: 'af-starter-badge ' + (staged ? 'af-starter-badge-staged' : 'af-starter-badge-parallel') },
				staged ? t('starterTeamModeStaged') : t('starterTeamModeParallel'))
		}

		/** 模板库（Starter Gallery）：精选预设 / 预设团队双 Tab，按分类筛选 + 预览 + 多选导入。 */
		function StarterGalleryDialog(props) {
			const [tab, setTab] = useState(props.initialTab === 'teams' ? 'teams' : 'presets')
			const [query, setQuery] = useState('')
			const [category, setCategory] = useState(STARTER_CATEGORY_ALL)
			// 「隐藏已导入」由主面板持有并持久化：弹窗是条件挂载，局部 state 每次重开都会复位。
			const hideImported = props.hideImported === true
			const setHideImported = typeof props.onChangeHideImported === 'function' ? props.onChangeHideImported : () => {}
			const [activeId, setActiveId] = useState('')
			const [selected, setSelected] = useState(() => new Set())
			const [selectedTeams, setSelectedTeams] = useState(() => new Set())
			const [inheritEffort, setInheritEffort] = useState(false)
			const [conflictMode, setConflictMode] = useState('rename')
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')

			const lang = getLang()
			const byLang = props.startersByLang || {}
			const starters = Array.isArray(byLang[lang])
				? byLang[lang]
				: (Array.isArray(byLang.zh) ? byLang.zh : [])
			const teamsByLang = props.starterTeamsByLang || {}
			const starterTeams = Array.isArray(teamsByLang[lang])
				? teamsByLang[lang]
				: (Array.isArray(teamsByLang.zh) ? teamsByLang.zh : [])
			const isTeams = tab === 'teams'

			const items = isTeams ? starterTeams : starters
			const importedIds = useMemo(
				() => new Set(isTeams ? (props.existingTeamIds || []) : (props.existingIds || [])),
				[isTeams, props.existingTeamIds, props.existingIds],
			)

			const categoryOptions = useMemo(() => {
				const categories = []
				const seen = new Set()
				for (const s of items) {
					const c = s.category || ''
					if (c !== '' && !seen.has(c)) {
						seen.add(c)
						categories.push({ value: c, label: c, sub: '' })
					}
				}
				return [{ value: STARTER_CATEGORY_ALL, label: t('starterCatAll'), sub: '' }, ...categories]
			}, [items])

			const activeCategory = categoryOptions.some((o) => o.value === category) ? category : STARTER_CATEGORY_ALL

			const keyword = query.trim().toLowerCase()
			const visible = useMemo(() => items.filter((s) => {
				if (activeCategory !== STARTER_CATEGORY_ALL && (s.category || '') !== activeCategory) {
					return false
				}
				if (hideImported && importedIds.has(s.id)) return false
				if (keyword !== '') {
					const fields = isTeams
						? [s.name, s.id, s.description, s.category, ...(Array.isArray(s.members)
							? s.members.flatMap((m) => [m.name || '', m.alias || '', m.roleInTeam || '', m.sourcePresetId || ''])
							: [])]
						: [s.name, s.id, s.description, s.category, ...(Array.isArray(s.tags) ? s.tags : [])]
					return fields.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword))
				}
				return true
			}), [items, activeCategory, hideImported, importedIds, keyword, isTeams])
			const active = items.find((s) => s.id === activeId) || visible[0] || null

			const selectedSet = isTeams ? selectedTeams : selected
			const setSelectedSet = isTeams ? setSelectedTeams : setSelected
			const selectedIds = items.filter((s) => selectedSet.has(s.id)).map((s) => s.id)
			const enabledCount = typeof props.enabledCount === 'number' ? props.enabledCount : 0
			const diluted = !isTeams && enabledCount + selectedIds.length > STARTER_ROUTING_SOFT_LIMIT

			const toggleSelect = (id) => {
				setSelectedSet((old) => {
					const next = new Set(old)
					if (next.has(id)) next.delete(id)
					else next.add(id)
					return next
				})
			}

			const resetFilters = () => {
				setQuery('')
				setCategory(STARTER_CATEGORY_ALL)
				setHideImported(false)
			}

			const switchTab = (next) => {
				if (next === tab) return
				setTab(next)
				setActiveId('')
				setCategory(STARTER_CATEGORY_ALL)
				setError('')
			}

			const runImport = async (ids) => {
				if (busy || !Array.isArray(ids) || ids.length === 0) return
				setBusy(true)
				setError('')
				try {
					const rev = props.meta && Number.isInteger(props.meta.catalogRevision) && props.meta.catalogRevision > 0 ? props.meta.catalogRevision : undefined
					const common = {
						lang,
						conflictMode,
						inheritReasoningEffort: inheritEffort,
						...(rev !== undefined ? { expectedRevision: rev } : {}),
						returnState: true,
					}
					let res
					if (isTeams) {
						res = await api({ action: 'importStarterTeams', ids, ...common })
						await props.onImported?.(res.state)
						props.onToast?.(t('starterTeamImportedToast', {
							p: (res.importedTeams || []).length,
							s: (res.skippedTeams || []).length,
						}))
					} else {
						res = await api({ action: 'importStarters', ids, ...common })
						await props.onImported?.(res.state)
						props.onToast?.(t('starterImportedToast', {
							p: (res.imported || []).length,
							s: (res.skipped || []).length,
						}))
					}
					const warnings = Array.isArray(res.warnings) ? res.warnings.filter((w) => w && Array.isArray(w.droppedTools) && w.droppedTools.length > 0) : []
					if (warnings.length > 0) {
						const dropped = [...new Set(warnings.flatMap((w) => w.droppedTools))]
						props.onToast?.(t('starterToolCompatWarning', { tools: dropped.join(', ') }))
					}
					if (Array.isArray(res.ignoredMcp) && res.ignoredMcp.length > 0) {
						const ignoredItems = res.ignoredMcp.map((x) => x.id + '(' + (x.mcp || []).join('/') + ')').join(', ')
						props.onToast?.(t('starterIgnoredMcpWarning', { items: ignoredItems }))
					}
					props.onClose?.()
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}
			const handleImport = () => runImport(selectedIds)

			const renderPreview = (s) => {
				if (!s) return h('div', { className: 'af-starter-preview-empty' }, t('starterPreviewEmpty'))
				const tools = Array.isArray(s.tools) ? s.tools : []
				const effortText = s.reasoningEffort
					? s.reasoningEffort + (inheritEffort ? ' · ' + t('starterEffortCleared') : '')
					: t('fieldEffortDefault')
				const promptContent = s.systemPrompt || ''
				return h(React.Fragment, null,
					h('div', { className: 'af-starter-preview-head' },
						h('div', { className: 'af-starter-preview-title' }, s.name),
						h('div', { className: 'af-starter-card-head' },
							h('span', { className: 'af-row-slug' }, s.id),
							s.tools !== undefined ? h(StarterRiskBadge, { tools: s.tools }) : null,
							importedIds.has(s.id) ? h('span', { className: 'af-status-muted' }, t('starterImportedTag')) : null,
						),
						h('p', { className: 'af-starter-preview-desc' }, s.description),
						h('div', { className: 'af-starter-preview-actions' },
							h(Button, { small: true, outline: true, disabled: busy, onClick: () => runImport([s.id]) }, t('starterImportNowBtn')),
						),
					),
					h('dl', { className: 'af-starter-meta' },
						h('div', { className: 'af-starter-meta-row' },
							h('dt', null, t('starterToolsLabel')),
							h('dd', null, s.tools === undefined ? '…' : (tools.length > 0 ? tools.join(', ') : t('pureReasoningMeta'))),
						),
						h('div', { className: 'af-starter-meta-row' },
							h('dt', null, t('fieldEffort')),
							h('dd', null, effortText),
						),
						h('div', { className: 'af-starter-meta-row' },
							h('dt', null, t('starterRuntimeLabel')),
							h('dd', null, starterRuntimeText(s.runtimeContext)),
						),
					),
					h('div', { className: 'af-field-label' }, t('fieldPrompt')),
					h('pre', { className: 'af-starter-pre' }, promptContent),
				)
			}

			const renderTeamPreview = (team) => {
				if (!team) return h('div', { className: 'af-starter-preview-empty' }, t('starterTeamPreviewEmpty'))
				const members = Array.isArray(team.members) ? team.members : []
				const staged = team.mode === 'staged'
				const groups = []
				for (const m of members) {
					const stage = staged ? (m.stage || 1) : 1
					let group = groups.find((g) => g.stage === stage)
					if (!group) { group = { stage, members: [] }; groups.push(group) }
					group.members.push(m)
				}
				groups.sort((a, b) => a.stage - b.stage)
				return h(React.Fragment, null,
					h('div', { className: 'af-starter-preview-head' },
						h('div', { className: 'af-starter-preview-title' }, team.name),
						h('div', { className: 'af-starter-card-head' },
							h('span', { className: 'af-row-slug' }, team.id),
							h(StarterModeBadge, { mode: team.mode }),
							importedIds.has(team.id) ? h('span', { className: 'af-status-muted' }, t('starterImportedTag')) : null,
						),
						h('p', { className: 'af-starter-preview-desc' }, team.description),
						team.notes ? h('p', { className: 'af-starter-preview-desc' }, team.notes) : null,
						h('div', { className: 'af-starter-preview-actions' },
							h(Button, { small: true, outline: true, disabled: busy, onClick: () => runImport([team.id]) }, t('starterImportNowBtn')),
						),
					),
					h('dl', { className: 'af-starter-meta' },
						h('div', { className: 'af-starter-meta-row' },
							h('dt', null, t('starterTeamModeLabel')),
							h('dd', null, staged ? t('starterTeamModeStaged') : t('starterTeamModeParallel')),
						),
						h('div', { className: 'af-starter-meta-row' },
							h('dt', null, t('starterTeamMembersLabel', { n: members.length })),
							h('dd', null, members.map((m) => m.name || m.alias || m.memberId).join(', ')),
						),
					),
					groups.map((group) => h('div', { key: group.stage, className: 'af-starter-stage' },
						staged ? h('div', { className: 'af-starter-stage-label' }, t('starterTeamStageLabel', { n: group.stage })) : null,
						group.members.map((m) => h('div', { key: m.memberId, className: 'af-starter-member' },
							h('div', { className: 'af-starter-member-head' },
								h('span', { className: 'af-starter-member-name' }, m.name || m.alias || m.memberId),
								h('span', { className: 'af-row-slug' }, m.sourcePresetId || m.memberId),
								h(StarterRiskBadge, { tools: m.tools }),
							),
							m.roleInTeam ? h('p', { className: 'af-starter-card-desc' }, m.roleInTeam) : null,
							h('div', { className: 'af-starter-member-tools' }, Array.isArray(m.tools) && m.tools.length > 0 ? m.tools.join(', ') : t('pureReasoningMeta')),
						)),
					)),
				)
			}

			return h(ModalDialog, {
				title: t('starterTitle'),
				wide: true,
				busy,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					h(Button, { outline: true, disabled: busy, onClick: props.onClose }, t('close')),
					h(Button, {
						primary: true, className: 'af-dialog-confirm',
						disabled: busy || selectedIds.length === 0, ariaBusy: busy,
						onClick: handleImport,
					}, isTeams ? t('starterTeamImportBtn', { n: selectedIds.length }) : t('starterImportBtn', { n: selectedIds.length })),
				),
			},
				h('div', { className: 'af-starter' },
					h('div', { className: 'af-starter-tabs' },
						h(SegmentedControl, {
							value: tab,
							ariaLabel: t('starterTabLabel'),
							disabled: busy,
							options: [
								{ value: 'presets', label: t('starterTabPresets', { n: starters.length }) },
								{ value: 'teams', label: t('starterTabTeams', { n: starterTeams.length }) },
							],
							onChange: switchTab,
						}),
					),
					h('div', { className: 'af-starter-filters' },
						h('div', { className: 'af-search af-starter-search' },
							h(Icon, { name: 'search', size: 13 }),
							h('input', {
								type: 'search',
								className: 'af-search-input',
								value: query,
								disabled: busy,
								placeholder: t('starterSearchPh'),
								'aria-label': t('starterSearchPh'),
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
						h('div', { className: 'af-starter-cat' },
							h(OptionSelect, {
								value: activeCategory,
								options: categoryOptions,
								ariaLabel: t('starterCatLabel'),
								onChange: (val) => setCategory(val),
							}),
						),
						h('label', { className: 'af-starter-switch' },
							h(Switch, {
								checked: hideImported,
								disabled: busy,
								label: t('starterHideImported'),
								onChange: () => setHideImported(!hideImported),
							}),
							h('span', null, t('starterHideImported')),
						),
					),
					error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
					h('div', { className: 'af-starter-main' },
						h('div', { className: 'af-starter-list' },
							props.loading && items.length === 0
								? h('div', { className: 'af-starter-empty' }, '…')
								: visible.length === 0
									? h('div', { className: 'af-starter-empty' },
										h('p', { className: 'af-empty-text' }, items.length === 0
											? (isTeams ? t('starterTeamEmptyAll') : t('starterEmptyAll'))
											: (isTeams ? t('starterTeamEmpty') : t('starterEmpty'))),
										items.length > 0
											? h(Button, { outline: true, small: true, onClick: resetFilters }, t('resetFilters'))
											: null,
									)
									: visible.map((s) => {
									const checked = selectedSet.has(s.id)
									return h('div', {
										key: s.id,
										className: 'af-starter-card'
											+ (checked ? ' af-starter-card-checked' : '')
											+ (active && active.id === s.id ? ' af-starter-card-active' : ''),
										onClick: () => setActiveId(s.id),
									},
										h('div', { className: 'af-starter-card-check', onClick: (e) => e.stopPropagation() },
											h(Checkbox, {
												checked,
												disabled: busy,
												label: isTeams ? t('starterTeamSelectOne', { name: s.name }) : t('starterSelectOne', { name: s.name }),
												onChange: () => toggleSelect(s.id),
											}),
										),
										h('div', { className: 'af-starter-card-main' },
											h('div', { className: 'af-starter-card-head' },
												h('button', {
													type: 'button',
													className: 'af-starter-card-hit',
													disabled: busy,
													onClick: () => setActiveId(s.id),
												}, s.name),
												isTeams
													? h(StarterModeBadge, { mode: s.mode })
													: (s.tools !== undefined ? h(StarterRiskBadge, { tools: s.tools }) : null),
												importedIds.has(s.id) ? h('span', { className: 'af-status-muted' }, t('starterImportedTag')) : null,
											),
											h('span', { className: 'af-row-slug' }, s.id),
											h('p', { className: 'af-starter-card-desc' }, s.description),
											h('div', { className: 'af-starter-card-meta' },
												isTeams
													? [s.category, t('starterTeamMemberCount', { n: (s.members || []).length })].filter(Boolean).join(' · ')
													: [s.category, ...(Array.isArray(s.tags) ? s.tags : [])].filter(Boolean).join(' · ')),
										),
									)
								}),
						),
						h('div', { className: 'af-starter-preview' }, isTeams ? renderTeamPreview(active) : renderPreview(active)),
					),
					h('div', { className: 'af-starter-options' },
						h(Field, { label: t('starterEffortLabel'), hint: t('starterEffortHint') },
							h('div', { className: 'af-starter-switch' },
								h(Switch, {
									checked: inheritEffort,
									disabled: busy,
									label: t('starterEffortLabel'),
									onChange: () => setInheritEffort((v) => !v),
								}),
								h('span', null, inheritEffort ? t('starterEffortInherit') : t('starterEffortKeep')),
							),
						),
						h(Field, { label: t('starterConflictLabel') },
							h(StarterChoice, {
								label: t('starterConflictLabel'),
								value: conflictMode,
								disabled: busy,
								options: [
									{ value: 'skip', label: t('starterConflictSkip') },
									{ value: 'rename', label: t('starterConflictCopy') },
								],
								onChange: setConflictMode,
							}),
						),
					),
					diluted
						? h('div', { className: 'af-starter-note' },
							h(Icon, { name: 'info', size: 14 }),
							h('span', null, t('starterDilutionHint', { total: enabledCount + selectedIds.length })),
						)
						: null,
				),
			)
		}

		function triggerDownload(content, filename) {
			if (typeof Blob === 'undefined' || typeof URL === 'undefined') return
			const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
			const href = URL.createObjectURL(blob)
			const a = document.createElement('a')
			a.href = href
			a.download = filename
			document.body.appendChild(a)
			a.click()
			a.remove()
			URL.revokeObjectURL(href)
		}

		/** 骨架屏（6.3）。 */
		function SkeletonList() {
			return h('div', { className: 'af-list', 'aria-busy': true },
				[0, 1, 2].map((i) => h('div', { key: i, className: 'af-skeleton-row' },
					h('div', { className: 'af-skeleton-box af-skeleton-glyph' }),
					h('div', { className: 'af-skeleton-lines' },
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '32%' } }),
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '64%' } }),
					),
					h('div', { className: 'af-skeleton-box af-skeleton-switch' }),
				)),
			)
		}

		/** 模板库静态数据进程级缓存：首次打开模板库拉取一次后整个会话复用。 */
		let cachedStartersData = null

		/** 中央精密双 Tab 工作台（子智能体｜预设团队 + 右侧极简编排开关）。 */
		const BATCH_KEEP = '__keep__'

		function BatchModelDialog(props) {
			const ids = props.ids || []
			const availableModels = props.availableModels || []
			const [model, setModel] = useState(BATCH_KEEP)
			const [effort, setEffort] = useState(BATCH_KEEP)
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const lang = getLang()

			const modelOptions = useMemo(() => [
				{ value: BATCH_KEEP, label: t('bulkKeepUnchanged'), sub: '' },
				{ value: '', label: t('inheritMainModelFull'), sub: '' },
				...availableModels.map((m) => ({ value: m.value, label: m.label, sub: formatModelSub(m) })),
			], [availableModels, lang])

			const effortOptions = useMemo(() => {
				const picked = model !== BATCH_KEEP && model !== '' ? availableModels.find((m) => m.value === model) : null
				const supported = Array.isArray(picked?.reasoningEfforts) && picked.reasoningEfforts.length > 0
					? picked.reasoningEfforts
					: ['low', 'medium', 'high', 'max']
				return [
					{ value: BATCH_KEEP, label: t('bulkKeepUnchanged'), sub: '' },
					{ value: '', label: t('bulkEffortInherit'), sub: '' },
					...supported.map((e) => ({ value: e, label: e, sub: '' })),
				]
			}, [availableModels, model, lang])

			const hasChanges = model !== BATCH_KEEP || effort !== BATCH_KEEP

			const handleSubmit = async () => {
				if (busy || ids.length === 0) return
				if (!hasChanges) {
					setError(t('bulkPatchNoChange'))
					return
				}
				setBusy(true)
				setError('')
				try {
					const payload = { action: typeof props.action === 'string' ? props.action : 'batchPatch', ids, returnState: true }
					if (model !== BATCH_KEEP) payload.model = model
					if (effort !== BATCH_KEEP) payload.reasoningEffort = effort
					const res = await api(payload)
					await props.onApplied?.(res)
					props.onToast?.(t(props.action === 'batchPatchTeams' ? 'bulkPatchedTeamsToast' : 'bulkPatchedToast', { n: ids.length }))
					props.onClose?.()
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			return h(ModalDialog, {
				title: t('bulkEditTitle', { n: ids.length }),
				busy,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					h(Button, { outline: true, disabled: busy, onClick: props.onClose }, t('cancel')),
					h(Button, {
						primary: true,
						disabled: busy || !hasChanges,
						ariaBusy: busy,
						onClick: handleSubmit,
					}, t('bulkApplyBtn', { n: ids.length })),
				),
			},
				error ? h('div', { className: 'af-alert', role: 'alert' },
					h('div', { className: 'af-alert-body' },
						h(Icon, { name: 'alert', size: 15 }),
						h('span', null, error),
					),
				) : null,
				h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
					h(Field, { label: t('fieldModel') },
						h(OptionSelect, {
							value: model,
							options: modelOptions,
							searchable: availableModels.length > 6,
							ariaLabel: t('fieldModel'),
							onChange: setModel,
						}),
					),
					h(Field, { label: t('fieldEffort') },
						h(OptionSelect, {
							value: effort,
							options: effortOptions,
							ariaLabel: t('fieldEffort'),
							onChange: setEffort,
						}),
					),
				),
			)
		}

		/** 插件设置对话框（主动派单、项目记忆、新建默认值、使用统计与存储路径）。 */
		function SettingsDialog(props) {
			const init = props.settings || {}
			const [orchestration, setOrchestration] = useState(init.orchestration === true)
			const [defaultModel, setDefaultModel] = useState(init.defaultModel || '')
			const [defaultEffort, setDefaultEffort] = useState(init.defaultReasoningEffort || '')
			const [showUsageStats, setShowUsageStats] = useState(init.showUsageStats !== false)
			const [projectScopedRecent, setProjectScopedRecent] = useState(init.projectScopedRecent !== false)
			const [compactionEnabled, setCompactionEnabled] = useState(init.compactionEnabled !== false)
			const [compactionThresholdRatio, setCompactionThresholdRatio] = useState(
				typeof init.compactionThresholdRatio === 'number' && Number.isFinite(init.compactionThresholdRatio)
					? Math.min(0.9, Math.max(0.5, init.compactionThresholdRatio))
					: 0.9,
			)
			const [timeContextEnabled, setTimeContextEnabled] = useState(init.timeContextEnabled === true)
			const [keepPresetsRegisteredOnStartup, setKeepPresetsRegisteredOnStartup] = useState(init.keepPresetsRegisteredOnStartup === true)
			const [busy, setBusy] = useState(false)
			const [clearing, setClearing] = useState(false)
			const [error, setError] = useState('')
			const lang = getLang()

			const modelMap = useMemo(() => buildModelMap(props.availableModels), [props.availableModels])
			const selectedModel = defaultModel ? (modelMap.get(defaultModel) || null) : null
			const modelOptions = useMemo(() => {
				const opts = [{ value: '', label: t('inheritMainModelFull'), sub: '' }]
				if (defaultModel && !selectedModel) opts.push({ value: defaultModel, label: defaultModel + ' (not found)', sub: defaultModel })
				for (const m of props.availableModels || []) {
					opts.push({ value: m.value, label: m.label || m.value, sub: formatModelSub(m) })
				}
				return opts
			}, [props.availableModels, defaultModel, selectedModel, lang])
			const unionEfforts = useMemo(() => collectUnionEfforts(props.availableModels || []), [props.availableModels])

			const effortOptions = useMemo(() => {
				const raw = selectedModel && Array.isArray(selectedModel.reasoningEfforts) && selectedModel.reasoningEfforts.length > 0
					? selectedModel.reasoningEfforts
					: ['low', 'medium', 'high', 'max']
				const opts = [{ value: '', label: t('bulkEffortInherit'), sub: '' }]
				const seen = new Set()
				for (const e of raw) {
					const id = typeof e === 'string' ? e : (e && typeof e.id === 'string' ? e.id : '')
					if (!id || seen.has(id)) continue
					seen.add(id)
					const label = typeof e === 'object' && e && typeof e.name === 'string' && e.name ? e.name : id
					opts.push({ value: id, label, sub: '' })
				}
				if (defaultEffort && !seen.has(defaultEffort)) {
					opts.push({ value: defaultEffort, label: defaultEffort, sub: '' })
				}
				return opts
			}, [selectedModel, defaultEffort, lang])

			const save = async () => {
				setBusy(true); setError('')
				try {
					const res = await api({
						action: 'updateSettings',
						settings: {
							orchestration,
							defaultModel,
							defaultReasoningEffort: defaultEffort,
							showUsageStats,
							projectScopedRecent,
							compactionEnabled,
							compactionThresholdRatio: Math.round(compactionThresholdRatio * 100) / 100,
							timeContextEnabled,
							keepPresetsRegisteredOnStartup,
						},
						returnState: true,
					})
					await props.onSaved?.(res.state)
					props.onToast?.(t('settingsSavedToast'))
					props.onClose?.()
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const clearStats = async () => {
				setClearing(true); setError('')
				try {
					const res = await api({ action: 'clearTelemetry', returnState: true })
					await props.onSaved?.(res.state)
					props.onToast?.(t('settingsStatsClearedToast'))
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setClearing(false)
				}
			}

			const storageInfo = props.storageInfo || {}
			const totalDispatches = props.usageSummary?.totalDispatches || 0

			return h(ModalDialog, {
				title: t('settingsTitle'),
				wide: true,
				busy: busy || clearing,
				onClose: props.onClose,
				footer: h(React.Fragment, null,
					h(Button, { outline: true, disabled: busy || clearing, onClick: props.onClose }, t('cancel')),
					h(Button, { primary: true, disabled: busy || clearing, ariaBusy: busy, onClick: save }, t('settingsSave')),
				),
			},
				error ? h('div', { className: 'af-alert', role: 'alert' }, error) : null,
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionBehavior')),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('orchLabel')),
							h('span', { className: 'af-settings-row-desc' }, t('orchTooltip')),
						),
						h(Switch, { checked: orchestration, disabled: busy, label: t('orchLabel'), onChange: () => setOrchestration((v) => !v) }),
					),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('settingsProjectRecent')),
							h('span', { className: 'af-settings-row-desc' }, t('settingsProjectRecentHint')),
						),
						h(Switch, { checked: projectScopedRecent, disabled: busy, label: t('settingsProjectRecent'), onChange: () => setProjectScopedRecent((v) => !v) }),
					),
				),
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionDefaults')),
					h('div', { className: 'af-grid-2' },
						h(Field, { label: t('settingsDefaultModel') },
							h(OptionSelect, {
								value: defaultModel,
								options: modelOptions,
								disabled: busy,
								searchable: modelOptions.length > 6,
								ariaLabel: t('settingsDefaultModel'),
								onChange: setDefaultModel,
							}),
						),
						h(Field, { label: t('settingsDefaultEffort'), hint: formatEffortHint(selectedModel, unionEfforts) },
							h(OptionSelect, {
								value: defaultEffort,
								options: effortOptions,
								disabled: busy,
								ariaLabel: t('settingsDefaultEffort'),
								onChange: setDefaultEffort,
							}),
						),
					),
				),
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionStats')),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('settingsShowUsage')),
							h('span', { className: 'af-settings-row-desc' }, t('settingsShowUsageHint')),
						),
						h(Switch, { checked: showUsageStats, disabled: busy, label: t('settingsShowUsage'), onChange: () => setShowUsageStats((v) => !v) }),
					),
					h('div', { className: 'af-settings-row' },
						h('span', { className: 'af-settings-row-desc' }, t('settingsStatsSummary', { n: totalDispatches })),
						h(Button, {
							small: true, outline: true,
							disabled: busy || clearing || totalDispatches === 0,
							ariaBusy: clearing,
							onClick: clearStats,
						}, t('settingsStatsClear')),
					),
				),
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionRuntime')),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('settingsCompactionEnabled')),
							h('span', { className: 'af-settings-row-desc' }, t('settingsCompactionEnabledHint')),
						),
						h(Switch, { checked: compactionEnabled, disabled: busy, label: t('settingsCompactionEnabled'), onChange: () => setCompactionEnabled((v) => !v) }),
					),
					h(Field, {
						label: t('settingsCompactionThreshold', { p: Math.round(compactionThresholdRatio * 100) }),
						hint: t('settingsCompactionThresholdHint'),
					},
						h('div', { className: 'af-range-row' },
							h('input', {
								type: 'range',
								className: 'af-range-input',
								min: 0.5,
								max: 0.9,
								step: 0.05,
								value: compactionThresholdRatio,
								disabled: busy || !compactionEnabled,
								'aria-label': t('settingsCompactionThreshold', { p: Math.round(compactionThresholdRatio * 100) }),
								onChange: (e) => setCompactionThresholdRatio(Number(e.target.value)),
							}),
							h('span', { className: 'af-range-value af-num' }, Math.round(compactionThresholdRatio * 100) + '%'),
						),
					),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('settingsTimeContextEnabled')),
							h('span', { className: 'af-settings-row-desc' }, t('settingsTimeContextEnabledHint')),
						),
						h(Switch, { checked: timeContextEnabled, disabled: busy, label: t('settingsTimeContextEnabled'), onChange: () => setTimeContextEnabled((v) => !v) }),
					),
				),
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionAdvanced')),
					h('div', { className: 'af-settings-row' },
						h('div', { className: 'af-settings-row-info' },
							h('span', { className: 'af-settings-row-title' }, t('settingsKeepRegistered')),
							h('span', { className: 'af-settings-row-desc' }, t('settingsKeepRegisteredHint')),
						),
						h(Switch, { checked: keepPresetsRegisteredOnStartup, disabled: busy, label: t('settingsKeepRegistered'), onChange: () => setKeepPresetsRegisteredOnStartup((v) => !v) }),
					),
				),
				h('div', { className: 'af-settings-section' },
					h('h3', { className: 'af-settings-section-title' }, t('settingsSectionStorage')),
					h('div', { className: 'af-settings-row' },
						h('span', { className: 'af-settings-row-title' }, t('settingsStorageModeLabel')),
						h('span', { className: 'af-settings-row-desc' }, storageInfo.storageMode || props.storageMode || 'config'),
					),
					storageInfo.userDir ? h('div', { className: 'af-settings-path' },
						h('span', { className: 'af-settings-path-text', title: storageInfo.userDir },
							t('settingsUserDirLabel') + ': ' + storageInfo.userDir),
						h(Button, {
							small: true, outline: true,
							onClick: async () => {
								await copyText(storageInfo.userDir)
								props.onToast?.(t('settingsPathCopied'))
							},
						}, t('settingsCopyPath')),
					) : null,
					h('div', { className: 'af-settings-path' },
						h('span', { className: 'af-settings-path-text', title: storageInfo.workspaceDir || '' },
							t('settingsWorkspaceDirLabel') + ': ' + (storageInfo.workspaceDir || t('settingsNotAvailable'))),
						storageInfo.workspaceDir ? h(Button, {
							small: true, outline: true,
							onClick: async () => {
								await copyText(storageInfo.workspaceDir)
								props.onToast?.(t('settingsPathCopied'))
							},
						}, t('settingsCopyPath')) : null,
					),
				),
			)
		}

		function Panel() {
			useStyle()
			const [state, setState] = useState({
				loading: true, loaded: false, error: '',
				presets: [], knownTools: [], orchestration: false,
				settings: {
					orchestration: false, defaultScope: 'user', defaultModel: '',
					defaultReasoningEffort: '', showUsageStats: true, projectScopedRecent: true,
					compactionEnabled: true, compactionThresholdRatio: 0.9,
					timeContextEnabled: false, keepPresetsRegisteredOnStartup: false,
				},
				usageSummary: { totalDispatches: 0, byPreset: {}, byTeam: {} },
				storageInfo: { storageMode: 'config', userDir: '', workspaceDir: '' },
				workspaceKey: '',
				availableModels: [], platform: '', capabilities: { mcpServers: [] },
				storageMode: 'config', presetMeta: {}, trashCount: 0, workspaceAvailable: false,
				teams: [], teamMeta: {}, teamHealth: {}, presetTeamRefs: {}, availableSkills: [],
				startersByLang: cachedStartersData ? cachedStartersData.startersByLang : { zh: [], en: [] },
				starterTeamsByLang: cachedStartersData ? cachedStartersData.starterTeamsByLang : { zh: [], en: [] },
				starterMeta: cachedStartersData && cachedStartersData.meta ? cachedStartersData.meta : null,
				starterError: '',
			})
			const [activeTab, setActiveTab] = useState('presets')
			const [editingPreset, setEditingPreset] = useState(null)
			const [editingTeam, setEditingTeam] = useState(null)
			const [query, setQuery] = useState('')
			const [statusFilter, setStatusFilter] = useState('all')
			const [sortBy, setSortBy] = useState('default')
			const [selectMode, setSelectMode] = useState(false)
			const [selected, setSelected] = useState(() => new Set())
			const [busy, setBusy] = useState(false)
			const [orchBusy, setOrchBusy] = useState(false)
			const [packOpen, setPackOpen] = useState(false)
			const [trashOpen, setTrashOpen] = useState(false)
			const [settingsOpen, setSettingsOpen] = useState(false)
			const [starterOpen, setStarterOpen] = useState(false)
			const [starterTab, setStarterTab] = useState('presets')
			const [startersLoading, setStartersLoading] = useState(false)
			const [starterPrefs, setStarterPrefs] = useState(readStarterPrefs)
			const setHideImported = useCallback((value) => {
				setStarterPrefs((old) => {
					const next = { ...old, hideImported: value === true }
					writeStarterPrefs(next)
					return next
				})
			}, [])
			const [deleteDialog, setDeleteDialog] = useState(null)
			const [batchModelOpen, setBatchModelOpen] = useState(false)
			const [toast, setToast] = useState(null)
			const toastSeq = useRef(0)
			const searchInputRef = useRef(null)
			const loadedRef = useRef(false)
			const startersLoadingRef = useRef(false)
			const sourceHashByIdRef = useRef({})
			const stateRef = useRef({ presetMeta: {}, teamMeta: {}, existingPresetIds: [] })

			const showToast = useCallback((text) => {
				setToast({ id: ++toastSeq.current, text })
			}, [])
			const clearToast = useCallback((id) => {
				setToast((cur) => (cur && cur.id === id ? null : cur))
			}, [])

			const applyStatePatch = useCallback((patch) => {
				if (!patch || typeof patch !== 'object') return
				if (Array.isArray(patch.presets)) sourceHashByIdRef.current = {}
				setState((old) => ({
					...old,
					loading: false,
					loaded: true,
					error: '',
					presets: Array.isArray(patch.presets) ? patch.presets : old.presets,
					orchestration: typeof patch.orchestration === 'boolean' ? patch.orchestration : old.orchestration,
					settings: patch.settings && typeof patch.settings === 'object' ? patch.settings : old.settings,
					usageSummary: patch.usageSummary && typeof patch.usageSummary === 'object' ? patch.usageSummary : old.usageSummary,
					presetMeta: patch.presetMeta || old.presetMeta,
					trashCount: typeof patch.trashCount === 'number' ? patch.trashCount : old.trashCount,
					teams: Array.isArray(patch.teams) ? patch.teams : old.teams,
					teamMeta: patch.teamMeta || old.teamMeta,
					teamHealth: patch.teamHealth || old.teamHealth,
					presetTeamRefs: patch.presetTeamRefs || old.presetTeamRefs,
					availableModels: Array.isArray(patch.availableModels) ? patch.availableModels : old.availableModels,
				}))
			}, [])

			const reload = useCallback(async (opts) => {
				if (opts && opts.refreshModels && loadedRef.current) {
					try {
						const res = await api({ action: 'refreshModels' })
						if (Array.isArray(res.availableModels)) {
							setState((old) => ({ ...old, availableModels: res.availableModels }))
							return
						}
					} catch { /* 回退完整刷新 */ }
				}
				setState((old) => ({ ...old, loading: true, error: '' }))
				try {
					if (opts && opts.refreshModels) {
						try { await api({ action: 'refreshModels' }) } catch { /* 忽略刷新缓存报错 */ }
					}
					const data = await api(undefined, { query: 'view=panel' })
					loadedRef.current = true
					sourceHashByIdRef.current = {}
					if (data.startersByLang && ((data.startersByLang.zh && data.startersByLang.zh.length > 0) || (data.startersByLang.en && data.startersByLang.en.length > 0))) {
						cachedStartersData = {
							startersByLang: data.startersByLang,
							starterTeamsByLang: data.starterTeamsByLang || { zh: [], en: [] },
							meta: data.starterMeta || null,
						}
					}
					setState((old) => ({
						loading: false, loaded: true, error: '',
						presets: data.presets || [],
						knownTools: data.knownTools || [],
						orchestration: data.orchestration === true,
						settings: data.settings && typeof data.settings === 'object' ? data.settings : old.settings,
						usageSummary: data.usageSummary && typeof data.usageSummary === 'object' ? data.usageSummary : old.usageSummary,
						storageInfo: data.storageInfo && typeof data.storageInfo === 'object' ? data.storageInfo : old.storageInfo,
						workspaceKey: typeof data.workspaceKey === 'string' ? data.workspaceKey : old.workspaceKey,
						availableModels: data.availableModels || [],
						platform: data.platform || '',
						capabilities: data.capabilities || { mcpServers: [] },
						storageMode: data.storageMode || 'config',
						presetMeta: data.presetMeta || {},
						trashCount: typeof data.trashCount === 'number' ? data.trashCount : 0,
						workspaceAvailable: data.workspaceAvailable === true,
						teams: data.teams || [],
						teamMeta: data.teamMeta || {},
						teamHealth: data.teamHealth || {},
						presetTeamRefs: data.presetTeamRefs || {},
						availableSkills: data.availableSkills || [],
						startersByLang: data.startersByLang || (cachedStartersData && cachedStartersData.startersByLang) || old.startersByLang,
						starterTeamsByLang: data.starterTeamsByLang || (cachedStartersData && cachedStartersData.starterTeamsByLang) || old.starterTeamsByLang,
					}))
				} catch (err) {
					setState((old) => ({ ...old, loading: false, error: String(err.message || err) }))
				}
			}, [])

			useEffect(() => { reload() }, [reload])

			const syncAfterMutation = useCallback(async (patch) => {
				if (patch && typeof patch === 'object') {
					applyStatePatch(patch)
					return
				}
				await reload()
			}, [applyStatePatch, reload])

			const loadStarters = useCallback(async (forceRefresh = false) => {
				if (startersLoadingRef.current) return
				startersLoadingRef.current = true
				setStartersLoading(true)
				setState((old) => ({ ...old, starterError: '' }))
				try {
					const res = await api(undefined, { query: 'view=starters' + (forceRefresh ? '&refresh=1' : '') })
					const startersByLang = res.startersByLang || { zh: res.starters || [], en: res.starters || [] }
					const starterTeamsByLang = res.starterTeamsByLang || { zh: res.starterTeams || [], en: res.starterTeams || [] }
					cachedStartersData = { startersByLang, starterTeamsByLang, meta: res.meta || null }
					setState((old) => ({ ...old, startersByLang, starterTeamsByLang, starterMeta: res.meta || null, starterError: '' }))
				} catch (err) {
					setState((old) => ({ ...old, starterError: String(err.message || err) }))
				} finally {
					startersLoadingRef.current = false
					setStartersLoading(false)
				}
			}, [])

			const openStarterGallery = useCallback((tab) => {
				setStarterTab(tab === 'teams' ? 'teams' : 'presets')
				setStarterOpen(true)
				if (cachedStartersData) {
					setState((old) => (old.startersByLang.zh.length > 0
						? old
						: {
							...old,
							startersByLang: cachedStartersData.startersByLang,
							starterTeamsByLang: cachedStartersData.starterTeamsByLang,
							starterMeta: cachedStartersData.meta || null,
						}))
					return
				}
				loadStarters(false)
			}, [loadStarters])

			useEffect(() => {
				const onKey = (e) => {
					if (editingPreset || editingTeam || packOpen || trashOpen || starterOpen || deleteDialog || settingsOpen || batchModelOpen) return
					const activeEl = document.activeElement
					const tag = activeEl && activeEl.tagName
					if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
					// 富文本输入框（contenteditable）里敲 / 1 2 属于正常输入，不能劫持
					if (activeEl && activeEl.isContentEditable) return
					if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
						e.preventDefault()
						searchInputRef.current?.focus()
					} else if (e.key === '1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
						setActiveTab('presets')
					} else if (e.key === '2' && !e.ctrlKey && !e.metaKey && !e.altKey) {
						setActiveTab('teams')
					}
				}
				window.addEventListener('keydown', onKey)
				return () => window.removeEventListener('keydown', onKey)
			}, [editingPreset, editingTeam, packOpen, trashOpen, starterOpen, deleteDialog, settingsOpen, batchModelOpen])

			const toggleOrchestration = useCallback(async () => {
				if (orchBusy || state.loading || state.error) return
				const next = !state.orchestration
				setOrchBusy(true)
				try {
					const res = await api({ action: 'setOrchestration', enabled: next, returnState: true })
					await syncAfterMutation(res.state)
					showToast(next ? t('orchToastOn') : t('orchToastOff'))
				} catch (err) {
					showToast(String(err.message || err))
				} finally {
					setOrchBusy(false)
				}
			}, [orchBusy, state.loading, state.error, state.orchestration, syncAfterMutation, showToast])

			const keyword = query.trim().toLowerCase()
			const visiblePresets = useMemo(() => {
				const list = state.presets.filter((p) => {
					if (statusFilter === 'enabled' && p.enabled === false) return false
					if (statusFilter === 'disabled' && p.enabled !== false) return false
					if (keyword !== '') {
						return [p.id, p.name, p.description, p.model || '', ...(p.tools || []), ...(p.mcp || []), ...(p.skills || [])]
							.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword))
					}
					return true
				})
				if (sortBy === 'default') return list
				const byPreset = state.usageSummary?.byPreset || {}
				return list.slice().sort((a, b) => {
					const ua = byPreset[a.id]
					const ub = byPreset[b.id]
					if (sortBy === 'mostUsed') {
						const da = ua?.dispatches || 0
						const db = ub?.dispatches || 0
						if (db !== da) return db - da
					} else if (sortBy === 'recent') {
						const ta = ua?.lastUsedAt ? Date.parse(ua.lastUsedAt) : 0
						const tb = ub?.lastUsedAt ? Date.parse(ub.lastUsedAt) : 0
						if (tb !== ta) return tb - ta
					}
					return 0
				})
			}, [state.presets, statusFilter, keyword, sortBy, state.usageSummary])

			const visibleTeams = useMemo(() => {
				const list = state.teams.filter((team) => {
					if (statusFilter === 'enabled' && team.enabled === false) return false
					if (statusFilter === 'disabled' && team.enabled !== false) return false
					if (keyword !== '') {
						const memberFields = (team.members || []).flatMap((m) => [m.name || '', m.alias || '', m.roleInTeam || '', m.sourcePresetId || ''])
						return [team.id, team.name, team.description, ...memberFields]
							.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword))
					}
					return true
				})
				if (sortBy === 'default') return list
				const byTeam = state.usageSummary?.byTeam || {}
				return list.slice().sort((a, b) => {
					const ua = byTeam[a.id]
					const ub = byTeam[b.id]
					if (sortBy === 'mostUsed') {
						const da = ua?.dispatches || 0
						const db = ub?.dispatches || 0
						if (db !== da) return db - da
					} else if (sortBy === 'recent') {
						const ta = ua?.lastUsedAt ? Date.parse(ua.lastUsedAt) : 0
						const tb = ub?.lastUsedAt ? Date.parse(ub.lastUsedAt) : 0
						if (tb !== ta) return tb - ta
					}
					return 0
				})
			}, [state.teams, state.usageSummary, statusFilter, keyword, sortBy])

			const activeVisibleIds = activeTab === 'presets' ? visiblePresets.map((p) => p.id) : visibleTeams.map((t) => t.id)
			const selectedIds = activeVisibleIds.filter((id) => selected.has(id))
			const selectedCount = selectedIds.length
			const allSelected = activeVisibleIds.length > 0 && selectedCount === activeVisibleIds.length

			const toggleSelect = useCallback((id) => {
				setSelected((old) => {
					const next = new Set(old)
					if (next.has(id)) next.delete(id)
					else next.add(id)
					return next
				})
			}, [])

			const toggleSelectAll = useCallback(() => {
				setSelected((old) => {
					const ids = activeTab === 'presets' ? visiblePresets.map((p) => p.id) : visibleTeams.map((t) => t.id)
					const all = ids.length > 0 && ids.every((id) => old.has(id))
					if (!all) return new Set([...old, ...ids])
					const next = new Set(old)
					for (const id of ids) next.delete(id)
					return next
				})
			}, [activeTab, visiblePresets, visibleTeams])

			const exitSelectMode = useCallback(() => {
				setSelected(new Set())
				setSelectMode(false)
			}, [])

			const runAction = useCallback(async (body, toastText) => {
				setBusy(true)
				try {
					const res = await api({ ...body, returnState: true })
					setDeleteDialog(null)
					setSelected(new Set())
					await syncAfterMutation(res.state)
					if (toastText) showToast(toastText)
				} catch (err) {
					showToast(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [syncAfterMutation, showToast])

			const handleExportSingleTeam = useCallback(async (team) => {
				setBusy(true)
				try {
					const res = await api({ action: 'exportPack', format: 'json', teamIds: [team.id] })
					triggerDownload(res.content, res.filename || (team.id + '-team-pack.json'))
					showToast(t('exportedToast', { file: res.filename || (team.id + '-team-pack.json') }))
				} catch (err) {
					showToast(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [showToast])

			const modelMap = useMemo(() => buildModelMap(state.availableModels), [state.availableModels])
			const existingPresetIds = useMemo(() => state.presets.map((p) => p.id), [state.presets])
			const existingTeamIds = useMemo(() => state.teams.map((x) => x.id), [state.teams])
			const enabledPresetCount = useMemo(() => state.presets.filter((p) => p.enabled !== false).length, [state.presets])

			stateRef.current = { presetMeta: state.presetMeta, teamMeta: state.teamMeta, existingPresetIds, existingTeamIds }

			const loadFullPreset = useCallback(async (preset) => {
				if (typeof preset.systemPrompt === 'string' && sourceHashByIdRef.current[preset.id]) return preset
				const data = await api(undefined, { query: 'view=preset&id=' + encodeURIComponent(preset.id) })
				if (data && typeof data.sourceHash === 'string' && data.sourceHash) {
					sourceHashByIdRef.current[preset.id] = data.sourceHash
				}
				return data.preset || preset
			}, [])
			const getSourceHash = useCallback((id) => sourceHashByIdRef.current[id] || '', [])
			const handleEditPreset = useCallback(async (preset) => {
				try {
					const full = await loadFullPreset(preset)
					setEditingPreset(presetToDraft(full, stateRef.current.presetMeta[full.id]))
				} catch (err) {
					showToast(String(err.message || err))
				}
			}, [loadFullPreset, showToast])
			const handleClonePreset = useCallback(async (preset) => {
				try {
					const full = await loadFullPreset(preset)
					setEditingPreset(clonePresetToDraft(full, stateRef.current.existingPresetIds, stateRef.current.presetMeta[full.id]))
					showToast(t('cloneToast', { name: full.name }))
				} catch (err) {
					showToast(String(err.message || err))
				}
			}, [loadFullPreset, showToast])
			const handleRequestDeletePreset = useCallback((preset) => {
				setDeleteDialog({ kind: 'preset', preset })
			}, [])
			const handleTogglePresetEnabled = useCallback((preset) => runAction(
				{ action: 'setEnabled', ids: [preset.id], enabled: preset.enabled === false },
				preset.enabled === false ? t('enabledToast', { name: preset.name }) : t('disabledToast', { name: preset.name }),
			), [runAction])
			const handleEditTeam = useCallback((item) => {
				setEditingTeam(teamToDraft(item, stateRef.current.teamMeta[item.id]))
			}, [])
			const handleCloneTeam = useCallback((team) => {
				try {
					setEditingTeam(cloneTeamToDraft(team, stateRef.current.existingTeamIds || []))
					showToast(t('teamCloneToast', { name: team.name }))
				} catch (err) {
					showToast(String(err.message || err))
				}
			}, [showToast])
			const handleRequestDeleteTeam = useCallback((item) => {
				setDeleteDialog({ kind: 'team', team: item })
			}, [])
			const handleToggleTeamEnabled = useCallback((item) => runAction(
				{ action: 'setTeamEnabled', id: item.id, enabled: item.enabled === false },
				item.enabled === false ? t('enabledToast', { name: item.name }) : t('disabledToast', { name: item.name }),
			), [runAction])

			const toastNode = h(Toast, { toast, onDone: clearToast })

			if (editingPreset) {
				return h(React.Fragment, null,
					h(Editor, {
						initial: editingPreset,
						existingIds: existingPresetIds,
						knownTools: state.knownTools,
						availableModels: state.availableModels,
						availableSkills: state.availableSkills,
						capabilities: state.capabilities,
						platform: state.platform,
						workspaceAvailable: state.workspaceAvailable,
						onRefreshModels: () => reload({ refreshModels: true }),
						onCancel: () => setEditingPreset(null),
						onSaved: async (savedName, statePatch) => {
							setEditingPreset(null)
							await syncAfterMutation(statePatch)
							showToast(t('savedPresetToast', { name: savedName }))
						},
					}),
					toastNode,
				)
			}

			if (editingTeam) {
				return h(React.Fragment, null,
					h(TeamEditor, {
						initial: editingTeam,
						existingTeamIds,
						presets: state.presets,
						health: state.teamHealth[editingTeam.id],
						knownTools: state.knownTools,
						availableModels: state.availableModels,
						onLoadFullPreset: loadFullPreset,
						getSourceHash,
						onStatePatch: syncAfterMutation,
						onSaveMemberAsPreset: async (member) => {
							const res = await api({ action: 'saveMemberAsPreset', member, returnState: true })
							if (res.state) await syncAfterMutation(res.state)
							return res
						},
						onToast: showToast,
						workspaceAvailable: state.workspaceAvailable,
						onCancel: () => setEditingTeam(null),
						onSaved: async (savedName, statePatch) => {
							setEditingTeam(null)
							await syncAfterMutation(statePatch)
							showToast(t('savedTeamToast', { name: savedName }))
						},
					}),
					toastNode,
				)
			}

			const openNewPreset = () => {
				const base = blankDraft(existingPresetIds)
				const prefs = state.settings || {}
				if (prefs.defaultModel) base.model = prefs.defaultModel
				if (prefs.defaultReasoningEffort) base.reasoningEffort = prefs.defaultReasoningEffort
				setEditingPreset(base)
			}
			const openNewTeam = () => setEditingTeam(blankTeamDraft(existingTeamIds))
			const isFiles = state.storageMode === 'files'

			const renderDeleteDialog = () => {
				if (!deleteDialog) return null
				if (deleteDialog.kind === 'preset') {
					const p = deleteDialog.preset
					const refs = state.presetTeamRefs[p.id] || []
					return h(ModalDialog, {
						title: t('deletePresetTitle', { name: p.name }),
						busy,
						onClose: () => setDeleteDialog(null),
						footer: h(React.Fragment, null,
							h(Button, { outline: true, disabled: busy, onClick: () => setDeleteDialog(null) }, t('cancel')),
							h(Button, {
								danger: true, className: 'af-dialog-confirm', disabled: busy, ariaBusy: busy,
								onClick: () => runAction({ action: 'delete', id: p.id }, t('deletedToast', { name: p.name })),
							}, t('confirmDelete')),
						),
					},
						h('p', { style: { margin: 0 } }, isFiles ? t('deletePresetDescFiles') : t('deletePresetDescLegacy')),
						refs.length > 0 ? h('div', { className: 'af-warn-banner' },
							t('deletePresetTeamWarn', { teams: refs.map((r) => r.name).join('、') }),
						) : null,
					)
				}
				if (deleteDialog.kind === 'team') {
					const team = deleteDialog.team
					return h(ModalDialog, {
						title: t('deleteTeamTitle', { name: team.name }),
						busy,
						onClose: () => setDeleteDialog(null),
						footer: h(React.Fragment, null,
							h(Button, { outline: true, disabled: busy, onClick: () => setDeleteDialog(null) }, t('cancel')),
							h(Button, {
								danger: true, className: 'af-dialog-confirm', disabled: busy, ariaBusy: busy,
								onClick: () => runAction({ action: 'deleteTeam', id: team.id }, t('deletedToast', { name: team.name })),
							}, t('confirmDelete')),
						),
					}, h('p', { style: { margin: 0 } }, isFiles ? t('deleteTeamDescFiles') : t('deleteTeamDescLegacy')))
				}
				const ids = deleteDialog.ids || []
				const affectedNames = []
				const seen = new Set()
				for (const id of ids) {
					for (const r of state.presetTeamRefs[id] || []) {
						if (!seen.has(r.id)) { seen.add(r.id); affectedNames.push(r.name) }
					}
				}
				return h(ModalDialog, {
					title: t('bulkDeleteTitle', { n: ids.length }),
					busy,
					onClose: () => setDeleteDialog(null),
					footer: h(React.Fragment, null,
						h(Button, { outline: true, disabled: busy, onClick: () => setDeleteDialog(null) }, t('cancel')),
						h(Button, {
							danger: true, className: 'af-dialog-confirm', disabled: busy, ariaBusy: busy,
							onClick: () => runAction({ action: deleteDialog.target === 'team' ? 'deleteTeam' : 'delete', ids }, t('bulkDeletedToast', { n: ids.length })),
						}, t('confirmDelete')),
					),
				},
					h('p', { style: { margin: 0 } }, isFiles ? t('bulkDeleteDescFiles') : t('bulkDeleteDescLegacy')),
					affectedNames.length > 0 ? h('div', { className: 'af-warn-banner' },
						t('deletePresetTeamWarn', { teams: affectedNames.join('、') }),
					) : null,
				)
			}

			const activeListTotal = activeTab === 'presets' ? state.presets.length : state.teams.length
			const activeVisibleCount = activeTab === 'presets' ? visiblePresets.length : visibleTeams.length

			return h('div', { className: 'af-shell' },
				toastNode,
				renderDeleteDialog(),
				batchModelOpen && selectedCount > 0 ? h(BatchModelDialog, {
					ids: selectedIds,
					action: activeTab === 'teams' ? 'batchPatchTeams' : 'batchPatch',
					availableModels: state.availableModels,
					onApplied: async (res) => {
						await syncAfterMutation(res)
						exitSelectMode()
					},
					onToast: showToast,
					onClose: () => setBatchModelOpen(false),
				}) : null,
				packOpen ? h(PackDialog, {
					availableModels: state.availableModels,
					presetCount: state.presets.length,
					teamCount: state.teams.length,
					onImported: syncAfterMutation,
					onToast: showToast,
					onClose: () => setPackOpen(false),
				}) : null,
				trashOpen ? h(TrashDialog, {
					onChanged: syncAfterMutation,
					onToast: showToast,
					onClose: () => setTrashOpen(false),
				}) : null,
				settingsOpen ? h(SettingsDialog, {
					settings: state.settings,
					availableModels: state.availableModels,
					workspaceAvailable: state.workspaceAvailable,
					storageMode: state.storageMode,
					storageInfo: state.storageInfo,
					usageSummary: state.usageSummary,
					onSaved: syncAfterMutation,
					onToast: showToast,
					onClose: () => setSettingsOpen(false),
				}) : null,
				starterOpen ? h(StarterGalleryDialog, {
					loading: startersLoading,
					startersByLang: state.startersByLang,
					starterTeamsByLang: state.starterTeamsByLang,
					meta: state.starterMeta,
					cloudError: state.starterError,
					onRefreshStarters: () => loadStarters(true),
					onRetryStarters: () => loadStarters(true),
					initialTab: starterTab,
					hideImported: starterPrefs.hideImported === true,
					onChangeHideImported: setHideImported,
					existingIds: existingPresetIds,
					existingTeamIds,
					enabledCount: enabledPresetCount,
					workspaceAvailable: state.workspaceAvailable,
					onImported: syncAfterMutation,
					onToast: showToast,
					onClose: () => setStarterOpen(false),
				}) : null,
				h('div', { className: 'af-container' },
					h('div', { className: 'af-header' },
						h('div', { className: 'af-header-left' },
							h('h1', { className: 'af-title' }, t('pageTitle')),
							h('p', { className: 'af-subtitle' }, t('pageSubtitle')),
						),
						h('div', { className: 'af-header-actions' },
							isFiles && state.trashCount > 0 ? h(IconButton, {
								icon: 'trash',
								pressed: trashOpen,
								disabled: state.loading || busy,
								label: t('trashBtn', { n: state.trashCount }),
								onClick: () => setTrashOpen(true),
							}) : null,
							h(Button, {
								outline: true,
								disabled: state.loading || Boolean(state.error),
								onClick: () => openStarterGallery(activeTab === 'teams' ? 'teams' : 'presets'),
							}, h(Icon, { name: 'sparkles', size: 14 }), t('starterBtn')),
							h(IconButton, {
								icon: 'pack',
								pressed: packOpen,
								disabled: state.loading || Boolean(state.error),
								label: t('packBtn'),
								onClick: () => setPackOpen(true),
							}),
							h(IconButton, {
								icon: 'settings',
								pressed: settingsOpen,
								disabled: state.loading || Boolean(state.error),
								label: t('settingsBtn'),
								onClick: () => setSettingsOpen(true),
							}),
							h(Button, {
								primary: true,
								disabled: state.loading || Boolean(state.error),
								onClick: activeTab === 'presets' ? openNewPreset : openNewTeam,
							},
								h(Icon, { name: 'plus', size: 14 }),
								activeTab === 'presets' ? t('newPreset') : t('newTeam'),
							),
						),
					),
					h('div', { className: 'af-tabbar-row' },
						h('div', { className: 'af-tabs', role: 'tablist', 'aria-label': t('pageTitle') },
							h('button', {
								type: 'button',
								role: 'tab',
								className: 'af-tab',
								'aria-selected': activeTab === 'presets',
								onClick: () => { setActiveTab('presets'); exitSelectMode() },
							},
								t('tabPresets'),
								state.loaded ? h('span', { className: 'af-tab-count' }, String(state.presets.length)) : null,
							),
							h('button', {
								type: 'button',
								role: 'tab',
								className: 'af-tab',
								'aria-selected': activeTab === 'teams',
								onClick: () => { setActiveTab('teams'); exitSelectMode() },
							},
								t('tabTeams'),
								state.loaded ? h('span', { className: 'af-tab-count' }, String(state.teams.length)) : null,
							),
						),
						h('div', { className: 'af-orch-inline' },
							h('span', { className: 'af-orch-label', 'aria-describedby': 'af-orch-tip' },
								t('orchLabel'),
								h(Icon, { name: 'info', size: 13 }),
							),
							h(Switch, {
								checked: state.orchestration,
								disabled: orchBusy || state.loading || Boolean(state.error),
								label: t('orchLabel'),
								onChange: toggleOrchestration,
							}),
							h('span', { id: 'af-orch-tip', className: 'af-orch-tooltip', role: 'tooltip' }, t('orchTooltip')),
						),
					),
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
						: state.error && activeListTotal === 0
							? null
							: activeListTotal === 0
								? h('div', { className: 'af-empty' },
									h('p', { className: 'af-empty-text' },
										activeTab === 'presets'
											? t('emptyPresets')
											: (state.presets.length === 0 ? t('emptyTeamsNeedPresets') : t('emptyTeams'))),
									h('div', { className: 'af-empty-actions' },
										activeTab === 'presets'
											? h(React.Fragment, null,
												h(Button, { primary: true, onClick: openNewPreset }, h(Icon, { name: 'plus', size: 14 }), t('newPreset')),
												h(Button, { outline: true, onClick: () => openStarterGallery('presets') }, h(Icon, { name: 'sparkles', size: 14 }), t('starterOpenBtn')),
											)
											: (state.presets.length === 0
												? h(React.Fragment, null,
													h(Button, { primary: true, onClick: () => { setActiveTab('presets'); openNewPreset() } },
														h(Icon, { name: 'plus', size: 14 }), t('goCreatePreset')),
													h(Button, { outline: true, onClick: () => openStarterGallery('teams') },
														h(Icon, { name: 'sparkles', size: 14 }), t('starterTeamOpenBtn')),
												)
												: h(React.Fragment, null,
													h(Button, { primary: true, onClick: openNewTeam },
														h(Icon, { name: 'plus', size: 14 }), t('newTeam')),
													h(Button, { outline: true, onClick: () => openStarterGallery('teams') },
														h(Icon, { name: 'sparkles', size: 14 }), t('starterTeamOpenBtn')),
												)),
									),
								)
								: h(React.Fragment, null,
									h('div', { className: 'af-toolbar' },
										h('div', { className: 'af-toolbar-left' },
											selectMode ? h(Checkbox, {
												checked: allSelected,
												mixed: selectedCount > 0 && !allSelected,
												disabled: busy,
												label: t('selectAll'),
												title: allSelected ? t('unselectAll') : t('selectAll'),
												onChange: toggleSelectAll,
											}) : null,
											h(SegmentedControl, {
												value: statusFilter,
												ariaLabel: 'Status filter',
												options: [
													{ value: 'all', label: t('filterAll') },
													{ value: 'enabled', label: t('filterEnabled') },
													{ value: 'disabled', label: t('filterDisabled') },
												],
												onChange: setStatusFilter,
											}),
											h(SegmentedControl, {
												value: sortBy,
												ariaLabel: t('sortLabel'),
												options: [
													{ value: 'default', label: t('sortDefault') },
													{ value: 'mostUsed', label: t('sortMostUsed') },
													{ value: 'recent', label: t('sortRecent') },
												],
												onChange: setSortBy,
											}),
										),
										h('div', { className: 'af-toolbar-right' },
											h('div', { className: 'af-search' },
												h(Icon, { name: 'search', size: 13 }),
												h('input', {
													ref: searchInputRef,
													type: 'search',
													className: 'af-search-input',
													value: query,
													placeholder: activeTab === 'presets' ? t('searchPresetsPh') : t('searchTeamsPh'),
													'aria-label': activeTab === 'presets' ? t('searchPresetsPh') : t('searchTeamsPh'),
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
													: h('kbd', { className: 'af-kbd', 'aria-hidden': true }, '/'),
											),
											h(IconButton, {
												icon: 'selectAll',
												label: selectMode ? t('exitBulkSelect') : t('bulkSelect'),
												pressed: selectMode,
												disabled: busy,
												onClick: () => (selectMode ? exitSelectMode() : setSelectMode(true)),
											}),
										),
									),
									selectMode && selectedCount > 0 ? h('div', { className: 'af-bulk-bar' },
										h('span', { className: 'af-bulk-bar-text' }, t('bulkSelected', { n: selectedCount })),
										h('div', { className: 'af-bulk-actions' },
											h(Button, {
												small: true, outline: true, disabled: busy,
												onClick: () => runAction(activeTab === 'teams'
													? { action: 'setTeamEnabled', ids: selectedIds, enabled: true }
													: { action: 'setEnabled', ids: selectedIds, enabled: true }, t('enable') + ' ' + selectedCount),
											}, t('enable')),
											h(Button, {
												small: true, outline: true, disabled: busy,
												onClick: () => runAction(activeTab === 'teams'
													? { action: 'setTeamEnabled', ids: selectedIds, enabled: false }
													: { action: 'setEnabled', ids: selectedIds, enabled: false }, t('disable') + ' ' + selectedCount),
											}, t('disable')),
											h(Button, {
												small: true, outline: true, disabled: busy,
												onClick: () => setBatchModelOpen(true),
											}, t('bulkEditModelBtn')),
											h(IconButton, {
												icon: 'trash', danger: true, disabled: busy,
												label: t('deleteBtn'),
												onClick: () => setDeleteDialog({ kind: 'bulk', ids: selectedIds, target: activeTab === 'teams' ? 'team' : 'preset' }),
											}),
											h(Button, { small: true, disabled: busy, onClick: exitSelectMode }, t('exitBulkSelect')),
										),
									) : null,
									activeVisibleCount === 0
										? h('div', { className: 'af-empty' },
											h('p', { className: 'af-empty-text' },
												query.trim() !== '' ? t('noSearchMatch', { q: query.trim() }) : t('noFilterMatch')),
											h(Button, {
												outline: true, small: true,
												onClick: () => { setQuery(''); setStatusFilter('all') },
											}, query.trim() !== '' ? t('clearSearch') : t('resetFilters')),
										)
										: activeTab === 'presets'
											? h('div', { className: 'af-list', role: 'tabpanel' },
												visiblePresets.map((p) => h(MemoPresetRow, {
													key: p.id,
													preset: p,
													meta: state.presetMeta[p.id],
													usage: state.usageSummary?.byPreset?.[p.id],
													showUsageStats: state.settings?.showUsageStats !== false,
													availableModels: modelMap,
													busy,
													selectMode,
													selected: selected.has(p.id),
													onToggleSelect: toggleSelect,
													onClone: handleClonePreset,
													onEdit: handleEditPreset,
													onRequestDelete: handleRequestDeletePreset,
													onToggleEnabled: handleTogglePresetEnabled,
												})),
											)
											: h('div', { className: 'af-list', role: 'tabpanel' },
												visibleTeams.map((team) => h(MemoTeamRow, {
													key: team.id,
													team,
													presets: state.presets,
													health: state.teamHealth[team.id],
													meta: state.teamMeta[team.id],
													usageCount: state.usageSummary?.byTeam?.[team.id]?.dispatches || 0,
													busy,
													selectMode,
													selected: selected.has(team.id),
													onToggleSelect: toggleSelect,
													onClone: handleCloneTeam,
													onEdit: handleEditTeam,
													onExportTeam: handleExportSingleTeam,
													onRequestDelete: handleRequestDeleteTeam,
													onToggleEnabled: handleToggleTeamEnabled,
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
				try {
					ctx.slots.inject('conversation.input.left', () =>
						ctx.slots.register({ name: 'conversation.input.left', id: 'agent-presets-picker', order: 40 }, ComposerPicker))
				} catch {
					// 旧版宿主无此槽位时静默忽略，不影响主面板
				}
				try {
					ctx.inject(['actionCards'], (scope) => {
						scope.effect(() => {
							const offs = []
							try {
								const loc = (typeof scope.get === 'function' ? scope.get('locale') : null)
									|| (typeof ctx.get === 'function' ? ctx.get('locale') : null)
								if (loc && typeof loc.register === 'function') {
									offs.push(loc.register(ACTION_CARD_LOCALE_NS, ACTION_CARD_LOCALE_DICTS))
								}
							} catch { /* ignore if locale unavailable */ }
							offs.push(scope.actionCards.register({
								action: PRESET_ACTION_CARD_ACTION,
								locale: ACTION_CARD_LOCALE_NS,
								Body: PresetActionCardBody,
							}))
							return () => {
								for (const off of offs.reverse()) {
									try { off && off() } catch { /* ignore */ }
								}
							}
						}, 'agent-presets: action card ui')
					})
				} catch {
					// 旧版宿主无 actionCards 服务时静默忽略
				}
			},
		}
	},
})
