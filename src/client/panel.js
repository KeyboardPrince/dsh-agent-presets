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
