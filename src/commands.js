/**
 * 旧宿主降级斜杠命令：`/agent-presets <需求>`。
 *
 * 当宿主不提供 `skills` 服务或原生 Skill provider 注册失败时作为降级入口启用；
 * 与 `src/skill-entry.js` 复用同一份工作流与专家级编写标准。
 *
 * @module dsh-agent-presets/commands
 */

import { randomUUID } from 'node:crypto'
import { AGENT_PRESETS_SKILL_NAME, EXPERT_WRITING_STANDARDS, buildAgentPresetsWorkflowText } from './skill-entry.js'

const USAGE = '用法：/agent-presets <需求描述>（可查模板、一键导入或新建预设/团队；例：/agent-presets 只读前端性能排查助手）'

function makeUserMessage(text, attachments = []) {
	const blocks = Array.isArray(attachments) && attachments.length > 0
		? [...attachments, { type: 'text', text }]
		: [{ type: 'text', text }]
	return Object.freeze({
		id: randomUUID(),
		role: 'user',
		content: Object.freeze(blocks),
		source: Object.freeze({ kind: 'user' }),
	})
}

function formatExistingContext(existingPresets, existingTeams) {
	const presetList = existingPresets.length > 0
		? existingPresets.slice(0, 24).map((p) => `${p.id}（${p.name}）`).join('、')
		: '（当前暂无预设）'
	const teamList = existingTeams.length > 0
		? existingTeams.slice(0, 12).map((tm) => `${tm.id}（${tm.name}）`).join('、')
		: '（当前暂无团队）'
	return [
		`【已有子智能体（仅用于单个预设 ID 冲突参考；建团队成员一律内嵌，不要复用）】\n${presetList}`,
		`【已有团队（避免 ID 冲突）】\n${teamList}`,
	].join('\n')
}

export function buildActionCardPresetPrompt(requirement, existingPresets, existingTeams) {
	return [
		buildAgentPresetsWorkflowText({ hasActionCards: true }),
		'',
		`【用户需求】\n${requirement}`,
		'',
		formatExistingContext(existingPresets, existingTeams),
	].join('\n')
}

export function buildUnifiedPresetPrompt(requirement, existingPresets, existingTeams) {
	return [
		buildAgentPresetsWorkflowText({ hasActionCards: false }),
		'',
		`【用户需求】\n${requirement}`,
		'',
		formatExistingContext(existingPresets, existingTeams),
	].join('\n')
}

export { EXPERT_WRITING_STANDARDS }

/**
 * 向 DSH `commands` 服务注册降级斜杠命令 `/agent-presets`。
 *
 * @param commands - `ctx.commands` 服务实例。
 * @param deps - `{ readPresets, readTeams, hasActionCards?: () => boolean, logger?: object }`
 * @returns 注销已注册命令的清理函数。
 */
export function registerPresetCommands(commands, deps) {
	if (!commands || typeof commands.register !== 'function') return () => {}

	try {
		const off = commands.register({
			definitionId: `dsh-agent-presets:${AGENT_PRESETS_SKILL_NAME}`,
			name: AGENT_PRESETS_SKILL_NAME,
			description: '查找、导入或新建子智能体预设与预设团队（原生 Skill 不可用时的降级入口）',
			input: { hint: '<需求描述，如：只读性能排查助手 / 前后端联调团队>', attachments: true },
			handler: (invocation) => {
				const raw = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim() : ''
				if (!raw) return { kind: 'error', text: USAGE }
				const agent = invocation?.agent
				if (!agent || typeof agent.followup !== 'function') {
					return {
						kind: 'error',
						text: '当前会话不支持自动触发模型回合，请直接把需求发给主会话。',
					}
				}
				const presets = typeof deps?.readPresets === 'function' ? deps.readPresets() : []
				const teams = typeof deps?.readTeams === 'function' ? deps.readTeams() : []
				const useActionCards = typeof deps?.hasActionCards === 'function' && deps.hasActionCards() === true
				const promptText = useActionCards
					? buildActionCardPresetPrompt(raw, presets, teams)
					: buildUnifiedPresetPrompt(raw, presets, teams)
				agent.followup(makeUserMessage(promptText, invocation.attachments))
				return { kind: 'success', text: `已交给主会话处理预设需求：${raw}` }
			},
		})
		return typeof off === 'function' ? off : () => {}
	} catch (error) {
		deps?.logger?.warn?.(`agent-presets: 注册降级斜杠命令 /agent-presets 失败（已忽略）：${String(error?.message ?? error)}`)
		return () => {}
	}
}
