/**
 * Agent Presets 的浏览器半边：侧边栏图标 + 中央管理面板。
 *
 * 挂法与 soul 一致：sidebar.panellist 注册图标，main 槽按同一个 key
 * 注册面板。数据走 Host 的 /api/agent-presets/presets（GET 读、POST 改），
 * 改完配置插件自动重启，面板重新拉一次清单就是最新状态。
 *
 * 全部用 React.createElement，不引任何 Harness 内部组件包；样式遵循
 * DSH 宿主界面规范（--dsw-alias-* / --dsw-* token、圆角阶梯、0.5px 描边、
 * 原生开关与自绘下拉菜单）。
 */

window.__ModuleLoader__.load({
	id: 'dsh-agent-presets',
	factory(require) {
		const React = require('react')
		const h = React.createElement
		const { useCallback, useEffect, useLayoutEffect, useRef, useState } = React

		const API = '/api/agent-presets/presets'
		const STYLE_ID = 'dsh-agent-presets-css'

		const CSS = `
.af-shell {
  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dsh-plugin-elevation-menu: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);

  height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
  box-sizing: border-box;
  padding: 0 clamp(24px, 4vw, 48px) 48px;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
.af-container {
  max-width: 960px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 32px;
}
.af-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-top: 28px;
  flex-wrap: wrap;
}
[data-platform="darwin"] .af-header {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.af-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.af-title {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  max-width: 68ch;
}
.af-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 16px;
  white-space: nowrap;
}

/* 标签与胶囊（5.6） */
.af-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 11px;
  line-height: 17px;
  font-weight: 500;
  white-space: nowrap;
  border: .5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-tertiary);
}
.af-tag-accent {
  border-color: transparent;
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsh-plugin-accent);
}
.af-tag-success {
  border-color: transparent;
  background: var(--dsw-alias-state-success-tertiary);
  color: var(--dsw-alias-state-success-primary);
}
.af-tag-warn {
  border-color: transparent;
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary));
}
.af-capsule {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  corner-shape: round;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  white-space: nowrap;
}

/* 按钮（5.1）：无过渡，禁用 opacity .4 */
.af-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--dsw-radius-md, 12px);
  font-size: 14px;
  line-height: 22px;
  font-family: inherit;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  cursor: pointer;
  white-space: nowrap;
  outline-offset: 1px;
}
.af-btn-sm {
  height: 28px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  font-size: 12px;
  line-height: 18px;
}
.af-btn:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.af-btn-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.af-btn-outline {
  box-shadow: inset 0 0 0 .5px var(--dsw-alias-border-l3);
  background: transparent;
}
.af-btn-ghost:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
.af-btn-danger-ghost {
  color: var(--dsw-alias-label-secondary);
}
.af-btn-danger {
  background: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-label-primary-foreground);
}
@media (hover: hover) {
  .af-btn-primary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  .af-btn-outline:hover:not(:disabled),
  .af-btn-ghost:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .af-btn-danger-ghost:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover-danger);
    color: var(--dsw-alias-state-error-primary);
  }
  .af-btn-danger:hover:not(:disabled) {
    opacity: .9;
  }
}

/* 开关（5.4）：轨道 36x20 无过渡，滑块 16x16 .12s ease */
.af-switch {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
  outline-offset: 2px;
}
.af-switch[aria-checked="true"] {
  background: var(--dsw-alias-brand-primary);
}
.af-switch:disabled {
  opacity: .5;
  cursor: default;
}
.af-switch-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-switch-thumb);
  transform: translateX(0);
  transition: transform .12s ease;
}
.af-switch[aria-checked="true"] .af-switch-thumb {
  background: var(--dsw-alias-label-primary-foreground);
  transform: translateX(16px);
}

/* 复选框：抄宿主 dsh-client-ui-user-questions 的 QuestionComposer。
   20×20 座位 + 14×14 盒子（盒子是 ::before，图标叠在同一格），
   选中用墨色 label-primary + label-primary-foreground 图标，深浅两套自动反色。
   不用 brand-primary：宿主复选框从来不压品牌色。 */
.af-check {
  display: grid;
  place-items: center;
  flex: 0 0 20px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  color: transparent;
  cursor: pointer;
  outline-offset: 2px;
}
.af-check::before {
  content: "";
  grid-area: 1 / 1;
  width: 14px;
  height: 14px;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-xs, 4px);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.af-check > svg {
  grid-area: 1 / 1;
}
.af-check[aria-checked="true"],
.af-check[aria-checked="mixed"] {
  color: var(--dsw-alias-label-primary-foreground);
}
.af-check[aria-checked="true"]::before,
.af-check[aria-checked="mixed"]::before {
  border-color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-label-primary);
}
.af-check:disabled {
  opacity: .5;
  cursor: default;
}

/* 图标按钮（5.2）：28×28，圆角 sm，border 0，居中。
   危险动作文字色用 state-error-primary，悬停换 danger 底。
   选中态要有看得见的底色，不能只靠 aria-pressed。 */
.af-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  outline-offset: 1px;
}
.af-icon-btn:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.af-icon-btn-danger {
  color: var(--dsw-alias-label-tertiary);
}
.af-icon-btn-pressed {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
@media (hover: hover) {
  .af-icon-btn:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
  .af-icon-btn-danger:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover-danger);
    color: var(--dsw-alias-state-error-primary);
  }
}

/* 设置行（4.2）：用分隔线不用卡片盒子 */
.af-setting-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 0;
  border-top: .5px solid var(--dsw-alias-border-l2);
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.af-setting-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 48px;
}
.af-setting-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.af-setting-title {
  font-size: 14px;
  line-height: 22px;
  font-weight: 400;
  color: var(--dsw-alias-label-primary);
}
.af-setting-desc {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}

/* 管理列表（4.1）：单列 gap 2px，行悬停底色，无厚重边框 */
.af-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
/* 标题组要和行的内部节奏完全一致，否则全选框后面的标题比行首内容偏左 6px：
   行是 gap 14px，这里也用 14px；行是 margin 0 -8px + padding 10px 12px，
   这里补 4px 左内边距把 20px 座位推到与行首复选框同一垂直线。 */
.af-section-left {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  padding-left: 4px;
}
/* 非选择模式下没有全选框，标题要贴齐行内容的左边（与预设名同一条线）。
   行是 margin-left -8px + padding-left 12px，净左偏 4px；head 没有负外边距，
   所以这里补 4px 刚好落到行内容的 x 上（实测 42）。
   选择模式下标题在 .af-section-left 里，由 gap 14px 推到同一位置，这段补偿不生效。 */
.af-section-head > .af-section-title {
  margin-left: 4px;
}
/* 列表标题行的图标按钮：贴齐行右边缘（行是 margin 0 -8px），与行尾的开关/删除同一条线。 */
.af-section-head > .af-icon-btn {
  flex-shrink: 0;
  margin-right: 4px;
}
/* 搜索框（5.5 输入框一族的紧凑款）：高 28 与图标按钮对齐。
   margin-left: auto 把它推到右边、贴着批量选择图标按钮，
   不要靠 space-between 均分——那会让它孤零零飘在标题和按钮之间。
   焦点换 state-business-primary 边框（12 章输入框的焦点写法）。 */
.af-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: 0 1 220px;
  min-width: 0;
  margin-left: auto;
  margin-right: 4px;
  height: 28px;
  padding: 0 8px;
  gap: 6px;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-tertiary);
}
.af-search:focus-within {
  border-color: var(--dsh-plugin-accent);
}
.af-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13, 13px/20px inherit);
  outline: none;
}
.af-search-input::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
/* type="search" 的原生清除钮与自绘的那个重复，藏掉（12 章：原生控件那一层 CSS 够不着）。 */
.af-search-input::-webkit-search-cancel-button {
  display: none;
}
.af-search-input::-webkit-search-decoration {
  display: none;
}
.af-search-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-xs, 4px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  outline-offset: 1px;
}
@media (hover: hover) {
  .af-search-clear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
/* 搜索无结果：一句话说清为什么空、下一步去哪（6.3）。 */
.af-empty-search {
  padding: 24px 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}
/* 批量条单独一行：右对齐、间隔 8px 16px（管理页工具行 6.2）。
   挤在标题行会把视觉重量压到列表本身之上。 */
.af-bulk-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0 -8px 8px;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-bulk-bar-text {
  margin-right: auto;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}
.af-bulk-actions {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.af-section-title {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin: 0 -8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-xl, 20px);
  cursor: pointer;
}
.af-row:active {
  background: var(--dsw-alias-interactive-bg-active);
}
@media (hover: hover) {
  .af-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-row-hit {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  font-family: inherit;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
  outline-offset: 2px;
}
.af-row-hit:disabled {
  cursor: default;
}
.af-row-hit::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--dsw-radius-xl, 20px);
}
.af-row-disabled {
  opacity: .62;
}
/* 选中行底色：宿主 --dsw-alias-bg-multi-select（浅 neutral-bluish-60 / 深 neutral-850）。
   不用品牌色：选中是「这行进了待操作集合」，不是「这行被激活」。 */
.af-row-selected {
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-row-selected:active {
  background: var(--dsw-alias-interactive-bg-active);
}
@media (hover: hover) {
  .af-row-selected:hover {
    background: var(--dsw-alias-interactive-bg-hover-accent);
  }
}
.af-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.af-row-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.af-row-name {
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-code-badge {
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  line-height: 17px;
  padding: 1px 8px;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.af-row-desc {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-tools-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
.af-tool-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  corner-shape: round;
  border: .5px solid var(--dsw-alias-border-l4);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  line-height: 17px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.af-tool-tag-muted {
  font-family: inherit;
  border-color: transparent;
  background: var(--dsw-alias-bg-layer-2);
}
.af-row-end {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding-top: 2px;
}
/* 行首复选框座位：20×20 自己居中，不加 padding-top。 */
.af-row-lead {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

/* 提示条 / 空态 / 骨架屏（5.8, 6.3） */
.af-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-state-error-secondary);
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  line-height: 20px;
}
.af-alert-body {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.af-inline-error {
  margin-top: 4px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.af-empty {
  padding: 32px 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}
.af-empty-text {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary);
}
.af-skeleton-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 0 -8px;
  padding: 10px 12px;
}
.af-skeleton-box {
  background: var(--dsw-alias-bg-skeleton);
  animation: af-pulse 2s cubic-bezier(.36, 0, .64, 1) infinite;
}
.af-skeleton-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.af-skeleton-bar {
  height: 12px;
  border-radius: var(--dsw-radius-xs, 4px);
}
.af-skeleton-switch {
  width: 36px;
  height: 20px;
  border-radius: 999px;
  corner-shape: round;
  flex-shrink: 0;
}
@keyframes af-pulse {
  0% { opacity: 1; }
  40% { opacity: .6; }
  80%, to { opacity: 1; }
}

/* 编辑视图 */
.af-editor-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 28px 0 16px;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
  flex-wrap: wrap;
}
[data-platform="darwin"] .af-editor-bar {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.af-editor-left {
  display: flex;
  align-items: center;
  gap: 10px;
}
.af-editor-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.af-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.af-field {
  display: block;
}
.af-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.af-field-label {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-field-meta {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-field-hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-input, .af-textarea {
  width: 100%;
  box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13, 13px/20px inherit);
}
.af-input {
  height: 34px;
  padding: 0 12px;
}
.af-textarea {
  min-height: 168px;
  padding: 10px 12px;
  resize: vertical;
}
.af-input::placeholder, .af-textarea::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
.af-input:focus, .af-textarea:focus {
  outline: none;
  border-color: var(--dsh-plugin-accent);
}
.af-input[aria-invalid="true"], .af-textarea[aria-invalid="true"] {
  border-color: var(--dsw-alias-state-error-primary);
}
.af-input:disabled, .af-textarea:disabled {
  color: var(--dsw-alias-label-dimmed);
}

/* 自绘下拉菜单（5.5）：不用原生 <select> */
.af-select-wrap {
  position: relative;
}
.af-select-trigger {
  width: 100%;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  font-family: inherit;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  text-align: left;
  outline-offset: 2px;
}
.af-select-trigger:disabled {
  opacity: .4;
  cursor: not-allowed;
}
@media (hover: hover) {
  .af-select-trigger:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-select-trigger-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.af-menu {
  position: absolute;
  z-index: 100;
  min-width: 144px;
  padding: 4px;
  border: 0;
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
  backdrop-filter: var(--dsw-menu-backdrop-filter, none);
  box-shadow: var(--dsh-plugin-elevation-menu);
  overflow-y: auto;
  scrollbar-gutter: stable;
  box-sizing: border-box;
}
.af-menu-group-label {
  padding: 6px 8px 4px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.af-menu-item {
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-md, 12px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  font-family: inherit;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  cursor: pointer;
  outline-offset: -2px;
}
@media (hover: hover) {
  .af-menu-item:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-menu-item-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.af-menu-item-sub {
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 工具筛选排（5.3） */
.af-tool-presets {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.af-tool-groups {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.af-tool-group {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}
.af-tool-group-label {
  width: 68px;
  flex-shrink: 0;
  font-size: 12px;
  line-height: 18px;
  padding-top: 5px;
  color: var(--dsw-alias-label-tertiary);
}
.af-tool-group-items {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1;
}
.af-chip-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: .5px solid var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  cursor: pointer;
  outline-offset: 2px;
}
@media (hover: hover) {
  .af-chip-toggle:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.af-chip-toggle:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.af-chip-toggle[aria-pressed="true"] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsh-plugin-accent);
  color: var(--dsh-plugin-accent);
}
.af-dirty-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-state-warn-primary, #d97706);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
  font-size: 13px;
  line-height: 20px;
}
.af-dirty-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.af-drawer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.af-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.af-drawer-title {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-drawer-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.af-drawer-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-3);
  border: .5px solid var(--dsw-alias-border-l2);
}
.af-drawer-item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.af-drawer-item-meta {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-drawer-item-preview {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 54px;
  overflow: hidden;
}
.af-editor-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

/* 轻提示（5.8）：顶部居中，z-index 1100 */
.af-toast {
  position: fixed;
  top: 40px;
  left: 50%;
  transform: translate(-50%);
  z-index: 1100;
  pointer-events: none;
  width: max-content;
  max-width: min(640px, 100vw - 48px);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: var(--dsw-radius-lg, 16px);
  font-size: 14px;
  line-height: 22px;
  background: var(--dsw-alias-toast-bg);
  color: var(--dsw-alias-toast-label);
  box-shadow: var(--dsw-shadow-lv3);
  animation: af-toast-in .16s ease-out, af-toast-out 1s ease-in var(--dsh-toast-hold, 3000ms) forwards;
}
@keyframes af-toast-in {
  from { opacity: 0; transform: translate(-50%, -6px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
@keyframes af-toast-out {
  from { opacity: 1; }
  to { opacity: 0; }
}

@media (width <= 767px) {
  .af-shell {
    padding-left: 20px;
    padding-right: 20px;
  }
}
@media (width <= 560px) {
  .af-grid-2 {
    grid-template-columns: 1fr;
  }
  .af-setting-main {
    padding-right: 12px;
  }
}
@media (pointer: coarse) {
  .af-row {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .af-switch-thumb,
  .af-skeleton-box {
    animation: none;
    transition: none;
  }
  .af-toast {
    animation: af-toast-out .01s linear var(--dsh-toast-hold, 3000ms) forwards;
  }
}
`

		const TOOL_GROUPS = [
			{ label: '文件读写', tools: ['read', 'read_image', 'write', 'edit'] },
			{ label: '代码搜索', tools: ['glob', 'grep'] },
			{ label: '联网搜集', tools: ['web_search', 'web_fetch'] },
			{ label: '终端执行', tools: ['pwsh', 'bash'] },
			{ label: '任务清单', tools: ['todo_write'] },
		]

		function useStyle() {
			useEffect(() => {
				if (typeof document === 'undefined') return
				let el = document.getElementById(STYLE_ID)
				if (!el) {
					el = document.createElement('style')
					el.id = STYLE_ID
					document.head.appendChild(el)
				}
				el.textContent = CSS
			}, [])
		}

		/**
		 * GET（不传 body）或 POST（传 body）调面板 API，失败抛错。
		 *
		 * GET 请求在插件写后重启瞬间可能短暂撞上 404/502/503 或非 JSON 响应，
		 * 自动做短间隔退避重试，避免保存后界面闪烁报错。
		 */
		async function api(body, options) {
			const query = options && options.query ? '?' + options.query : ''
			const url = API + query
			const isGet = body === undefined
			const retryDelays = isGet ? [350, 700, 1200] : []
			let lastError
			for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
				try {
					const response = await fetch(url, isGet ? undefined : {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body),
					})
					const text = await response.text()
					let data
					try {
						data = text ? JSON.parse(text) : null
					} catch {
						const err = new Error('接口返回异常（HTTP ' + response.status + '），插件可能正在重启，请稍后重试')
						err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503 || response.status === 200)
						throw err
					}
					if (!response.ok || !data || !data.ok) {
						const err = new Error((data && data.message) || ('操作失败（HTTP ' + response.status + '）'))
						err.retryable = isGet && (response.status === 404 || response.status === 502 || response.status === 503)
						throw err
					}
					return data
				} catch (err) {
					lastError = err
					const transient = isGet && (err.retryable === true || err.name === 'TypeError')
					if (!transient || attempt >= retryDelays.length) throw lastError
					await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]))
				}
			}
			throw lastError
		}

		/** 统一线条图标集（1.75 线宽，chevron / check 对齐宿主 5.5 规格）。 */
		function Icon(props) {
			const size = props.size || 14
			if (props.name === 'chevron') {
				return h('svg', {
					width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
					fill: 'none', stroke: 'currentColor', strokeWidth: 1,
					strokeLinecap: 'round', strokeLinejoin: 'round',
					style: { flexShrink: 0 },
				}, h('path', { d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6' }))
			}
			if (props.name === 'menuCheck') {
				return h('svg', {
					width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
					fill: 'none', stroke: 'currentColor', strokeWidth: 1,
					strokeLinecap: 'round', strokeLinejoin: 'round',
					style: { flexShrink: 0 },
				}, h('path', { d: 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4' }))
			}
			const common = {
				width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true,
				fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
				strokeLinecap: 'round', strokeLinejoin: 'round',
				style: { flexShrink: 0 },
			}
			switch (props.name) {
				case 'plus':
					return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
				case 'edit':
					return h('svg', common, h('path', { d: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }))
				case 'trash':
					return h('svg', common, h('path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6' }))
				case 'arrowLeft':
					return h('svg', common, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' }))
				case 'cpu':
					return h('svg', common,
						h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }),
						h('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }),
					)
				case 'check':
					return h('svg', common, h('path', { d: 'M20 6 9 17l-5-5' }))
				case 'minus':
					return h('svg', common, h('path', { d: 'M5 12h14' }))
				case 'close':
					return h('svg', common, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
				case 'search':
					return h('svg', common,
						h('circle', { cx: 11, cy: 11, r: 6.5 }),
						h('path', { d: 'M16 16l4.5 4.5' }),
					)
				case 'selectAll':
					return h('svg', common,
						h('rect', { x: 3, y: 3.5, width: 8, height: 8, rx: 2 }),
						h('path', { d: 'M5.5 7.5l1.5 1.5 2.5-3' }),
						h('path', { d: 'M14 5h7M14 9h7M3 16h18M3 20h18' }),
					)
				case 'refresh':
					return h('svg', common, h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6' }))
				case 'history':
					return h('svg', common,
						h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
						h('path', { d: 'M3 3v5h5M12 7v5l3 2' }),
					)
				case 'alert':
					return h('svg', common,
						h('circle', { cx: 12, cy: 12, r: 9 }),
						h('path', { d: 'M12 8v4M12 16h.01' }),
					)
				case 'bot':
				default:
					return h('svg', {
						...common,
						strokeWidth: props.strokeWidth || 1.75,
					},
						h('path', { d: 'M12 8V4M10 4h4' }),
						h('rect', { x: 4, y: 8, width: 16, height: 12, rx: 3 }),
						h('path', { d: 'M2 14h2M20 14h2M9 13v2M15 13v2' }),
					)
			}
		}

		/** 侧边栏图标：简洁的智能体机器人轮廓。 */
		function PresetsIcon(props) {
			return h(Icon, { name: 'bot', size: (props && props.size) || 20, strokeWidth: 1.6 })
		}

		/** 轻提示（5.8）。 */
		function Toast(props) {
			const toast = props.toast
			if (!toast) return null
			const holdMs = Math.min(8000, Math.max(3000, toast.text.length * 80))
			return h('div', {
				key: toast.id,
				className: 'af-toast',
				role: 'alert',
				style: { '--dsh-toast-hold': holdMs + 'ms' },
				onAnimationEnd: (e) => {
					if (e.animationName === 'af-toast-out') props.onDone(toast.id)
				},
			},
				h(Icon, { name: 'check', size: 15 }),
				h('span', null, toast.text),
			)
		}

		/** 按钮（5.1）。 */
		function Button(props) {
			const variant = props.primary
				? ' af-btn-primary'
				: props.danger
					? ' af-btn-danger'
					: props.dangerGhost
						? ' af-btn-danger-ghost'
						: props.outline
							? ' af-btn-outline'
							: ' af-btn-ghost'
			const sizeClass = props.small ? ' af-btn-sm' : ''
			return h('button', {
				type: 'button',
				className: 'af-btn' + variant + sizeClass,
				disabled: props.disabled,
				'aria-busy': props.ariaBusy || undefined,
				onClick: props.onClick,
				title: props.title,
				'aria-label': props.ariaLabel,
			}, props.children)
		}

		/**
		 * 图标按钮（5.2）：28×28、圆角 sm、无边框；只有图标时必须有 aria-label。
		 * 选中态要有看得见的样式，不能只靠 aria-pressed。
		 */
		function IconButton(props) {
			const cls = 'af-icon-btn'
				+ (props.danger ? ' af-icon-btn-danger' : '')
				+ (props.pressed ? ' af-icon-btn-pressed' : '')
			return h('button', {
				type: 'button',
				className: cls,
				disabled: props.disabled,
				'aria-label': props.label,
				'aria-pressed': props.pressed === undefined ? undefined : props.pressed,
				'aria-busy': props.ariaBusy || undefined,
				title: props.title || props.label,
				onClick: props.onClick,
			}, h(Icon, { name: props.icon, size: props.size || 15 }))
		}

		/** 拨动开关（5.4）。 */
		function Switch(props) {
			return h('button', {
				type: 'button',
				role: 'switch',
				className: 'af-switch',
				'aria-checked': Boolean(props.checked),
				'aria-label': props.label || '开关',
				disabled: props.disabled,
				title: props.title,
				onClick: props.onChange,
			}, h('span', { className: 'af-switch-thumb' }))
		}

		/** 复选框：半选用 aria-checked="mixed"，宿主没有现成件，自己画。 */
		function Checkbox(props) {
			const checked = props.checked === true
			const mixed = props.mixed === true && !checked
			return h('button', {
				type: 'button',
				role: 'checkbox',
				className: 'af-check',
				'aria-checked': mixed ? 'mixed' : checked,
				'aria-label': props.label || '选择',
				disabled: props.disabled,
				title: props.title,
				onClick: props.onChange,
			}, checked || mixed ? h(Icon, { name: mixed ? 'minus' : 'check', size: 10, strokeWidth: 2.5 }) : null)
		}

		/** 表单项。 */
		function Field(props) {
			return h('div', { className: 'af-field' },
				h('div', { className: 'af-field-head' },
					h('span', { className: 'af-field-label' }, props.label),
					props.meta ? h('span', { className: 'af-field-meta' }, props.meta) : null,
				),
				props.children,
				props.hint ? h('div', { className: 'af-field-hint' }, props.hint) : null,
			)
		}

		/** 空白草稿（新建用）：ID 自动生成，不用用户想；可改。 */
		function blankDraft(existingIds) {
			const taken = new Set(existingIds || [])
			let id
			do {
				id = 'p-' + Math.random().toString(36).slice(2, 8)
			} while (taken.has(id))
			return {
				id, name: '', description: '', systemPrompt: '',
				model: '', reasoningEffort: '', runtimeContext: '', personaMode: '',
				tagsText: '', scope: 'user',
				tools: ['read', 'glob', 'grep'], enabled: true, isNew: true,
			}
		}

		/** 把逗号/空格/顿号分隔的标签文本规整为小写去重数组。 */
		function parseTagsText(text) {
			if (typeof text !== 'string') return []
			const seen = new Set()
			const result = []
			for (const part of text.split(/[,，、\s]+/)) {
				const tag = part.trim().toLowerCase()
				if (!tag || seen.has(tag)) continue
				seen.add(tag)
				result.push(tag)
			}
			return result
		}

		/** 比较草稿与初始值是否存在未保存改动。 */
		function isDraftDirty(draft, initial) {
			if (!draft || !initial) return false
			if (draft.id !== initial.id) return true
			if (draft.name !== initial.name) return true
			if (draft.description !== initial.description) return true
			if (draft.systemPrompt !== initial.systemPrompt) return true
			if ((draft.model || '') !== (initial.model || '')) return true
			if ((draft.reasoningEffort || '') !== (initial.reasoningEffort || '')) return true
			if ((draft.runtimeContext || '') !== (initial.runtimeContext || '')) return true
			if ((draft.personaMode || '') !== (initial.personaMode || '')) return true
			if ((draft.scope || 'user') !== (initial.scope || 'user')) return true
			if (Boolean(draft.enabled) !== Boolean(initial.enabled)) return true
			if (JSON.stringify(parseTagsText(draft.tagsText || '')) !== JSON.stringify(parseTagsText(initial.tagsText || ''))) return true
			const aTools = [...(draft.tools || [])].sort()
			const bTools = [...(initial.tools || [])].sort()
			return JSON.stringify(aTools) !== JSON.stringify(bTools)
		}

		/** 把已知工具按职责分组，未归类的放进"其他"。 */
		function groupTools(knownTools) {
			const knownSet = new Set(knownTools)
			const grouped = []
			const assigned = new Set()
			for (const g of TOOL_GROUPS) {
				const list = g.tools.filter((t) => knownSet.has(t))
				if (list.length > 0) {
					grouped.push({ label: g.label, tools: list })
					list.forEach((t) => assigned.add(t))
				}
			}
			const rest = knownTools.filter((t) => !assigned.has(t))
			if (rest.length > 0) grouped.push({ label: '其他', tools: rest })
			return grouped
		}

		/** 按提供商分组可用模型。 */
		function groupModelsByProvider(models) {
			const groups = []
			const byProvider = new Map()
			for (const m of models || []) {
				const key = m.providerName || m.providerId || '默认'
				let list = byProvider.get(key)
				if (!list) {
					list = []
					byProvider.set(key, list)
					groups.push({ providerName: key, models: list })
				}
				list.push(m)
			}
			return groups
		}

		/**
		 * 自绘下拉菜单（5.5）：替代原生 <select>，支持视口夹取、毛玻璃底面、
		 * 键盘上下键循环、Esc 关闭并还回焦点、点击外部关闭。
		 */
		function OptionSelect(props) {
			const [open, setOpen] = useState(false)
			const [menuPos, setMenuPos] = useState(null)
			const wrapRef = useRef(null)
			const triggerRef = useRef(null)
			const menuRef = useRef(null)
			const itemRefs = useRef([])

			const value = props.value || ''
			const topOptions = props.options || []
			const groups = props.groups || []
			const disabled = props.disabled === true

			const flatItems = [...topOptions]
			for (const g of groups) {
				for (const item of g.items || []) flatItems.push(item)
			}
			const currentItem = flatItems.find((item) => item.value === value) || flatItems[0] || { value: '', label: '', sub: '' }

			const updatePosition = useCallback(() => {
				const trigger = triggerRef.current
				const menu = menuRef.current
				if (!trigger || !menu) return
				const margin = 12
				const vw = window.innerWidth
				const vh = window.innerHeight
				const tRect = trigger.getBoundingClientRect()
				const minWidth = Math.min(tRect.width, Math.max(144, vw - margin * 2))
				const maxHeight = Math.max(140, vh - 96)
				const mRect = menu.getBoundingClientRect()
				const menuW = Math.max(mRect.width || minWidth, minWidth)
				const menuH = Math.min(mRect.height || 240, maxHeight)

				let vpLeft = tRect.left
				let vpTop = tRect.bottom + 4
				if (vpTop + menuH > vh - margin && tRect.top - menuH - 4 >= margin) {
					vpTop = tRect.top - menuH - 4
				}
				vpLeft = Math.max(margin, Math.min(vpLeft, vw - menuW - margin))
				vpTop = Math.max(margin, Math.min(vpTop, vh - menuH - margin))

				setMenuPos({
					left: Math.round(vpLeft - tRect.left),
					top: Math.round(vpTop - tRect.top),
					width: Math.round(tRect.width),
					maxWidth: Math.round(vw - margin * 2),
					maxHeight: Math.round(maxHeight),
				})
			}, [])

			useLayoutEffect(() => {
				if (!open) {
					setMenuPos(null)
					return
				}
				updatePosition()
				let observer = null
				if (typeof ResizeObserver !== 'undefined') {
					observer = new ResizeObserver(updatePosition)
					if (triggerRef.current) observer.observe(triggerRef.current)
					if (menuRef.current) observer.observe(menuRef.current)
				}
				window.addEventListener('resize', updatePosition)
				return () => {
					if (observer) observer.disconnect()
					window.removeEventListener('resize', updatePosition)
				}
			}, [open, updatePosition])

			useEffect(() => {
				if (!open) return
				const onPointerDown = (e) => {
					if (wrapRef.current && !wrapRef.current.contains(e.target)) {
						setOpen(false)
					}
				}
				document.addEventListener('mousedown', onPointerDown)
				return () => document.removeEventListener('mousedown', onPointerDown)
			}, [open])

			useEffect(() => {
				if (!open || !menuPos) return
				const activeIndex = Math.max(0, flatItems.findIndex((item) => item.value === value))
				const target = itemRefs.current[activeIndex]
				if (target && typeof target.focus === 'function') target.focus()
			}, [open, Boolean(menuPos)])

			const closeAndRestoreFocus = () => {
				setOpen(false)
				if (triggerRef.current) triggerRef.current.focus()
			}

			const onMenuKeyDown = (e) => {
				const count = flatItems.length
				if (!count) return
				const currentIdx = itemRefs.current.indexOf(document.activeElement)
				if (e.key === 'ArrowDown') {
					e.preventDefault()
					const next = (currentIdx + 1 + count) % count
					itemRefs.current[next]?.focus()
				} else if (e.key === 'ArrowUp') {
					e.preventDefault()
					const prev = (currentIdx - 1 + count) % count
					itemRefs.current[prev]?.focus()
				} else if (e.key === 'Home') {
					e.preventDefault()
					itemRefs.current[0]?.focus()
				} else if (e.key === 'End') {
					e.preventDefault()
					itemRefs.current[count - 1]?.focus()
				} else if (e.key === 'Escape') {
					e.preventDefault()
					closeAndRestoreFocus()
				} else if (e.key === 'Tab') {
					setOpen(false)
				}
			}

			let renderIndex = 0
			const renderOption = (item) => {
				const idx = renderIndex++
				const checked = item.value === value
				return h('button', {
					key: item.value || '__empty__',
					ref: (el) => { itemRefs.current[idx] = el },
					type: 'button',
					role: 'menuitemradio',
					'aria-checked': checked,
					className: 'af-menu-item',
					onClick: () => {
						props.onChange(item.value)
						closeAndRestoreFocus()
					},
				},
					h('span', { className: 'af-menu-item-main' },
						h('span', null, item.label),
						item.sub ? h('span', { className: 'af-menu-item-sub' }, item.sub) : null,
					),
					checked ? h(Icon, { name: 'menuCheck', size: 14 }) : null,
				)
			}

			itemRefs.current = []

			return h('div', { ref: wrapRef, className: 'af-select-wrap' },
				h('button', {
					ref: triggerRef,
					type: 'button',
					className: 'af-select-trigger',
					disabled,
					'aria-haspopup': 'menu',
					'aria-expanded': open,
					'aria-label': props.ariaLabel,
					onClick: () => { if (!disabled) setOpen((old) => !old) },
					onKeyDown: (e) => {
						if (!disabled && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
							if (!open) {
								e.preventDefault()
								setOpen(true)
							}
						}
					},
				},
					h('span', { className: 'af-select-trigger-text' },
						currentItem.sub ? currentItem.label + '（' + currentItem.sub + '）' : currentItem.label),
					h(Icon, { name: 'chevron', size: 14 }),
				),
				open
					? h('div', {
						ref: menuRef,
						role: 'menu',
						'aria-label': props.ariaLabel || '选择选项',
						className: 'af-menu',
						onKeyDown: onMenuKeyDown,
						style: menuPos
							? {
								left: menuPos.left + 'px',
								top: menuPos.top + 'px',
								width: menuPos.width + 'px',
								maxWidth: menuPos.maxWidth + 'px',
								maxHeight: menuPos.maxHeight + 'px',
								visibility: 'visible',
							}
							: { left: 0, top: 0, visibility: 'hidden' },
					},
						topOptions.map(renderOption),
						groups.map((group) => h('div', { key: group.label },
							group.label ? h('div', { className: 'af-menu-group-label' }, group.label) : null,
							(group.items || []).map(renderOption),
						)),
					)
					: null,
			)
		}

		/** 合并全部模型的思考强度列表（未指定模型时供参考）。 */
		function collectUnionEfforts(availableModels) {
			const seen = new Set()
			const list = []
			for (const m of availableModels || []) {
				for (const e of m.reasoningEfforts || []) {
					if (!e?.id || seen.has(e.id)) continue
					seen.add(e.id)
					list.push({ id: e.id, name: e.name || e.id })
				}
			}
			if (list.length > 0) return list
			return [
				{ id: 'low', name: 'low' },
				{ id: 'medium', name: 'medium' },
				{ id: 'high', name: 'high' },
				{ id: 'max', name: 'max' },
			]
		}

		/** 编辑表单：新建和编辑共用。 */
		function Editor(props) {
			const [draft, setDraft] = useState(props.initial)
			const [busy, setBusy] = useState(false)
			const [refreshingModels, setRefreshingModels] = useState(false)
			const [error, setError] = useState('')
			const [fieldErrors, setFieldErrors] = useState({})
			const [confirmDiscard, setConfirmDiscard] = useState(false)
			const [historyOpen, setHistoryOpen] = useState(false)
			const [historyLoading, setHistoryLoading] = useState(false)
			const [historyItems, setHistoryItems] = useState([])
			const [historyError, setHistoryError] = useState('')
			const saveRef = useRef(null)
			const cancelRef = useRef(null)

			const dirty = isDraftDirty(draft, props.initial)

			const set = (key, value) => {
				setDraft((old) => ({ ...old, [key]: value }))
				setFieldErrors((old) => (old[key] ? { ...old, [key]: '' } : old))
				if (confirmDiscard) setConfirmDiscard(false)
			}

			const requestCancel = () => {
				if (busy) return
				if (dirty && !confirmDiscard) {
					setConfirmDiscard(true)
					return
				}
				props.onCancel()
			}

			const knownTools = props.knownTools || []
			const toolGroups = groupTools(knownTools)
			const availableModels = props.availableModels || []
			const modelGroups = groupModelsByProvider(availableModels)
			const selectedModel = draft.model
				? availableModels.find((m) => m.value === draft.model)
				: null
			const missingCurrentModel = Boolean(draft.model) && !selectedModel

			const modelTopOptions = [{ value: '', label: '继承主会话模型（默认）', sub: '' }]
			if (missingCurrentModel) {
				modelTopOptions.push({ value: draft.model, label: draft.model + '（当前列表未找到）', sub: draft.model })
			}
			const modelSelectGroups = modelGroups.length > 1
				? modelGroups.map((g) => ({
					label: g.providerName,
					items: g.models.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
				}))
				: [{
					label: '',
					items: availableModels.map((m) => ({ value: m.value, label: m.label, sub: m.value })),
				}]

			const baseEfforts = selectedModel
				? (selectedModel.reasoningEfforts || [])
				: collectUnionEfforts(availableModels)
			const effortDisabled = busy || (Boolean(selectedModel) && baseEfforts.length === 0 && !draft.reasoningEffort)
			const effortOptions = [{ value: '', label: '跟随默认（不单独指定）', sub: '' }]
			if (draft.reasoningEffort && !baseEfforts.some((e) => e.id === draft.reasoningEffort)) {
				effortOptions.push({ value: draft.reasoningEffort, label: draft.reasoningEffort + '（当前模型未列出）', sub: '' })
			}
			for (const e of baseEfforts) {
				effortOptions.push({ value: e.id, label: e.name || e.id, sub: '' })
			}

			const runtimeContextOptions = [
				{ value: '', label: '自动（带本地文件/终端工具时注入，默认）', sub: '' },
				{ value: 'always', label: '始终注入宿主运行环境', sub: '' },
				{ value: 'never', label: '始终关闭（最省 Token）', sub: '' },
			]
			const personaModeOptions = [
				{ value: '', label: '完全独立人设（默认）', sub: '' },
				{ value: 'append', label: '保留宿主基线并追加人设', sub: '' },
			]

			const handleModelChange = (nextModel) => {
				const target = nextModel ? availableModels.find((m) => m.value === nextModel) : null
				setDraft((old) => {
					const next = { ...old, model: nextModel }
					if (target && Array.isArray(target.reasoningEfforts)) {
						if (old.reasoningEffort && !target.reasoningEfforts.some((e) => e.id === old.reasoningEffort)) {
							next.reasoningEffort = ''
						}
					}
					return next
				})
				if (confirmDiscard) setConfirmDiscard(false)
			}

			const handleRefreshModels = async () => {
				if (busy || refreshingModels || typeof props.onRefreshModels !== 'function') return
				setRefreshingModels(true)
				try {
					await props.onRefreshModels()
				} finally {
					setRefreshingModels(false)
				}
			}

			const toggleHistory = async () => {
				if (historyOpen) {
					setHistoryOpen(false)
					return
				}
				setHistoryOpen(true)
				setHistoryLoading(true)
				setHistoryError('')
				try {
					const res = await api({ action: 'getHistory', id: props.initial.id })
					setHistoryItems(Array.isArray(res.versions) ? res.versions : [])
				} catch (err) {
					setHistoryError(String(err.message || err))
				} finally {
					setHistoryLoading(false)
				}
			}

			const handleRollback = async (version) => {
				if (busy) return
				setBusy(true)
				setHistoryError('')
				try {
					await api({ action: 'rollback', id: props.initial.id, versionId: version.versionId, scope: version.scope })
					await props.onSaved((version.name || props.initial.name || props.initial.id) + '（已回滚）')
				} catch (err) {
					setHistoryError(String(err.message || err))
					setBusy(false)
				}
			}

			const pickTools = (candidates) => {
				if (busy) return
				const allowed = new Set(knownTools)
				set('tools', candidates.filter((t) => allowed.has(t)))
			}

			const toggleTool = (tool) => {
				if (busy) return
				set('tools', draft.tools.includes(tool)
					? draft.tools.filter((t) => t !== tool)
					: [...draft.tools, tool])
			}

			const defaultShellTool = props.platform === 'win32' ? 'pwsh' : 'bash'

			const save = async () => {
				if (busy) return
				const errs = {}
				const trimmedId = draft.id.trim()
				const trimmedName = draft.name.trim()
				const trimmedDesc = draft.description.trim()
				if (!trimmedName) errs.name = '请填写显示名称'
				if (!trimmedId) errs.id = '请填写预设 ID'
				else if (!/^[a-z][a-z0-9-]*$/.test(trimmedId)) errs.id = '需以小写字母开头，仅含小写字母、数字或连字符'
				if (!trimmedDesc) errs.description = '请填写用途说明'
				if (!draft.systemPrompt.trim()) errs.systemPrompt = '请填写完整系统提示词'
				const parsedTags = parseTagsText(draft.tagsText || '')
				if (parsedTags.some((t) => t.length > 32)) errs.tagsText = '单个标签不能超过 32 个字符'
				if (Object.keys(errs).length > 0) {
					setFieldErrors(errs)
					return
				}

				setBusy(true)
				setError('')
				setFieldErrors({})
				setConfirmDiscard(false)
				try {
					// 可选字段空形态归一：空字符串与空数组都不写入配置。
					const preset = {
						id: trimmedId, name: trimmedName,
						description: trimmedDesc,
						systemPrompt: draft.systemPrompt,
						enabled: draft.enabled,
					}
					if (draft.model && draft.model.trim()) preset.model = draft.model.trim()
					if (draft.reasoningEffort && draft.reasoningEffort.trim()) preset.reasoningEffort = draft.reasoningEffort.trim()
					if (draft.runtimeContext && draft.runtimeContext !== 'auto') preset.runtimeContext = draft.runtimeContext
					if (draft.personaMode && draft.personaMode !== 'complete') preset.personaMode = draft.personaMode
					if (parsedTags.length > 0) preset.tags = parsedTags
					if (draft.tools.length > 0) preset.tools = draft.tools
					// originalId: null 明确表示新建，让服务端把撞已有 ID 当冲突拒绝；
					// 其余情况传原 ID 以支持原地改名。
					const payload = { action: 'upsert', preset, originalId: draft.isNew ? null : props.initial.id }
					if (props.workspaceAvailable && (draft.scope === 'user' || draft.scope === 'workspace')) {
						payload.scope = draft.scope
					}
					await api(payload)
					await props.onSaved(trimmedName)
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			saveRef.current = save
			cancelRef.current = requestCancel

			useEffect(() => {
				const onKeyDown = (e) => {
					if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
						e.preventDefault()
						saveRef.current?.()
					} else if (e.key === 'Escape' && !e.defaultPrevented) {
						cancelRef.current?.()
					}
				}
				window.addEventListener('keydown', onKeyDown)
				return () => window.removeEventListener('keydown', onKeyDown)
			}, [])

			return h('div', { className: 'af-shell' },
				h('div', { className: 'af-container' },
					h('div', { className: 'af-editor-bar' },
						h('div', { className: 'af-editor-left' },
							h(Button, { small: true, disabled: busy, onClick: requestCancel },
								h(Icon, { name: 'arrowLeft', size: 14 }),
								'返回列表',
							),
							h('h2', { className: 'af-title' },
								draft.isNew ? '新建预设' : '编辑预设：' + (draft.name || draft.id)),
						),
						h('div', { style: { display: 'flex', gap: 8 } },
							!draft.isNew && props.storageMode === 'files'
								? h(Button, { outline: true, small: true, disabled: busy, onClick: toggleHistory },
									h(Icon, { name: 'history', size: 13 }),
									'历史版本' + (props.historyCount > 0 ? '（' + props.historyCount + '）' : ''),
								)
								: null,
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, '取消'),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save, title: '保存预设（Ctrl/Cmd+S）' },
								h(Icon, { name: 'check', size: 14 }),
								busy ? '保存中…' : '保存预设',
							),
						),
					),
					historyOpen ? h('div', { className: 'af-drawer' },
						h('div', { className: 'af-drawer-head' },
							h('span', { className: 'af-drawer-title' }, '历史版本快照（回滚前会自动保留当前版本）'),
							h(Button, { small: true, onClick: () => setHistoryOpen(false) }, '收起'),
						),
						historyError ? h('div', { className: 'af-inline-error', role: 'alert' }, historyError) : null,
						historyLoading
							? h('div', { className: 'af-drawer-item-meta' }, '加载历史版本中…')
							: historyItems.length === 0
								? h('div', { className: 'af-drawer-item-meta' }, '暂无历史快照。修改并保存预设后会自动留存历史版本。')
								: h('div', { className: 'af-drawer-list' },
									historyItems.map((ver) => h('div', { key: ver.scope + ':' + ver.versionId, className: 'af-drawer-item' },
										h('div', { className: 'af-drawer-item-main' },
											h('div', { className: 'af-row-title-line' },
												h('span', { className: 'af-row-name' }, ver.name),
												h('span', { className: 'af-code-badge' }, ver.versionId),
												h('span', { className: 'af-tag' }, ver.promptLength + ' 字'),
											),
											h('div', { className: 'af-drawer-item-meta' },
												'保存于 ' + ver.savedAt.replace('T', ' ').slice(0, 19) + (ver.model ? ' · ' + ver.model : '')),
											ver.promptPreview ? h('div', { className: 'af-drawer-item-preview' }, ver.promptPreview) : null,
										),
										h(Button, { small: true, outline: true, disabled: busy, onClick: () => handleRollback(ver) }, '回滚此版'),
									)),
								),
					) : null,
					confirmDiscard ? h('div', { className: 'af-dirty-bar', role: 'alert' },
						h('span', null, '当前有未保存的修改，确认放弃并返回列表？'),
						h('div', { className: 'af-dirty-actions' },
							h(Button, { small: true, outline: true, onClick: () => setConfirmDiscard(false) }, '继续编辑'),
							h(Button, { small: true, danger: true, onClick: props.onCancel }, '放弃修改'),
						),
					) : null,
					error ? h('div', { className: 'af-alert', role: 'alert' },
						h('div', { className: 'af-alert-body' },
							h(Icon, { name: 'alert', size: 15 }),
							h('span', null, error),
						),
					) : null,
					h('div', { className: 'af-editor-body' },
						h('div', { className: 'af-grid-2' },
							h(Field, { label: '显示名称' },
								h('input', {
									className: 'af-input', value: draft.name, placeholder: '例如 资料搜集员',
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.name) || undefined,
									onChange: (e) => set('name', e.target.value),
								}),
								fieldErrors.name ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.name) : null),
							h(Field, {
								label: '预设 ID（小写字母/数字/连字符）',
								hint: draft.isNew
									? '已自动生成，主会话凭它派活；也可改成好记的英文名。'
									: '修改后主会话清单立即换用新 ID，进行中的子智能体不受影响。',
							},
								h('input', {
									className: 'af-input', value: draft.id,
									placeholder: '例如 researcher',
									disabled: busy,
									'aria-invalid': Boolean(fieldErrors.id) || undefined,
									onChange: (e) => set('id', e.target.value),
								}),
								fieldErrors.id ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.id) : null),
						),
						h(Field, {
							label: '用途说明（给主模型看，决定什么时候派给它）',
							hint: '主会话提示词里只注入这一句和工具权限摘要，不注入下面的完整提示词。',
						},
							h('input', {
								className: 'af-input', value: draft.description,
								placeholder: '例如：围绕主题搜集资料，交叉验证后输出带出处的要点摘要',
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.description) || undefined,
								onChange: (e) => set('description', e.target.value),
							}),
							fieldErrors.description ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.description) : null),
						h(Field, {
							label: '完整系统提示词（子智能体的全部人设与职责）',
							meta: draft.systemPrompt.length + ' 字',
						},
							h('textarea', {
								className: 'af-textarea',
								value: draft.systemPrompt,
								placeholder: '你是……。职责：……。输出格式：……。禁止：……。',
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.systemPrompt) || undefined,
								onChange: (e) => set('systemPrompt', e.target.value),
							}),
							fieldErrors.systemPrompt ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.systemPrompt) : null),
						h('div', { className: 'af-grid-2' },
							h(Field, {
								label: '指定模型（可选）',
								meta: typeof props.onRefreshModels === 'function'
									? h(Button, { small: true, disabled: busy || refreshingModels, onClick: handleRefreshModels },
										h(Icon, { name: 'refresh', size: 12 }),
										refreshingModels ? '刷新中…' : '刷新模型',
									)
									: null,
								hint: '默认继承当前主会话模型；下拉列表自动同步软件内已配置的全部模型，选中即可生效。',
							},
								h(OptionSelect, {
									value: draft.model || '',
									options: modelTopOptions,
									groups: modelSelectGroups,
									ariaLabel: '选择指定模型',
									disabled: busy,
									onChange: handleModelChange,
								})),
							h(Field, {
								label: '思考强度（可选）',
								hint: effortDisabled && !busy
									? '当前所选模型未提供可选思考强度，将按模型默认运行。'
									: '控制子智能体思考深度；不选则跟随当前模型或主会话默认设置。',
							},
								h(OptionSelect, {
									value: draft.reasoningEffort || '',
									options: effortOptions,
									ariaLabel: '选择思考强度',
									disabled: effortDisabled,
									onChange: (val) => set('reasoningEffort', val),
								})),
						),
						h('div', { className: 'af-grid-2' },
							h(Field, {
								label: '运行时上下文（可选）',
								hint: '自动模式会在勾选本地文件/终端工具时注入工作目录与平台信息，纯推理保持关闭。',
							},
								h(OptionSelect, {
									value: draft.runtimeContext === 'auto' ? '' : (draft.runtimeContext || ''),
									options: runtimeContextOptions,
									ariaLabel: '选择运行时上下文策略',
									disabled: busy,
									onChange: (val) => set('runtimeContext', val),
								})),
							h(Field, {
								label: '人设模式（可选）',
								hint: '完全独立人设最省 Token；如需继承宿主通用工程规范可选追加模式。',
							},
								h(OptionSelect, {
									value: draft.personaMode === 'complete' ? '' : (draft.personaMode || ''),
									options: personaModeOptions,
									ariaLabel: '选择人设模式',
									disabled: busy,
									onChange: (val) => set('personaMode', val),
								})),
						),
						props.workspaceAvailable ? h(Field, {
							label: '存储作用域',
							hint: '项目级预设保存在当前仓库 .dsh/presets/*.md，可提交 Git 与团队共享，且优先覆盖同名全局预设。',
						},
							h(OptionSelect, {
								value: draft.scope || 'user',
								options: [
									{ value: 'user', label: '全局（当前 Profile）', sub: '' },
									{ value: 'workspace', label: '当前项目（.dsh/presets，可提交 Git）', sub: '' },
								],
								ariaLabel: '选择存储作用域',
								disabled: busy,
								onChange: (val) => set('scope', val || 'user'),
							})) : null,
						h(Field, {
							label: '分类标签（可选，逗号或空格分隔）',
							hint: '便于在面板检索以及让主会话按标签批量调整模型或启停。',
						},
							h('input', {
								className: 'af-input',
								value: draft.tagsText || '',
								placeholder: '例如：coding, review, frontend',
								disabled: busy,
								'aria-invalid': Boolean(fieldErrors.tagsText) || undefined,
								onChange: (e) => set('tagsText', e.target.value),
							}),
							fieldErrors.tagsText ? h('div', { className: 'af-inline-error', role: 'alert' }, fieldErrors.tagsText) : null),
						h('div', { className: 'af-field' },
							h('div', { className: 'af-field-head', style: { flexWrap: 'wrap' } },
								h('span', { className: 'af-field-label' },
									'工具白名单（已选 ' + draft.tools.length + ' 项；全不选 = 纯推理）'),
								h('div', { className: 'af-tool-presets', role: 'group', 'aria-label': '工具快速模板' },
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => pickTools(['read', 'glob', 'grep', 'web_search', 'web_fetch']),
									}, '只读搜集'),
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => pickTools(['read', 'write', 'edit', 'glob', 'grep', defaultShellTool]),
									}, '代码开发'),
									h(Button, {
										outline: true, small: true, disabled: busy,
										onClick: () => set('tools', []),
									}, '清空（纯推理）'),
								),
							),
							h('div', { className: 'af-tool-groups' },
								toolGroups.map((group) => h('div', { key: group.label, className: 'af-tool-group' },
									h('div', { className: 'af-tool-group-label' }, group.label),
									h('div', { className: 'af-tool-group-items', role: 'group', 'aria-label': group.label },
										group.tools.map((tool) => {
											const pressed = draft.tools.includes(tool)
											return h('button', {
												key: tool,
												type: 'button',
												className: 'af-chip-toggle',
												disabled: busy,
												'aria-pressed': pressed,
												onClick: () => toggleTool(tool),
											},
												pressed ? h(Icon, { name: 'check', size: 12 }) : null,
												tool,
											)
										}),
									),
								)),
							),
							h('div', { className: 'af-field-hint' },
								'glob 和 grep 由同一官方插件提供，勾选任意一个两者都会生效。'),
						),
						h('div', { className: 'af-setting-row' },
							h('div', { className: 'af-setting-main' },
								h('span', { className: 'af-setting-title' }, '启用此预设'),
								h('p', { className: 'af-setting-desc' }, '停用后不再出现在主会话清单，主模型也无法派发它。'),
							),
							h(Switch, {
								checked: draft.enabled,
								disabled: busy,
								label: '启用此预设',
								onChange: () => set('enabled', !draft.enabled),
							}),
						),
						h('div', { className: 'af-editor-footer' },
							h(Button, { outline: true, disabled: busy, onClick: requestCancel }, '取消'),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save },
								h(Icon, { name: 'check', size: 14 }),
								busy ? '保存中…' : '保存预设',
							),
						),
					),
				),
			)
		}

		/** 管理列表行（4.1）。 */
		function PresetRow(props) {
			const p = props.preset
			// busy 归 Panel 统一管：批量操作期间所有行一起禁用，避免边批量边单独改。
			const busy = props.busy === true
			const [confirming, setConfirming] = useState(false)
			const [error, setError] = useState('')

			const run = async (body, toastText) => {
				props.onBusy?.(true)
				setError('')
				try {
					await api(body)
					setConfirming(false)
					await props.onChanged()
					if (toastText) props.onToast?.(toastText)
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					props.onBusy?.(false)
				}
			}

			const matchedModel = p.model
				? (props.availableModels || []).find((m) => m.value === p.model)
				: null
			const matchedEffort = p.reasoningEffort && matchedModel?.reasoningEfforts
				? matchedModel.reasoningEfforts.find((e) => e.id === p.reasoningEffort)
				: null

			// 选择模式下才有行首复选框；平时不留空位，列表回到一行一条的干净样子。
			const selectMode = props.selectMode === true
			return h('div', {
				className: 'af-row'
					+ (p.enabled ? '' : ' af-row-disabled')
					+ (selectMode && props.selected ? ' af-row-selected' : ''),
			},
				selectMode
					? h('div', { className: 'af-row-lead' },
						h(Checkbox, {
							checked: props.selected === true,
							disabled: busy,
							label: '选择「' + p.name + '」',
							title: props.selected ? '取消选择' : '选择',
							onChange: () => props.onToggleSelect?.(p.id),
						}),
					)
					: null,
				h('div', { className: 'af-row-main' },
					h('div', { className: 'af-row-title-line' },
						h('button', {
							type: 'button',
							className: 'af-row-hit',
							disabled: busy,
							onClick: () => props.onEdit(p),
						}, p.name),
						h('span', { className: 'af-code-badge' }, p.id),
						h('span', { className: 'af-capsule', title: p.model || '继承主会话模型' },
							h(Icon, { name: 'cpu', size: 12 }),
							matchedModel ? matchedModel.label : (p.model ? p.model : '继承主模型'),
						),
						p.reasoningEffort
							? h('span', { className: 'af-capsule', title: '思考强度：' + p.reasoningEffort },
								'思考：' + (matchedEffort ? matchedEffort.name : p.reasoningEffort))
							: null,
						props.meta && props.meta.scope === 'workspace'
							? h('span', { className: 'af-tag af-tag-accent', title: props.meta.overridesUser ? '项目级预设（覆盖同名全局预设）' : '项目级预设（.dsh/presets）' },
								props.meta.overridesUser ? '项目 · 覆盖全局' : '项目')
							: null,
						...(Array.isArray(p.tags) ? p.tags.map((tag) => h('span', { key: 'tag-' + tag, className: 'af-tag' }, '#' + tag)) : []),
						!p.enabled ? h('span', { className: 'af-tag' }, '已停用') : null,
					),
					h('p', { className: 'af-row-desc' }, p.description),
					h('div', { className: 'af-tools-row' },
						p.tools && p.tools.length > 0
							? p.tools.map((tool) => h('span', { key: tool, className: 'af-tool-tag' }, tool))
							: h('span', { className: 'af-tool-tag af-tool-tag-muted' }, '纯推理 · 无工具'),
					),
					error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				),
				h('div', {
					className: 'af-row-end',
					onClick: (e) => e.stopPropagation(),
					onKeyDown: (e) => {
						if (e.key === 'Escape' && confirming && !busy) {
							e.stopPropagation()
							setConfirming(false)
						}
					},
				},
					h(Switch, {
						checked: p.enabled,
						disabled: busy,
						label: (p.enabled ? '停用 ' : '启用 ') + p.name,
						title: p.enabled ? '点击停用' : '点击启用',
						onChange: () => run(
							{ action: 'setEnabled', ids: [p.id], enabled: !p.enabled },
							(p.enabled ? '已停用「' : '已启用「') + p.name + '」',
						),
					}),
					confirming
						? h(React.Fragment, null,
							h(IconButton, {
								icon: 'check', danger: true, disabled: busy, ariaBusy: busy,
								label: '确认删除「' + p.name + '」',
								onClick: () => run({ action: 'delete', id: p.id }, '已删除预设「' + p.name + '」'),
							}),
							h(IconButton, {
								icon: 'close', disabled: busy,
								label: '取消删除',
								onClick: () => setConfirming(false),
							}),
						)
						: h(IconButton, {
							icon: 'trash', danger: true, disabled: busy,
							label: '删除「' + p.name + '」',
							onClick: () => setConfirming(true),
						}),
				),
			)
		}

		/** 编排模式设置行（4.2）。 */
		function OrchestrationRow(props) {
			const [busy, setBusy] = useState(false)
			const [error, setError] = useState('')
			const enabled = props.enabled === true
			const unavailable = props.unavailable === true

			const toggle = async () => {
				setBusy(true)
				setError('')
				try {
					const next = !enabled
					await api({ action: 'setOrchestration', enabled: next })
					await props.onChanged()
					props.onToast?.(next ? '已开启编排模式' : '已关闭编排模式')
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const statusClass = busy
				? 'af-tag af-tag-warn'
				: unavailable
					? 'af-tag'
					: enabled
						? 'af-tag af-tag-success'
						: 'af-tag'
			const statusText = busy ? '保存中…' : unavailable ? '状态未知' : enabled ? '已开启' : '已关闭'

			return h('div', { className: 'af-setting-row' },
				h('div', { className: 'af-setting-main' },
					h('div', { className: 'af-setting-title-row' },
						h('span', { className: 'af-setting-title' }, '编排模式'),
						h('span', { className: statusClass }, statusText),
					),
					h('p', { className: 'af-setting-desc' },
						'主会话模型担任大管家，负责拆单、并行派活、续派返工与验收汇总；子智能体按各自预设里的模型执行（留空继承主会话）。开启「智能体团队」时会自动配合共享任务板，不冲突；简单任务无需强行编排。'),
					error ? h('div', { className: 'af-inline-error', role: 'alert' }, error) : null,
				),
				h(Switch, {
					checked: enabled,
					disabled: busy || props.loading || unavailable,
					label: '编排模式开关',
					title: enabled ? '关闭编排模式' : '开启编排模式',
					onChange: toggle,
				}),
			)
		}

		/** 加载骨架屏（6.3）。 */
		function SkeletonList() {
			return h('div', { className: 'af-list', 'aria-busy': true, 'aria-label': '加载中' },
				[0, 1, 2].map((i) => h('div', { key: i, className: 'af-skeleton-row' },
					h('div', { className: 'af-skeleton-lines' },
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '36%' } }),
						h('div', { className: 'af-skeleton-box af-skeleton-bar', style: { width: '72%' } }),
					),
					h('div', { className: 'af-skeleton-box af-skeleton-switch' }),
				)),
			)
		}

		/** 主面板（6.2）。 */
		function Panel() {
			useStyle()
			const [state, setState] = useState({
				loading: true, loaded: false, presets: [], knownTools: [], availableModels: [],
				orchestration: false, platform: '', storageMode: 'config', presetMeta: {},
				trashCount: 0, workspaceAvailable: false, error: '',
			})
			const [editing, setEditing] = useState(null)
			const [toast, setToast] = useState(null)
			const toastSeqRef = useRef(0)
			// 批量选择只存 ID；busy 统一管所有写操作，期间整张列表一起禁用。
			const [selected, setSelected] = useState(() => new Set())
			const [busy, setBusy] = useState(false)
			const [bulkError, setBulkError] = useState('')
			const [bulkConfirming, setBulkConfirming] = useState(false)
			// 选择模式：默认关，复选框和全选框只在开启后出现，平时列表保持干净。
			const [selectMode, setSelectMode] = useState(false)
			// 搜索词：按 id / 名称 / 用途 / 工具名 / 标签 / 模型过滤，作用于列表与全选。
			const [query, setQuery] = useState('')
			// 回收站抽屉状态（文件存储模式下展示）。
			const [trashOpen, setTrashOpen] = useState(false)
			const [trashLoading, setTrashLoading] = useState(false)
			const [trashItems, setTrashItems] = useState([])
			const [trashError, setTrashError] = useState('')

			const showToast = useCallback((text) => {
				toastSeqRef.current += 1
				setToast({ id: toastSeqRef.current, text })
			}, [])

			const clearToast = useCallback((id) => {
				setToast((old) => (old && old.id === id ? null : old))
			}, [])

			const reload = useCallback(async (options) => {
				setState((old) => (old.loaded ? old : { ...old, loading: true }))
				try {
					const data = await api(undefined, options && options.refreshModels ? { query: 'refreshModels=1' } : undefined)
					setState({
						loading: false,
						loaded: true,
						presets: data.presets,
						knownTools: data.knownTools,
						availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
						orchestration: data.orchestration === true,
						platform: typeof data.platform === 'string' ? data.platform : '',
						storageMode: typeof data.storageMode === 'string' ? data.storageMode : 'config',
						presetMeta: data.presetMeta && typeof data.presetMeta === 'object' ? data.presetMeta : {},
						trashCount: typeof data.trashCount === 'number' ? data.trashCount : 0,
						workspaceAvailable: data.workspaceAvailable === true,
						error: '',
					})
				} catch (err) {
					setState((old) => ({ ...old, loading: false, loaded: true, error: String(err.message || err) }))
				}
			}, [])

			useEffect(() => { reload() }, [reload])

			const loadTrash = useCallback(async () => {
				setTrashLoading(true)
				setTrashError('')
				try {
					const res = await api({ action: 'listTrash' })
					setTrashItems(Array.isArray(res.items) ? res.items : [])
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setTrashLoading(false)
				}
			}, [])

			const toggleTrash = useCallback(() => {
				setTrashOpen((old) => {
					const next = !old
					if (next) void loadTrash()
					return next
				})
			}, [loadTrash])

			const restoreTrashItem = useCallback(async (item) => {
				setBusy(true)
				setTrashError('')
				try {
					await api({ action: 'restoreTrash', trashId: item.trashId })
					await reload()
					await loadTrash()
					showToast('已恢复预设「' + (item.name || item.id) + '」')
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, loadTrash, showToast])

			const purgeTrashItem = useCallback(async (trashId) => {
				setBusy(true)
				setTrashError('')
				try {
					await api(trashId ? { action: 'purgeTrash', trashId } : { action: 'purgeTrash' })
					await reload()
					await loadTrash()
					showToast(trashId ? '已彻底删除回收站记录' : '已清空回收站')
				} catch (err) {
					setTrashError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, loadTrash, showToast])

			const toastNode = h(Toast, { toast, onDone: clearToast })

			// 搜索：大小写不敏感，匹配 id / 名称 / 用途 / 工具名 / 标签 / 模型。
			// 空白查询等于不过滤，列表保持完整。
			const keyword = query.trim().toLowerCase()
			const visiblePresets = keyword === ''
				? state.presets
				: state.presets.filter((p) => [p.id, p.name, p.description, p.model || '', ...(p.tools || []), ...(p.tags || [])]
					.some((field) => typeof field === 'string' && field.toLowerCase().includes(keyword)))

			// 选中项先和当前清单对账：reload 失败或清单变短时，残留 ID 不算进批量操作。
			// 只认「当前看得见的」选中项：搜索把某行滤掉后，它不该被批量删除波及。
			const selectedIds = visiblePresets.map((p) => p.id).filter((id) => selected.has(id))
			const selectedCount = selectedIds.length
			const allSelected = visiblePresets.length > 0 && selectedCount === visiblePresets.length

			const toggleSelect = useCallback((id) => {
				setBulkConfirming(false)
				setSelected((old) => {
					const next = new Set(old)
					if (next.has(id)) next.delete(id)
					else next.add(id)
					return next
				})
			}, [])

			// 全选只管当前看得见的行：搜索后点全选，不该把被滤掉的行也选上。
			const toggleSelectAll = useCallback(() => {
				setBulkConfirming(false)
				setSelected((old) => {
					const ids = visiblePresets.map((p) => p.id)
					const all = ids.length > 0 && ids.every((id) => old.has(id))
					if (!all) return new Set([...old, ...ids])
					const next = new Set(old)
					for (const id of ids) next.delete(id)
					return next
				})
			}, [visiblePresets])

			// 退出选择模式：清空选择 + 收起复选框，列表回到干净状态。
			const exitSelectMode = useCallback(() => {
				setBulkConfirming(false)
				setBulkError('')
				setSelected(new Set())
				setSelectMode(false)
			}, [])

			// 批量动作一次请求只写一次配置（插件只重启一次），所以 N 份预设
			// 也只发一个 POST，不会被「写后工具表失效」卡住。
			const runBulk = useCallback(async (body, toastText) => {
				setBusy(true)
				setBulkError('')
				try {
					await api(body)
					setBulkConfirming(false)
					setSelected(new Set())
					await reload()
					if (toastText) showToast(toastText)
				} catch (err) {
					setBulkError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}, [reload, showToast])
			if (editing) {
				const editMeta = editing.isNew ? null : state.presetMeta[editing.id]
				return h(React.Fragment, null,
					h(Editor, {
						initial: editing,
						knownTools: state.knownTools,
						availableModels: state.availableModels,
						platform: state.platform,
						storageMode: state.storageMode,
						workspaceAvailable: state.workspaceAvailable,
						historyCount: editMeta && typeof editMeta.historyCount === 'number' ? editMeta.historyCount : 0,
						onRefreshModels: () => reload({ refreshModels: true }),
						onCancel: () => setEditing(null),
						onSaved: async (savedName) => {
							setEditing(null)
							await reload()
							showToast('已保存预设「' + savedName + '」')
						},
					}),
					toastNode,
				)
			}

			const enabledCount = state.presets.filter((p) => p.enabled !== false).length
			const createPreset = () => setEditing(blankDraft(state.presets.map((p) => p.id)))


			return h('div', { className: 'af-shell' },
				toastNode,
				h('div', { className: 'af-container' },
					h('div', { className: 'af-header' },
						h('div', null,
							h('div', { className: 'af-title-row' },
								h('h1', { className: 'af-title' }, '智能体预设'),
								!state.loading && !state.error
									? h('span', { className: 'af-tag af-tag-accent' },
										'共 ' + state.presets.length + ' 个 · 已启用 ' + enabledCount + ' 个')
									: null,
							),
							h('p', { className: 'af-subtitle' },
								'把子智能体的系统提示词、指定模型和工具白名单存成模板。主会话通过 dispatch_preset_agent 一键派发，完成后自动通知，并可直接用 send_message 续派或配合智能体团队协作。'),
						),
						h('div', { className: 'af-header-actions' },
							state.storageMode === 'files' && state.trashCount > 0
								? h(Button, {
									outline: true,
									disabled: state.loading || busy,
									onClick: toggleTrash,
								},
									h(Icon, { name: 'history', size: 14 }),
									'回收站（' + state.trashCount + '）',
								)
								: null,
							h(Button, {
								primary: true,
								disabled: state.loading || Boolean(state.error),
								onClick: createPreset,
							},
								h(Icon, { name: 'plus', size: 14 }),
								'新建预设',
							),
						),
					),
					trashOpen ? h('div', { className: 'af-drawer' },
						h('div', { className: 'af-drawer-head' },
							h('span', { className: 'af-drawer-title' }, '回收站（已删除预设，可随时一键恢复）'),
							h('div', { className: 'af-dirty-actions' },
								trashItems.length > 0
									? h(Button, { small: true, dangerGhost: true, disabled: busy, onClick: () => purgeTrashItem() }, '清空全部')
									: null,
								h(Button, { small: true, onClick: () => setTrashOpen(false) }, '收起'),
							),
						),
						trashError ? h('div', { className: 'af-inline-error', role: 'alert' }, trashError) : null,
						trashLoading
							? h('div', { className: 'af-drawer-item-meta' }, '加载回收站中…')
							: trashItems.length === 0
								? h('div', { className: 'af-drawer-item-meta' }, '回收站是空的。')
								: h('div', { className: 'af-drawer-list' },
									trashItems.map((item) => h('div', { key: item.trashId, className: 'af-drawer-item' },
										h('div', { className: 'af-drawer-item-main' },
											h('div', { className: 'af-row-title-line' },
												h('span', { className: 'af-row-name' }, item.name),
												h('span', { className: 'af-code-badge' }, item.id),
												item.scope === 'workspace' ? h('span', { className: 'af-tag af-tag-accent' }, '项目') : null,
											),
											h('div', { className: 'af-drawer-item-meta' },
												'删除于 ' + item.deletedAt.replace('T', ' ').slice(0, 19) + (item.description ? ' · ' + item.description : '')),
										),
										h('div', { className: 'af-dirty-actions' },
											h(Button, { small: true, outline: true, disabled: busy, onClick: () => restoreTrashItem(item) }, '恢复'),
											h(IconButton, { icon: 'trash', danger: true, disabled: busy, label: '彻底删除', onClick: () => purgeTrashItem(item.trashId) }),
										),
									)),
								),
					) : null,
					h(OrchestrationRow, {
						enabled: state.orchestration,
						loading: state.loading,
						unavailable: Boolean(state.error),
						onChanged: reload,
						onToast: showToast,
					}),
					state.error ? h('div', { className: 'af-alert', role: 'alert' },
						h('div', { className: 'af-alert-body' },
							h(Icon, { name: 'alert', size: 15 }),
							h('span', null, state.error),
						),
						h(Button, { outline: true, small: true, disabled: state.loading, onClick: reload },
							h(Icon, { name: 'refresh', size: 13 }),
							'重试',
						),
					) : null,
					!state.loaded && state.loading
						? h(SkeletonList)
						: !state.error && state.presets.length === 0
							? h('div', { className: 'af-empty' },
								h('p', { className: 'af-empty-text' },
									'还没有预设子智能体。点右上角或下方按钮新建第一个常用角色，主会话就能一键派活。'),
								h(Button, { primary: true, onClick: createPreset },
									h(Icon, { name: 'plus', size: 14 }),
									'新建预设',
								),
							)
							: h('div', null,
								state.presets.length > 0
									? h('div', { className: 'af-section-head' },
										selectMode
											? h('div', { className: 'af-section-left' },
												h(Checkbox, {
													checked: allSelected,
													mixed: selectedCount > 0 && !allSelected,
													disabled: busy,
													label: '全选预设',
													title: allSelected ? '取消全选' : '全选',
													onChange: toggleSelectAll,
												}),
												h('h2', { className: 'af-section-title' }, '预设列表'),
											)
											: h('h2', { className: 'af-section-title' }, '预设列表'),
										h('div', { className: 'af-search' },
											h(Icon, { name: 'search', size: 13 }),
											h('input', {
												type: 'search',
												className: 'af-search-input',
												value: query,
												placeholder: '搜索预设',
												'aria-label': '搜索预设',
												disabled: busy,
												onChange: (e) => setQuery(e.target.value),
											}),
											query !== ''
												? h('button', {
													type: 'button',
													className: 'af-search-clear',
													'aria-label': '清空搜索',
													title: '清空搜索',
													onClick: () => setQuery(''),
												}, h(Icon, { name: 'close', size: 11 }))
												: null,
										),
										// 批量选择入口放在列表标题这一行，用图标按钮，不占页头。
										h(IconButton, {
											icon: 'selectAll',
											label: selectMode ? '退出批量选择' : '批量选择',
											pressed: selectMode,
											disabled: busy,
											onClick: () => (selectMode ? exitSelectMode() : setSelectMode(true)),
										}),
									)
									: null,
								// 批量条独立一行：左边说清选中数与后果，右边放动作。
								selectMode && selectedCount > 0
									? h('div', { className: 'af-bulk-bar' },
										h('span', { className: 'af-bulk-bar-text' },
											bulkConfirming
												? '删除选中的 ' + selectedCount + ' 个预设？删除后无法恢复。'
												: '已选 ' + selectedCount + ' 个预设'),
										bulkConfirming
											? h('div', { className: 'af-bulk-actions' },
												h(IconButton, {
													icon: 'check', danger: true, disabled: busy, ariaBusy: busy,
													label: '确认删除选中的 ' + selectedCount + ' 个预设',
													onClick: () => runBulk({ action: 'delete', ids: selectedIds }, '已删除 ' + selectedCount + ' 个预设'),
												}),
												h(IconButton, {
													icon: 'close', disabled: busy,
													label: '取消删除',
													onClick: () => setBulkConfirming(false),
												}),
											)
											: h('div', { className: 'af-bulk-actions' },
												h(Button, {
													small: true, outline: true, disabled: busy,
													onClick: () => runBulk({ action: 'setEnabled', ids: selectedIds, enabled: true }, '已启用 ' + selectedCount + ' 个预设'),
												}, '启用'),
												h(Button, {
													small: true, outline: true, disabled: busy,
													onClick: () => runBulk({ action: 'setEnabled', ids: selectedIds, enabled: false }, '已停用 ' + selectedCount + ' 个预设'),
												}, '停用'),
												h(IconButton, {
													icon: 'trash', danger: true, disabled: busy,
													label: '删除选中的 ' + selectedCount + ' 个预设',
													onClick: () => setBulkConfirming(true),
												}),
												h(Button, { small: true, disabled: busy, onClick: exitSelectMode }, '退出批量'),
											),
									)
									: null,
								bulkError ? h('div', { className: 'af-inline-error', role: 'alert' }, bulkError) : null,
								visiblePresets.length === 0
									? h('div', { className: 'af-empty-search' },
										h('p', { className: 'af-empty-text' },
											'没有匹配「' + query.trim() + '」的预设。换一个关键词，或清空搜索看全部。'),
										h(Button, { outline: true, small: true, onClick: () => setQuery('') }, '清空搜索'),
									)
									: h('div', { className: 'af-list' },
									visiblePresets.map((p) => h(PresetRow, {
										key: p.id, preset: p,
										meta: state.presetMeta[p.id],
										availableModels: state.availableModels,
										busy,
										selectMode,
										selected: selected.has(p.id),
										onToggleSelect: toggleSelect,
										onBusy: setBusy,
										onEdit: (preset) => setEditing({
											...preset,
											model: preset.model || '',
											reasoningEffort: preset.reasoningEffort || '',
											runtimeContext: preset.runtimeContext || '',
											personaMode: preset.personaMode || '',
											tagsText: Array.isArray(preset.tags) ? preset.tags.join(', ') : '',
											scope: (state.presetMeta[preset.id] && state.presetMeta[preset.id].scope) || 'user',
											tools: preset.tools || [],
											isNew: false,
										}),
										onChanged: reload,
										onToast: showToast,
									})),
								),
							),
				),
			)
		}

		return {
			inject: ['slots'],
			apply(ctx) {
				ctx.slots.inject('sidebar.panellist', () =>
					ctx.slots.register({
						name: 'sidebar.panellist', id: 'agent-presets', order: 30,
						label: () => '智能体预设',
					}, PresetsIcon))
				ctx.slots.inject('main', () =>
					ctx.slots.register({ name: 'main', key: 'agent-presets' }, Panel))
			},
		}
	},
})
