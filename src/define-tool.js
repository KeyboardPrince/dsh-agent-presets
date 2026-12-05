/**
 * 工具定义转换器。
 *
 * 直接 import '@deepseek-ai/dsh-tools' 在 link 安装的插件里可能解析不到，
 * 所以用本地转换器：registry 消费的是转换后的 JSON-Schema 形态，
 * 这个最小实现产出的就是它接受的形状。
 *
 * @module @local/dsh-agent-presets/define-tool
 */

const PARAMETER_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object'])

/**
 * 把 spec 形式的参数表转成 registry 消费的 JSON-Schema。
 *
 * @param options - `{ name, description, parameters, output, execute }`。
 */
export function defineTool(options) {
	if (!options || typeof options.name !== 'string' || options.name === '') {
		throw new Error('defineTool: name is required')
	}
	if (typeof options.execute !== 'function') {
		throw new Error('defineTool(' + options.name + '): execute must be a function')
	}
	const spec = options.parameters || {}
	if (typeof spec !== 'object' || Array.isArray(spec)) {
		throw new Error('defineTool(' + options.name + '): parameters must be an object')
	}
	const properties = {}
	const required = []
	for (const [key, value] of Object.entries(spec)) {
		if (!value || !PARAMETER_TYPES.has(value.type)) {
			throw new Error('defineTool(' + options.name + '): parameter ' + key + ' has no valid type')
		}
		const schema = { type: value.type }
		if (typeof value.description === 'string') schema.description = value.description
		if (Array.isArray(value.enum)) schema.enum = [...value.enum]
		if (value.type === 'array') schema.items = value.items ?? { type: 'string' }
		properties[key] = schema
		if (value.required === true) required.push(key)
	}
	const parameters = { type: 'object', properties, additionalProperties: false }
	if (required.length > 0) parameters.required = required
	return {
		...options,
		parameters,
		async execute(args, exec) {
			validateArguments(options.name, spec, args)
			return options.execute(args, exec)
		},
	}
}

/** 本地 defineTool 不能只展示 JSON Schema；执行前也要真正校验。 */
function validateArguments(name, spec, args) {
	const issues = []
	if (!args || typeof args !== 'object' || Array.isArray(args)) {
		throw new Error(`${name} 参数错误：参数必须是对象`)
	}
	for (const key of Object.keys(args)) {
		if (!Object.hasOwn(spec, key)) issues.push(`不认识参数 ${key}`)
	}
	for (const [key, rule] of Object.entries(spec)) {
		const value = args[key]
		if (value === undefined) {
			if (rule.required === true) issues.push(`缺少必填参数 ${key}`)
			continue
		}
		if (!matchesType(value, rule.type)) issues.push(`${key} 必须是 ${rule.type}`)
		if (Array.isArray(rule.enum) && !rule.enum.includes(value)) issues.push(`${key} 不在允许值内`)
	}
	if (issues.length > 0) throw new Error(`${name} 参数错误：${issues.join('；')}`)
}

function matchesType(value, type) {
	if (type === 'array') return Array.isArray(value)
	if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
	if (type === 'integer') return Number.isInteger(value)
	if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
	return typeof value === type
}
