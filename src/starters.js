/**
 * Starter 模板库兼容垫片。
 *
 * 采用混合分发模式：随包 `templates/catalog.json` 作为离线保底快照，
 * 配合 `src/cloud-starters.js` 按需从 GitHub Raw / jsDelivr 更新与本地缓存。
 *
 * @module dsh-agent-presets/starters
 */

export { DEFAULT_CLOUD_URLS, getBundledCatalog, getCatalogRevision, resolveCompatibleTools } from './cloud-starters.js'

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
