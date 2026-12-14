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

function ComposerPicker(props) {
	useStyle()
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [tab, setTab] = useState('presets')
	const [query, setQuery] = useState('')
	const [presets, setPresets] = useState([])
	const [teams, setTeams] = useState([])
	const [menuPos, setMenuPos] = useState(null)
	const [toast, setToast] = useState(null)
	const wrapRef = useRef(null)
	const btnRef = useRef(null)
	const menuRef = useRef(null)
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
		} catch {
			// 静默兜底，不干扰主对话
		} finally {
			setLoading(false)
		}
	}, [])

	const updatePos = useCallback(() => {
		const btn = btnRef.current
		const menu = menuRef.current
		if (!btn || !menu) return
		const margin = 12
		const vw = window.innerWidth
		const vh = window.innerHeight
		const bRect = btn.getBoundingClientRect()
		const menuW = Math.min(320, vw - margin * 2)
		const menuH = Math.min(menu.getBoundingClientRect().height || 280, Math.max(180, vh - 96))
		let left = bRect.left
		let top = bRect.top - menuH - 6
		if (top < margin) top = bRect.bottom + 6
		left = Math.max(margin, Math.min(left, vw - menuW - margin))
		top = Math.max(margin, Math.min(top, vh - menuH - margin))
		const next = { left: Math.round(left), top: Math.round(top), width: Math.round(menuW), maxHeight: Math.round(Math.max(180, vh - 96)) }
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
	const filteredPresets = useMemo(() => (
		!kw ? presets : presets.filter((p) => p.id.toLowerCase().includes(kw) || p.name.toLowerCase().includes(kw) || (p.description || '').toLowerCase().includes(kw))
	), [presets, kw])
	const filteredTeams = useMemo(() => (
		!kw ? teams : teams.filter((tm) => tm.id.toLowerCase().includes(kw) || tm.name.toLowerCase().includes(kw) || (tm.description || '').toLowerCase().includes(kw))
	), [teams, kw])

	const pickPreset = async (p) => {
		const text = t('composerPresetPrefix', { name: p.name, id: p.id })
		const res = await insertIntoComposer(text, props)
		setOpen(false)
		if (res === 'copied') showToast(t('composerCopiedToast', { name: p.name }))
		else if (res === 'inserted') showToast(t('composerInsertedToast', { name: p.name }))
	}

	const pickTeam = async (tm) => {
		const text = t('composerTeamPrefix', { name: tm.name, id: tm.id })
		const res = await insertIntoComposer(text, props)
		setOpen(false)
		if (res === 'copied') showToast(t('composerCopiedToast', { name: tm.name }))
		else if (res === 'inserted') showToast(t('composerInsertedToast', { name: tm.name }))
	}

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
			loading
				? h('div', { className: 'af-menu-empty' }, '…')
				: tab === 'presets'
					? (filteredPresets.length === 0
						? h('div', { className: 'af-menu-empty' }, t('composerEmptyPresets'))
						: filteredPresets.map((p) => h('button', {
							key: p.id,
							type: 'button',
							role: 'menuitem',
							className: 'af-menu-item',
							onClick: () => pickPreset(p),
						},
							h('span', { className: 'af-menu-item-main' },
								h('span', null, p.name),
								h('span', { className: 'af-menu-item-sub' }, p.id + (p.description ? ' · ' + p.description : '')),
							),
						)))
					: (filteredTeams.length === 0
						? h('div', { className: 'af-menu-empty' }, t('composerEmptyTeams'))
						: filteredTeams.map((tm) => h('button', {
							key: tm.id,
							type: 'button',
							role: 'menuitem',
							className: 'af-menu-item',
							onClick: () => pickTeam(tm),
						},
							h('span', { className: 'af-menu-item-main' },
								h('span', null, tm.name),
								h('span', { className: 'af-menu-item-sub' }, tm.id + ' · ' + (tm.members || []).length + (tm.mode === 'staged' ? ' staged' : ' parallel')),
							),
						))),
		) : null,
	)
}
