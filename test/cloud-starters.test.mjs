/**
 * 云端模板库（cloud-starters）单元与集成测试。
 * 用法：node test/cloud-starters.test.mjs
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCloudStartersManager, DEFAULT_CLOUD_URLS, resolveCompatibleTools } from '../src/cloud-starters.js'
import { registerPanel } from '../src/panel.js'

const assert = (name, cond, detail) => {
	if (!cond) { console.error('FAIL', name, detail ? '：' + detail : ''); process.exitCode = 1 }
	else console.log('PASS', name)
}

const here = fileURLToPath(new URL('.', import.meta.url))
const catalog = JSON.parse(readFileSync(join(here, '..', 'templates', 'catalog.json'), 'utf8'))
const jsonRes = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })
const rootTmp = mkdtempSync(join(tmpdir(), 'dsh-cloud-starters-'))

try {
	// 1. 逻辑 shell 按平台映射
	const win = resolveCompatibleTools(['shell', 'read'], { platform: 'win32' })
	const lin = resolveCompatibleTools(['shell', 'read'], { platform: 'linux' })
	assert('resolveCompatibleTools 把 shell 映射为 win32 的 pwsh', JSON.stringify(win.tools) === JSON.stringify(['pwsh', 'read']))
	assert('resolveCompatibleTools 把 shell 映射为 linux 的 bash', JSON.stringify(lin.tools) === JSON.stringify(['bash', 'read']))

	// 2. toolAliases 与未知工具优雅丢弃（不抛错）
	const compat = resolveCompatibleTools(['old_shell', 'python', 'read', 'old_shell'], {
		platform: 'win32', knownTools: ['read', 'pwsh'], toolAliases: { old_shell: 'shell' },
	})
	assert('resolveCompatibleTools 应用 toolAliases 并去重', JSON.stringify(compat.tools) === JSON.stringify(['pwsh', 'read']))
	assert('resolveCompatibleTools 未知/退役工具进 droppedTools 不抛错', JSON.stringify(compat.droppedTools) === JSON.stringify(['python']))

	// 3. getCatalog 主源拉取 -> 写本地缓存 -> 后续命中缓存不再 fetch
	{
		const dir = join(rootTmp, 'cache-hit')
		let calls = 0
		const fetchImpl = async (url) => { calls++; return jsonRes(catalog) }
		const m = createCloudStartersManager({ cacheDir: dir, fetchImpl, getSourceUrl: () => '', getPlatform: () => 'win32' })
		const r1 = await m.getCatalog()
		assert('getCatalog 从主源拉取成功并标记 fromCache=false', r1.ok === true && r1.fromCache === false && r1.catalog.schemaVersion === 1)
		assert('getCatalog 写入 <cacheDir>/.cache/templates-catalog.json', existsSync(join(dir, '.cache', 'templates-catalog.json')))
		const m2 = createCloudStartersManager({ cacheDir: dir, fetchImpl: async () => { calls++; throw new Error('should not fetch') }, getSourceUrl: () => '', getPlatform: () => 'win32' })
		const r2 = await m2.getCatalog()
		assert('getCatalog 第二次调用直接读缓存不触网', r2.ok === true && r2.fromCache === true && calls === 1)
		assert('getCatalog 缓存返回内容与首次一致', JSON.stringify(r2.catalog) === JSON.stringify(catalog))
	}

	// 4. 主源失败/超时 -> 自动回退镜像
	{
		const dir = join(rootTmp, 'fallback')
		let seen = []
		const fetchImpl = async (url) => {
			seen.push(url)
			if (seen.length === 1) throw new Error('primary down')
			return jsonRes(catalog)
		}
		const m = createCloudStartersManager({ cacheDir: dir, fetchImpl, getSourceUrl: () => '', timeoutMs: 100 })
		const r = await m.getCatalog()
		assert('getCatalog 主源失败时回退镜像源成功', r.ok === true && r.sourceUrl === DEFAULT_CLOUD_URLS[1] && seen.length === 2)
	}
	{
		const dir = join(rootTmp, 'timeout-fallback')
		let count = 0
		const fetchImpl = async (url, opts) => {
			count++
			if (count === 1) return await new Promise(() => {})
			return jsonRes(catalog)
		}
		const started = Date.now()
		const m = createCloudStartersManager({ cacheDir: dir, fetchImpl, getSourceUrl: () => '', timeoutMs: 30 })
		const r = await m.getCatalog()
		assert('getCatalog 主源超时后回退镜像且不挂死', r.ok === true && r.sourceUrl === DEFAULT_CLOUD_URLS[1] && Date.now() - started < 2000)
	}

	// 5. 全源离线且无缓存 -> 结构化错误（不抛、不挂）
	{
		const dir = join(rootTmp, 'offline')
		const m = createCloudStartersManager({ cacheDir: dir, fetchImpl: async () => { throw new Error('offline') }, getSourceUrl: () => '', timeoutMs: 50 })
		let res
		try { res = await m.getCatalog() } catch (error) { res = { threw: error } }
		assert('全源失败且无缓存返回结构化错误而非抛出', res.threw === undefined && res.ok === false && res.code === 'cloud_starters_unavailable' && res.retryable === true)
		assert('离线错误文案可操作且含重试指引', typeof res.message === 'string' && res.message.includes('重试'))
	}

	// 6. forceRefresh 绕过缓存并更新 syncedAt；切换 source URL 自动失效旧缓存
	{
		const dir = join(rootTmp, 'force-refresh')
		let tick = 1000
		let calls = 0
		const fetchImpl = async () => { calls++; return jsonRes(catalog) }
		const m = createCloudStartersManager({ cacheDir: dir, fetchImpl, getSourceUrl: () => '', timeoutMs: 50, now: () => tick })
		const r1 = await m.getCatalog()
		tick = 2000
		const r2 = await m.getCatalog({ forceRefresh: true })
		assert('getCatalog({forceRefresh:true}) 绕过缓存并更新 syncedAt',
			r1.ok && r2.ok && r2.fromCache === false && r2.syncedAt !== r1.syncedAt && calls === 2)

		let source = ''
		const urls = []
		const fetchImpl2 = async (url) => { urls.push(url); return jsonRes(catalog) }
		const m2 = createCloudStartersManager({ cacheDir: dir, fetchImpl: fetchImpl2, getSourceUrl: () => source, timeoutMs: 50 })
		await m2.getCatalog()
		source = 'https://example.com/custom-catalog.json'
		const r3 = await m2.getCatalog()
		assert('getSourceUrl() 变化自动失效其它源缓存并重新拉取', r3.ok === true && urls.includes('https://example.com/custom-catalog.json'))
	}

	// 7. importStarterTeams 从云端目录导入：内嵌成员写入团队，Subagents 预设 0 新增
	{
		const dir = join(rootTmp, 'import-teams')
		const manager = createCloudStartersManager({ cacheDir: dir, fetchImpl: async () => jsonRes(catalog), getSourceUrl: () => '', getPlatform: () => 'win32' })
		let teams = []
		let presets = []
		let writePresetsCalls = 0
		let handler
		registerPanel(
			{ connection: { fetch: { register: (r) => { handler = r.fetch; return () => {} } } } },
			{
				getPresets: () => presets,
				getTeams: () => teams,
				getOrchestration: () => false,
				writePresets: async (update) => { writePresetsCalls++; presets = update(presets) },
				writeTeams: async (update) => { teams = update(teams) },
				cloudStarters: manager,
			},
		)
		const r = await handler(new Request('http://local/api/agent-presets/presets', {
			method: 'POST', headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'importStarterTeams', ids: ['feature-delivery-squad'], lang: 'zh' }),
		}))
		const body = await r.json()
		assert('importStarterTeams 从云端目录导入内嵌团队成功', r.status === 200 && body.ok === true && body.importedTeams.length === 1)
		assert('importStarterTeams 团队成员含完整 systemPrompt 且不写 Subagents 预设',
			teams.length === 1 && teams[0].members.every((m) => typeof m.systemPrompt === 'string' && m.systemPrompt.length > 0) &&
			presets.length === 0 && writePresetsCalls === 0)
	}

	// get Preset templates resolves shell → platform tool
	{
		const dir = join(rootTmp, 'preset-resolve')
		const manager = createCloudStartersManager({ cacheDir: dir, fetchImpl: async () => jsonRes(catalog), getSourceUrl: () => '', getPlatform: () => 'win32' })
		await manager.getCatalog()
		const list = manager.getPresetTemplates('zh')
		const coder = list.find((t) => t.id === 'coder')
		assert('getPresetTemplates 已按平台把 shell 解析为 pwsh 且模板齐全', list.length === 24 && coder.tools.includes('pwsh') && !coder.tools.includes('shell'))
		const teamsList = manager.getTeamTemplates('zh')
		assert('getTeamTemplates 返回 8 套内嵌团队模板', teamsList.length === 8 && teamsList[0].members.every((m) => m.name && m.systemPrompt))
	}
} finally {
	rmSync(rootTmp, { recursive: true, force: true })
}
console.log('done')
