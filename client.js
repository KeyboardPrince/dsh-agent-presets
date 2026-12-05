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
	id: '@local/dsh-agent-presets',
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
.af-chip-toggle[aria-pressed="true"] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsh-plugin-accent);
  color: var(--dsh-plugin-accent);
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

		/** GET（不传 body）或 POST（传 body）调面板 API，失败抛错。 */
		async function api(body) {
			const response = await fetch(API, body === undefined ? undefined : {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			})
			const text = await response.text()
			let data
			try {
				data = text ? JSON.parse(text) : null
			} catch {
				throw new Error('接口返回异常（HTTP ' + response.status + '），插件可能正在重启，请稍后重试')
			}
			if (!response.ok || !data || !data.ok) {
				throw new Error((data && data.message) || ('操作失败（HTTP ' + response.status + '）'))
			}
			return data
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
				case 'refresh':
					return h('svg', common, h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6' }))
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
				model: '', reasoningEffort: '', tools: ['read', 'glob', 'grep'], enabled: true, isNew: true,
			}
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
			const [error, setError] = useState('')
			const [fieldErrors, setFieldErrors] = useState({})
			const set = (key, value) => {
				setDraft((old) => ({ ...old, [key]: value }))
				setFieldErrors((old) => (old[key] ? { ...old, [key]: '' } : old))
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
			const effortDisabled = Boolean(selectedModel) && baseEfforts.length === 0 && !draft.reasoningEffort
			const effortOptions = [{ value: '', label: '跟随默认（不单独指定）', sub: '' }]
			if (draft.reasoningEffort && !baseEfforts.some((e) => e.id === draft.reasoningEffort)) {
				effortOptions.push({ value: draft.reasoningEffort, label: draft.reasoningEffort + '（当前模型未列出）', sub: '' })
			}
			for (const e of baseEfforts) {
				effortOptions.push({ value: e.id, label: e.name || e.id, sub: '' })
			}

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
			}

			const pickTools = (candidates) => {
				const allowed = new Set(knownTools)
				set('tools', candidates.filter((t) => allowed.has(t)))
			}

			const toggleTool = (tool) => {
				set('tools', draft.tools.includes(tool)
					? draft.tools.filter((t) => t !== tool)
					: [...draft.tools, tool])
			}

			const save = async () => {
				const errs = {}
				const trimmedId = draft.id.trim()
				const trimmedName = draft.name.trim()
				const trimmedDesc = draft.description.trim()
				if (!trimmedName) errs.name = '请填写显示名称'
				if (!trimmedId) errs.id = '请填写预设 ID'
				else if (!/^[a-z][a-z0-9-]*$/.test(trimmedId)) errs.id = '需以小写字母开头，仅含小写字母、数字或连字符'
				if (!trimmedDesc) errs.description = '请填写用途说明'
				if (!draft.systemPrompt.trim()) errs.systemPrompt = '请填写完整系统提示词'
				if (Object.keys(errs).length > 0) {
					setFieldErrors(errs)
					return
				}

				setBusy(true)
				setError('')
				setFieldErrors({})
				try {
					// model / reasoningEffort / tools 的空形态归一：空字符串与空数组都不写入配置。
					const preset = {
						id: trimmedId, name: trimmedName,
						description: trimmedDesc,
						systemPrompt: draft.systemPrompt,
						enabled: draft.enabled,
					}
					if (draft.model && draft.model.trim()) preset.model = draft.model.trim()
					if (draft.reasoningEffort && draft.reasoningEffort.trim()) preset.reasoningEffort = draft.reasoningEffort.trim()
					if (draft.tools.length > 0) preset.tools = draft.tools
					// originalId: null 明确表示新建，让服务端把撞已有 ID 当冲突拒绝；
					// 其余情况传原 ID 以支持原地改名。
					await api({ action: 'upsert', preset, originalId: draft.isNew ? null : props.initial.id })
					props.onSaved(trimmedName)
				} catch (err) {
					setError(String(err.message || err))
					setBusy(false)
				}
			}

			return h('div', { className: 'af-shell' },
				h('div', { className: 'af-container' },
					h('div', { className: 'af-editor-bar' },
						h('div', { className: 'af-editor-left' },
							h(Button, { small: true, disabled: busy, onClick: props.onCancel },
								h(Icon, { name: 'arrowLeft', size: 14 }),
								'返回列表',
							),
							h('h2', { className: 'af-title' },
								draft.isNew ? '新建预设' : '编辑预设：' + (draft.name || draft.id)),
						),
						h('div', { style: { display: 'flex', gap: 8 } },
							h(Button, { outline: true, disabled: busy, onClick: props.onCancel }, '取消'),
							h(Button, { primary: true, disabled: busy, ariaBusy: busy, onClick: save },
								h(Icon, { name: 'check', size: 14 }),
								busy ? '保存中…' : '保存预设',
							),
						),
					),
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
								hint: '默认继承当前主会话模型；下拉列表自动同步软件内已配置的全部模型，选中即可生效。',
							},
								h(OptionSelect, {
									value: draft.model || '',
									options: modelTopOptions,
									groups: modelSelectGroups,
									ariaLabel: '选择指定模型',
									onChange: handleModelChange,
								})),
							h(Field, {
								label: '思考强度（可选）',
								hint: effortDisabled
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
						h('div', { className: 'af-field' },
							h('div', { className: 'af-field-head', style: { flexWrap: 'wrap' } },
								h('span', { className: 'af-field-label' },
									'工具白名单（已选 ' + draft.tools.length + ' 项；全不选 = 纯推理）'),
								h('div', { className: 'af-tool-presets', role: 'group', 'aria-label': '工具快速模板' },
									h(Button, {
										outline: true, small: true,
										onClick: () => pickTools(['read', 'glob', 'grep', 'web_search', 'web_fetch']),
									}, '只读搜集'),
									h(Button, {
										outline: true, small: true,
										onClick: () => pickTools(['read', 'write', 'edit', 'glob', 'grep', 'pwsh']),
									}, '代码开发'),
									h(Button, {
										outline: true, small: true,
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
								label: '启用此预设',
								onChange: () => set('enabled', !draft.enabled),
							}),
						),
						h('div', { className: 'af-editor-footer' },
							h(Button, { outline: true, disabled: busy, onClick: props.onCancel }, '取消'),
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
			const [busy, setBusy] = useState(false)
			const [confirming, setConfirming] = useState(false)
			const [error, setError] = useState('')

			const run = async (body, toastText) => {
				setBusy(true)
				setError('')
				try {
					await api(body)
					setConfirming(false)
					await props.onChanged()
					if (toastText) props.onToast?.(toastText)
				} catch (err) {
					setError(String(err.message || err))
				} finally {
					setBusy(false)
				}
			}

			const matchedModel = p.model
				? (props.availableModels || []).find((m) => m.value === p.model)
				: null
			const matchedEffort = p.reasoningEffort && matchedModel?.reasoningEfforts
				? matchedModel.reasoningEfforts.find((e) => e.id === p.reasoningEffort)
				: null

			return h('div', { className: 'af-row' + (p.enabled ? '' : ' af-row-disabled') },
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
							{ action: 'upsert', preset: { ...p, enabled: !p.enabled } },
							(p.enabled ? '已停用「' : '已启用「') + p.name + '」',
						),
					}),
					confirming
						? h(React.Fragment, null,
							h(Button, {
								small: true, danger: true, disabled: busy, ariaBusy: busy,
								onClick: () => run({ action: 'delete', id: p.id }, '已删除预设「' + p.name + '」'),
							}, busy ? '删除中…' : '确认删除'),
							h(Button, {
								small: true, disabled: busy,
								onClick: () => setConfirming(false),
							}, '取消'),
						)
						: h(Button, {
							small: true, dangerGhost: true, disabled: busy,
							onClick: () => setConfirming(true),
						},
							h(Icon, { name: 'trash', size: 13 }),
							'删除',
						),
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
			const [state, setState] = useState({ loading: true, loaded: false, presets: [], knownTools: [], availableModels: [], orchestration: false, error: '' })
			const [editing, setEditing] = useState(null)
			const [toast, setToast] = useState(null)
			const toastSeqRef = useRef(0)

			const showToast = useCallback((text) => {
				toastSeqRef.current += 1
				setToast({ id: toastSeqRef.current, text })
			}, [])

			const clearToast = useCallback((id) => {
				setToast((old) => (old && old.id === id ? null : old))
			}, [])

			const reload = useCallback(async () => {
				setState((old) => (old.loaded ? old : { ...old, loading: true }))
				try {
					const data = await api()
					setState({
						loading: false,
						loaded: true,
						presets: data.presets,
						knownTools: data.knownTools,
						availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
						orchestration: data.orchestration === true,
						error: '',
					})
				} catch (err) {
					setState((old) => ({ ...old, loading: false, loaded: true, error: String(err.message || err) }))
				}
			}, [])

			useEffect(() => { reload() }, [reload])

			const toastNode = h(Toast, { toast, onDone: clearToast })

			if (editing) {
				return h(React.Fragment, null,
					h(Editor, {
						initial: editing,
						knownTools: state.knownTools,
						availableModels: state.availableModels,
						onCancel: () => setEditing(null),
						onSaved: (savedName) => {
							setEditing(null)
							reload()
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
										h('h2', { className: 'af-section-title' }, '预设列表'),
									)
									: null,
								h('div', { className: 'af-list' },
									state.presets.map((p) => h(PresetRow, {
										key: p.id, preset: p,
										availableModels: state.availableModels,
										onEdit: (preset) => setEditing({ ...preset, model: preset.model || '', reasoningEffort: preset.reasoningEffort || '', tools: preset.tools || [], isNew: false }),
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
