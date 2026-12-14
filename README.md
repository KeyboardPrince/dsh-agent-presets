# dsh-agent-presets

> DeepSeek Harness（DSH）子智能体预设与预设智能体团队插件：把常用子智能体和固定协作班子存成可复用模板，主会话一键派发、零重启热生效、无缝融入 DSH 原生「智能体团队」。

## 核心特性

- **双核心极简工作台（子智能体｜预设团队）**：
  - **子智能体预设**：把系统提示词、指定模型、思考强度、工具白名单、MCP 白名单与 `.dsh/skills/*/SKILL.md` 本地技能封装成模板；
  - **预设智能体团队（Preset Teams）**：可视化双栏点选已有子智能体入队，支持同预设多开、队内分工、**同时并行**（最搭 DSH 原生智能体团队）与 **分阶段 1-2-3**，自动注入队友边界防止多智能体重复劳动或互相覆盖文件；
  - **引用完整性保护**：删除子智能体前提醒正在引用它的团队；修改预设 ID 自动级联同步全部团队，零断链；成员缺失或停用即时标黄提示。
- **官方模板库（24 套子智能体 + 8 套精选团队）**：按分类浏览、搜索、多选批量导入，可选落盘到全局或当前项目；导入团队时自动补齐缺失的成员预设、已有预设直接复用，导入后团队健康状态 100% 为 healthy。
- **预设 MCP 白名单是运行时硬锁**：填写 `mcp` 后，白名单外的 `mcp__*` 工具在绑定该预设的 Agent 作用域里被 `tools.restrict` 从工具清单隐藏、被 `tools.guard` 在执行前拦截（看不见也调不动）；留空则不限制全局 MCP。
- **编辑器内置 Playground 试跑**：默认零 Token 输出编译后的精确执行计划（plugins / agentOptions / 渲染后提示词 / 体检结果）；可选实跑，默认只读沙箱会剥离写文件与终端工具并整段禁用 MCP。
- **严格 `.dsh/skills/*/SKILL.md` 技能挂载**：仅扫描项目级 `<workspace>/.dsh/skills/*/SKILL.md`（优先）与全局 `~/.dsh/skills/*/SKILL.md`（兜底），勾选后直接将 `SKILL.md` 正文与目录路径注入子智能体，改本地文件热同步生效。
- **极简编排模式开关**：放在双 Tab 栏最右侧；开启后主会话按 5 条高信号规则自动分流（小事直做、复杂事优先整队拉起或并行派单、划清写文件边界、原人 `send_message` 返工、自动协同原生共享任务板）。
- **对话输入框快捷点将**：在聊天框左侧挂载一颗克制图标按钮，点选任意子智能体或预设团队自动填入召唤指令并聚焦（写框不可用时自动兜底复制到剪贴板）。
- **按需借壳注册（DSH 模式菜单 0 污染）**：启动时不再把子智能体预设常驻塞进 DSH 全局模式下拉框和「设置 → Agent 预设」；仅在派发时按需临时注册并随当前主会话保活，关闭会话自动注销归零，建 100 个预设依然清爽如初。
- **极简上下文开销 & 面板摘要正文分离**：主会话收敛为 4 个精简工具、系统提示词采用 8 预设 / 3 团队早折叠封顶策略（每轮固定字数直降 65%+）；管理面板列表页仅传轻量摘要，点进编辑/复制才按需拉取完整提示词（100 预设首次加载瘦身 86%+）。
- **零重启分层 Markdown 热存储**：全局 Profile + 项目级 `.dsh/presets/*.md` & `.dsh/teams/*.md`（可直接 Git 共享），原子写盘、回收站一键恢复、自包含团队 Pack 导入导出（导出团队自动打包成员预设，含安全权限审计与本机模型重映射）。
- **零第三方运行时依赖 & 全新安装 0 预装**：纯 Node.js 内置模块 + 宿主 React，不预装污染用户配置。

## 界面速览

| 子智能体列表 | 子智能体编辑器 |
| --- | --- |
| ![子智能体列表](docs/ui-list.png) | ![子智能体编辑器](docs/ui-editor.png) |

| 模板库 · 子智能体 | 模板库 · 预设团队 |
| --- | --- |
| ![模板库子智能体](docs/ui-gallery.png) | ![模板库预设团队](docs/ui-gallery-teams.png) |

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

# 运行全部 10 个回归、性能门禁与 DSH UI 规范测试套件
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
```
