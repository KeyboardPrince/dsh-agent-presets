/**
 * 管理面板的 Host 半边：一条已鉴权的 /api 路由，浏览器侧边栏面板调用。
 *
 * 两条规矩（抄 soul 的结论，少走弯路）：
 * - 只开一条路由，GET 读清单、POST 做操作（upsert/delete），面板是
 *   一个界面一个数据源，拆十几条路径只会让两侧对不上账。
 * - connection 是可选服务：没有它的 profile 丢面板但保派发工具，
 *   插件本体照常激活。
 *
 * @module @local/dsh-agent-foundry/panel
 */

import { validateConfig, KNOWN_TOOLS } from './config.js'

/** 面板调用的唯一路由。 */
export const PANEL_ROUTE = '/api/agent-foundry/presets'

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
 * @param current - 当前生效的预设数组。
 * @param body - `{ action: 'upsert' | 'delete', ... }`。
 * @throws 动作不认识或校验失败时抛错（转成 400 响应）。
 */
function applyAction(current, body) {
	if (!body || typeof body !== 'object') throw new Error('请求体必须是对象')
	if (body.action === 'delete') {
		if (typeof body.id !== 'string' || body.id === '') throw new Error('delete 需要 id')
		return current.filter((preset) => preset.id !== body.id)
	}
	if (body.action !== 'upsert') throw new Error('action 只支持 upsert / delete')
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
