# Agent Foundry（智能体工坊）

预定义子智能体（Preset Subagents）插件。把子智能体的静态设定——完整系统提示词、指定模型、工具白名单——存成可复用的模板；主会话模型派活时只传 `preset_id` + 本次任务范围，不再临时编写大段提示词。

## 工作原理

- **预设 = 官方 agent preset**。每个启用的预设通过 `agentPresets.register()` 注册为真正的智能体预设：`@deepseek-ai/dsh-persona` 行承载完整系统提示词（`complete: true`），工具行按白名单挂载官方工具插件。派发的子智能体拥有独立的预设组合，进入原生子智能体树。
- **派发 = 原生 spawn 后端**。`dispatch_preset_agent` 内部调用 `subagents.startActivation({ provider: 'spawn', agentPreset, agentOptions })`，立即返回子智能体名称与 Session ID，不阻塞主会话；完成通知自动送达，`send_message`、`wait_agent`、Agent Teams 全部无缝可用。
- **发现 = 系统提示词钩子**。`systemPrompt.section()` 只注入精简清单（id / name / description / 工具权限摘要），完整 systemPrompt 不进主会话上下文。
- **持久化 = 插件 Config**。预设存在 profile 的 `cordis.patch.yml`，随升级保留；面板每次保存走 `configEditor`，保存后插件自动重启并重建预设注册。

## 图形化管理

侧边栏「智能体工坊」入口打开管理面板：新建、编辑、删除、启用/停用预设。

## 编排模式

在面板顶部开启后，**当前主会话模型担任 Orchestrator（大管家）**：专注规划拆单、同一批次并行派发预设子智能体、遇到补充要求或返工优先用 `send_message` 续派原执行者，最后检查失败、矛盾与遗漏并汇总验收。简单任务不需要强行编排。

当会话同时开启官方「智能体团队（Agent Teams）」时，编排模式会自动感知并协同共享任务板（`team_task_*`）管理依赖与修改范围，避免两套工作流互相打架。

执行模型仍由每个预设自己的 `model` 决定，留空则继承主会话模型。该模式只复用原生 `dispatch_preset_agent`、`send_message`、`wait_agent` 与 Agent Teams，不引入第二套运行时。

## 工具

- `dispatch_preset_agent(preset_id, task_scope, context?)`：派发预设子智能体。子智能体是空白上下文，任务必须自包含。
- `save_preset_agent(id, name, description, system_prompt, ...)`：让主会话帮用户新建或修改预设子智能体（默认不覆盖已有 ID，也不提供删除权限），保存后立即生效。

## 已知边界

- 仅支持 `spawn`（空白上下文）。`subagent_fork` 后端不支持挂载独立预设（官方限制），故未提供。
- 工具白名单按官方插件行挂载：glob/grep 由同一插件提供，勾选任意一个两者都可用。
- 启用的预设会出现在「新会话」的智能体预设选择器里（官方注册表没有隐藏字段），这是注册机制的正常副作用。
