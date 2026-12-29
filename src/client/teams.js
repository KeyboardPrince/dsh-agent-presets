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
