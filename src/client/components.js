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
