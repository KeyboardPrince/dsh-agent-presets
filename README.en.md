# dsh-agent-presets

[简体中文](README.md) | English

> Reusable Subagent Presets & Preset Agent Teams for DeepSeek Harness (DSH): save your favorite specialist subagents and multi-agent squads as hot-reloading templates, dispatch them in one call from the main session, and integrate seamlessly with DSH native Agent Teams.

## Highlights

- **Local Bundled Template Library & Inline Team Members**: Ships `templates/catalog.json` inside the npm package (24 curated subagents + 8 curated teams; fresh installs still start with 0 presets, zero network fetch), with tool compatibility mapping (`shell` → `pwsh`/`bash`, alias mapping, non-blocking fallback) and enforced `mcpMode: 'none'` on import. Team members are self-contained inline snapshots that never pollute the Subagents list.

- **Clean Dual-Tab Workbench (Subagents | Preset Teams)**:
  - **Subagent Presets**: Bundle system prompts, model overrides, reasoning effort, tool allowlists, MCP allowlists, and local `.dsh/skills/*/SKILL.md` skills into reusable templates.
  - **Preset Teams**: Visually pick existing subagents into a squad with duplicate-role support, per-member assignments, **Parallel** execution (ideal with DSH native Agent Teams), or **Staged 1-2-3** waves, automatically injecting teammate boundaries to prevent duplicate work or file collisions.
  - **Referential Integrity**: Warns before deleting any subagent referenced by a team, cascades preset ID renames across all teams with zero broken links, and flags missing or disabled members immediately.
- **Built-in Starter Gallery (24 Subagents + 8 Curated Teams)**: Browse by category, search, multi-select and single-click "Import this template now". Instant local offline browsing with automatic tool compatibility fallback. Team template members are self-contained inline snapshots and import without creating subagent presets.
- **`/agent-presets <requirement>` Unified Skill Entry**: Type `/agent-presets` (at line start or after whitespace) followed by a plain-language request. The main session searches installed presets/teams and built-in templates via `lookup_preset`, shows an interactive card for one-click import on template matches, or offers guided creation when nothing matches.
- **Plugin Settings Dialog & Usage Sorting**: Manage Auto-Dispatch, per-project recent memory, default model/effort for new presets, auto-compaction threshold (50%–90%), time-context toggle, usage stats clearing, and one-click local directory copy from the header gear button. List rows display dispatch counts and 30-day inactivity badges, with **Default / Most Used / Recent** sorting and bulk model/effort updates.
- **Visible Reasoning Effort Tiers & Auto-Fallback**: Model dropdowns and field hints display each model's supported reasoning effort tiers directly. At dispatch time, if a preset's configured effort is unsupported by the target model, it automatically downgrades to the closest supported tier (or strips the parameter on retry) instead of hard-failing.
- **Runtime-Enforced MCP Allowlist**: When `mcp` is set on a preset, all `mcp__*` tools outside the allowlist are hidden via `tools.restrict` and blocked before execution via `tools.guard` inside that agent's scope. Leaving `mcp` empty imposes no restriction.
- **Built-in Editor Playground**: Zero-token dry-run prints the exact compiled execution plan (plugins, `agentOptions`, rendered prompt, and lint report). Optional live test runs default to a read-only sandbox that strips write/shell tools and disables MCP.
- **Strict `.dsh/skills/*/SKILL.md` Mounting**: Scans workspace `<workspace>/.dsh/skills/*/SKILL.md` (priority) and global `~/.dsh/skills/*/SKILL.md` (fallback), injecting selected skill bodies and paths into subagents with live file-watch sync.
- **Lightweight Auto-Dispatch Toggle**: Placed at the right end of the tab bar (off by default). When enabled, injects only 3 library-level routing preferences not covered by the host (proactive triage for complex tasks, preferring matching preset teams, and follow-up rework via `send_message`), delegating parallel/file-boundary/task-board mechanics cleanly to DSH native guidance.
- **Composer Quick-Pick Button**: Subtle icon button on the left of the chat composer with full keyboard navigation (`↑/↓`/`Enter`/`Tab`/`Esc`), per-project recent history, **Project** scope badges, capability & short model badges, and a mini Auto-Dispatch toggle in the footer (automatically falls back to clipboard copy if direct insertion is unavailable).
- **On-Demand JIT Registration, Cold-Resume Boundary & Startup Opt-In**: Registers zero presets at startup by default so DSH's global mode dropdown stays clean. Dispatches atomically persist immutable rendered definitions and frozen MCP specs to `~/.dsh/agent-presets/.session-bindings.json` (dual-bounded LRU) and recover them when the owning root session opens. **Cross-restart boundary**: opening a cold child session directly after a restart without opening its root session may miss its unregistered preset key; if you need direct cold-child resume across restarts, enable the opt-in **`keepPresetsRegisteredOnStartup`** switch under Plugin Settings → Advanced (restores enabled presets, variants, and team snapshots on startup, at the cost of listing them in the host mode dropdown).
- **DSH 0.4.0 Layered Defaults & Real Telemetry**: On `>=0.4.0-rc.1` hosts, mounts the `compaction` isolate group (on by default, threshold 50%–90%; turning it off omits the whole group including overflow auto-recovery), `dsh-tool-jobs`, `dsh-tool-subagent-control` (on for teams, off for solo; never mounts `dsh-tool-agent-team`), `dsh-agent-instructions`, `dsh-time-context` (off by default), and `apply_patch` (with `edit`). New presets default to `mcpMode: 'none'` for least privilege; workspace `.dsh/presets` cannot silently override global presets of the same ID and strips `extraPlugins` with a warning. Telemetry separates launch rate from real `completed` completion rate (via `activation.result`) and supports `timeoutMs` interrupt guardrails.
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

# Run all 15 regression, performance invariant, and DSH UI spec test suites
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
