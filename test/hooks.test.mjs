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
 * 组件体的提前 return 可能出现在两个深度：
 *   组件体第一层：return h(...)                  ← 直接 return
 *   再深一层：    if (editing) { return h(...) }  ← 条件 return（最容易踩坑的形态）
 * 更深的 return 属于 useEffect / useCallback 的回调或清理函数，不算提前 return。
 * 另外跳过 return () =>（清理函数）和 return 函数表达式之外的箭头赋值。
 */
function earlyReturnLine(comp) {
	const bodyIndent = comp.indent + '\t'
	const oneDeeper = bodyIndent + '\t'
	for (let i = comp.start + 1; i <= comp.end; i++) {
		const line = lines[i]
		if (!line.startsWith(bodyIndent)) continue
		let rest
		if (line.startsWith(oneDeeper) && !line.startsWith(oneDeeper + '\t')) {
			// 正好深一层：可能是 if 块里的 return
			rest = line.slice(oneDeeper.length)
		} else if (!line.startsWith(bodyIndent + '\t')) {
			// 正好是组件体第一层
			rest = line.slice(bodyIndent.length)
		} else {
			continue
		}
		if (!/^return\b/.test(rest)) continue
		// return () => ... 是 effect 的清理函数，不是组件的提前 return
		if (/^return\s*\(\s*\)\s*=>/.test(rest)) continue
		return i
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
