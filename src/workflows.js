/**
 * 多智能体编排剧本（Workflow / Playbook Presets）。
 *
 * 允许把常用的多阶段协作流程（串行依赖 + 阶段内并行扇出）存为可复用的 DAG 剧本，
 * 自动完成依赖拓扑排序与成环检测，复用原生 `dispatch_preset_agent` 与 Agent Teams 执行，
 * 绝不引入第二套子智能体运行时。
 *
 * @module dsh-agent-presets/workflows
 */

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { renderTemplate } from './template.js'

const WORKFLOWS_FILE = '_workflows.json'
const ID_PATTERN = /^[a-z][a-z0-9-]*$/

/**
 * 校验单个工作流剧本（含阶段依赖存在性与有向无环图检测）。
 *
 * @param raw - 原始工作流对象。
 * @returns `{ value }` 或 `{ issues }`。
 */
export function validateWorkflow(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { issues: [{ message: '工作流必须是对象' }] }
	}
	const issues = []
	const id = typeof raw.id === 'string' ? raw.id.trim() : ''
	const name = typeof raw.name === 'string' ? raw.name.trim() : ''
	const description = typeof raw.description === 'string' ? raw.description.trim() : ''
	if (!ID_PATTERN.test(id)) issues.push({ message: `工作流 id ${JSON.stringify(raw.id)} 必须匹配 ${ID_PATTERN}` })
	if (name === '') issues.push({ message: '工作流 name 必须是非空字符串' })
	if (description === '') issues.push({ message: '工作流 description 必须是非空字符串' })

	if (!Array.isArray(raw.stages) || raw.stages.length === 0) {
		issues.push({ message: '工作流 stages 必须是非空阶段数组' })
		return { issues }
	}

	const stages = []
	const stageIds = new Set()
	for (let i = 0; i < raw.stages.length; i++) {
		const s = raw.stages[i]
		const at = `阶段 ${i + 1}`
		if (!s || typeof s !== 'object' || Array.isArray(s)) {
			issues.push({ message: `${at}必须是对象` })
			continue
		}
		const sid = typeof s.id === 'string' ? s.id.trim() : ''
		if (!ID_PATTERN.test(sid)) {
			issues.push({ message: `${at}的 id ${JSON.stringify(s.id)} 必须匹配 ${ID_PATTERN}` })
			continue
		}
		if (stageIds.has(sid)) {
			issues.push({ message: `工作流中存在重复阶段 id：${sid}` })
			continue
		}
		stageIds.add(sid)

		const rawPresets = Array.isArray(s.presets)
			? s.presets
			: (typeof s.preset === 'string' ? [s.preset] : [])
		const presets = [...new Set(rawPresets.filter((p) => typeof p === 'string').map((p) => p.trim()).filter(Boolean))]
		if (presets.length === 0) {
			issues.push({ message: `阶段 ${sid} 必须指定至少一个预设 ID（presets）` })
		}
		const goal = typeof s.goal === 'string' ? s.goal.trim() : ''
		if (goal === '') {
			issues.push({ message: `阶段 ${sid} 必须写明阶段目标（goal）` })
		}
		const dependsOn = Array.isArray(s.dependsOn)
			? [...new Set(s.dependsOn.filter((d) => typeof d === 'string').map((d) => d.trim()).filter(Boolean))]
			: []
		const cleanStage = {
			id: sid,
			presets,
			goal,
			parallel: s.parallel === true || presets.length > 1,
		}
		if (dependsOn.length > 0) cleanStage.dependsOn = dependsOn
		stages.push(cleanStage)
	}

	// 检查依赖引用存在性
	for (const stage of stages) {
		for (const dep of stage.dependsOn ?? []) {
			if (!stageIds.has(dep)) {
				issues.push({ message: `阶段 ${stage.id} 依赖了不存在的阶段 ${JSON.stringify(dep)}` })
			}
			if (dep === stage.id) {
				issues.push({ message: `阶段 ${stage.id} 不能依赖自己` })
			}
		}
	}

	// DFS 环检测
	if (issues.length === 0) {
		const stageMap = new Map(stages.map((s) => [s.id, s]))
		const state = new Map() // 0/undefined=unvisited, 1=visiting, 2=visited
		const dfs = (sid) => {
			const cur = state.get(sid)
			if (cur === 1) return true
			if (cur === 2) return false
			state.set(sid, 1)
			const st = stageMap.get(sid)
			for (const dep of st?.dependsOn ?? []) {
				if (dfs(dep)) return true
			}
			state.set(sid, 2)
			return false
		}
		for (const st of stages) {
			if (dfs(st.id)) {
				issues.push({ message: `工作流 ${id} 的阶段依赖存在循环引用（检测到环）` })
				break
			}
		}
	}

	if (issues.length > 0) return { issues }
	return {
		value: {
			id,
			name,
			description,
			enabled: raw.enabled !== false,
			stages,
		},
	}
}

/**
 * 将工作流编译为按拓扑波次（Waves）分组的执行计划。
 *
 * 每一波内的所有阶段彼此无依赖，可在同一批次并发派发；下一波等待前置波次完成。
 */
export function buildWorkflowExecutionPlan(workflow, allPresets, overallGoal, vars = {}) {
	const presetMap = new Map((allPresets || []).map((p) => [p.id, p]))
	const missingPresets = []
	const disabledPresets = []
	for (const stage of workflow.stages) {
		for (const pid of stage.presets) {
			const found = presetMap.get(pid)
			if (!found) missingPresets.push(pid)
			else if (found.enabled === false) disabledPresets.push(pid)
		}
	}
	if (missingPresets.length > 0 || disabledPresets.length > 0) {
		const parts = []
		if (missingPresets.length > 0) parts.push(`找不到预设：${[...new Set(missingPresets)].join(', ')}`)
		if (disabledPresets.length > 0) parts.push(`预设已停用：${[...new Set(disabledPresets)].join(', ')}`)
		return { ok: false, code: 'workflow_presets_unavailable', message: parts.join('；') }
	}

	// 按入度分层（Kahn 算法）计算可执行波次
	const remaining = new Map(workflow.stages.map((s) => [s.id, s]))
	const completed = new Set()
	const waves = []
	while (remaining.size > 0) {
		const ready = []
		for (const stage of remaining.values()) {
			const deps = stage.dependsOn ?? []
			if (deps.every((d) => completed.has(d))) ready.push(stage)
		}
		if (ready.length === 0) {
			return { ok: false, code: 'workflow_cycle', message: '工作流依赖无法拓扑排序（存在环）。' }
		}
		const waveNum = waves.length + 1
		waves.push({
			wave: waveNum,
			stages: ready.map((stage) => {
				const renderedGoal = renderTemplate(stage.goal, vars).text
				return {
					stageId: stage.id,
					dependsOn: stage.dependsOn ?? [],
					parallel: stage.parallel,
					goal: renderedGoal,
					dispatches: stage.presets.map((pid) => {
						const p = presetMap.get(pid)
						return {
							preset_id: pid,
							task_label: `${p.name} · ${workflow.id}/${stage.id}`,
							task_scope: [
								overallGoal ? `总体目标：${overallGoal}` : '',
								`当前阶段（${stage.id}）：${renderedGoal}`,
							].filter(Boolean).join('\n'),
						}
					}),
				}
			}),
		})
		for (const s of ready) {
			remaining.delete(s.id)
			completed.add(s.id)
		}
	}

	return {
		ok: true,
		workflow: { id: workflow.id, name: workflow.name, description: workflow.description },
		totalWaves: waves.length,
		waves,
	}
}

/**
 * 创建工作流持久化存储（文件模式下写 `<dir>/_workflows.json`，无目录时纯内存）。
 */
export function createWorkflowStore(options = {}) {
	const filePath = typeof options.dir === 'string' && options.dir !== ''
		? join(options.dir, WORKFLOWS_FILE)
		: null
	let workflows = []
	let enabledCache = []
	let version = 0
	const refreshDerived = () => {
		enabledCache = workflows.filter((w) => w.enabled !== false)
		version++
	}
	load()

	function load() {
		if (!filePath || !existsSync(filePath)) {
			workflows = []
			refreshDerived()
			return
		}
		try {
			const raw = JSON.parse(readFileSync(filePath, 'utf8'))
			if (!Array.isArray(raw)) { workflows = []; refreshDerived(); return }
			const accepted = []
			const seen = new Set()
			for (const item of raw) {
				const res = validateWorkflow(item)
				if (!res.issues && !seen.has(res.value.id)) {
					seen.add(res.value.id)
					accepted.push(res.value)
				}
			}
			workflows = accepted
		} catch {
			workflows = []
		}
		refreshDerived()
	}

	function persist() {
		if (!filePath) return
		mkdirSync(dirname(filePath), { recursive: true })
		const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.tmp`
		writeFileSync(tmp, JSON.stringify(workflows, null, 2) + '\n', 'utf8')
		try {
			renameSync(tmp, filePath)
		} catch (err) {
			try { unlinkSync(tmp) } catch { /* ignore */ }
			throw err
		}
	}

	return {
		list: () => workflows.slice(),
		listEnabled: () => enabledCache,
		getVersion: () => version,
		get: (id) => workflows.find((w) => w.id === id),
		upsert(raw, { overwrite = false } = {}) {
			const validated = validateWorkflow(raw)
			if (validated.issues) throw new Error(validated.issues.map((i) => i.message).join('；'))
			const wf = validated.value
			const idx = workflows.findIndex((w) => w.id === wf.id)
			if (idx >= 0 && !overwrite) {
				throw new Error(`工作流 ${wf.id} 已存在；如需更新请传 overwrite: true。`)
			}
			const next = workflows.slice()
			if (idx >= 0) next[idx] = wf
			else next.push(wf)
			workflows = next
			refreshDerived()
			persist()
			return { action: idx >= 0 ? 'updated' : 'created', workflow: wf }
		},
		remove(id) {
			const idx = workflows.findIndex((w) => w.id === id)
			if (idx < 0) throw new Error(`找不到工作流：${id}`)
			const removed = workflows[idx]
			workflows = workflows.filter((w) => w.id !== id)
			refreshDerived()
			persist()
			return removed
		},
	}
}
