/**
 * 预设历史版本与回收站工具定义。
 *
 * @module
 */

import { summarizePreset } from './presets.js'

/**
 * 构造 preset_history 工具定义：查看预设历史版本、一键回滚、查看回收站并恢复误删预设。
 *
 * @param store - 文件存储实例（传统 cordis.patch.yml 模式下为 null）。
 */
export function buildPresetHistoryTool(store) {
	return {
		name: 'preset_history',
		description:
			'管理预设的历史版本与回收站（文件存储模式下可用）：查看某份预设的历史快照（list）、回滚到指定版本（rollback）、' +
			'列出回收站中的已删除预设（list_trash）以及恢复已删除预设（restore）。',
		parameters: {
			action: {
				type: 'string',
				required: true,
				enum: ['list', 'rollback', 'list_trash', 'restore'],
				description: '操作类型：list（查看预设历史）、rollback（回滚版本）、list_trash（查看回收站）、restore（恢复已删预设）。',
			},
			id: {
				type: 'string',
				description: '预设短 ID（action 为 list / rollback 时必填）。',
			},
			version_id: {
				type: 'string',
				description: '要回滚到的版本号（action 为 rollback 时必填，来自 list 返回）。',
			},
			trash_id: {
				type: 'string',
				description: '要恢复的回收站记录 ID（action 为 restore 时必填，来自 list_trash 返回）。',
			},
			overwrite: {
				type: 'boolean',
				description: 'action 为 restore 且同 ID 预设已存在时是否覆盖恢复，默认 false。',
			},
		},
		output: {
			schema: { type: 'object' },
			render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
		},
		isConcurrencySafe: () => false,
		async execute(args) {
			if (!store) {
				return {
					ok: false,
					code: 'unsupported_mode',
					message: '当前运行在传统 cordis.patch.yml 配置模式，历史版本与回收站需要启用文件存储模式（storageMode: "files"）。',
				}
			}
			try {
				if (args.action === 'list') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					if (id === '') return { ok: false, code: 'invalid_id', message: 'list 需要提供非空预设 id。' }
					const versions = store.listHistory(id)
					return { ok: true, id, count: versions.length, versions }
				}
				if (args.action === 'rollback') {
					const id = typeof args.id === 'string' ? args.id.trim() : ''
					const versionId = typeof args.version_id === 'string' ? args.version_id.trim() : ''
					if (id === '' || versionId === '') {
						return { ok: false, code: 'invalid_args', message: 'rollback 需要同时提供 id 与 version_id。' }
					}
					const restored = await store.rollback(id, versionId)
					return {
						ok: true,
						action: 'rolled_back',
						preset: summarizePreset(restored, store.getMeta(restored.id)),
						message: `已将预设「${restored.name}」（${restored.id}）回滚至版本 ${versionId}，已热生效。`,
					}
				}
				if (args.action === 'list_trash') {
					const items = store.listTrash()
					return { ok: true, count: items.length, items }
				}
				if (args.action === 'restore') {
					const trashId = typeof args.trash_id === 'string' ? args.trash_id.trim() : ''
					if (trashId === '') return { ok: false, code: 'invalid_args', message: 'restore 需要提供 trash_id。' }
					const restored = await store.restoreTrash(trashId, { overwrite: args.overwrite === true })
					if (restored && restored.kind === 'team') {
						return {
							ok: true,
							action: 'restored',
							kind: 'team',
							team: restored.team,
							message: `已从回收站恢复预设团队「${restored.team.name}」（${restored.team.id}），已热生效。`,
						}
					}
					return {
						ok: true,
						action: 'restored',
						kind: 'preset',
						preset: summarizePreset(restored, store.getMeta(restored.id)),
						message: `已从回收站恢复预设「${restored.name}」（${restored.id}），已热生效。`,
					}
				}
				return { ok: false, code: 'invalid_action', message: `不支持的 action：${args.action}` }
			} catch (error) {
				return { ok: false, code: 'history_failed', message: String(error?.message ?? error) }
			}
		},
	}
}
