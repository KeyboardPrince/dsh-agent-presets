const API = '/api/agent-presets/presets'
const STYLE_ID = 'dsh-agent-presets-css'

/**
 * 严格遵循 dsh-plugin-ui-spec.md（@deepseek-ai/dsh 0.2.2-rc.5）与 gemini-frontend-design 纪律：
 * - 变量层仅挂 .af-shell，绝不污染 :root；
 * - 字面色仅允许出现在 .af-shell 顶部兜底登记块（浅色真值），其余 100% 走宿主 --dsw-alias-*；
 * - 所有 999px / 50% 圆角成对声明 corner-shape: round；严禁 6/7/9/10px 遗留字面圆角；
 * - 结构性描边统一 .5px；z-index 严格分档（组件内 1–40 / 下拉与 Tooltip 100 / 对话框 1000 / 轻提示 1100）；
 * - 3 档正文字号（14/20、13/20、12/18，豁免 20/28 页标题）+ tabular-nums；严禁 transition: all。
 */
const CSS = `
.af-shell {
  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dsh-plugin-danger: var(--dsw-alias-state-error-primary, #ec1313);
  --dsh-plugin-warn: var(--dsw-alias-state-warn-primary, #d97706);
  --dsh-plugin-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);
  --dsh-plugin-scrim: var(--dsw-alias-bg-mask-1, #0000003d);
  --dsh-plugin-elevation-menu: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);
  --dsh-plugin-elevation-dialog: var(--dsw-elevation-prominent, 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d);
  --dsh-plugin-motion: var(--ds-transition-duration-fast, .1s);
  --dsh-plugin-ease: var(--ds-ease-in-out, cubic-bezier(.4, 0, .2, 1));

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
  gap: 20px;
}
.af-num {
  font-variant-numeric: tabular-nums;
}

/* 页头（6.2） */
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
.af-header-left {
  flex: 1 1 260px;
  min-width: 0;
}
.af-title {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: var(--dsw-alias-label-primary);
}
.af-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  max-width: 64ch;
}
.af-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

/* 主页签栏（6.1）+ 右侧极简编排开关 */
.af-tabbar-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
  flex-wrap: wrap;
}
.af-tabs {
  display: flex;
  align-items: flex-end;
  gap: 22px;
}
.af-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 1px 9px;
  border: 0;
  background: transparent;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  font-family: inherit;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  outline-offset: 2px;
  border-radius: var(--dsw-radius-xs, 4px);
  transition: color var(--dsh-plugin-motion) var(--dsh-plugin-ease);
}
.af-tab[aria-selected="true"] {
  color: var(--dsw-alias-label-primary);
}
.af-tab::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: transparent;
}
.af-tab[aria-selected="true"]::after {
  background: var(--dsw-alias-label-primary);
}
@media (hover: hover) {
  .af-tab:hover {
    color: var(--dsw-alias-label-primary);
  }
}
.af-tab-count {
  font-size: 12px;
  line-height: 18px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.af-tab[aria-selected="true"] .af-tab-count {
  color: var(--dsw-alias-label-secondary);
}
.af-orch-inline {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
}
.af-orch-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  cursor: default;
}
.af-orch-tooltip {
  position: absolute;
  top: calc(100% + 2px);
  right: 0;
  z-index: 100;
  width: max-content;
  max-width: min(260px, calc(100vw - 32px));
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: .5px solid var(--dsw-alias-border-primary);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-secondary));
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  font-weight: 400;
  white-space: normal;
  word-break: break-word;
  text-align: left;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity var(--dsh-plugin-motion) var(--dsh-plugin-ease);
}
.af-orch-inline:hover .af-orch-tooltip,
.af-orch-inline:focus-within .af-orch-tooltip {
  opacity: 1;
  visibility: visible;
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
  line-height: 20px;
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
  background: var(--dsh-plugin-danger);
  color: var(--dsh-plugin-on-accent);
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
    color: var(--dsh-plugin-danger);
  }
  .af-btn-danger:hover:not(:disabled) {
    opacity: .9;
  }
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
    color: var(--dsh-plugin-danger);
  }
}

/* 宿主原生 5.3 分段控件（滑动指示块） */
.af-seg {
  position: relative;
  display: inline-grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 2px;
  padding: 4px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-seg-thumb {
  position: absolute;
  top: 4px;
  left: 4px;
  height: calc(100% - 8px);
  width: calc((100% - 8px - 2px * (var(--af-seg-count, 2) - 1)) / var(--af-seg-count, 2));
  border-radius: var(--dsw-radius-sm, 8px);
  border: 0;
  pointer-events: none;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-soft);
  transform: translateX(calc(var(--af-seg-index, 0) * (100% + 2px)));
  transition: transform .16s ease;
}
.af-seg-btn {
  position: relative;
  z-index: 1;
  height: 28px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  font-family: inherit;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  white-space: nowrap;
  outline-offset: -2px;
  transition: color .12s ease;
}
.af-seg-btn[aria-selected="true"] {
  color: var(--dsw-alias-label-primary);
}
@media (hover: hover) {
  .af-seg-btn:hover {
    color: var(--dsw-alias-label-primary);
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
  transition: background-color .12s ease, border-color .12s ease;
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

/* 工具栏（分段筛选 + 搜索框 + 批量） */
.af-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.af-toolbar-left {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.af-toolbar-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.af-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 220px;
  max-width: 100%;
  height: 34px;
  padding: 0 10px;
  gap: 6px;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-tertiary);
  box-sizing: border-box;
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
  font-size: 13px;
  line-height: 20px;
  font-family: inherit;
  outline: none;
}
.af-search-input::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
.af-search-input::-webkit-search-cancel-button,
.af-search-input::-webkit-search-decoration {
  display: none;
}
.af-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--dsw-radius-xs, 4px);
  background: var(--dsw-alias-tooltip-key-bg, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 16px;
  pointer-events: none;
}
.af-search-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-xs, 4px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
@media (hover: hover) {
  .af-search-clear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

/* 批量栏 */
.af-bulk-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0 -8px;
  padding: 8px 14px;
  border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-bulk-bar-text {
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.af-bulk-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* 管理列表行（4.1 精密纯排版，零胶囊灾难） */
.af-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-row {
  position: relative;
  display: flex;
  align-items: center;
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
.af-row-disabled {
  opacity: .58;
}
.af-row-selected {
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-row-lead {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.af-glyph {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  flex-shrink: 0;
}
.af-glyph-team {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  grid-template-rows: repeat(2, 1fr);
  gap: 3px;
  padding: 7px;
  box-sizing: border-box;
}
.af-glyph-dot {
  border-radius: var(--dsw-radius-xs, 4px);
  background: var(--dsw-alias-border-l4);
}
.af-glyph-dot-on {
  background: var(--dsw-alias-label-secondary);
}
.af-glyph-dot-warn {
  background: var(--dsh-plugin-warn);
}
.af-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-row-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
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
.af-row-hit::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--dsw-radius-xl, 20px);
}
.af-row-slug {
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-status-warn {
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsh-plugin-warn);
}
.af-status-muted {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-row-desc {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.af-row-meta {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.af-row-end {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.af-row-hover-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: opacity var(--dsh-plugin-motion) var(--dsh-plugin-ease);
}
@media (hover: hover) {
  .af-row-hover-actions {
    opacity: 0;
  }
  .af-row:hover .af-row-hover-actions,
  .af-row:focus-within .af-row-hover-actions {
    opacity: 1;
  }
}
@media (hover: none) {
  .af-row-hover-actions {
    opacity: 1;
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
.af-setting-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 400;
  color: var(--dsw-alias-label-primary);
}
.af-setting-desc {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

/* 提示条 / 空态 / 骨架屏（6.3） */
.af-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsh-plugin-danger);
  background: var(--dsw-alias-state-error-tertiary);
  color: var(--dsh-plugin-danger);
  font-size: 13px;
  line-height: 20px;
}
.af-alert-body {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.af-warn-banner {
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsh-plugin-warn);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
  font-size: 13px;
  line-height: 20px;
}
.af-inline-error {
  margin-top: 4px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsh-plugin-danger);
}
.af-empty {
  padding: 36px 0;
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
.af-empty-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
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
.af-skeleton-glyph {
  width: 40px;
  height: 40px;
  border-radius: var(--dsw-radius-md, 12px);
  flex-shrink: 0;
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

/* 编辑器（极简分区，零套娃卡片） */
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
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.af-editor-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.af-editor-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.af-divider {
  height: 0;
  border: 0;
  border-top: .5px solid var(--dsw-alias-border-l2);
  margin: 0;
}
.af-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
/* 双列表单的头部统一 28px（与 .af-btn-sm 等高）：
   否则带 meta 按钮的那一列头部更高，两列的控件与提示就会错位。 */
.af-grid-2 > .af-field > .af-field-head {
  min-height: 28px;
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
  font-variant-numeric: tabular-nums;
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
  font-size: 13px;
  line-height: 20px;
  font-family: inherit;
}
.af-input {
  height: 34px;
  padding: 0 12px;
}
.af-input-sm {
  height: 30px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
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
  border-color: var(--dsh-plugin-danger);
}
.af-input:disabled, .af-textarea:disabled {
  color: var(--dsw-alias-label-dimmed);
}

/* 自绘下拉菜单（5.5，z-index 严格为 100） */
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
  font-size: 13px;
  line-height: 20px;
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
  line-height: 18px;
  font-family: inherit;
  outline: none;
}
.af-menu-search:focus {
  border-color: var(--dsh-plugin-accent);
}
.af-menu-empty {
  padding: 10px 8px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  text-align: center;
}
.af-menu-group-label {
  padding: 6px 8px 4px;
  font-size: 12px;
  line-height: 18px;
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
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 工具与 Skill 勾选矩阵（轻平铺，无冗余重盒） */
.af-tool-presets {
  display: inline-flex;
  align-items: center;
  gap: 6px;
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
.af-chip-meta {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

/* Skill 列表（.dsh/skills 目录） */
.af-skill-list {
  display: flex;
  flex-direction: column;
  max-height: 264px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  border-top: .5px solid var(--dsw-alias-border-l2);
}
.af-skill-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 6px;
  border-radius: var(--dsw-radius-sm, 8px);
  border-bottom: .5px solid var(--dsw-alias-border-l2);
  cursor: pointer;
}
@media (hover: hover) {
  .af-skill-item:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-skill-item-checked {
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-skill-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-skill-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.af-skill-name {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-skill-desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 双栏可视化拉人组队器（无套娃卡片，.5px 分隔线分层） */
.af-team-builder {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 24px;
  align-items: start;
}
.af-team-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.af-team-col-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.af-team-col-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-pool-list {
  display: flex;
  flex-direction: column;
  border-top: .5px solid var(--dsw-alias-border-l2);
  max-height: 420px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}
.af-pool-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 4px;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.af-pool-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-roster-stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 12px;
}
.af-roster-stage-drop {
  border-top: 2px solid var(--dsh-plugin-accent);
}
.af-roster-stage-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 0;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.af-roster-stage-active > .af-roster-stage-head {
  color: var(--dsh-plugin-accent);
  border-bottom-color: var(--dsh-plugin-accent);
}
.af-roster-stage-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.af-roster-item-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.af-roster-member-meta {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-roster-drift {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: .5px solid var(--dsh-plugin-warn);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-primary));
  font-size: 12px;
  line-height: 18px;
}
.af-team-col-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.af-member-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.af-roster-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 4px;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.af-roster-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.af-roster-item-title {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.af-roster-item-controls {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.af-stage-pills {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.af-stage-btn {
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-xs, 4px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
  font-family: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.af-stage-btn[aria-pressed="true"] {
  border-color: var(--dsh-plugin-accent);
  color: var(--dsh-plugin-accent);
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-roster-inputs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

/* 宿主原生 5.7 模态对话框（z-index 1000） */
.af-dialog-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, calc(var(--dsh-frame-chrome-top, 0px) + 24px))) 24px;
  box-sizing: border-box;
}
.af-dialog-scrim {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  background: var(--dsh-plugin-scrim);
  animation: af-fade-in var(--ds-transition-duration, .2s) var(--dsh-plugin-ease);
}
.af-dialog-panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(440px, 100%);
  max-height: calc(100dvh - var(--dsh-frame-chrome-top, 0px) - 48px);
  padding: 0 0 24px;
  border: 0;
  border-radius: var(--dsw-radius-panel, 28px);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsh-plugin-elevation-dialog);
  overflow: hidden;
  animation: af-dialog-in var(--ds-transition-duration, .2s) var(--dsh-plugin-ease);
}
.af-dialog-panel-wide {
  width: min(600px, 100%);
}
.af-dialog-panel:focus {
  outline: none;
}
.af-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 22px 14px 12px 24px;
  flex-shrink: 0;
}
.af-dialog-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 8px 24px 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}
.af-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 20px 24px 0;
  flex-shrink: 0;
}
.af-dialog-footer .af-btn {
  min-width: 72px;
}
.af-dialog-confirm {
  min-width: 136px;
}
@keyframes af-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes af-dialog-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

/* 弹窗内清爽列表行（无套娃边框盒） */
.af-dialog-list {
  display: flex;
  flex-direction: column;
  border-top: .5px solid var(--dsw-alias-border-l2);
}
.af-dialog-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.af-dialog-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 模板库（Starter Gallery：左列表多选 + 右只读预览） */
.af-dialog-panel:has(.af-starter) {
  width: min(920px, 100%);
}
.af-starter {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  flex-shrink: 0;
}
.af-starter-filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.af-starter-search {
  flex: 1 1 220px;
  width: auto;
}
.af-starter-cat {
  flex: 0 1 200px;
  min-width: 160px;
}
.af-starter-cat .af-select-trigger {
  height: 34px;
}
.af-starter-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  cursor: default;
}
.af-starter-main {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  gap: 16px;
  align-items: stretch;
  height: clamp(260px, 44dvh, 460px);
  min-height: 0;
}
.af-starter-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding-right: 4px;
}
.af-starter-card {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex-shrink: 0;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-xl, 20px);
  cursor: pointer;
}
@media (hover: hover) {
  .af-starter-card:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-starter-card-checked {
  background: var(--dsw-alias-bg-multi-select, var(--dsw-alias-interactive-bg-hover));
}
.af-starter-card-active {
  box-shadow: inset 0 0 0 .5px var(--dsh-plugin-accent);
}
.af-starter-card-check {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
}
.af-starter-card-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-starter-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.af-starter-card-hit {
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
.af-starter-card-hit::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--dsw-radius-xl, 20px);
}
.af-starter-card-desc {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.af-starter-card-meta {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.af-starter-badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--dsw-radius-xs, 4px);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
}
.af-starter-badge-safe {
  color: var(--dsw-alias-state-success-primary);
  background: var(--dsw-alias-state-success-tertiary);
}
.af-starter-badge-write,
.af-starter-badge-other {
  color: var(--dsw-alias-state-warn-label, var(--dsh-plugin-warn));
  background: var(--dsw-alias-state-warn-tertiary);
}
.af-starter-badge-high {
  color: var(--dsh-plugin-danger);
  background: var(--dsw-alias-state-error-tertiary);
}
.af-starter-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 2px 4px 2px 16px;
  border-left: .5px solid var(--dsw-alias-border-l2);
}
.af-starter-preview-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.af-starter-preview-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.af-starter-preview-desc {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}
.af-starter-preview-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary);
}
.af-starter-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
}
.af-starter-meta-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 8px;
  font-size: 12px;
  line-height: 18px;
}
.af-starter-meta-row dt {
  color: var(--dsw-alias-label-tertiary);
}
.af-starter-meta-row dd {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.af-starter-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.af-starter-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 24px 12px;
}
.af-starter-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  padding-top: 12px;
  border-top: .5px solid var(--dsw-alias-border-l2);
}
.af-starter-choice {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.af-starter-choice-btn {
  height: 28px;
  padding: 0 10px;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-family: inherit;
  cursor: pointer;
  outline-offset: 2px;
}
.af-starter-choice-btn[aria-pressed="true"] {
  border-color: var(--dsh-plugin-accent);
  color: var(--dsh-plugin-accent);
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-starter-choice-btn:disabled {
  opacity: .4;
  cursor: not-allowed;
}
@media (hover: hover) {
  .af-starter-choice-btn:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.af-starter-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

/* 模板库双 Tab 与团队模板卡片 */
.af-starter-tabs {
  display: flex;
  align-items: center;
}
.af-starter-badge-parallel {
  color: var(--dsw-alias-state-business-primary, var(--dsh-plugin-accent));
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-starter-badge-staged {
  color: var(--dsw-alias-state-warn-label, var(--dsh-plugin-warn));
  background: var(--dsw-alias-state-warn-tertiary);
}
.af-starter-stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.af-starter-stage-label {
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.af-starter-member {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-3);
}
.af-starter-member-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.af-starter-member-name {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

/* 轻提示（5.8，z-index 1100） */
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
  line-height: 20px;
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

/* 对话框快捷点将（conversation.input.left） */
.af-composer-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.af-composer-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}
.af-composer-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px;
  flex-shrink: 0;
}
.af-composer-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.af-menu-item-active {
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-composer-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.af-composer-row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.af-composer-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.af-composer-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  height: 18px;
  border-radius: var(--dsw-radius-xs, 4px);
  border: .5px solid var(--dsw-alias-border-primary);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-secondary));
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}
.af-composer-badge-model {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--dsw-alias-label-tertiary);
}
.af-composer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
  padding: 6px 8px 4px;
  border-top: .5px solid var(--dsw-alias-border-primary);
  flex-shrink: 0;
}
.af-composer-kbd {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.af-composer-orch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.af-composer-orch-label {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.af-editor-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

@media (width <= 767px) {
  .af-shell {
    padding-left: 20px;
    padding-right: 20px;
  }
  .af-team-builder {
    grid-template-columns: 1fr;
  }
  .af-starter-main {
    grid-template-columns: 1fr;
    height: auto;
  }
  .af-starter-list {
    max-height: 200px;
  }
  .af-starter-preview {
    max-height: 260px;
    padding-left: 0;
    border-left: 0;
  }
  .af-starter-options {
    grid-template-columns: 1fr;
  }
}
.af-settings-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-2);
  border: .5px solid var(--dsw-alias-border-l4);
}
.af-settings-section-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.af-settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.af-settings-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.af-settings-row-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.af-settings-row-desc {
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}
.af-settings-path {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-3);
}
.af-settings-path-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.af-usage-stale {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  height: 16px;
  margin-left: 6px;
  border-radius: var(--dsw-radius-xs, 4px);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-module-platform);
}
.af-usage-warn {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  height: 16px;
  margin-left: 6px;
  border-radius: var(--dsw-radius-xs, 4px);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-state-warn, var(--dsw-alias-label-secondary));
  background: var(--dsw-alias-bg-module-platform);
}
.af-composer-badge-project {
  color: var(--dsh-plugin-accent);
}
@media (width <= 640px) {
  .af-grid-2, .af-roster-inputs {
    grid-template-columns: 1fr;
  }
  .af-setting-main {
    padding-right: 12px;
  }
  .af-search {
    width: 100%;
  }
}
@media (pointer: coarse) {
  .af-row {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .af-switch-thumb,
  .af-seg-thumb,
  .af-seg-btn,
  .af-tab,
  .af-row-hover-actions,
  .af-skeleton-box,
  .af-dialog-scrim,
  .af-dialog-panel {
    animation: none;
    transition: none;
  }
  .af-toast {
    animation: af-toast-out .01s linear var(--dsh-toast-hold, 3000ms) forwards;
  }
}

/* v2 云端模板同步条与团队内嵌成员摘要 */
.af-starter-sync {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.af-starter-preview-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.af-starter-member-tools {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

/* 高级运行策略折叠区与阈值滑块（遵守 dsh-plugin-ui-spec.md） */
.af-advanced-details {
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-2);
  padding: 0 14px;
}
.af-advanced-summary {
  padding: 12px 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  user-select: none;
  outline-offset: 2px;
}
.af-advanced-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0 14px;
  border-top: .5px solid var(--dsw-alias-border-l2);
}
.af-range-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.af-range-input {
  flex: 1;
  min-width: 0;
  accent-color: var(--dsh-plugin-accent);
  cursor: pointer;
}
.af-range-input:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.af-range-value {
  flex-shrink: 0;
  min-width: 40px;
  text-align: right;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

/* 对话内原生 action-cards 交互面板（严格遵守 dsh-plugin-ui-spec.md） */
.af-card {
  --dsh-plugin-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dsh-plugin-danger: var(--dsw-alias-state-error-primary, #ec1313);
  --dsh-plugin-warn: var(--dsw-alias-state-warn-primary, #d97706);
  --dsh-plugin-success: var(--dsw-alias-state-success-primary, #16a34a);
  --dsh-plugin-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);
  --dsh-plugin-motion: var(--ds-transition-duration-fast, .1s);
  --dsh-plugin-ease: var(--ds-ease-in-out, cubic-bezier(.4, 0, .2, 1));

  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: var(--dsw-radius-lg, 16px);
  border: .5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 20px;
}
.af-card-summary {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.af-card-candidates {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.af-card-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.af-card-row-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.af-card-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  corner-shape: round;
  border: .5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}
.af-card-source-badge {
  color: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-border-l2);
}
.af-card-id-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.af-card-id-row .af-input {
  flex: 1;
  min-width: 0;
}
.af-card-model-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.af-card-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.af-card-tool-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 2px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: .5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
}
.af-card-tool-chip-on {
  border-color: var(--dsw-alias-border-l4);
  background: var(--dsw-alias-interactive-bg-hover);
}
.af-card-tool-name {
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.af-card-risk {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  height: 16px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 10px;
  line-height: 16px;
  font-weight: 500;
}
.af-card-risk-high {
  color: var(--dsh-plugin-danger);
  background: var(--dsw-alias-state-error-tertiary);
}
.af-card-risk-write {
  color: var(--dsh-plugin-warn);
  background: var(--dsw-alias-state-warn-tertiary);
}
.af-card-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.af-card-details {
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  padding: 0 10px;
}
.af-card-details-summary {
  padding: 8px 0;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  user-select: none;
  outline-offset: 2px;
}
.af-card-details .af-textarea {
  margin-bottom: 10px;
}
.af-card-raw-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding-bottom: 10px;
}
.af-card-raw-pre {
  width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 8px 10px;
  max-height: 220px;
  overflow: auto;
  border-radius: var(--dsw-radius-sm, 8px);
  border: .5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  word-break: break-word;
}
.af-card-members {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.af-card-member {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
}
.af-card-member-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.af-card-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsw-alias-border-l3);
}
.af-card-status-created {
  border-color: var(--dsh-plugin-success);
  background: var(--dsw-alias-state-success-tertiary, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
}
.af-card-status-muted {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
}
.af-card-status-main {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--dsh-plugin-success);
}
.af-card-status-title {
  font-weight: 500;
}
.af-card-status-name {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.af-card-error-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  border: .5px solid var(--dsh-plugin-danger);
  background: var(--dsw-alias-state-error-tertiary);
}
.af-card-error-title {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsh-plugin-danger);
}
.af-card-error-desc {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.af-card-check-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.af-card-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
  border-top: .5px solid var(--dsw-alias-border-l2);
}
`

function useStyle() {
	useEffect(() => {
		if (typeof document === 'undefined') return
		let el = document.getElementById(STYLE_ID)
		if (!el) {
			el = document.createElement('style')
			el.id = STYLE_ID
			el.textContent = CSS
			document.head.appendChild(el)
		} else if (el.textContent !== CSS) {
			el.textContent = CSS
		}
	}, [])
}
