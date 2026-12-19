/**
 * Starter 模板库兼容垫片。
 *
 * v2 起模板目录已移出 npm 包，改为由 src/cloud-starters.js 按需云端拉取与本地缓存；
 * 本模块不再内置任何模板数据。无云端目录可传时返回空数组，避免旧调用方崩溃。
 *
 * @module dsh-agent-presets/starters
 */

export { DEFAULT_CLOUD_URLS, resolveCompatibleTools } from './cloud-starters.js'

/** 兼容旧签名：仅在显式传入 catalog 时返回对应语言模板，否则返回空数组。 */
export function getStarterTemplates(options = {}) {
	const catalog = options && options.catalog
	if (!catalog || !catalog.presets) return []
	const list = catalog.presets[options.lang === 'en' ? 'en' : 'zh']
	return Array.isArray(list) ? list : []
}

/** 兼容旧签名：仅在显式传入 catalog 时返回对应语言团队模板，否则返回空数组。 */
export function getStarterTeams(options = {}) {
	const catalog = options && options.catalog
	if (!catalog || !catalog.teams) return []
	const list = catalog.teams[options.lang === 'en' ? 'en' : 'zh']
	return Array.isArray(list) ? list : []
}
