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

/** 编排模式设置行（4.2）。 */
function OrchestrationRow(props) {
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState('')
	const enabled = props.enabled === true
	const unavailable = props.unavailable === true

	const toggle = async () => {
		setBusy(true)
		setError('')
		try {
			const next = !enabled
			await api({ action: 'setOrchestration', enabled: next })
			await props.onChanged()
			props.onToast?.(next ? t('orchToastOn') : t('orchToastOff'))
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

	return h('div', { className: 'af-setting-row' },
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
			onChange: toggle,
		}),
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
		capabilities: null, starters: [], orchestration: false, platform: '',
		storageMode: 'config', presetMeta: {}, trashCount: 0, workspaceAvailable: false, error: '',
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
			const params = []
			if (options && options.refreshModels) params.push('refreshModels=1')
			params.push('lang=' + getLang())
			const data = await api(undefined, { query: params.join('&') })
			setState({
				loading: false,
				loaded: true,
				presets: data.presets,
				knownTools: data.knownTools,
				availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
				capabilities: data.capabilities || null,
				starters: Array.isArray(data.starters) ? data.starters : [],
				orchestration: data.orchestration === true,
				platform: typeof data.platform === 'string' ? data.platform : '',
				storageMode: typeof data.storageMode === 'string' ? data.storageMode : 'config',
				presetMeta: data.presetMeta && typeof data.presetMeta === 'object' ? data.presetMeta : {},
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
	const visiblePresets = useMemo(() => state.presets.filter((p) => {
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
	}), [state.presets, state.presetMeta, statusFilter, tagFilter, keyword])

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
				h('div', null,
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
						? h(Button, { outline: true, disabled: state.loading || busy, onClick: toggleTrash },
							h(Icon, { name: 'history', size: 14 }),
							t('trashBtn', { n: state.trashCount }),
						)
						: null,
					h(Button, {
						outline: true,
						disabled: state.loading || Boolean(state.error),
						onClick: () => setGalleryOpen((v) => !v),
					},
						h(Icon, { name: 'sparkles', size: 14 }),
						t('starterGallery'),
					),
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
								h('p', { className: 'af-empty-text' }, t('noSearchMatch', { q: query.trim() || tagFilter || statusFilter })),
								h(Button, {
									outline: true, small: true,
									onClick: () => { setQuery(''); setStatusFilter('all'); setTagFilter('') },
								}, t('clearSearch')),
							)
							: h('div', { className: 'af-list' },
								visiblePresets.map((p) => h(PresetRow, {
									key: p.id, preset: p,
									meta: state.presetMeta[p.id],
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
		activeLocaleService = (typeof ctx.get === 'function' && ctx.get('locale')) || ctx.locale || null
		ctx.slots.inject('sidebar.panellist', () =>
			ctx.slots.register({
				name: 'sidebar.panellist', id: 'agent-presets', order: 30,
				label: () => t('sidebarLabel'),
			}, PresetsIcon))
		ctx.slots.inject('main', () =>
			ctx.slots.register({ name: 'main', key: 'agent-presets' }, Panel))
	},
}
