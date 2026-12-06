/**
 * 管理面板的 Host 半边：一条已鉴权的 /api 路由，浏览器侧边栏面板调用。
 *
 * 两条规矩（抄 soul 的结论，少走弯路）：
 * - 只开一条路由，GET 读清单、POST 做操作（upsert/delete/setEnabled），面板是
 *   一个界面一个数据源，拆十几条路径只会让两侧对不上账。
 * - connection 是可选服务：没有它的 profile 丢面板但保派发工具，
 *   插件本体照常激活。
 *
 * @module dsh-agent-presets/panel
 */

import { validateConfig, KNOWN_TOOLS } from './config.js'

/** 面板调用的唯一路由。 */
export const PANEL_ROUTE = '/api/agent-presets/presets'

/**
 * 注册面板路由。
 *
 * @param scope - 注入了 `connection` 的作用域。
 * @param deps - 预设清单、编排开关的读取与写回函数。
 * @returns 路由的注销函数。
 */
export function registerPanel(scope, deps) {
	return scope.connection.fetch.register({
		path: PANEL_ROUTE,
		methods: ['GET', 'POST'],
		requestBody: 'buffered',
		fetch: createPanelHandler(deps),
	})
}

/**
 * 构造路由处理器。
 *
 * @param deps - 预设清单、编排开关的读取与写回函数。
 */
function createPanelHandler(deps) {
	return async function handler(request) {
		try {
			if (request.method === 'GET') {
				const availableModels = typeof deps.getAvailableModels === 'function'
					? await deps.getAvailableModels()
					: []
				return Response.json({
					ok: true,
					presets: deps.getPresets(),
					knownTools: KNOWN_TOOLS,
					orchestration: deps.getOrchestration() === true,
					availableModels: Array.isArray(availableModels) ? availableModels : [],
				})
			}
			if (request.method !== 'POST') {
				return Response.json({ ok: false, message: '不支持的方法。' }, { status: 405 })
			}
			const body = await request.json()
			if (body?.action === 'setOrchestration') {
				if (typeof body.enabled !== 'boolean') throw new Error('setOrchestration 需要布尔 enabled')
				await deps.writeOrchestration(body.enabled)
				return Response.json({ ok: true })
			}
			// 读—改—写必须落在 configEditor 的串行写回调里。提前根据旧闭包
			// 算 next，会让两个并发请求互相覆盖，静默丢掉先完成的修改。
			await deps.writePresets((current) => applyAction(current, body))
			return Response.json({ ok: true })
		} catch (error) {
			return Response.json({ ok: false, message: String(error?.message ?? error) }, { status: 400 })
		}
	}
}

/**
 * 把一个动作应用到当前清单，返回新的完整清单。
 *
 * 批量动作（`ids`）一次请求只写一次配置：插件重启一次，面板也只刷新一次。
 * 批量里只要有一个 ID 在当前清单中不存在就整批拒绝，绝不静默删一半。
 *
 * @param current - 当前生效的预设数组。
 * @param body - `{ action: 'upsert' | 'delete' | 'setEnabled', ... }`。
 * @throws 动作不认识或校验失败时抛错（转成 400 响应）。
 */
function applyAction(current, body) {
	if (!body || typeof body !== 'object') throw new Error('请求体必须是对象')
	if (body.action === 'delete') {
		if (typeof body.id === 'string' && body.id !== '') {
			return current.filter((preset) => preset.id !== body.id)
		}
		const ids = requireIdList(body.ids, 'delete')
		const missing = ids.filter((id) => !current.some((preset) => preset.id === id))
		if (missing.length > 0) throw new Error(`delete 找不到预设：${missing.join(', ')}`)
		return current.filter((preset) => !ids.includes(preset.id))
	}
	if (body.action === 'setEnabled') {
		if (typeof body.enabled !== 'boolean') throw new Error('setEnabled 需要布尔 enabled')
		const ids = requireIdList(body.ids, 'setEnabled')
		const missing = ids.filter((id) => !current.some((preset) => preset.id === id))
		if (missing.length > 0) throw new Error(`setEnabled 找不到预设：${missing.join(', ')}`)
		// 只改 enabled，其余字段原样带过去；顺序不变，面板不会因为批量操作乱跳。
		const next = current.map((preset) => (ids.includes(preset.id) ? { ...preset, enabled: body.enabled } : preset))
		const validated = validateConfig({ presets: next })
		if (validated.issues) {
			throw new Error(validated.issues.map((issue) => issue.message).join('；'))
		}
		return validated.value.presets
	}
	if (body.action !== 'upsert') throw new Error('action 只支持 upsert / delete / setEnabled')
	if (!body.preset || typeof body.preset !== 'object') throw new Error('upsert 需要 preset 对象')
	// originalId：编辑已有预设时的原 ID；显式传 null 表示“新建”。
	// 新建时手填已有 ID 必须撞名被拒，绝不能按 id 静默覆盖旧行。
	// 其余情况按原 ID 定位旧行（启停/编辑），新 ID 与其余行查重；
	// 进行中的子智能体不受影响，主会话清单随即换用新 ID。
	const creating = body.originalId === null
	const originalId = creating
		? ''
		: (typeof body.originalId === 'string' && body.originalId !== '' ? body.originalId : body.preset.id)
	const index = creating ? -1 : current.findIndex((preset) => preset.id === originalId)
	const nextPresets = index >= 0 ? current.slice() : [...current, body.preset]
	if (index >= 0) nextPresets[index] = body.preset
	const validated = validateConfig({ presets: nextPresets })
	if (validated.issues) {
		throw new Error(validated.issues.map((issue) => issue.message).join('；'))
	}
	return validated.value.presets
}

/**
 * 批量动作的 ID 清单必须是非空字符串数组；去重后返回。
 *
 * 空数组直接拒绝：否则「批量删除 0 个」会被当成合法请求，
 * 前端却以为操作成功了。
 *
 * @param raw - 请求体里的 `ids`。
 * @param action - 动作名，用于报错文案。
 */
function requireIdList(raw, action) {
	if (!Array.isArray(raw) || raw.length === 0) throw new Error(`${action} 需要 id 或非空 ids 数组`)
	if (raw.some((id) => typeof id !== 'string' || id === '')) throw new Error(`${action} 的 ids 必须都是非空字符串`)
	return [...new Set(raw)]
}
