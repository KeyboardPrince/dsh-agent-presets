/** 预设团队列表行（4.1 纯排版，前导 2×2 团队格 + 内联流程线 + 缺人标黄）。 */
function TeamRow(props) {
	const team = props.team
	const busy = props.busy === true
	const health = props.health || { healthy: true, missingPresets: [], disabledPresets: [], memberCount: (team.members || []).length }
	const issueCount = (health.missingPresets ? health.missingPresets.length : 0) + (health.disabledPresets ? health.disabledPresets.length : 0)
	const degraded = health.healthy === false && issueCount > 0
	const flowLine = formatTeamFlowLine(team, props.presets, health, props.meta)

	return h('div', {
		className: 'af-row' + (team.enabled === false ? ' af-row-disabled' : ''),
	},
		h('div', { className: 'af-row-lead' },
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
				team.enabled === false ? h('span', { className: 'af-status-muted' }, t('disabledTag')) : null,
			),
			h('p', { className: 'af-row-desc' }, team.description),
			h('div', { className: 'af-row-meta' }, flowLine),
		),
		h('div', {
			className: 'af-row-end',
			onClick: (e) => e.stopPropagation(),
		},
			h('div', { className: 'af-row-hover-actions' },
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
			map[m.presetId] = (map[m.presetId] || 0) + 1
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

	const addMemberFromPreset = (preset, targetStage) => {
		if (busy) return
		setDraft((old) => {
			const used = new Set((old.members || []).map((m) => m.memberId).filter(Boolean))
			let seq = (old.members || []).length + 1
			let memberId = 'm' + seq
			while (used.has(memberId)) {
				seq++
				memberId = 'm' + seq
			}
			const nextMember = {
				memberId,
				presetId: preset.id,
				alias: '',
				roleInTeam: '',
				stage: old.mode === 'staged' ? (targetStage || 1) : 1,
			}
			return { ...old, members: [...(old.members || []), nextMember] }
		})
		setFieldErrors((old) => (old.members ? { ...old, members: '' } : old))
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
					if (Array.isArray(m.mcp) && m.mcp.length > 0) item.mcp = m.mcp.slice()
					if (m.runtimeContext && m.runtimeContext.trim()) item.runtimeContext = m.runtimeContext.trim()
					if (m.personaMode && m.personaMode.trim()) item.personaMode = m.personaMode.trim()
					if (m.enabled === false) item.enabled = false
					if (Array.isArray(m.extraPlugins) && m.extraPlugins.length > 0) item.extraPlugins = m.extraPlugins
					if (m.sourcePresetId && m.sourcePresetId.trim()) item.sourcePresetId = m.sourcePresetId.trim()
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

	const renderMemberCard = (m, idx) => {
		const refPreset = presetMap.get(m.presetId)
		const isMissing = !refPreset
		const isDisabled = refPreset && refPreset.enabled === false
		const samePresetCount = memberCountByPreset[m.presetId] || 1
		return h('div', {
			key: m.memberId || ('idx-' + idx),
			className: 'af-roster-item',
			draggable: draft.mode === 'staged' && !busy,
			onDragStart: () => setDragIndex(idx),
			onDragEnd: () => { setDragIndex(-1); setDropStage(0) },
		},
			h('div', { className: 'af-roster-item-top' },
				h('div', { className: 'af-roster-item-title' },
					h('span', { className: 'af-skill-name' }, refPreset ? refPreset.name : m.presetId),
					h('span', { className: 'af-row-slug' }, m.presetId),
					isMissing ? h('span', { className: 'af-status-warn' }, t('teamMemberMissing')) : null,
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
											onClick: () => addMemberFromPreset(p, 1),
										}, h(Icon, { name: 'plus', size: 12 }), t('teamAddBtn')),
									)
								}),
							),
					),
					h('div', { className: 'af-team-col' },
						h('div', { className: 'af-team-col-head' },
							h('span', { className: 'af-team-col-title af-num' }, t('teamRosterTitle', { n: (draft.members || []).length })),
							draft.mode === 'staged'
								? h(Button, {
									small: true,
									outline: true,
									disabled: busy || stageCount >= 10,
									onClick: () => setExtraStageCount(stageCount + 1),
								}, h(Icon, { name: 'plus', size: 12 }), t('teamAddStage'))
								: null,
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
										className: 'af-roster-stage' + (dropStage === st ? ' af-roster-stage-drop' : ''),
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
											indexed.length > 1 ? h('span', { className: 'af-num' }, t('teamStageParallelHint', { n: indexed.length })) : null,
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
