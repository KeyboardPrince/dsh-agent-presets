/**
 * GET（不传 body）或 POST（传 body）调面板 API，失败抛错。
 *
 * GET 请求在传统配置模式插件重启瞬间可能短暂撞上 404/502/503 或非 JSON 响应，
 * 自动做短间隔退避重试，避免保存后界面闪烁报错。
 */
async function api(body, options) {
	const query = options && options.query ? '?' + options.query : ''
	const url = API + query
	const isGet = body === undefined
	const retryDelays = isGet ? [350, 700, 1200] : []
	let lastError
	for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
		try {
			const response = await fetch(url, isGet ? undefined : {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			})
			const text = await response.text()
			let data
			try {
				data = text ? JSON.parse(text) : null
			} catch {
				const err = new Error('HTTP ' + response.status + ' — plugin may be reloading, please retry')
				err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503 || response.status === 200)
				throw err
			}
			if (!response.ok || !data || !data.ok) {
				const err = new Error((data && data.message) || ('HTTP ' + response.status))
				err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503)
				throw err
			}
			return data
		} catch (err) {
			lastError = err
			const transient = isGet && (err.retryable === true || err.name === 'TypeError')
			if (!transient || attempt >= retryDelays.length) throw lastError
			await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]))
		}
	}
	throw lastError
}
