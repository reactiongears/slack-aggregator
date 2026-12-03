# Slack Aggregator → Electron Rebuild Plan

## Why Electron

Today's fragility comes from the dev-server launch model, not the code:

- **Stale PID + watcher script** — the #1 cause of "won't start after reboot"
- **Dev server cold-compile** — `npm run dev` takes 10-15s and depends on node_modules + network
- **node_modules corruption** — macOS iCloud/Time Machine occasionally mangles `node_modules/`, requiring reinstall
- **No real app identity** — no Dock icon, no single-click launch, no "Open at Login"

Electron fixes all of these by shipping a versioned `.app` bundle with `node_modules` frozen inside, a real main process that owns the SQLite DB and Slack clients, and the UI as a renderer. One icon, one click, no dev server.

## Architecture target

```
┌─────────────────────────────────────────────────────────┐
│ Slack Aggregator.app (Electron)                         │
│                                                         │
│  Main Process (Node)                                    │
│  ├── SQLite (better-sqlite3, user data dir)             │
│  ├── Slack WebClient pool (one per workspace)           │
│  ├── Scheduler (30s tick)                               │
│  ├── IPC handlers (ipcMain.handle)                      │
│  ├── OAuth/browser-auth (Puppeteer, unchanged)          │
│  └── BrowserWindow + Tray icon                          │
│                                                         │
│  Renderer Process (Chromium)                            │
│  ├── React 19 + existing components, unchanged          │
│  ├── SWR over an `api` preload bridge (not fetch)       │
│  └── Ships as static build (no Next.js server)          │
└─────────────────────────────────────────────────────────┘
```

The renderer stays a single-page React app. The Next.js App Router / API routes go away — they're replaced by IPC handlers in the main process. The existing `lib/slack/*`, cache, scheduler, ignores, etc. all move into main with minimal changes.

## Stack decisions

| Concern | Choice | Why |
|---|---|---|
| Framework | Electron 35+ | Stable, native modules work, familiar |
| Renderer build | Vite + React 19 | Next.js is overkill for a local SPA; Vite is ~10x faster cold-start |
| Routing | React Router or none | App is single-view; router only if we split settings into a page |
| State/fetch | Keep SWR | Works fine with a custom fetcher calling `window.api.*` |
| IPC | `contextBridge` + `ipcRenderer.invoke` | Safe, typed, no `nodeIntegration` |
| Packaging | `electron-builder` | Mature, code-signing, auto-update hooks |
| Native deps | `@electron/rebuild` | Rebuilds `better-sqlite3` for Electron's Node ABI |
| Icon/tray | `Tray` + native menu | Enables background-only mode, close-to-tray |
| Auto-launch | `app.setLoginItemSettings` | "Start at login" without `launchd` plist |
| Storage path | `app.getPath('userData')` | `~/Library/Application Support/Slack Aggregator/` |

**Not using:** electron-forge (heavier), Next.js (no reason to keep it), Electron Fiddle, remote module.

## Repo layout after migration

```
slack-aggregator/
├── electron/
│   ├── main.ts              # app entry, BrowserWindow, tray, auto-launch
│   ├── preload.ts           # contextBridge exposing window.api.*
│   ├── ipc/
│   │   ├── feed.ts          # ported from src/app/api/feed/route.ts
│   │   ├── workspaces.ts    # ported from src/app/api/workspaces/*
│   │   ├── ignores.ts
│   │   ├── send-message.ts
│   │   ├── mark-read.ts
│   │   ├── add-reaction.ts
│   │   ├── auth.ts          # browser-auth flow
│   │   ├── channels.ts
│   │   ├── scheduled-messages.ts
│   │   └── auto-replies.ts
│   └── services/
│       ├── db.ts            # better-sqlite3 singleton, userData path
│       ├── scheduler.ts     # 30s tick
│       └── slack-clients.ts # WebClient pool per workspace
├── renderer/                # was src/app + src/components
│   ├── index.html
│   ├── main.tsx             # React entry
│   ├── App.tsx
│   ├── components/          # unchanged, moved from src/components
│   ├── hooks/               # unchanged, fetcher swapped
│   └── lib/                 # renderer-safe bits only
├── shared/
│   └── types.ts             # IPC contract types, shared with both sides
├── build/
│   ├── icon.icns
│   └── entitlements.mac.plist
├── electron-builder.yml
├── vite.config.ts
├── tsconfig.main.json       # main process TS config
├── tsconfig.renderer.json
└── package.json
```

## IPC contract

One preload script exposes a typed `window.api`:

```ts
// electron/preload.ts
contextBridge.exposeInMainWorld('api', {
  feed: {
    get: () => ipcRenderer.invoke('feed:get'),
    refresh: () => ipcRenderer.invoke('feed:refresh'),
  },
  workspaces: {
    list: () => ipcRenderer.invoke('workspaces:list'),
    remove: (id: string) => ipcRenderer.invoke('workspaces:remove', id),
    addViaBrowser: () => ipcRenderer.invoke('workspaces:add'),
  },
  messages: {
    markRead: (p) => ipcRenderer.invoke('messages:mark-read', p),
    send: (p) => ipcRenderer.invoke('messages:send', p),
    addReaction: (p) => ipcRenderer.invoke('messages:add-reaction', p),
  },
  ignores: { /* ... */ },
  scheduled: { /* ... */ },
  autoReplies: { /* ... */ },
});
```

SWR keeps working — the fetcher becomes `(key) => window.api[...]()` instead of `fetch(url)`.

**Events (main → renderer):** `feed:updated` pushed from the scheduler lets the UI react instantly instead of polling. This replaces the 20s SWR `refreshInterval` and is a real UX win.

## Migration phases

### Phase 0 — Freeze scope & snapshot (0.5 day)

- Tag current working state: `git tag pre-electron-v1`
- Enumerate all API routes and their request/response shapes (grep `src/app/api/**/route.ts`)
- Confirm which features are in scope for v1 vs. deferred

**Exit criteria:** route inventory doc; tagged commit; list of files to delete post-migration.

### Phase 1 — Scaffold the Electron shell (1 day)

- `npm i -D electron electron-builder @electron/rebuild vite @vitejs/plugin-react` (keep existing React/SWR/etc.)
- Create `electron/main.ts` that loads a `BrowserWindow` pointing at `http://localhost:5173` (Vite dev) or `file://dist/index.html` (prod)
- Create `vite.config.ts` pointing at `renderer/`
- Create two `tsconfig.json` (main + renderer) — main is `module: commonjs`, renderer is `module: esnext`
- `package.json` scripts:
  - `dev`: run Vite + Electron concurrently (use `concurrently` + `wait-on`)
  - `build:renderer` → `vite build`
  - `build:main` → `tsc -p tsconfig.main.json`
  - `build` → both, then `electron-builder`
- Rebuild native modules: `electron-rebuild -f -w better-sqlite3`

**Exit criteria:** blank window opens, DevTools accessible, `better-sqlite3` loads without errors.

### Phase 2 — Move shared lib into main process (1 day)

Most of `src/lib/` is already framework-agnostic. Move with minimal changes:

- `src/lib/slack/*` → `electron/services/slack/` — unchanged
- `src/lib/cache/feed-cache.ts` → `electron/services/feed-cache.ts` — unchanged
- `src/lib/db.ts` → `electron/services/db.ts` — **change path to `app.getPath('userData') + '/cache.db'`**
- `src/lib/scheduler.ts` → `electron/services/scheduler.ts` — unchanged
- `src/lib/ignores.ts` → `electron/services/ignores.ts` — **change path to userData**
- Env vars: read from `.env` in dev via `dotenv`, from a JSON config file in the userData dir in prod. Drop Next.js env handling.

**Exit criteria:** main process starts, opens DB at userData path, scheduler ticks, no errors.

### Phase 3 — Port API routes to IPC handlers (2 days)

One by one, convert each `src/app/api/*/route.ts` to an IPC handler. Pattern:

```ts
// Before (Next): export async function GET(req) { ... return Response.json(x) }
// After (Electron main):
ipcMain.handle('feed:get', async () => { /* same body, return plain object */ });
```

Order of migration:
1. `workspaces:list` — simplest, read-only
2. `feed:get` — core feature, exercises cache + Slack clients
3. `feed:refresh` + broadcast `feed:updated` event
4. `messages:mark-read`
5. `messages:send`
6. `messages:add-reaction`
7. `ignores:*`
8. `workspaces:remove` + `workspaces:add` (Puppeteer flow)
9. `scheduled-messages:*`
10. `auto-replies:*`

Each handler gets a unit-ish test: call via `electron-mocha` or just a Node script that does `require()` and invokes it.

**Exit criteria:** every handler implemented, contract types in `shared/types.ts` match on both sides.

### Phase 4 — Wire renderer to `window.api` (1 day)

- Move `src/components/`, `src/hooks/`, emoji-mart usage into `renderer/`
- Replace `useSWR('/api/feed', fetcher)` with `useSWR('feed', () => window.api.feed.get())`
- Same for every hook
- Add a `window.api.on('feed:updated', cb)` listener in the top-level component → calls `mutate('feed')`
- Delete `src/app/` entirely (Next pages/layout/route files)

**Exit criteria:** app opens, workspace list renders, feed loads, mark-read/send/react all work, emoji picker works.

### Phase 5 — Tray, auto-launch, polish (1 day)

- Tray icon with unread count badge (macOS: `tray.setTitle('3')`)
- Close-to-tray instead of quit (hide window on close, quit via tray menu only)
- "Open at Login" toggle in settings → `app.setLoginItemSettings`
- Dock badge: `app.setBadgeCount(totalUnread)` on every `feed:updated`
- Global hotkey (optional): `globalShortcut.register('Cmd+Shift+S', showWindow)`
- App icon (reuse `app_icon.psd` → export `.icns` via `iconutil`)

**Exit criteria:** clicking the `.app` shows window; red badge on dock matches unread count; tray icon works; login-item toggle persists.

### Phase 6 — Packaging & signing (1 day)

- `electron-builder.yml` with mac target `dmg` + `zip`, `arm64` only
- **Code signing:** developer certificate from the keychain; set `CSC_NAME`
- **Notarization:** `notarize: true` with app-specific password or API key
- `afterSign` hook to staple notarization ticket
- First build: `npm run build` → get a signed `.app` in `dist/`

**Why bother signing for a personal app:** without it, macOS quarantines the `.app` on every download/move and won't let it auto-launch. With signing + notarization it just works.

**Deferred (not v1):** auto-updates. For a single-user app, `git pull && npm run build` is fine.

### Phase 7 — Migration cleanup (0.5 day)

- Delete `src/app/`, `next.config.ts`, Next dependency, `scripts/launch.sh`, `scripts/setup.mjs`, watcher pid logic
- Move existing `data/cache.db` → `~/Library/Application Support/Slack Aggregator/cache.db` on first run (one-shot migration code in main)
- Update `README.md`: how to dev, how to build, where data lives
- Delete stale docs (`docs/teams-*` already gone)

**Exit criteria:** repo has no trace of Next.js; `npm run dev` opens Electron; `npm run build` produces a signed `.app`; existing DB is picked up seamlessly.

## Risk register

| Risk | Likelihood | Mitigation |
|---|---|---|
| `better-sqlite3` rebuild breaks on Electron upgrades | Medium | Pin Electron version; CI script runs `electron-rebuild` |
| Puppeteer flow (add-workspace) breaks under Electron | Low | Puppeteer uses its own Chrome install; behavior unchanged |
| IPC payloads exceed 100MB default | Low | Feed is bounded (~thousands of messages); monitor, switch to chunking if needed |
| Notarization fails on first build | Medium | Dry-run notarize early in Phase 6; common failures are entitlements + hardened runtime |
| Migration loses existing DB | Medium | First-run copies from `./data/cache.db` to userData if present; keep original until verified |
| Dev-mode hot reload doesn't cover main process | Low | Main-process changes need full restart — acceptable, or add `electron-reload` if painful |

## Effort estimate

**Total: 7-8 days of focused work.**

- Scaffold: 1 day
- Port logic to main: 3 days
- Wire renderer: 1 day
- Tray + auto-launch: 1 day
- Packaging + signing: 1 day
- Cleanup + testing: 0.5-1 day

Could compress to 4-5 days if tray/auto-launch/signing are deferred to v1.1.

## Rollback plan

Until Phase 7 deletion, both stacks coexist. Rollback is `git checkout pre-electron-v1`. Data stays in `./data/` until explicitly migrated, so no risk of losing state during Phases 1-6.

## Open questions

1. **Single window vs. menu-bar-only?** Proposed: single window that can be hidden to tray. Alternative (Bartender-style tray popover) is slicker but adds a lot of tray UI complexity.
2. **Notifications?** macOS native notifications on new unread messages would be a real feature add. Not required for parity but easy with `new Notification()` in renderer. Flag as v1.1.
3. **Multi-window?** Not in scope. Feed is single-surface.
4. **Deep links (`slack-agg://workspace/foo`)?** Not useful for a personal app. Skip.

## First concrete step

If you approve this plan, the first PR is Phase 1 only: `electron/main.ts` booting a blank window against the existing Vite-built renderer stub, no logic migrated yet. That validates the toolchain works on this machine (native module rebuild, signing keychain access) before committing to the port.
