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
