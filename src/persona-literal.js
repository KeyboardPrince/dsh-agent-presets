/**
 * 字面量人设插件（零外部依赖替代 @deepseek-ai/dsh-persona）。
 *
 * DSH 宿主 dsh-system-prompt 的 interpolate() 没有转义语法，系统提示词或
 * 挂载的 SKILL.md 里出现任意未注册的 {{...}}（如 Vue/Handlebars/GitHub Actions
 * 片段）都会在首轮直接抛错崩溃。本插件注册与 dsh-persona 相同的 section 名称
 * 与排序，并显式设置 interpolate: false。
 *
 * @module dsh-agent-presets/persona-literal
 */

export const PERSONA_PREFIX_SECTION = 'deployment:persona-prefix'
export const PERSONA_SUFFIX_SECTION = 'deployment:persona-suffix'

const DEFAULT_PREFIX_ORDER = 0
const DEFAULT_SUFFIX_ORDER = 10200

/** Cordis 插件名。 */
export const name = 'persona-literal'

/** 依赖宿主 systemPrompt 服务。 */
export const inject = ['systemPrompt']

function resolveOrder(systemPrompt, key, fallback) {
	if (typeof systemPrompt?.getSectionOrder === 'function') {
		try {
			const order = systemPrompt.getSectionOrder(key)
			if (typeof order === 'number' && Number.isFinite(order)) return order
		} catch { /* ignore */ }
	}
	return fallback
}

/** 轻量 Standard Schema 校验（零外部依赖）。 */
export const Config = {
	'~standard': {
		version: 1,
		vendor: 'dsh-agent-presets',
		validate(value) {
			const cfg = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
			if (typeof cfg.prefix !== 'string') {
				return { issues: [{ message: 'persona-literal config.prefix 必须是字符串' }] }
			}
			if (cfg.suffix !== undefined && typeof cfg.suffix !== 'string') {
				return { issues: [{ message: 'persona-literal config.suffix 必须是字符串' }] }
			}
			if (cfg.complete !== undefined && typeof cfg.complete !== 'boolean') {
				return { issues: [{ message: 'persona-literal config.complete 必须是布尔值' }] }
			}
			if (cfg.includeRuntimeContext !== undefined && typeof cfg.includeRuntimeContext !== 'boolean') {
				return { issues: [{ message: 'persona-literal config.includeRuntimeContext 必须是布尔值' }] }
			}
			return {
				value: {
					prefix: cfg.prefix,
					suffix: typeof cfg.suffix === 'string' ? cfg.suffix : '',
					complete: cfg.complete === true,
					includeRuntimeContext: cfg.includeRuntimeContext !== false,
				},
			}
		},
	},
}

/**
 * 在挂载作用域注册字面量人设前缀与后缀段（interpolate: false）。
 *
 * @param ctx - Cordis 上下文。
 * @param config - `{ prefix, suffix?, complete?, includeRuntimeContext? }`。
 */
export function apply(ctx, config) {
	const systemPrompt = ctx.systemPrompt
	const prefix = typeof config?.prefix === 'string' ? config.prefix : ''
	const suffix = typeof config?.suffix === 'string' ? config.suffix : ''
	const complete = config?.complete === true
	const includeRuntimeContext = config?.includeRuntimeContext !== false

	systemPrompt.section({
		name: PERSONA_PREFIX_SECTION,
		order: resolveOrder(systemPrompt, 'DEPLOYMENT_PERSONA_PREFIX', DEFAULT_PREFIX_ORDER),
		text: prefix,
		interpolate: false,
		complete,
	})
	systemPrompt.section({
		name: PERSONA_SUFFIX_SECTION,
		order: resolveOrder(systemPrompt, 'DEPLOYMENT_PERSONA_SUFFIX', DEFAULT_SUFFIX_ORDER),
		text: suffix,
		interpolate: false,
	})
	if (!includeRuntimeContext && typeof systemPrompt.suppressRuntimeContext === 'function') {
		systemPrompt.suppressRuntimeContext()
	}
}
