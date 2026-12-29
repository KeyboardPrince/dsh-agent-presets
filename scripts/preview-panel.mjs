/**
 * 零依赖本地双主题 UI 视觉预览壳（模拟 DSH 0.2.2-rc.5 浅色 / 深色真实 `--dsw-*` token 与完整 Mock API）。
 *
 * 用法：
 *   node scripts/preview-panel.mjs         # 默认端口 4173，浏览器打开即可切换浅/深主题、中/英文与桌面/540px 窄窗
 *   PORT=4180 node scripts/preview-panel.mjs
 */

import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { createCloudStartersManager } from '../src/cloud-starters.js'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.PORT || 4173)

/** 预览壳直接用真实模板库数据，保证模板库弹窗与线上一致。 */
const starterMgr = createCloudStartersManager({ cacheDir: null, getPlatform: () => 'win32' })
const localCatalog = starterMgr.getLocalCatalog().catalog
const STARTER_DATA = {
	zh: {
		starters: starterMgr.getPresetTemplates('zh', localCatalog),
		teams: starterMgr.getTeamTemplates('zh', localCatalog),
	},
	en: {
		starters: starterMgr.getPresetTemplates('en', localCatalog),
		teams: starterMgr.getTeamTemplates('en', localCatalog),
	},
}

const HTML = `<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>dsh-agent-presets Preview (DSH Native Tokens)</title>
<style>
  :root {
    --dsw-radius-xs: 4px; --dsw-radius-sm: 8px; --dsw-radius-md: 12px;
    --dsw-radius-lg: 16px; --dsw-radius-xl: 20px; --dsw-radius-panel: 28px;
    --ds-transition-duration: .2s; --ds-transition-duration-fast: .1s; --ds-ease-in-out: cubic-bezier(.4,0,.2,1);
    --ds-font-family-code: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    --dsw-alias-bg-base: #ffffff; --dsw-alias-bg-layer-1: #ffffff; --dsw-alias-bg-layer-2: #f7f8fa;
    --dsw-alias-bg-layer-3: #ffffff; --dsw-alias-bg-module-platform: #f2f4f7;
    --dsw-alias-bg-skeleton: #0000000a; --dsw-alias-bg-mask-1: #0000003d;
    --dsw-alias-bg-multi-select: #4176e614;
    --dsw-alias-border-l2: #00000014; --dsw-alias-border-l3: #00000024; --dsw-alias-border-l4: #0000002e;
    --dsw-alias-label-primary: #0f1115; --dsw-alias-label-secondary: #4c515a;
    --dsw-alias-label-tertiary: #737882; --dsw-alias-label-dimmed: #a3a8b2;
    --dsw-alias-label-primary-foreground: #ffffff;
    --dsw-alias-brand-primary: #0f1115;
    --dsw-alias-button-primary-fill: #0f1115; --dsw-alias-button-primary-hover: #43454a;
    --dsw-alias-switch-thumb: #ffffff;
    --dsw-alias-interactive-bg-hover: #0000000d; --dsw-alias-interactive-bg-active: #00000017;
    --dsw-alias-interactive-bg-hover-danger: #ec131314;
    --dsw-alias-state-business-primary: #4176e6; --dsw-alias-state-error-primary: #ec1313;
    --dsw-alias-state-error-tertiary: #ec131314; --dsw-alias-state-warn-primary: #d97706;
    --dsw-alias-state-warn-tertiary: #d9770618; --dsw-alias-state-warn-label: #92400e;
    --dsw-alias-toast-bg: #1e2025; --dsw-alias-toast-label: #ffffff;
    --dsw-alias-tooltip-key-bg: #0000000f;
    --dsw-menu-surface-fill: #fcfdfeb3; --dsw-menu-backdrop-filter: blur(40px) saturate(150%);
    --dsw-elevation-soft: 0 1px 2px #00000012;
    --dsw-elevation-prominent: 0 0 0 .5px #00000029, 0 3px 8px 0 #0000000a, 0 0 20px 0 #0000000d;
    --dsw-shadow-lv3: 0 8px 24px #00000024;
  }
  body[data-ds-dark-theme] {
    --dsw-alias-bg-base: #15161a; --dsw-alias-bg-layer-1: #1b1c21; --dsw-alias-bg-layer-2: #22242a;
    --dsw-alias-bg-layer-3: #1a1b20; --dsw-alias-bg-module-platform: #262830;
    --dsw-alias-bg-skeleton: #ffffff14; --dsw-alias-bg-mask-1: #00000080;
    --dsw-alias-bg-multi-select: #7aaaff1c;
    --dsw-alias-border-l2: #ffffff14; --dsw-alias-border-l3: #ffffff24; --dsw-alias-border-l4: #ffffff2e;
    --dsw-alias-label-primary: #f5f6f8; --dsw-alias-label-secondary: #b6bbc4;
    --dsw-alias-label-tertiary: #878d99; --dsw-alias-label-dimmed: #5b606b;
    --dsw-alias-label-primary-foreground: #0f1115;
    --dsw-alias-brand-primary: #f9fafb;
    --dsw-alias-button-primary-fill: #f9fafb; --dsw-alias-button-primary-hover: #ebeef2;
    --dsw-alias-switch-thumb: #adb2b8;
    --dsw-alias-interactive-bg-hover: #ffffff12; --dsw-alias-interactive-bg-active: #ffffff1f;
    --dsw-alias-interactive-bg-hover-danger: #f25a5a1f;
    --dsw-alias-state-business-primary: #7aaaff; --dsw-alias-state-error-primary: #f25a5a;
    --dsw-alias-state-error-tertiary: #f25a5a1f; --dsw-alias-state-warn-primary: #f59e0b;
    --dsw-alias-state-warn-tertiary: #f59e0b1f; --dsw-alias-state-warn-label: #fcd34d;
    --dsw-alias-toast-bg: #2a2c34; --dsw-alias-toast-label: #f5f6f8;
    --dsw-alias-tooltip-key-bg: #ffffff14;
    --dsw-menu-surface-fill: #303136a3;
    --dsw-elevation-prominent: 0 0 0 .5px #ffffff24, 0 8px 24px #00000066;
  }
  html, body { margin: 0; min-height: 100%; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; }
  .preview-bar { display: flex; align-items: center; gap: 10px; padding: 8px 16px; border-bottom: .5px solid var(--dsw-alias-border-l2); font-size: 12px; }
  .preview-bar button { padding: 4px 10px; border-radius: 8px; border: .5px solid var(--dsw-alias-border-l3); background: transparent; color: inherit; cursor: pointer; }
  body.clean-mode .preview-bar { display: none; }
  #stage { min-height: calc(100vh - 41px); margin: 0 auto; transition: width .15s ease; }
  body.clean-mode #stage { min-height: 100vh; }
</style>
</head>
<body data-ds-dark-theme>
  <div class="preview-bar">
    <strong>DSH Preview</strong>
    <button onclick="document.body.toggleAttribute('data-ds-dark-theme')">切换浅/深主题</button>
    <button onclick="const s=document.getElementById('stage');s.style.width=s.style.width==='540px'?'100%':'540px'">桌面 / 540px</button>
    <span id="composer-slot" style="margin-left:auto;display:inline-flex;align-items:center;gap:8px">
      <textarea id="mock-chat" rows="1" placeholder="模拟对话框输入框…" style="width:260px;height:28px;padding:4px 8px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:inherit"></textarea>
    </span>
  </div>
  <div id="stage"><div id="app" style="height:100%"></div></div>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <script>
    if (new URLSearchParams(window.location.search).get('clean') === '1') {
      document.body.classList.add('clean-mode');
    }
    const STARTER_DATA = ${JSON.stringify(STARTER_DATA)};
    const mockState = {
      orchestration: false,
      storageMode: 'files',
      workspaceAvailable: false,
      platform: 'win32',
      settings: {
        orchestration: false,
        defaultScope: 'user',
        defaultModel: '',
        defaultReasoningEffort: '',
        showUsageStats: true,
        projectScopedRecent: true,
        compactionEnabled: true,
        compactionThresholdRatio: 0.9,
        timeContextEnabled: false,
        keepPresetsRegisteredOnStartup: false,
      },
      storageInfo: {
        userDir: 'C:\\\\Users\\\\Administrator\\\\.dsh\\\\agent-presets',
        workspaceDir: null,
      },
      usageSummary: {
        totalDispatches: 37,
        byPreset: {
          reviewer: { dispatches: 14, successRate: 93, completionRate: 86, lastUsedAt: '2026-12-28T10:00:00.000Z', stale: false },
          coder: { dispatches: 16, successRate: 94, completionRate: 88, lastUsedAt: '2026-12-29T09:00:00.000Z', stale: false },
          researcher: { dispatches: 7, successRate: 100, completionRate: 100, lastUsedAt: '2026-12-27T08:00:00.000Z', stale: false },
        },
        byTeam: {
          'deep-research-panel': { dispatches: 5, successRate: 100, lastUsedAt: '2026-12-28T12:00:00.000Z' },
        },
      },
      knownTools: ['read','read_image','write','edit','glob','grep','web_search','web_fetch','pwsh','bash','todo_write'],
      availableModels: [
        { value: 'anthropic/claude-sonnet-4-5', label: 'Claude Sonnet 4.5', providerId: 'anthropic', providerName: 'Anthropic', reasoningEfforts: [{ id: 'low', name: '低' }, { id: 'high', name: '高' }] },
        { value: 'deepseek/deepseek-reasoner', label: 'DeepSeek Reasoner', providerId: 'deepseek', providerName: 'DeepSeek', reasoningEfforts: [{ id: 'medium', name: '中' }, { id: 'high', name: '高' }] },
      ],
      capabilities: { mcpServers: [{ id: 'github', name: 'github' }, { id: 'context7', name: 'context7' }] },
      availableSkills: [
        { id: 'code-review', name: 'Code Review', description: '沿规范与需求双轴独立审查改动', scope: 'workspace', overridesUser: false },
        { id: 'tauri-v2', name: 'Tauri v2', description: 'Rust 后端与权限配置指引', scope: 'user', overridesUser: false },
      ],
      presets: [
        { id: 'reviewer', name: '严格代码审查员', description: '只读审查代码改动，排查逻辑漏洞、并发竞态与安全隐患', systemPrompt: '你是严格代码审查员。', model: 'anthropic/claude-sonnet-4-5', reasoningEffort: 'high', tools: ['read','glob','grep'], skills: ['code-review'], enabled: true },
        { id: 'coder', name: '通用代码实现手', description: '按明确边界写代码、修 Bug 并运行测试验证', systemPrompt: '你是资深全栈工程师。', tools: ['read','write','edit','glob','grep','pwsh'], mcp: ['github'], enabled: true },
        { id: 'researcher', name: '资料搜集员', description: '围绕主题搜集一手资料并输出带出处的要点摘要', systemPrompt: '你是资料搜集员。', tools: ['read','web_search','web_fetch'], enabled: false },
      ],
      teams: [
        STARTER_DATA.zh.teams.find((t) => t.id === 'deep-research-panel') || STARTER_DATA.zh.teams[0],
        STARTER_DATA.zh.teams.find((t) => t.id === 'feature-delivery-squad') || STARTER_DATA.zh.teams[1],
      ].filter(Boolean).map((t) => ({ ...t, enabled: true })),
      starters: STARTER_DATA.zh.starters,
      startersByLang: { zh: STARTER_DATA.zh.starters, en: STARTER_DATA.en.starters },
      starterTeams: STARTER_DATA.zh.teams,
      starterTeamsByLang: { zh: STARTER_DATA.zh.teams, en: STARTER_DATA.en.teams },
      trash: [],
    };
    let mockRev = 1;
    function buildMockMutableState() {
      const refs = {};
      for (const tm of mockState.teams) for (const m of tm.members) { refs[m.presetId] = refs[m.presetId] || []; refs[m.presetId].push({ id: tm.id, name: tm.name, count: 1 }); }
      const health = {};
      const presetMap = new Map(mockState.presets.map((p) => [p.id, p]));
      for (const tm of mockState.teams) {
        health[tm.id] = {
          healthy: true,
          missingPresets: [],
          disabledPresets: [],
          memberCount: tm.members.length,
          stageCount: tm.mode === 'staged' ? 2 : 1,
          members: tm.members.map((m) => ({ ...m, displayName: m.alias || (presetMap.get(m.presetId) && presetMap.get(m.presetId).name) || m.presetId })),
        };
      }
      return {
        rev: mockRev,
        presets: mockState.presets,
        orchestration: mockState.orchestration,
        presetMeta: { coder: { scope: 'workspace', overridesUser: true } },
        trashCount: mockState.trash.length,
        teams: mockState.teams,
        teamMeta: {},
        teamHealth: health,
        presetTeamRefs: refs,
      };
    }
    window.fetch = async (url, init) => {
      const jsonRes = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'content-type': 'application/json' } });
      if (!init) {
        const parsed = new URL(url, window.location.origin);
        const view = parsed.searchParams.get('view') || '';
        const ifRev = parsed.searchParams.get('ifRev');
        if (view === 'preset') {
          const pid = parsed.searchParams.get('id') || '';
          const p = mockState.presets.find((x) => x.id === pid) || null;
          return jsonRes({ ok: Boolean(p), preset: p });
        }
        if (view === 'starters') {
          return jsonRes({ ok: true, startersByLang: mockState.startersByLang, starterTeamsByLang: mockState.starterTeamsByLang });
        }
        if (view === 'composer') {
          if (ifRev !== null && Number(ifRev) === mockRev) return jsonRes({ ok: true, unchanged: true, rev: mockRev });
          return jsonRes({
            ok: true,
            rev: mockRev,
            presets: mockState.presets.filter((p) => p.enabled !== false).map((p) => ({ id: p.id, name: p.name, description: p.description })),
            teams: mockState.teams.filter((tm) => tm.enabled !== false).map((tm) => ({ id: tm.id, name: tm.name, description: tm.description, mode: tm.mode, members: tm.members })),
          });
        }
        const mutable = buildMockMutableState();
        if (view === 'panel') {
          return jsonRes({
            ok: true,
            ...mutable,
            settings: mockState.settings,
            storageInfo: mockState.storageInfo,
            usageSummary: mockState.usageSummary,
            knownTools: mockState.knownTools,
            availableModels: mockState.availableModels,
            platform: mockState.platform,
            capabilities: mockState.capabilities,
            storageMode: mockState.storageMode,
            workspaceAvailable: mockState.workspaceAvailable,
            availableSkills: mockState.availableSkills,
          });
        }
        return jsonRes({ ok: true, ...mockState, ...mutable });
      }
      const body = JSON.parse(init.body || '{}');
      const withState = (payload) => body.returnState === true ? jsonRes({ ...payload, state: buildMockMutableState() }) : jsonRes(payload);
      if (body.action === 'refreshModels') return jsonRes({ ok: true, availableModels: mockState.availableModels });
      if (body.action === 'setOrchestration') { mockState.orchestration = body.enabled; mockRev++; }
      if (body.action === 'setEnabled') { mockState.presets = mockState.presets.map((p) => body.ids.includes(p.id) ? { ...p, enabled: body.enabled } : p); mockRev++; }
      if (body.action === 'setTeamEnabled') { mockState.teams = mockState.teams.map((tm) => tm.id === body.id ? { ...tm, enabled: body.enabled } : tm); mockRev++; }
      if (body.action === 'delete') { const ids = body.ids || (body.id ? [body.id] : []); mockState.presets = mockState.presets.filter((p) => !ids.includes(p.id)); mockRev++; }
      if (body.action === 'deleteTeam') { mockState.teams = mockState.teams.filter((tm) => tm.id !== body.id); mockRev++; }
      if (body.action === 'importStarters') {
        const list = body.lang === 'en' ? STARTER_DATA.en.starters : STARTER_DATA.zh.starters;
        const catalog = new Map(list.map((t) => [t.id, t]));
        const imported = []; const skipped = [];
        for (const id of body.ids || []) {
          const tpl = catalog.get(id); if (!tpl) continue;
          if (mockState.presets.some((p) => p.id === tpl.id)) {
            if (body.conflictMode === 'skip') { skipped.push(tpl.id); continue; }
            let finalId = tpl.id; let seq = 2;
            while (mockState.presets.some((p) => p.id === finalId)) finalId = tpl.id + '-' + (seq++);
            mockState.presets.push({ ...tpl, id: finalId, enabled: true }); imported.push(finalId); continue;
          }
          mockState.presets.push({ ...tpl, enabled: true }); imported.push(tpl.id);
        }
        mockRev++;
        return withState({ ok: true, imported, skipped });
      }
      if (body.action === 'importStarterTeams') {
        const teamList = body.lang === 'en' ? STARTER_DATA.en.teams : STARTER_DATA.zh.teams;
        const presetList = body.lang === 'en' ? STARTER_DATA.en.starters : STARTER_DATA.zh.starters;
        const catalog = new Map(teamList.map((t) => [t.id, t]));
        const importedTeams = []; const skippedTeams = []; const autoImportedPresets = [];
        for (const id of body.ids || []) {
          const tpl = catalog.get(id); if (!tpl) continue;
          for (const pid of [...new Set(tpl.members.map((m) => m.presetId))]) {
            if (mockState.presets.some((p) => p.id === pid)) continue;
            const presetTpl = presetList.find((t) => t.id === pid); if (!presetTpl) continue;
            mockState.presets.push({ ...presetTpl, enabled: true }); autoImportedPresets.push(pid);
          }
          if (mockState.teams.some((t) => t.id === tpl.id)) {
            if (body.conflictMode === 'skip') { skippedTeams.push(tpl.id); continue; }
            let finalId = tpl.id + '-imported'; let seq = 2;
            while (mockState.teams.some((t) => t.id === finalId)) finalId = tpl.id + '-imported-' + (seq++);
            mockState.teams.push({ ...tpl, id: finalId }); importedTeams.push({ id: finalId, action: 'renamed', from: tpl.id }); continue;
          }
          mockState.teams.push({ ...tpl }); importedTeams.push({ id: tpl.id, action: 'created' });
        }
        mockRev++;
        return withState({ ok: true, importedTeams, skippedTeams, autoImportedPresets });
      }
      if (body.action === 'upsert') { const i = mockState.presets.findIndex((p) => p.id === (body.originalId || body.preset.id)); if (i >= 0) mockState.presets[i] = body.preset; else mockState.presets.push(body.preset); mockRev++; }
      if (body.action === 'upsertTeam') { const i = mockState.teams.findIndex((tm) => tm.id === (body.originalId || body.team.id)); if (i >= 0) mockState.teams[i] = body.team; else mockState.teams.push(body.team); mockRev++; }
      return withState({ ok: true, items: mockState.trash });
    };
    const slots = {};
    window.__ModuleLoader__ = {
      load(mod) {
        const plugin = mod.factory((name) => { if (name === 'react') return window.React; throw new Error(name); });
        plugin.apply({
          slots: {
            inject(_name, fn) { fn(); },
            register(meta, Comp) { slots[meta.name] = Comp; },
          },
        });
        const root = ReactDOM.createRoot(document.getElementById('app'));
        root.render(React.createElement(slots.main));
        if (slots['conversation.input.left']) {
          const holder = document.createElement('span');
          document.getElementById('composer-slot').prepend(holder);
          ReactDOM.createRoot(holder).render(React.createElement(slots['conversation.input.left']));
        }
      },
    };
  </script>
  <script src="/client.js"></script>
</body>
</html>`

const server = createServer((req, res) => {
	if (req.url === '/client.js') {
		res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' })
		res.end(readFileSync(join(root, 'client.js'), 'utf8'))
		return
	}
	res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
	res.end(HTML)
})

server.listen(port, '127.0.0.1', () => {
	console.log('dsh-agent-presets preview running at http://127.0.0.1:' + port)
})
