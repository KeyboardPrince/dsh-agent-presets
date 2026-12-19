# dsh-agent-presets

[简体中文](README.md) | English

> Reusable Subagent Presets & Preset Agent Teams for DeepSeek Harness (DSH): save your favorite specialist subagents and multi-agent squads as hot-reloading templates, dispatch them in one call from the main session, and integrate seamlessly with DSH native Agent Teams.

## Highlights

- **v2 Cloud Template Library & Inline Team Members**: The template catalog moved out of the npm package and is fetched on demand from GitHub Raw primary / jsDelivr mirror with a local cache (`.cache/templates-catalog.json`) and a configurable Cloud template source URL; includes a DSH tool compatibility layer (logical `shell` → `pwsh`/`bash`, tool alias mapping, non-blocking drop of unknown tools). Team members are now self-contained inline snapshots (full systemPrompt / tools / model / reasoningEffort / extraPlugins fields) that never reference or pollute the Subagents list, with member editing, Save as subagent, and automatic legacy `presetId` team migration. `/preset` now runs an adaptive interview (1–3 focused questions max) with a mandatory preview confirmation before saving. Storage is global-only at `~/.dsh/agent-presets` (no scope selector).

- **Clean Dual-Tab Workbench (Subagents | Preset Teams)**:
  - **Subagent Presets**: Bundle system prompts, model overrides, reasoning effort, tool allowlists, MCP allowlists, and local `.dsh/skills/*/SKILL.md` skills into reusable templates.
  - **Preset Teams**: Visually pick existing subagents into a squad with duplicate-role support, per-member assignments, **Parallel** execution (ideal with DSH native Agent Teams), or **Staged 1-2-3** waves, automatically injecting teammate boundaries to prevent duplicate work or file collisions.
  - **Referential Integrity**: Warns before deleting any subagent referenced by a team, cascades preset ID renames across all teams with zero broken links, and flags missing or disabled members immediately.
- **Cloud Starter Gallery (24 Subagents + 8 Curated Teams)**: Browse by category, search, multi-select and single-click "Import this template now". Templates are fetched on demand with local caching, a custom template source URL, and tool compatibility fallback. Team template members are self-contained inline snapshots and import without creating subagent presets.
- **`/preset <requirement>` Slash Command**: Type `/preset` followed by a plain-language request (with optional screenshots or attachments). The main session asks up to 1–3 focused clarifying questions with recommended options, shows a structured preview, and only saves after explicit user confirmation; teams are saved directly via `save_team` with inline members.
- **Plugin Settings Dialog & Usage Sorting**: Manage Auto-Dispatch, per-project recent memory, default model/effort for new presets, cloud template source URL, usage stats clearing, and one-click local directory copy from the header gear button. List rows display dispatch counts and 30-day inactivity badges, with **Default / Most Used / Recent** sorting and bulk model/effort updates.
- **Visible Reasoning Effort Tiers & Auto-Fallback**: Model dropdowns and field hints display each model's supported reasoning effort tiers directly. At dispatch time, if a preset's configured effort is unsupported by the target model, it automatically downgrades to the closest supported tier (or strips the parameter on retry) instead of hard-failing.
- **Runtime-Enforced MCP Allowlist**: When `mcp` is set on a preset, all `mcp__*` tools outside the allowlist are hidden via `tools.restrict` and blocked before execution via `tools.guard` inside that agent's scope. Leaving `mcp` empty imposes no restriction.
- **Built-in Editor Playground**: Zero-token dry-run prints the exact compiled execution plan (plugins, `agentOptions`, rendered prompt, and lint report). Optional live test runs default to a read-only sandbox that strips write/shell tools and disables MCP.
- **Strict `.dsh/skills/*/SKILL.md` Mounting**: Scans workspace `<workspace>/.dsh/skills/*/SKILL.md` (priority) and global `~/.dsh/skills/*/SKILL.md` (fallback), injecting selected skill bodies and paths into subagents with live file-watch sync.
- **Lightweight Auto-Dispatch Toggle**: Placed at the right end of the tab bar (off by default). When enabled, injects only 3 library-level routing preferences not covered by the host (proactive triage for complex tasks, preferring matching preset teams, and follow-up rework via `send_message`), delegating parallel/file-boundary/task-board mechanics cleanly to DSH native guidance.
- **Composer Quick-Pick Button**: Subtle icon button on the left of the chat composer with full keyboard navigation (`↑/↓`/`Enter`/`Tab`/`Esc`), per-project recent history, **Project** scope badges, capability & short model badges, and a mini Auto-Dispatch toggle in the footer (automatically falls back to clipboard copy if direct insertion is unavailable).
- **Zero Mode-Menu Pollution (JIT Registration)**: Never floods DSH's global mode dropdown or Settings → Agent Presets at startup. Subagent presets register on demand during dispatch, stay alive for the parent session's follow-up turns, and unregister cleanly when the session ends.
- **Minimal Context Footprint & Lazy Prompt Loading**: Main session exposes only 4 focused tools, caps the injected catalog at 8 pinned/top presets + 3 teams (cutting fixed per-turn prompt size by 65%+), and loads full `systemPrompt` bodies on demand only when opening the editor.
- **Zero-Restart Markdown Storage (global-only)**: All data lives in `~/.dsh/agent-presets` (`presets/*.md` & `teams/*.md`), with atomic writes, Trash one-click restore, and self-contained Team Pack import/export; inline team members carry full systemPrompt snapshots.
- **Zero Third-Party Runtime Dependencies & Clean Fresh Install**: Built purely on Node.js built-ins + host React, with zero pre-installed clutter.

## Screenshots

| Subagent List (Usage Sorting & Auto-Dispatch) | Plugin Settings Dialog |
| --- | --- |
| ![Subagent List](docs/ui-list.png) | ![Plugin Settings](docs/ui-settings.png) |

| Composer Quick-Pick | Starter Gallery · Subagents |
| --- | --- |
| ![Composer Quick-Pick](docs/ui-composer.png) | ![Starter Gallery Subagents](docs/ui-gallery.jpg) |

| Subagent Editor | Starter Gallery · Preset Teams |
| --- | --- |
| ![Subagent Editor](docs/ui-editor.png) | ![Starter Gallery Teams](docs/ui-gallery-teams.png) |

![Preset Team Editor](docs/ui-team-editor.png)

## Main-Session Tools (4 Focused Tools, Root Agent Only)

| Tool | Purpose |
| --- | --- |
| `dispatch_preset_agent` | Dispatch a single subagent by preset ID (supports concurrency, `task_label`, per-call model/effort overrides, target files, and acceptance criteria) |
| `dispatch_preset_team` | Dispatch an entire preset team (all at once in `parallel`, or step-by-step via `stage` + `handoff_summary`, with `dry_run` preview) |
| `lookup_preset` | Read-only search for preset or team summaries (`query`/`tag` filters); pass `id` to fetch the full `systemPrompt` or team roster |
| `manage_presets` | Unified hot-reloading management entry: create/update/batch-patch/delete presets, manage teams & rosters, rollback history, and restore from Trash |

## Development & Verification

```bash
# Rebuild the browser panel bundle client.js (zero-dependency concat of src/client/*.js)
node scripts/build-client.mjs

# Verify client.js is in sync with src/client/*.js
node scripts/build-client.mjs --check

# Launch local light/dark preview shell (default http://127.0.0.1:4173)
node scripts/preview-panel.mjs

# Run all 11 regression, performance invariant, and DSH UI spec test suites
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
```
