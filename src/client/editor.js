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
