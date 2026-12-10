/**
 * Hook 顺序静态校验：React 要求组件里的 hook 调用数量和顺序在每次渲染时都一致。
 * 条件 return 之后还有 hook 调用 = 违规，运行时 React 会抛
 * 「Rendered fewer hooks than expected」并卸载整棵树（表现为面板黑屏）。
 *
 * 这个 bug 用假 React 的冒烟测不出来（假 React 不校验 hook 顺序），
 * 所以这里做静态扫描兜住。用法：node test/hooks.test.mjs
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const SRC = join(here, '..', 'client.js')
const lines = readFileSync(SRC, 'utf8').split(/\r?\n/)

const HOOK = /\buse(State|Callback|Effect|LayoutEffect|Memo|Ref|Reducer|Context|Id|SyncExternalStore|Transition|DeferredValue|ImperativeHandle)\s*\(/

const assert = (name, cond) => {
	if (!cond) { console.error('FAIL', name); process.exitCode = 1 }
	else console.log('PASS', name)
}

/** 找出所有 function 组件，返回 { name, start, end, indent }。 */
function components() {
	const found = []
	for (let i = 0; i < lines.length; i++) {
		const m = lines[i].match(/^(\t+)function ([A-Z][A-Za-z0-9]*)\(\s*(props)?\s*\)/)
		if (!m) continue
		const indent = m[1]
		let end = lines.length - 1
		for (let j = i + 1; j < lines.length; j++) {
			if (lines[j] === indent + '}') { end = j; break }
		}
		found.push({ name: m[2], start: i, end, indent })
	}
	return found
}

/**
 * 找出组件自身的首次 return（直接 return 或组件体内的 if/else 提前 return），
 * 自动跳过嵌套箭头函数 / 普通函数回调里的 return，避免误报同时 100% 捕获真正的条件提前 return。
 */
function earlyReturnLine(comp) {
	const bodyIndent = comp.indent + '\t'
	const oneDeeper = bodyIndent + '\t'
	let nestedFnEndIndent = null
	for (let i = comp.start + 1; i <= comp.end; i++) {
		const line = lines[i]
		const trimmed = line.trim()
		if (trimmed === '' || trimmed.startsWith('//') || trimmed.startsWith('*')) continue
		if (nestedFnEndIndent !== null) {
			// 等待退出当前嵌套函数/回调块（与起始行同缩进的闭合大括号）
			if (line.startsWith(nestedFnEndIndent) && !line.startsWith(nestedFnEndIndent + '\t') && /^\}/.test(line.slice(nestedFnEndIndent.length))) {
				nestedFnEndIndent = null
			}
			continue
		}
		// 检测在组件体第一层开启的嵌套函数/回调块（如 `const fn = () => {` 或 `useMemo(() => {`）
		if (line.startsWith(bodyIndent) && !line.startsWith(oneDeeper)) {
			const rest = line.slice(bodyIndent.length)
			if ((/=>\s*\{$/.test(rest) || /\bfunction\b.*\{$/.test(rest)) && !/^return\b/.test(rest)) {
				nestedFnEndIndent = bodyIndent
				continue
			}
			if (/^return\b/.test(rest) && !/^return\s*\(\s*\)\s*=>/.test(rest)) return i
		} else if (line.startsWith(oneDeeper) && !line.startsWith(oneDeeper + '\t')) {
			const rest = line.slice(oneDeeper.length)
			if (/^return\b/.test(rest) && !/^return\s*\(\s*\)\s*=>/.test(rest)) return i
		}
	}
	return null
}

const comps = components()
assert('扫到组件', comps.length >= 8)

let violations = 0
for (const comp of comps) {
	const early = earlyReturnLine(comp)
	const hookLines = []
	for (let i = comp.start + 1; i <= comp.end; i++) {
		if (HOOK.test(lines[i])) hookLines.push(i)
	}
	if (hookLines.length === 0) continue
	const after = hookLines.filter((i) => early !== null && i > early)
	assert(`${comp.name}：${hookLines.length} 个 hook 全在提前 return 之前`, after.length === 0)
	if (after.length > 0) {
		violations += after.length
		console.error(`  ${comp.name} 的提前 return 在第 ${early + 1} 行，之后的 hook：`)
		for (const i of after) console.error(`    第 ${i + 1} 行 ${lines[i].trim()}`)
	}
}

// Panel 的 useEffect 依赖 reload，顺序上必须排在 reload 的 useCallback 之后。
const panel = comps.find((c) => c.name === 'Panel')
const inPanel = (re) => lines.findIndex((l, i) => panel && i > panel.start && i <= panel.end && re.test(l))
const reloadLine = inPanel(/const reload = useCallback/)
const effectLine = inPanel(/useEffect\(\(\) => \{ reload\(\) \}/)
assert('Panel 的 useEffect 在 reload 定义之后', reloadLine > 0 && effectLine > reloadLine)
assert('全部组件无 hook 顺序违规', violations === 0)

console.log('done')
