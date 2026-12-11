/**
 * DSH 宿主 UI 规范（dsh-plugin-ui-spec.md）与前端美学自动化静态门禁测试。
 * 用法：node test/ui-spec.test.mjs
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const assert = (name, cond, detail) => {
	if (!cond) {
		console.error('FAIL', name, detail ? '— ' + detail : '')
		process.exitCode = 1
	} else {
		console.log('PASS', name)
	}
}

const stylesSrc = readFileSync(join(process.cwd(), 'src/client/styles.js'), 'utf8')
const i18nSrc = readFileSync(join(process.cwd(), 'src/client/i18n.js'), 'utf8')
const clientSrc = readFileSync(join(process.cwd(), 'client.js'), 'utf8')

const cssMatch = stylesSrc.match(/const CSS = `([\s\S]*?)`/)
assert('成功提取 styles.js 中的 CSS 模板', Boolean(cssMatch))
const rawCss = cssMatch ? cssMatch[1] : ''
const cssNoComments = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')

// 1. 禁止污染 :root
assert('规范第 9 章：CSS 不包含 :root 选择器', !/:root\b/.test(cssNoComments))

// 2. 禁止在 .af-shell 变量登记块之外出现野生颜色字面量
const cssWithoutShellVars = cssNoComments.replace(/--dsh-plugin-[a-z0-9-]+\s*:[^;]+;/gi, '')
const strayColors = cssWithoutShellVars.match(/(#[0-9a-fA-F]{3,8}\b|rgba?\s*\(|hsla?\s*\()/g) || []
assert('规范 R1/R2：除 --dsh-plugin-* 兜底登记块外零野生字面色', strayColors.length === 0, strayColors.join(', '))

// 3. 每个 border-radius: 999px 或 50% 所在规则块必须成对写 corner-shape: round
const ruleBlocks = cssNoComments.match(/[^{}]+\{[^{}]*\}/g) || []
const missingCornerShape = []
for (const block of ruleBlocks) {
	if (/border-radius\s*:\s*(999px|50%)\b/.test(block) && !/corner-shape\s*:\s*round\b/.test(block)) {
		missingCornerShape.push(block.split('{')[0].trim())
	}
}
assert('规范 2.2：所有 999px / 50% 圆角均成对声明 corner-shape: round', missingCornerShape.length === 0, missingCornerShape.join(', '))

// 4. 禁止遗留圆角字面值 6px / 7px / 9px / 10px
const badRadii = cssNoComments.match(/border-radius\s*:\s*(6|7|9|10)px\b/g) || []
assert('规范 2.1：不包含被禁止的遗留圆角字面值（6/7/9/10px）', badRadii.length === 0, badRadii.join(', '))

// 5. 禁止 transition: all
assert('动效规范：不包含 transition: all', !/transition\s*:\s*all\b/i.test(cssNoComments))

// 6. z-index 严格分档（全部 <= 1100，下拉 100、对话框 1000、轻提示 1100）
const zValues = [...cssNoComments.matchAll(/z-index\s*:\s*(\d+)/g)].map((m) => Number(m[1]))
assert('规范第 12 章：全部 z-index <= 1100', zValues.every((z) => z <= 1100), JSON.stringify(zValues))
const menuBlock = ruleBlocks.find((b) => /^\s*\.af-menu\s*\{/.test(b)) || ''
const dialogBlock = ruleBlocks.find((b) => /^\s*\.af-dialog-root\s*\{/.test(b)) || ''
const toastBlock = ruleBlocks.find((b) => /^\s*\.af-toast\s*\{/.test(b)) || ''
assert('规范第 12 章：下拉菜单 z-index=100、对话框 z-index=1000、轻提示 z-index=1100',
	/z-index\s*:\s*100\b/.test(menuBlock) &&
	/z-index\s*:\s*1000\b/.test(dialogBlock) &&
	/z-index\s*:\s*1100\b/.test(toastBlock))

// 7. 无障碍、触屏与降级动效
assert('规范第 8/12 章：包含 prefers-reduced-motion、hover: none 与 pointer: coarse 适配',
	cssNoComments.includes('prefers-reduced-motion: reduce') &&
	cssNoComments.includes('hover: none') &&
	cssNoComments.includes('pointer: coarse'))

// 8. 宿主原生 5.3 分段控件、5.7 模态对话框（28px）、6.1 主 Tab 栏存在
assert('规范 5.3/5.7/6.1：包含原生分段控件、28px 对话框与主页签样式',
	cssNoComments.includes('.af-seg-thumb') &&
	cssNoComments.includes('--dsw-radius-panel, 28px') &&
	cssNoComments.includes('.af-tab[aria-selected="true"]::after'))

// 9. i18n 文案零 em-dash 且 client.js 不引入 react-dom
assert('文案洁癖：i18n 中英文文案不含 em-dash（—）', !i18nSrc.includes('—'))
assert('规范 0.4：client.js 不引入 react-dom', !/require\(['"]react-dom['"]\)/.test(clientSrc))

// 10. 模板库两处 UI 缺陷的回归哨兵（真实行为由浏览器沙箱回路验证，这里只防回退）
assert('模板库「隐藏已导入」不得退回弹窗局部 state（否则重开必复位）',
	!/const \[hideImported, setHideImported\] = useState/.test(clientSrc))
assert('下拉菜单限高常量仍在生效（防长列表顶满视口盖住对话框页脚）',
	/MENU_MAX_HEIGHT = \d+/.test(clientSrc) && /Math\.min\(vh - 96, MENU_MAX_HEIGHT\)/.test(clientSrc))

console.log('done')
