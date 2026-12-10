# Agent Presets（智能体预设）

预定义子智能体（Preset Subagents）插件。把子智能体的静态设定——完整系统提示词、指定模型、工具白名单——存成可复用的模板；主会话模型派活时只传 `preset_id` + 本次任务范围，不再临时编写大段提示词。

## 界面

| 预设列表 | 新建 / 编辑预设 |
|---|---|
| ![预设列表](docs/panel-list.png) | ![编辑预设](docs/panel-edit.png) |

## 安装

需要 DeepSeek Harness `>=0.2.2-rc.5 <0.3.0`、Node.js 22+。三种装法任选。

### 方式一：npm 包名（推荐）

包名 `dsh-agent-presets`。在 DSH 侧栏「插件」页点 **Add plugin** 填入这个包名，或用 CLI（`dsh plugin` 把参数转发给 profile 目录里的 pnpm）：

```sh
dsh plugin --profile <你的 profile 名> add dsh-agent-presets
```

### 方式二：Git 仓库

在 DSH 侧栏「插件」页点 **Add plugin**，填 Git 地址；或用 CLI：

```sh
dsh plugin --profile <你的 profile 名> add github:KeyboardPrince/dsh-agent-presets
```

想锁定版本就钉住 commit：`github:KeyboardPrince/dsh-agent-presets#<40 位 sha>`。

### 方式三：本地目录（开发改代码用）

```sh
git clone https://github.com/KeyboardPrince/dsh-agent-presets.git
dsh plugin --profile <你的 profile 名> add ./dsh-agent-presets
```

装完 DSH 会自动把包名追加进该 profile 的 `dsh.profile.bundles`。没有 HMR 时需要重启 DSH 才生效。

### 验证装好了

侧边栏出现「智能体预设」入口，点开是**空的**管理面板——插件不内置任何预设，装完是干净的。点右上角「新建预设」建第一个，然后在会话里说一句「用 <预设 id> 做 xxx」，主会话就会调 `dispatch_preset_agent` 派发。

预设数据存在 profile 的 `cordis.patch.yml` 里，不在插件仓库中。

## 开发

```sh
npm test    # 193 项断言，不需要装依赖
```

零第三方依赖，纯 Node.js 内置模块跑测试。


## 工作原理

- **预设 = 官方 agent preset**。每个启用的预设通过 `agentPresets.register()` 注册为真正的智能体预设：`@deepseek-ai/dsh-persona` 行承载完整系统提示词（`complete: true`），工具行按白名单挂载官方工具插件。派发的子智能体拥有独立的预设组合，进入原生子智能体树。
- **派发 = 原生 spawn 后端**。`dispatch_preset_agent` 内部调用 `subagents.startActivation({ provider: 'spawn', agentPreset, agentOptions })`，立即返回子智能体名称与 Session ID，不阻塞主会话；完成通知自动送达，`send_message`、`wait_agent`、Agent Teams 全部无缝可用。
- **发现 = 系统提示词钩子**。`systemPrompt.section()` 只注入精简清单（id / name / description / 工具权限摘要），完整 systemPrompt 不进主会话上下文。
- **持久化 = 零重启分层 Markdown 热存储**。默认在 profile 的 `agent-presets/*.md`（以及可选的项目级 `<workspace>/.dsh/presets/*.md`）采用 YAML Frontmatter + Markdown 正文存储，一份预设一个文件，可直接进 Git 协作。首次启动自动从旧版 `cordis.patch.yml` 无感迁移；增删改走原子写盘 + 写后读回校验 + `HotPresetRegistrar` 增量热同步，**不再触发插件重启**，覆盖前自动写入 `.history/`、删除移入 `.trash/` 支持一键回滚与恢复。也可通过 `storageMode: "config"` 回退传统 YAML 模式。

## 图形化管理

侧边栏「智能体预设」入口打开管理面板：新建、编辑、删除、启用/停用预设。

**批量操作**：平时列表不显示复选框。点「预设列表」标题行右侧的图标按钮进入选择模式后，标题左侧出现全选框（部分选中显示半选横线），每行行首出现复选框，勾选后该行有底色。选中任意预设后列表上方出现批量条：左侧说明选中数，右侧是「启用 / 停用 / 删除图标 / 退出批量」。批量动作一次请求只写一次配置，插件只重启一次；批量删除需要二次确认。批量动作成功后自动清空选择；再点一次图标按钮退出选择模式，复选框收起，列表回到干净状态。

行尾的删除是图标按钮，点一下进入确认态（危险色对勾 + 叉），按 Esc 取消。

**搜索**：列表标题行中间有搜索框，按 ID / 名称 / 用途说明 / 工具名过滤，大小写不敏感。搜索后「全选」只作用于当前看得见的行，被滤掉的行不会被批量操作波及；搜不到时给一句话和「清空搜索」按钮。

## 编排模式

在面板顶部开启后，**当前主会话模型担任 Orchestrator（大管家）**：专注规划拆单、同一批次并行派发预设子智能体、遇到补充要求或返工优先用 `send_message` 续派原执行者，最后检查失败、矛盾与遗漏并汇总验收。简单任务不需要强行编排。

当会话同时开启官方「智能体团队（Agent Teams）」时，编排模式会自动感知并协同共享任务板（`team_task_*`）管理依赖与修改范围，避免两套工作流互相打架。

执行模型仍由每个预设自己的 `model` 决定，留空则继承主会话模型。该模式只复用原生 `dispatch_preset_agent`、`send_message`、`wait_agent` 与 Agent Teams，不引入第二套运行时。

## 工具

- `dispatch_preset_agent(preset_id, task_scope, context?, task_label?, model_override?, reasoning_effort_override?, files?, acceptance_criteria?, vars?)`：派发预设子智能体。支持自定义并行任务名、按次临时覆盖模型或思考强度、附带重点文件与验收标准，以及替换 `{{var}}` / `{{var|default}}` 模板变量并自动附带预设交付契约。子智能体是空白上下文，任务必须自包含。
- `list_preset_agents(query?, tag?, include_disabled?)`：只读检索全部预设摘要（含已停用预设、模型、思考强度与标签，不返回完整系统提示词）。
- `get_preset_agent(id)`：只读获取单个预设的完整配置（含完整 `system_prompt`），用于审查、调优或排错。
- `save_preset_agent(id, name?, description?, system_prompt?, tools?, model?, reasoning_effort?, runtime_context?, persona_mode?, tags?, enabled?, overwrite?)`：让主会话帮用户新建或修改预设子智能体（默认不覆盖已有 ID），保存后立即生效。
- `patch_preset_agents(ids? | match_tag? | all?, enabled?, model?, reasoning_effort?, runtime_context?, persona_mode?, add_tools?, remove_tools?, add_tags?, remove_tags?)`：批量局部修改多份预设的指定字段（无需重发系统提示词），一次写入生效。
- `delete_preset_agent(id)`：按用户明确要求删除预设子智能体（文件存储模式下移入回收站，可用 `preset_history` 恢复；只是暂时不用请把 `enabled` 设为 false）。
- `preset_history(action, id?, version_id?, trash_id?, overwrite?)`：在文件存储模式下查看预设历史版本快照（`list`）、一键回滚（`rollback`）、查看回收站（`list_trash`）以及恢复已删除预设（`restore`）。
- `save_preset_agents(presets[])`：一次保存多份预设，整批校验、整批失败，只写一次配置（统一支持 `snake_case`，并兼容旧 `camelCase`）。批量导入或整批重写提示词用它。

## 已知边界

- 仅支持 `spawn`（空白上下文）。`subagent_fork` 后端不支持挂载独立预设（官方限制），故未提供。
- 工具白名单按官方插件行挂载：glob/grep 由同一插件提供，勾选任意一个两者都可用。
- **写操作会让当前步骤的工具全部失效**（实测，不是插件 bug）。保存或删除会写配置 → 插件重启 → 工具重新注册成新对象；宿主按「注册对象身份」校验当前步骤手里的工具表（`dsh-tools` 的 `resolve()` 只认 `===` 同一个注册），同一步骤里之后调用保存、删除、派发都报 `unknown tool`，等多久都不恢复，换一个步骤才恢复。绕法：一个步骤里只做一次写操作，批量用 `save_preset_agents`。
- 工具注册失败（撞名等）只记 warning，不再冒泡：冒泡会让整个插件 FAILED，连派发工具都一起没了。
- **写配置后会写后对账**：`writePresets` 写完拿磁盘上实际落地的值和意图值比一遍（`configEditor.configuration()` 读回），不一致就报错而不是静默返回成功。实测出现过「工具返回成功、配置却没变」，静默成功比失败更危险。读不到落地值时跳过对账，不误报。
- 启用的预设会出现在「新会话」的智能体预设选择器里（官方注册表没有隐藏字段），这是注册机制的正常副作用。
