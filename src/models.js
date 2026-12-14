/**
 * 模型路由与缓存：可用模型清单、带 TTL 的缓存读取器、agentOptions 推导与通用安全读取工具。
 *
 * @module
 */

/** 安全读取 Cordis Context 或任意对象上的可选属性，防止严格代理抛错。 */
export function safeProp(obj, key) {
	if (!obj) return undefined
	try {
		return obj[key]
	} catch {
		return undefined
	}
}
/** 带自动清理定时器的异步超时包装，避免慢 Provider 挂死事件循环或阻塞面板首屏。 */
export async function withTimeout(promise, timeoutMs, fallback) {
	if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
		try {
			return await promise
		} catch {
			return fallback
		}
	}
	let timer
	try {
		return await Promise.race([
			Promise.resolve(promise),
			new Promise((resolve) => {
				timer = setTimeout(() => resolve(fallback), timeoutMs)
			}),
		])
	} catch {
		return fallback
	} finally {
		if (timer !== undefined) clearTimeout(timer)
	}
}
/** 同步返回值零定时器直出；仅异步 Promise 挂超时保护，避免百个模型反复建删 setTimeout。 */
async function callWithTimeout(fn, timeoutMs, fallback) {
	let result
	try {
		result = fn()
	} catch {
		return fallback
	}
	if (result && typeof result.then === 'function') {
		return withTimeout(result, timeoutMs, fallback)
	}
	return result
}

/**
 * 读取当前宿主已注册的可用模型清单，供管理面板下拉选择。
 *
 * `llm` 为可选服务，不写进顶层 inject；多 Provider 并发拉取并带单点超时隔离，
 * 单个慢或异常 Provider 不拖垮整个面板首屏。
 *
 * @param ctx - Cordis 上下文。
 * @param options - `{ timeoutMs?: number }`，默认每个异步查询 3000ms。
 */
export async function listAvailableModels(ctx, options = {}) {
	const timeoutMs = Number.isFinite(options?.timeoutMs) ? options.timeoutMs : 3000
	const llm = ctx.get?.('llm')
	if (typeof llm?.listProviders !== 'function' || typeof llm?.listModels !== 'function') return []
	let providers
	try {
		providers = llm.listProviders()
	} catch {
		return []
	}
	if (!Array.isArray(providers)) return []

	const hasResolver = typeof llm.resolveModelInfo === 'function'
	const perProvider = await Promise.all(providers.map(async (provider) => {
		const providerId = provider?.id
		if (typeof providerId !== 'string' || providerId === '') return []
		const providerName = typeof provider?.name === 'string' && provider.name !== '' ? provider.name : providerId
		const models = await callWithTimeout(() => llm.listModels(providerId), timeoutMs, null)
		if (!Array.isArray(models)) return []
		const resolvedList = await Promise.all(models.map(async (model) => {
			const modelId = model?.id
			if (typeof modelId !== 'string' || modelId === '') return null
			const value = `${providerId}/${modelId}`
			let reasoningEfforts = []
			let defaultReasoningEffort
			if (hasResolver) {
				const info = await callWithTimeout(() => llm.resolveModelInfo(providerId, modelId), timeoutMs, null)
				if (Array.isArray(info?.reasoning?.efforts)) {
					reasoningEfforts = info.reasoning.efforts
						.filter((e) => typeof e?.id === 'string' && e.id !== '')
						.map((e) => ({
							id: e.id,
							name: typeof e.name === 'string' && e.name !== '' ? e.name : e.id,
						}))
				}
				if (typeof info?.reasoning?.defaultEffort === 'string' && info.reasoning.defaultEffort !== '') {
					defaultReasoningEffort = info.reasoning.defaultEffort
				}
			}
			const item = {
				value,
				label: typeof model?.name === 'string' && model.name !== '' ? model.name : modelId,
				providerId,
				providerName,
				reasoningEfforts,
			}
			if (defaultReasoningEffort !== undefined) item.defaultReasoningEffort = defaultReasoningEffort
			return item
		}))
		return resolvedList.filter(Boolean)
	}))

	const seen = new Set()
	const result = []
	for (const list of perProvider) {
		for (const item of list) {
			if (seen.has(item.value)) continue
			seen.add(item.value)
			result.push(item)
		}
	}
	return result
}
/**
 * 带 TTL 缓存与并发去重的模型列表读取器，防止面板每次刷新重复拉取模型元数据。
 *
 * @param ctx - Cordis 上下文。
 * @param options - `{ ttlMs?: number, timeoutMs?: number, now?: () => number }`。
 */
export function createModelCache(ctx, options = {}) {
	const ttlMs = Number.isFinite(options?.ttlMs) ? options.ttlMs : 60_000
	const timeoutMs = Number.isFinite(options?.timeoutMs) ? options.timeoutMs : 3000
	const now = typeof options?.now === 'function' ? options.now : () => Date.now()
	let cached = null
	let cachedAt = 0
	let inflight = null

	return async function getAvailableModels(req = {}) {
		const forceRefresh = req?.forceRefresh === true
		if (!forceRefresh && cached !== null && (now() - cachedAt) < ttlMs) {
			return cached
		}
		if (!forceRefresh && inflight) {
			return inflight
		}
		const pending = listAvailableModels(ctx, { timeoutMs }).then((list) => {
			cached = list
			cachedAt = now()
			if (inflight === pending) inflight = null
			return list
		}, () => {
			if (inflight === pending) inflight = null
			return cached ?? []
		})
		inflight = pending
		return pending
	}
}
/**
 * 预设的 "provider/model" + reasoningEffort → startActivation 的 agentOptions。
 *
 * 与校验同一条规则：第一个 / 之前是 provider，之后全部是 model；
 * model 名本身允许带斜杠（如 magpie/auto/kimi-k3.1-pro）。
 *
 * @param model - 可选的 "provider/model"；省略则继承父会话模型。
 * @param reasoningEffort - 可选的思考强度（如 low / high / max）。
 */
export function agentOptionsOf(model, reasoningEffort) {
	const options = {}
	if (typeof model === 'string' && model !== '') {
		const slash = model.indexOf('/')
		if (slash > 0 && slash < model.length - 1) {
			options.provider = model.slice(0, slash)
			options.model = model.slice(slash + 1)
		}
	}
	if (typeof reasoningEffort === 'string' && reasoningEffort.trim() !== '') {
		options.reasoningEffort = reasoningEffort.trim()
	}
	return Object.keys(options).length > 0 ? options : undefined
}
