/**
 * 多智能体编排剧本（Workflow / Playbook）工具定义。
 *
 * @module
 */

import { dispatchSingleActivation } from '../utils.js'
import { buildWorkflowExecutionPlan } from '../workflows.js'
import { asPresetReader } from './presets.js'
import { compileDispatchTask } from './dispatch.js'

/**
 * 构造 preset_workflow 工具定义：管理并执行多智能体编排剧本（Workflow / Playbook）。
 *
 * @param ctx - 插件上下文。
 * @param workflowStore - 工作流存储实例。
 * @param presetsOrGetter - 预设清单或读取函数。
 * @param telemetry - 可选遥测记录器。
 */
export function buildWorkflowTool(ctx, workflowStore, presetsOrGetter, telemetry) {
	const readPresets = asPresetReader(presetsOrGetter)
	return {
		name: 'preset_workflow',
		description:
			'管理与运行可复用的多智能体编排剧本（Workflow / Playbook）：查看全部剧本（list）、读取详情（get）、保存新剧本（save）、删除剧本（delete）、' +
			'以及按目标编译拓扑波次执行计划（plan，可选 launch_first_wave: true 立即并行派发第一波子智能体）。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'get', 'save', 'delete', 'plan'],
				description: '操作类型：list / get / save / delete / plan。',
			},
			id: {
				type: 'string',
				description: '工作流 ID（get / delete / plan 时必填；save 时也可放在 workflow.id）。',
			},
			workflow: {
				type: 'object',
				properties: {
					id: { type: 'string' },
					name: { type: 'string' },
					description: { type: 'string' },
					enabled: { type: 'boolean' },
					stages: {
						type: 'array',
						minItems: 1,
						items: {
							type: 'object',
							properties: {
								id: { type: 'string' },
								presets: { type: 'array', minItems: 1, items: { type: 'string' } },
								goal: { type: 'string' },
								dependsOn: { type: 'array', items: { type: 'string' } },
								parallel: { type: 'boolean' },
							},
							required: ['id', 'presets', 'goal'],
						},
					},
				},
				required: ['id', 'name', 'description', 'stages'],
				description: 'action 为 save 时要保存的工作流定义（含 stages DAG 阶段）。',
			},
			overwrite: {
				type: 'boolean',
				description: 'action 为 save 且同 ID 已存在时是否覆盖，默认 false。',
			},
			goal: {
				type: 'string',
				description: 'action 为 plan 时的总体任务目标，会注入到每个阶段的派发指令中。',
			},
			vars: {
				type: 'object',
				additionalProperties: { type: 'string' },
				description: 'action 为 plan 时传递给阶段目标与预设模板的变量键值表。',
			},
			launch_first_wave: {
				type: 'boolean',
				description: 'action 为 plan 时是否立即并行派发第 1 波全部子智能体，默认 false（仅输出执行计划）。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args, exec) {
			try {
				if (args.action === 'list') {
					const list = workflowStore.list()
					return { ok: true, count: list.length, workflows: list }
				}
				if (args.action === 'get') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const wf = workflowStore.get(id)
					if (!wf) return { ok: false, code: 'workflow_not_found', message: `找不到工作流 ${JSON.stringify(id)}。` }
					return { ok: true, workflow: wf }
				}
				if (args.action === 'save') {
					if (!args.workflow) return { ok: false, code: 'invalid_workflow', message: 'save 需要提供 workflow 对象。' }
					const res = workflowStore.upsert(args.workflow, { overwrite: args.overwrite === true })
					return {
						ok: true,
						...res,
						message: `已保存多智能体工作流「${res.workflow.name}」（${res.workflow.id}），共 ${res.workflow.stages.length} 个阶段。`,
					}
				}
				if (args.action === 'delete') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const removed = workflowStore.remove(id)
					return { ok: true, action: 'deleted', id: removed.id, message: `已删除工作流「${removed.name}」（${removed.id}）。` }
				}
				if (args.action === 'plan') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const wf = workflowStore.get(id)
					if (!wf) return { ok: false, code: 'workflow_not_found', message: `找不到工作流 ${JSON.stringify(id)}。` }
					const allPresets = readPresets()
					const plan = buildWorkflowExecutionPlan(wf, allPresets, args.goal || '', args.vars || {})
					if (!plan.ok) return plan
					if (args.launch_first_wave !== true) {
						return {
							...plan,
							message: `已生成 ${plan.totalWaves} 个波次的执行计划；可按波次并行调用 dispatch_preset_agent，或重调并传 launch_first_wave: true 立即启动第 1 波。`,
						}
					}
					const firstWave = plan.waves[0]
					const dispatchList = firstWave ? firstWave.stages.flatMap((s) => s.dispatches) : []
					const launched = await Promise.all(dispatchList.map(async (item) => {
						const preset = allPresets.find((p) => p.id === item.preset_id)
						const compiled = compileDispatchTask(preset, {
							task_scope: item.task_scope,
							task_label: item.task_label,
							vars: args.vars,
						})
						if (!compiled.ok) return { preset_id: item.preset_id, ok: false, message: compiled.message }
						const result = await dispatchSingleActivation(ctx, telemetry, preset, compiled, {
							exec,
							taskPreview: item.task_scope,
						})
						return { preset_id: item.preset_id, ...result }
					}))
					return {
						...plan,
						launchedFirstWave: launched,
						message: `已并行启动第 1 波 ${launched.filter((x) => x.ok).length}/${launched.length} 个子智能体；待其完成后继续按后续波次派发。`,
					}
				}
				return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			} catch (error) {
				return { ok: false, code: 'workflow_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
