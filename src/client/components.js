/** 统一线条图标集（1.75 线宽，chevron / check 对齐宿主 5.5 规格）。 */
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
		fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
		strokeLinecap: 'round', strokeLinejoin: 'round',
		style: { flexShrink: 0 },
	}
	switch (props.name) {
		case 'plus':
			return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
		case 'edit':
			return h('svg', common, h('path', { d: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }))
		case 'copy':
			return h('svg', common,
				h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
				h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }),
			)
		case 'trash':
			return h('svg', common, h('path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6' }))
		case 'arrowLeft':
			return h('svg', common, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' }))
		case 'cpu':
			return h('svg', common,
				h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }),
				h('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }),
			)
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
		case 'history':
			return h('svg', common,
				h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
				h('path', { d: 'M3 3v5h5M12 7v5l3 2' }),
			)
		case 'sparkles':
			return h('svg', common,
				h('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }),
			)
		case 'play':
			return h('svg', common, h('path', { d: 'M7 4l13 8-13 8V4z' }))
		case 'star':
			return h('svg', {
				...common,
				fill: props.filled ? 'currentColor' : 'none',
			}, h('path', { d: 'M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z' }))
		case 'pack':
			return h('svg', common,
				h('path', { d: 'M12 3v12M7 10l5 5 5-5M4 19h16' }),
			)
		case 'workflow':
			return h('svg', common,
				h('rect', { x: 3, y: 4, width: 6, height: 6, rx: 1.5 }),
				h('rect', { x: 15, y: 4, width: 6, height: 6, rx: 1.5 }),
				h('rect', { x: 9, y: 14, width: 6, height: 6, rx: 1.5 }),
				h('path', { d: 'M9 7h6M12 10v4' }),
			)
		case 'alert':
			return h('svg', common,
				h('circle', { cx: 12, cy: 12, r: 9 }),
				h('path', { d: 'M12 8v4M12 16h.01' }),
			)
		case 'bot':
		default:
			return h('svg', {
				...common,
				strokeWidth: props.strokeWidth || 1.75,
			},
				h('path', { d: 'M12 8V4M10 4h4' }),
				h('rect', { x: 4, y: 8, width: 16, height: 12, rx: 3 }),
				h('path', { d: 'M2 14h2M20 14h2M9 13v2M15 13v2' }),
			)
	}
}

/** 侧边栏图标：简洁的智能体机器人轮廓。 */
function PresetsIcon(props) {
	return h(Icon, { name: 'bot', size: (props && props.size) || 20, strokeWidth: 1.6 })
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
	return h('button', {
		type: 'button',
		className: 'af-btn' + variant + sizeClass,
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

/**
 * 自绘下拉菜单（5.5 升级版）：
 * - 使用 position: fixed 视口夹取 + 捕获滚动重定位，绝不被溢出容器裁切；
 * - 选项数超过 6 项时自动启用内置搜索框，数十个模型秒级过滤；
 * - 键盘上下键循环、Esc 关闭并还回焦点、点击外部关闭。
 */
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

	const allFlat = [...topOptions]
	for (const g of groups) {
		for (const item of g.items || []) allFlat.push(item)
	}
	const searchable = props.searchable !== false && allFlat.length > 6
	const kw = filter.trim().toLowerCase()
	const matchesFilter = (item) => !kw
		|| String(item.label || '').toLowerCase().includes(kw)
		|| String(item.sub || '').toLowerCase().includes(kw)
		|| String(item.value || '').toLowerCase().includes(kw)

	const filteredTop = topOptions.filter(matchesFilter)
	const filteredGroups = groups
		.map((g) => ({ label: g.label, items: (g.items || []).filter(matchesFilter) }))
		.filter((g) => g.items.length > 0)
	const flatItems = [...filteredTop]
	for (const g of filteredGroups) {
		for (const item of g.items) flatItems.push(item)
	}
	const currentItem = allFlat.find((item) => item.value === value) || allFlat[0] || { value: '', label: '', sub: '' }

	const updatePosition = useCallback(() => {
		const trigger = triggerRef.current
		const menu = menuRef.current
		if (!trigger || !menu) return
		const margin = 12
		const vw = window.innerWidth
		const vh = window.innerHeight
		const tRect = trigger.getBoundingClientRect()
		const minWidth = Math.min(tRect.width, Math.max(144, vw - margin * 2))
		const maxHeight = Math.max(140, vh - 96)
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

		setMenuPos({
			left: Math.round(vpLeft),
			top: Math.round(vpTop),
			width: Math.round(tRect.width),
			maxWidth: Math.round(vw - margin * 2),
			maxHeight: Math.round(maxHeight),
		})
	}, [])

	useLayoutEffect(() => {
		if (!open) {
			setMenuPos(null)
			setFilter('')
			return
		}
		updatePosition()
		let observer = null
		if (typeof ResizeObserver !== 'undefined') {
			observer = new ResizeObserver(updatePosition)
			if (triggerRef.current) observer.observe(triggerRef.current)
			if (menuRef.current) observer.observe(menuRef.current)
		}
		window.addEventListener('resize', updatePosition)
		window.addEventListener('scroll', updatePosition, true)
		return () => {
			if (observer) observer.disconnect()
			window.removeEventListener('resize', updatePosition)
			window.removeEventListener('scroll', updatePosition, true)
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
		} else if (e.key === 'Home' && document.activeElement !== searchRef.current) {
			e.preventDefault()
			itemRefs.current[0]?.focus()
		} else if (e.key === 'End' && document.activeElement !== searchRef.current) {
			e.preventDefault()
			itemRefs.current[count - 1]?.focus()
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
				currentItem.sub ? currentItem.label + '（' + currentItem.sub + '）' : currentItem.label),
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
