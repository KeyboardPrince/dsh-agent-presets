/**
 * 宿主能力动态发现（Capability Discovery）。
 *
 * 安全探测当前 DSH 宿主的运行平台、已注册工具和已接入 MCP Server 清单，
 * 让面板和 AI 工具无需硬编码即可感知宿主真实能力。
 *
 * @module dsh-agent-presets/capabilities
 */

import { KNOWN_TOOLS } from './config.js'

/**
 * 从宿主上下文动态探测可用能力（全部可选服务安全兜底，永不抛错）。
 *
 * @param ctx - Cordis 上下文。
 */
export async function discoverCapabilities(ctx) {
	const mcpMap = new Map()

	// 1. 尝试从可选 mcp 服务读取已配置 Server 清单
	const mcpService = ctx?.get?.('mcp')
	if (mcpService) {
		try {
			const rawServers = typeof mcpService.listServers === 'function'
				? await mcpService.listServers()
				: (Array.isArray(mcpService.servers) ? mcpService.servers : [])
			if (Array.isArray(rawServers)) {
				for (const server of rawServers) {
					const id = typeof server === 'string' ? server : (server?.id || server?.name)
					if (typeof id !== 'string' || id.trim() === '') continue
					const cleanId = id.trim()
					if (!mcpMap.has(cleanId)) {
						mcpMap.set(cleanId, {
							id: cleanId,
							name: (typeof server === 'object' && typeof server?.label === 'string' && server.label) || cleanId,
							toolCount: typeof server?.toolCount === 'number' ? server.toolCount : undefined,
						})
					}
				}
			}
		} catch {
			// 可选服务异常不影响其余能力
		}
	}

	// 2. 尝试从全局 tools 注册表里自动归纳 MCP / 插件命名空间工具（如 mcp_github__search 或 github__list_issues）
	const toolsService = ctx?.get?.('tools')
	const discoveredTools = []
	if (toolsService) {
		try {
			const list = typeof toolsService.list === 'function'
				? toolsService.list()
				: (Array.isArray(toolsService.entries) ? toolsService.entries : [])
			if (Array.isArray(list)) {
				for (const item of list) {
					const name = typeof item === 'string' ? item : item?.name
					if (typeof name !== 'string' || name === '') continue
					discoveredTools.push(name)
					const sep = name.indexOf('__')
					if (sep > 0) {
						const serverId = name.slice(0, sep).replace(/^mcp_/, '')
						if (!serverId) continue
						const existing = mcpMap.get(serverId)
						if (existing) {
							existing.toolCount = (existing.toolCount ?? 0) + 1
						} else {
							mcpMap.set(serverId, { id: serverId, name: serverId, toolCount: 1 })
						}
					}
				}
			}
		} catch {
			// ignore
		}
	}

	return {
		platform: process.platform,
		defaultShellTool: process.platform === 'win32' ? 'pwsh' : 'bash',
		builtinTools: KNOWN_TOOLS,
		mcpServers: [...mcpMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
		discoveredToolCount: discoveredTools.length,
	}
}
