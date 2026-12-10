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
  gap: 28px;
}
.af-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-top: 28px;
  flex-wrap: wrap;
}
.af-header-left {
  flex: 1 1 260px;
  min-width: 0;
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
  gap: 8px;
  flex-wrap: wrap;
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

/* 开关（5.4） */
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

/* 复选框 */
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

/* 图标按钮（5.2） */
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

/* 设置行（4.2） */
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

/* 管理列表（4.1） */
.af-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.af-section-left {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  padding-left: 4px;
}
.af-section-head > .af-section-title {
  margin-left: 4px;
}
.af-section-head > .af-icon-btn {
  flex-shrink: 0;
  margin-right: 4px;
}
.af-filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px 4px;
}
.af-filter-pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: .5px solid var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-family: inherit;
  cursor: pointer;
}
.af-filter-pill[aria-pressed="true"] {
  border-color: var(--dsh-plugin-accent);
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsh-plugin-accent);
}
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
.af-search-input::-webkit-search-cancel-button,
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
.af-empty-search {
  padding: 24px 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}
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
  gap: 6px;
  flex-shrink: 0;
  padding-top: 2px;
}
.af-row-lead {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

/* 提示条 / 空态 / 骨架屏 */
.af-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-state-error-tertiary, rgba(235, 94, 94, .14));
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
.af-empty-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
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

/* 编辑视图与抽屉 */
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
  display: inline-flex;
  align-items: center;
  gap: 8px;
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
.af-textarea-sm {
  min-height: 76px;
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
.af-mode-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
}
.af-mode-tab {
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.af-mode-tab[aria-selected="true"] {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 0 0 .5px var(--dsw-alias-border-l3);
}

/* 自绘下拉菜单（5.5，position: fixed 视口夹取 + 内置搜索框） */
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
  position: fixed;
  z-index: 1050;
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
.af-menu-search-wrap {
  padding: 4px 4px 6px;
  position: sticky;
  top: 0;
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
  z-index: 1;
}
.af-menu-search {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-family: inherit;
  outline: none;
}
.af-menu-search:focus {
  border-color: var(--dsh-plugin-accent);
}
.af-menu-empty {
  padding: 10px 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  text-align: center;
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

/* 工具筛选排 */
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
  .af-chip-toggle:hover:not(:disabled) {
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

/* 抽屉、实时体检、模板库、Playground */
.af-drawer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.af-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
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
.af-lint-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.af-lint-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.af-lint-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  font-size: 12px;
  line-height: 18px;
}
.af-lint-warn {
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
}
.af-lint-info {
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
}
.af-starter-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.af-starter-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 12px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-3);
}
.af-code-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-3);
  border: .5px solid var(--dsw-alias-border-l2);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 240px;
  overflow-y: auto;
}
.af-editor-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

/* 轻提示（5.8） */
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
@media (width <= 640px) {
  .af-grid-2, .af-starter-grid {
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
