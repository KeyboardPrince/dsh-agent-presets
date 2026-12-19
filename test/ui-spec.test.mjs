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


// 11. Task5 客户端清理与自动 ID 生成回归
{
	const helpersSrc = readFileSync(join(process.cwd(), 'src/client/helpers.js'), 'utf8')
	const helpers = new Function('getLang', helpersSrc + '\nreturn { autoSlugifyName, cloneTeamToDraft, teamToDraft, isTeamDraftDirty }')(() => 'zh')
	const slug = helpers.autoSlugifyName('Data Analyst', [], 'agent')
	assert('autoSlugifyName：ASCII 名称转 kebab-case', slug === 'data-analyst')
	const cjk1 = helpers.autoSlugifyName('数据分析师', [], 'agent')
	const cjk2 = helpers.autoSlugifyName('数据分析师', [], 'agent')
	assert('autoSlugifyName：纯 CJK 名称生成确定性短 hash（同输入不跳变）', cjk1 === cjk2 && /^agent-[a-z0-9]+$/.test(cjk1))
	assert('autoSlugifyName：对已有 ID 自动去重加后缀', helpers.autoSlugifyName('Data Analyst', ['data-analyst'], 'agent') === 'data-analyst-2')
	const fakeTeam = { id: 'team-x', name: '团队X', description: 'd', mode: 'parallel', members: [{ memberId: 'm1', name: '成员', systemPrompt: 's', stage: 1 }] }
	const cloned = helpers.cloneTeamToDraft(fakeTeam, ['team-x-copy'])
	assert('cloneTeamToDraft：复制团队草稿并自动避撞 ID', cloned.id === 'team-x-copy-2' && cloned.isNew === true && cloned.members.length === 1)
	const draft = helpers.teamToDraft(fakeTeam)
	assert('isTeamDraftDirty 对内嵌成员字段差异敏感', helpers.isTeamDraftDirty({ ...draft, members: [{ ...draft.members[0], systemPrompt: 'changed' }] }, draft) === true)
	const editorSrc = readFileSync(join(process.cwd(), 'src/client/editor.js'), 'utf8')
	const teamsSrc = readFileSync(join(process.cwd(), 'src/client/teams.js'), 'utf8')
	const panelSrc = readFileSync(join(process.cwd(), 'src/client/panel.js'), 'utf8')
	assert('4 处 scope UI 控件已从客户端移除', !editorSrc.includes('fieldScope') && !teamsSrc.includes('fieldScope') && !panelSrc.includes('starterScopeLabel') && !panelSrc.includes('settingsDefaultScope'))
	assert('Editor / TeamEditor 已接上 idTouched 自动填 ID', editorSrc.includes('idTouched') && teamsSrc.includes('idTouched') && editorSrc.includes('autoSlugifyName') && teamsSrc.includes('autoSlugifyName'))
}


// 12. Task6 TeamEditor 内嵌成员 CRUD / 目标阶段 / 删除阶段 静态门禁
{
	const helpersSrc2 = readFileSync(join(process.cwd(), 'src/client/helpers.js'), 'utf8')
	const helpers2 = new Function('getLang', helpersSrc2 + '\nreturn { deleteStageFromDraft }')(() => 'zh')
	const stageDraft = { mode: 'staged', members: [
		{ memberId: 'm1', stage: 1, name: 'A', systemPrompt: 'a' },
		{ memberId: 'm2', stage: 3, name: 'B', systemPrompt: 'b' },
	] }
	const stageRes = helpers2.deleteStageFromDraft(stageDraft, 2, 2, 3)
	assert('删除空阶段 2 后阶段 3 前移为 2 且 activeStage 被夹到合法值', stageRes.draft.members.find((m) => m.memberId === 'm2').stage === 2 && stageRes.activeStage === 2)
	const teamsSrc2 = readFileSync(join(process.cwd(), 'src/client/teams.js'), 'utf8')
	assert('TeamEditor 含删除阶段 / 新建成员 / 编辑成员 / 另存为子智能体按钮', teamsSrc2.includes('teamDeleteStage') && teamsSrc2.includes('teamNewMember') && teamsSrc2.includes('teamMemberEditBtn') && teamsSrc2.includes('teamMemberSaveAsPreset'))
	assert('TeamEditor 从池子添加成员时先 onLoadFullPreset(preset) 拉全量 systemPrompt', teamsSrc2.includes('onLoadFullPreset(preset)'))
	assert('TeamEditor 含 activeStage 与 af-roster-stage-active 高亮', teamsSrc2.includes('activeStage') && teamsSrc2.includes('af-roster-stage-active'))
	assert('TeamEditor 含 MemberEditorModal 组件', teamsSrc2.includes('function MemberEditorModal'))
}


// 13. Task7 Teams List parity & cloud gallery UX 静态门禁
{
	const panelSrc7 = readFileSync(join(process.cwd(), 'src/client/panel.js'), 'utf8')
	const teamsSrc7 = readFileSync(join(process.cwd(), 'src/client/teams.js'), 'utf8')
	assert('模板库入口按当前 Tab 上下文打开对应模板页', panelSrc7.includes("openStarterGallery(activeTab === 'teams' ? 'teams' : 'presets')"))
	assert('Teams 工具栏已移除从模板库导入团队专用按钮', !panelSrc7.includes("activeTab === 'teams' ? h(Button, {\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\tsmall: true, outline: true, disabled: busy,\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\tonClick: () => openStarterGallery('teams'),"))
	assert('排序与批量选择控件同时适用于预设与团队', panelSrc7.includes('state.usageSummary?.byTeam') && panelSrc7.includes("sortBy === 'mostUsed'") && panelSrc7.includes('activeVisibleIds'))
	assert('TeamRow 支持批量选择、使用次数与复制团队', teamsSrc7.includes('onToggleSelect') && teamsSrc7.includes('usageCount') && teamsSrc7.includes("icon: 'copy'") && teamsSrc7.includes('teamCloneBtn'))
	assert('STARTER_TOOLS_HIGH 已加入 shell 逻辑工具', /const STARTER_TOOLS_HIGH = \[[^\]]*'shell'/.test(panelSrc7))
	assert('团队模板预览与搜索读取内嵌成员字段', panelSrc7.includes('m.sourcePresetId') && panelSrc7.includes('m.roleInTeam') && panelSrc7.includes('m.tools'))
	assert('云端模板同步条与错误重试 UI 已接入', panelSrc7.includes('starterSyncTime') && panelSrc7.includes('onRefreshStarters') && panelSrc7.includes('starterCloudError') && panelSrc7.includes('starterRetry'))
	assert('模板预览提供立即导入按钮并清理旧自动补齐提示', panelSrc7.includes('starterImportNowBtn') && !panelSrc7.includes('starterTeamAutoFill') && !panelSrc7.includes('autoImportedPresets'))
	assert('工具兼容性降级给出非阻塞提示并校验 warnings.droppedTools', panelSrc7.includes('starterToolCompatWarning') && panelSrc7.includes('droppedTools'))
	assert('SettingsDialog 含云端模板源 URL 输入并保存', panelSrc7.includes('settingsTemplateSourceLabel') && panelSrc7.includes('templateSourceUrl'))
}

console.log('done')
