/**
 * 工具定义转换器。
 *
 * 直接 import '@deepseek-ai/dsh-tools' 在 link 安装的插件里可能解析不到，
 * 所以用本地转换器：registry 消费的是转换后的 JSON-Schema 形态，
 * 这个最小实现产出的就是它接受的形状。
 *
 * @module dsh-agent-presets/define-tool
 */

const PARAMETER_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object'])

/**
 * 把 spec 形式的参数表转成 registry 消费的 JSON-Schema。
 *
 * @param options - `{ name, description, parameters, output, execute, presentCall? }`。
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
		const schema = buildSchemaNode(options.name, key, value)
		properties[key] = schema
		if (value.required === true) required.push(key)
	}
	const parameters = { type: 'object', properties, additionalProperties: false }
	if (required.length > 0) parameters.required = required
	const userPresentCall = typeof options.presentCall === 'function' ? options.presentCall : null
	const tool = {
		...options,
		parameters,
		async execute(args, exec) {
			validateArguments(options.name, spec, args)
			return options.execute(args, exec)
		},
	}
	if (userPresentCall) {
		tool.presentCall = (args) => {
			try {
				return userPresentCall(args)
			} catch {
				return undefined
			}
		}
	}
	return tool
}

/** 递归构建 JSON Schema 节点（支持 array.items、minItems、嵌套 object.properties）。 */
function buildSchemaNode(toolName, path, value) {
	if (!value || !PARAMETER_TYPES.has(value.type)) {
		throw new Error('defineTool(' + toolName + '): parameter ' + path + ' has no valid type')
	}
	const schema = { type: value.type }
	if (typeof value.description === 'string') schema.description = value.description
	if (Array.isArray(value.enum)) schema.enum = [...value.enum]
	if (value.type === 'array') {
		schema.items = value.items
			? buildSchemaNode(toolName, `${path}[]`, value.items)
			: { type: 'string' }
		if (Number.isInteger(value.minItems) && value.minItems >= 0) schema.minItems = value.minItems
		if (Number.isInteger(value.maxItems) && value.maxItems >= 0) schema.maxItems = value.maxItems
	}
	if (value.type === 'object') {
		if (value.properties && typeof value.properties === 'object' && !Array.isArray(value.properties)) {
			const nestedProps = {}
			for (const [k, v] of Object.entries(value.properties)) {
				nestedProps[k] = buildSchemaNode(toolName, `${path}.${k}`, v)
			}
			schema.properties = nestedProps
			if (Array.isArray(value.required) && value.required.length > 0) {
				schema.required = [...value.required]
			}
			schema.additionalProperties = value.additionalProperties === true
		} else if (value.additionalProperties && typeof value.additionalProperties === 'object') {
			schema.additionalProperties = buildSchemaNode(toolName, `${path}.*`, value.additionalProperties)
		} else if (typeof value.additionalProperties === 'boolean') {
			schema.additionalProperties = value.additionalProperties
		}
	}
	return schema
}

/** 本地 defineTool 不能只展示 JSON Schema；执行前也要递归校验数组项与嵌套对象。 */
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
		validateNode(key, rule, value, issues)
	}
	if (issues.length > 0) throw new Error(`${name} 参数错误：${issues.join('；')}`)
}

function validateNode(path, rule, value, issues) {
	if (!matchesType(value, rule.type)) {
		issues.push(`${path} 必须是 ${rule.type}`)
		return
	}
	if (Array.isArray(rule.enum) && !rule.enum.includes(value)) {
		issues.push(`${path} 不在允许值内`)
	}
	if (rule.type === 'array') {
		if (Number.isInteger(rule.minItems) && value.length < rule.minItems) {
			issues.push(`${path} 至少需要 ${rule.minItems} 项`)
		}
		if (Number.isInteger(rule.maxItems) && value.length > rule.maxItems) {
			issues.push(`${path} 最多允许 ${rule.maxItems} 项`)
		}
		const itemRule = rule.items ?? { type: 'string' }
		for (let i = 0; i < value.length; i++) {
			validateNode(`${path}[${i}]`, itemRule, value[i], issues)
		}
	}
	if (rule.type === 'object') {
		if (rule.properties && typeof rule.properties === 'object' && !Array.isArray(rule.properties)) {
			if (rule.additionalProperties !== true) {
				for (const k of Object.keys(value)) {
					if (!Object.hasOwn(rule.properties, k)) issues.push(`${path} 不认识字段 ${k}`)
				}
			}
			const requiredSet = new Set(Array.isArray(rule.required) ? rule.required : [])
			for (const [k, propRule] of Object.entries(rule.properties)) {
				if (value[k] === undefined) {
					if (requiredSet.has(k) || propRule.required === true) issues.push(`${path} 缺少必填字段 ${k}`)
					continue
				}
				validateNode(`${path}.${k}`, propRule, value[k], issues)
			}
		} else if (rule.additionalProperties && typeof rule.additionalProperties === 'object') {
			for (const [k, v] of Object.entries(value)) {
				validateNode(`${path}.${k}`, rule.additionalProperties, v, issues)
			}
		}
	}
}

function matchesType(value, type) {
	if (type === 'array') return Array.isArray(value)
	if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
	if (type === 'integer') return Number.isInteger(value)
	if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
	return typeof value === type
}
