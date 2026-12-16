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
