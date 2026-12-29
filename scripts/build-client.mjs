/**
 * 零依赖前端拼接脚本：把 `src/client/*.js` 按固定顺序装进 DSH 浏览器模块外壳输出 `client.js`。
 *
 * 用法：
 *   node scripts/build-client.mjs         # 生成 client.js
 *   node scripts/build-client.mjs --check # 校验 client.js 与源码一致（不一致退出码 1）
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const clientDir = join(root, 'src', 'client')
const outputPath = join(root, 'client.js')

const MODULES = [
	'i18n.js',
	'styles.js',
	'api.js',
	'helpers.js',
	'components.js',
	'editor.js',
	'teams.js',
	'composer-picker.js',
	'action-card.js',
	'panel.js',
]

function indentBody(source) {
	return source
		.replace(/\r\n/g, '\n')
		.trimEnd()
		.split('\n')
		.map((line) => (line === '' ? '' : '\t\t' + line))
		.join('\n')
}

export function buildClientSource() {
	const chunks = MODULES.map((file) => {
		const raw = readFileSync(join(clientDir, file), 'utf8')
		return `\t\t// ── ${file} ─────────────────────────────────────────────\n${indentBody(raw)}`
	})
	return [
		'/**',
		' * Agent Presets 的浏览器半边：侧边栏图标 + 中央管理工作台。',
		' *',
		' * 本文件由 `node scripts/build-client.mjs` 从 `src/client/*.js` 零依赖拼接生成，',
		' * 请编辑 `src/client/` 下的对应模块后重新构建。',
		' */',
		'',
		'window.__ModuleLoader__.load({',
		"\tid: 'dsh-agent-presets',",
		'\tfactory(require) {',
		"\t\tconst React = require('react')",
		'\t\tconst h = React.createElement',
		'\t\tconst { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React',
		'',
		chunks.join('\n\n'),
		'\t},',
		'})',
		'',
	].join('\n')
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
	const next = buildClientSource()
	if (process.argv.includes('--check')) {
		const current = readFileSync(outputPath, 'utf8').replace(/\r\n/g, '\n')
		if (current !== next) {
			console.error('client.js 与 src/client/*.js 不同步，请运行 node scripts/build-client.mjs')
			process.exit(1)
		}
		console.log('PASS client.js 与 src/client/*.js 完全同步')
	} else {
		writeFileSync(outputPath, next, 'utf8')
		console.log(`Built client.js (${next.split('\n').length} lines)`)
	}
}
