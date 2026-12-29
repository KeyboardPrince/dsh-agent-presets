# dsh-agent-presets

简体中文 | [English](README.en.md)

> DeepSeek Harness（DSH）子智能体预设与预设智能体团队插件：把常用子智能体和固定协作班子存成可复用模板，主会话一键派发、零重启热生效、无缝融入 DSH 原生「智能体团队」。

## 核心特性

- **纯本地内置模板库与内嵌团队**：随包内置 `templates/catalog.json`（24 套子智能体 + 8 套精选团队，全新安装仍为 0 预设，不自动灌入、零网络请求），带工具兼容层（逻辑 `shell` 按平台映射 `pwsh`/`bash`、别名映射、未知工具非阻塞降级），导入默认强制 `mcpMode: 'none'` 守住最小权限。团队成员为自包含内嵌快照，不再引用或污染子智能体列表。`/agent-presets` 升级为统一原生 Skill（含旧宿主降级命令），先检索已装与内置模板库，再出交互卡片或预览确认后落盘。

- **双核心极简工作台（子智能体｜预设团队）**：
  - **子智能体预设**：把系统提示词、指定模型、思考强度、工具白名单、MCP 白名单与 `.dsh/skills/*/SKILL.md` 本地技能封装成模板；
  - **预设智能体团队（Preset Teams）**：可视化双栏点选已有子智能体入队，支持同预设多开、队内分工、**同时并行**（最搭 DSH 原生智能体团队）与 **分阶段 1-2-3**，自动注入队友边界防止多智能体重复劳动或互相覆盖文件；
  - **引用完整性保护**：删除子智能体前提醒正在引用它的团队；修改预设 ID 自动级联同步全部团队，零断链；成员缺失或停用即时标黄提示。
- **内置模板库（24 套子智能体 + 8 套精选团队）**：按分类浏览、搜索、多选批量导入与「立即导入此模板」；纯本地离线秒开，支持工具兼容性降级；团队模板成员是自包含内嵌快照，导入不创建子智能体预设。
- **`/agent-presets <需求>` 统一 Skill 入口**：在聊天框直接敲行首或空白后的 `/agent-presets` 加需求（支持附带截图或文件），主会话先调用 `lookup_preset` 检索已装与内置模板库，命中模板出交互卡片一键导入，均未命中时明确说明并支持按需新建。
- **插件设置弹窗 & 使用热度管理**：右上角齿轮入口集中管理「主动派单」、按项目记住常用预设、新建默认模型/思考强度、自动压缩阈值（50%～90%）、时间感知开关、统计清零与本地目录一键复制；列表展示派发次数与 30 天未用提醒，支持按默认/最常用/最近使用排序，并支持勾选批量换模型与思考强度。
- **思考强度可视化与自动兼容降级**：模型下拉列表与字段下方直接展示各模型支持的思考强度档位；派发时若目标模型不支持预设档位，自动就近降级或剥离重试，不再因档位不匹配硬报错。
- **预设 MCP 白名单是运行时硬锁**：填写 `mcp` 后，白名单外的 `mcp__*` 工具在绑定该预设的 Agent 作用域里被 `tools.restrict` 从工具清单隐藏、被 `tools.guard` 在执行前拦截（看不见也调不动）；留空则不限制全局 MCP。
- **编辑器内置 Playground 试跑**：默认零 Token 输出编译后的精确执行计划（plugins / agentOptions / 渲染后提示词 / 体检结果）；可选实跑，默认只读沙箱会剥离写文件与终端工具并整段禁用 MCP。
- **严格 `.dsh/skills/*/SKILL.md` 技能挂载**：仅扫描项目级 `<workspace>/.dsh/skills/*/SKILL.md`（优先）与全局 `~/.dsh/skills/*/SKILL.md`（兜底），勾选后直接将 `SKILL.md` 正文与目录路径注入子智能体，改本地文件热同步生效。
- **轻量「主动派单」开关**：放在双 Tab 栏最右侧（默认关闭）；开启后主会话仅注入 3 条宿主未覆盖的路由偏好（复杂活主动分流、优先拉起匹配预设团队、原人 `send_message` 返工），并行/文件边界/任务板等协作规则完全交给 DSH 原生能力动态接管，不重复不冲突。
- **对话输入框快捷点将**：在聊天框左侧挂载一颗克制图标按钮，支持键盘导航（`↑/↓`/`Enter`/`Tab`/`Esc`）、按当前项目分别记住最近常用项、高亮「本项目」预设、展示能力与模型短徽章，底部内置「主动派单」迷你开关，点选自动填入召唤指令并聚焦（写框不可用时自动兜底复制到剪贴板）。
- **按需借壳注册、冷恢复边界与高级开关**：默认启动时不向宿主注册任何预设，保持 DSH 全局模式下拉框与「设置 → Agent 预设」清爽；派发时把渲染后定义与 MCP 锁规格原子固化至 `~/.dsh/agent-presets/.session-bindings.json`（双控 LRU），根会话打开时按需复苏该根下已派发过的子会话快照。**跨重启边界说明**：重启后若未经打开所属根会话直接冷开旧子会话，其临时预设键可能尚未注册；如确需跨重启直开冷子会话，可在「插件设置 → 高级」开启默认关闭的 **`keepPresetsRegisteredOnStartup`**（开启后启动期会同步复苏启用预设、历史变体与团队快照，代价是这些条目会出现在宿主模式列表中）。
- **DSH 0.4.0 分层默认挂载与真实遥测**：在 `>=0.4.0-rc.1` 宿主自动按分层挂载 `compaction` 隔离组（全局默认开、阈值 50%～90% 可调，关闭时整组不挂载且不含溢出自动恢复）、`dsh-tool-jobs`、`dsh-tool-subagent-control`（团队默认开、单人默认关，绝不重复挂载 `dsh-tool-agent-team`）、`dsh-agent-instructions`、`dsh-time-context`（默认关）及 `apply_patch`（随 `edit` 开启）。新建预设默认 `mcpMode: 'none'`（禁用全部 MCP）引导最小权限；工作区 `.dsh/presets` 不会静默覆盖全局同名预设且默认剥离 `extraPlugins`。遥测区分启动率与基于 `activation.result` 终态 `completed` 的真实任务完成率，并支持运行中 `timeoutMs` 中断护栏。
- **极简上下文开销 & 面板摘要正文分离**：主会话收敛为 4 个精简工具、系统提示词采用 8 预设 / 3 团队早折叠封顶策略（每轮固定字数直降 65%+）；管理面板列表页仅传轻量摘要，点进编辑/复制才按需拉取完整提示词（100 预设首次加载瘦身 86%+）。
- **零重启 Markdown 热存储（全局唯一）**：统一存储在 `~/.dsh/agent-presets`（`presets/*.md` & `teams/*.md`），原子写盘、回收站一键恢复、自包含团队 Pack 导入导出；团队内嵌成员自带完整 systemPrompt，无需依赖子智能体预设。
- **零第三方运行时依赖 & 全新安装 0 预装**：纯 Node.js 内置模块 + 宿主 React，不预装污染用户配置。

## 界面速览

| 子智能体列表（热度排序 & 主动派单） | 插件设置弹窗 |
| --- | --- |
| ![子智能体列表](docs/ui-list.png) | ![插件设置](docs/ui-settings.png) |

| 对话输入框快捷点将 | 模板库 · 精选子智能体 |
| --- | --- |
| ![对话输入框快捷点将](docs/ui-composer.png) | ![模板库子智能体](docs/ui-gallery.jpg) |

| 子智能体编辑器 | 模板库 · 预设团队 |
| --- | --- |
| ![子智能体编辑器](docs/ui-editor.png) | ![模板库预设团队](docs/ui-gallery-teams.png) |

![预设团队编辑器](docs/ui-team-editor.png)

## 主会话可用工具（收敛为 4 个，仅挂根 Agent，子 Agent 不挂）

| 工具名 | 作用 |
| --- | --- |
| `dispatch_preset_agent` | 按预设 ID 派发单个子智能体（支持并发、`task_label`、按次覆盖模型/思考、文件清单与验收标准） |
| `dispatch_preset_team` | 一键派发整个预设团队（并行全拉或按分阶段 `stage` + `handoff_summary` 推进，支持 `dry_run`） |
| `lookup_preset` | 只读查询预设或团队摘要（支持 `query`/`tag` 过滤）；传 `id` 读取完整系统提示词或团队成员详情 |
| `manage_presets` | 统一低频管理入口（即时热生效）：预设新建/修改/批量改/删除、团队增删改/成员维护、历史版本回滚与回收站恢复 |

## 开发与验证

```bash
# 重新构建浏览器面板产物 client.js（由 src/client/*.js 零依赖拼接）
node scripts/build-client.mjs

# 校验构建产物同步
node scripts/build-client.mjs --check

# 启动本地浅/深双主题预览壳（默认 http://127.0.0.1:4173）
node scripts/preview-panel.mjs

# 运行全部 15 个回归、性能门禁与 DSH UI 规范测试套件
node test/panel.test.mjs
node test/host.test.mjs
node test/store.test.mjs
node test/phase2.test.mjs
node test/phase3.test.mjs
node test/teams-skills.test.mjs
node test/hooks.test.mjs
node test/mcp-guard.test.mjs
node test/ui-spec.test.mjs
node test/perf-invariants.test.mjs
node test/cloud-starters.test.mjs
node test/batch-b.test.mjs
node test/action-card.test.mjs
node test/batch-c.test.mjs
node test/phase1-arch.test.mjs
```
