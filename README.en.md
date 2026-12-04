# des-design

[简体中文](./README.md) | **English**

<!-- Hero -->
<div align="center">
  <img src="./icon.svg" alt="des-design icon" width="72" height="72" />

  <b style="font-size: 1.15em;">One entry, five stations: slides / web page / image cards / copy / canvas</b><br /><br />
  <code>chat-driven edits</code> <code>slide engine</code> <code>six-step web</code> <code>real card engine</code> <code>DrawAI canvas</code> <code>annotation feedback</code> <code>model bridge</code> <code>zh / en UI</code><br /><br />
  A "design desk" that covers slides, web pages, canvas and cards — <b>talk to it against your project, export when done</b>.
</div>

## ✨ What it does

The goal is to pull design capability scattered across plugins and skills into one workbench: keep one design flow, cut the rework, and let each part do what it is best at.

- **🏠 Entry** — a full-page workbench (home / library / five stations); the sidebar has two states, expanded in the main area and collapsed to a 56px icon rail inside a station, leaving horizontal room to the content
- **🎞️ Slides** — reuses the `dsh-ppt@1.1.4` engine (43 capabilities): 16:9 lightbox, live frame bridge, five-tab workbench; pages / theme / fonts and colors / density / candidate frames / 14 exports; background export queue (concurrency 1, cancellable); old decks can be imported from PPTX / Excel / Word / PDF
- **🌐 Web page** — six steps to a site (brief → structure → style → generate → preview → export), knowledge layer plus render layer skills, output is a self-contained single-page HTML (no scripts, no external links); missing render dependencies are reported honestly as `degraded`
- **🃏 Image cards** — a real engine renders `cards.html`, whole-group replacement, async write to disk; aspect ratios `3:4` / `1:1` / `4:5` / `9:16` / `21:9`, body copy capped at 120 characters
- **✍️ Copy** — rewrite / tone tabs with diff preview; results are written back into the project instead of being handed over as loose text
- **🎨 Canvas** — DrawAI canvas with video / audio / storyboard cards removed (`dsh-drawai@0.4.9` allowlisted): single-endpoint save, revision checks, concurrency lock and backups
- **💬 Chat control plane** — the vendored `dsh-rea` host half is mounted at `/des-design/api/rea/*`; the design persona replaces the reverse-engineering persona, tool surface is guarded (shell / background jobs / sub-agents / worktrees / MCP are all refused); skills float to the top for the current station, with question navigation, stop and streaming receipts
- **🖼️ Library / samples / assets** — content-addressed assets (`/assets/:sha`), index + migration + GC; broken assets can be re-pointed
- **🧷 Web annotations** — click-to-annotate inside the station preview; numbering and anchors are recorded and sent back to the chat, so revisions have evidence
- **🪟 Built-in browser** — a docked column on the right, multiple tabs, zoom and clamped width, preferences persisted per conversation
- **⚙️ Settings** — five tabs (settings / default preferences & appearance / version / status check / model settings); project save root and default export directory live in one place
- **🔌 Model bridge** — CLI / MCP / HTTP share one core (policy, rate limit, audit); write tools need explicit confirmation, and turning it off closes all three transports at once

## 🚀 Install

**Prerequisites**: DSH is installed (desktop app, or `dsh web` runs), Node.js ≥ 20 and npm ≥ 10. The desktop app ships a pnpm runtime used for profile installs.

**Status**: as of 2026-12-04 the package `des-design` is not published to npm yet, so **mounting from source** is the default channel; the npm channel works right after the first `npm publish` — see "📦 npm publish" below.

### Channel A: mount from source (current default)

```powershell
git clone https://github.com/xzgjj/dsh-design-Workspace.git D:\dsh\plugins\des-design
cd D:\dsh\plugins\des-design
npm install
npm run build
```

Then wire it into the profile in two places (**miss one and you get an empty panel**):

```jsonc
// C:\Users\<you>\.dsh\profiles\desktop\package.json
{
  "dependencies": { "des-design": "link:D:/dsh/plugins/des-design" },
  "dsh": { "profile": { "bundles": ["...", "des-design"] } }
}
```

```powershell
cd C:\Users\<you>\.dsh\profiles\desktop
pnpm install
```

## 🗂️ Data directory and configuration

Default data root is `%DSH_HOME%\des-design` (on Windows usually `C:\Users\<you>\.dsh\des-design`). Precedence: CLI `dataDir` > profile `config.dataDir` > `$DSH_HOME/des-design`.

```text
<dataDir>/
  projects/<projectId>/          # projects; exports/page.html, cards.html and other artifacts
  annotations/                   # web annotations (200 max per page)
  workspaces/<kind>/             # per-station workspaces
  canvas-files/                  # DrawAI canvas documents and .meta.json
  imports/                       # dropped files land here
  conversations/                 # conversation threads and drafts
  bridge/                        # bridge call logs and session heartbeats
  trace/                         # internal tracing (read-only)
  index.json  library.json  settings.json  state.json  canvas-root.json
```

## ⌨️ Shortcuts

| Action | Key |
|---|---|
| Search works | `Ctrl/Cmd + K` (jumps to the library and focuses the search box) |
| New (opens the slides station) | `Ctrl/Cmd + N` |
| Switch station | `Ctrl/Cmd + 1`–`4` (slides / web / cards / copy) |
| Clear search | `Esc` |

## 🛠️ Develop and build

```powershell
npm install        # esbuild + typescript + type packages
npm run typecheck  # tsc --noEmit
npm run build      # two esbuild passes: host/node ESM + client/IIFE, plus unit-testable pure-logic bundles
npm test           # node --test: tests/unit + tests/integration
npm run verify     # delivery self-check (package entry, patch, locale, icon, artifacts)
npm run ci:fast    # typecheck → build → unit → contract/vendor/lint/registry/policy gates
npm run ci         # main gate: typecheck → build → test → ci:fast → verify
npm run ci:gate    # all 18 gates (complexity / duplication / unused exports / scope / SPEC alignment)
npm run ci:install-hooks   # install .githooks (pre-commit / pre-push both run run-all)
```

**Artifacts**: `lib/host/index.js` (host half, Node ESM), `lib/client.js` (browser IIFE, calls `window.__ModuleLoader__` exactly once), `lib/cli.js`, `lib/bridge.js` (standalone entry spawned by the MCP client), `lib/canvas.js|css` (canvas engine), plus a set of pure-logic bundles used by the Node tests (`lib/conversation-sse.js`, `lib/browser-model.js`, …).

**Architecture**: one npm package with a host / client split.

```text
src/shared    pure functions and contracts (DTOs, error codes, Op validation, plan and render)
src/host      host half: trust fence, routes, services, repositories, storage, bridge, tracing
src/client    client half: entry registration + React UI (React is injected by the host)
src/cli       ops CLI
src/vendor    allowlisted rea / drawai integration (MANIFEST records upstream version and hash)
tests         unit / integration / e2e + registry.md registration
```

- Entry wiring is fixed: the `sidebar.panellist` line and the `main` panel with the same name **must share one id**; the bundle top level may call `__ModuleLoader__.load()` exactly once and every other side effect lives in the factory or `apply`;
- One route prefix: `/des-design/api/*`; the external contract only lives in `docs/CONTRACT.md`, and `check-contract` guards drift with a snapshot;
- Upstream is read-only: vendor code is adapted, never rewritten, and `vendor-integrity` verifies hashes.

**CI**: GitHub Actions runs `contract / quality / unit(20,22) / integration / e2e / sanitizers / verify / scope` and finishes with `ci-result`; local and CI share the same scripts (`scripts/ci/run-all.mjs`), with no automatic retry.

## 📦 npm publish (maintainers)

```powershell
# 1. the guard rail must be removed before publishing (package.json currently has "private": true)
# 2. bump versions separately: package version / CONTRACT_VERSION / ADAPTER_VERSION are independent
npm version minor          # creates a git tag
npm run ci                 # publish only when green
npm publish --access public

# 3. verify
npm view des-design version
npx -y --package @deepseek-ai/dsh dsh plugin --profile desktop add des-design@<version>
```

- What gets published is decided by `files`: `lib`, `locale`, `cordis.patch.yml`, `icon.svg`, `docs`. `docs/` is ignored by `.gitignore` in this repository, so a clean clone will not carry it — confirm `docs/` exists at pack time if docs must ship with the package.
- Versioning: any incompatible field or semantic change must bump `CONTRACT_VERSION` together with `docs/CONTRACT.md`; adding a backward-compatible route only bumps the package version.

## 🔐 Security

- **Trust fence** — every request first passes `request-trust.ts`: loopback Host plus same-origin Origin, explicitly rejecting `cross-site` and `Origin: null`; the DSH web server has no auth, so the fence is the only entry defense
- **Path boundaries** — projects, assets, imports and previews are all confined to the data root and the session cwd; escapes return `TARGET_NOT_FOUND` and never directory contents
- **Writes** — atomic write + lock + recovery; a stale revision returns `REVISION_CONFLICT` instead of overwriting
- **Preview isolation** — web page and browser content run in a sandboxed iframe / a CSP'd direct route; external links open in the docked column by default
- **Secrets** — the image generation `apiKey` is only ever exposed as `hasKey`, never echoed in clear; an empty string means "unchanged", only `clearKey` deletes it
- **Bridge** — policy allowlist + explicit confirmation for write tools + rate limit + daily logs (trimmed at 8 MiB); with the master switch off, CLI and MCP both stop working, no way around the gate

## 🖥️ Platform support

Windows is the primary verification platform (real desktop app plus the full gate); Linux / macOS are covered by the GitHub Actions Node 20 / 22 matrix for unit, integration and e2e. Path handling forks on drive letters versus `path.win32`, so on another platform run `npm run verify` and `node lib/cli.js doctor` once first.

## 🔗 Related plugins

- **dsh-ppt**: slide engine (this plugin reuses its `createEngine` and style catalog, MIT)
- **dsh-drawai**: canvas engine (allowlisted and trimmed, MIT)
- **dsh-rea**: chat control plane (vendored, adapted only as a carrier)
- **dsh-better-sidebar**: dual workbench sidebar; the README structure and sidebar interactions here take it as reference
