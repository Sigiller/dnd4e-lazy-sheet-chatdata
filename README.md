# dnd4e Lazy Sheet ChatData

Foundry VTT **14** module for **dnd4e** 0.9.x: faster first actor-sheet open by deferring `getChatData` / part of `enrichHTML` for collapsed rows and related patches under `lib/*`. Requires **lib-wrapper**.

Repository: https://github.com/Sigiller/dnd4e-lazy-sheet-chatdata

## Chat guard: saving throws without the actor copy

dnd4e 0.9.2–0.9.3 passes the Save dialog's own options to `rollSave`, so every saving throw rolled through the dialog stores the whole actor (350–550 KB) in `rolls[].options` of its chat message ([dnd4eBeta#481](https://github.com/EndlesNights/dnd4eBeta/issues/481)). `lib/chat-roll-sheet-options-guard.js` removes those keys on `preCreateChatMessage`, before the message is stored; the formula, the dice and the total stay as they were. It logs one console warning per cleaned message. World setting **Chat: keep sheet options out of stored rolls** (on by default). It does not touch messages that already exist. Remove the guard once the system is fixed.

## Development

- Install the module under `Data/modules/dnd4e-lazy-sheet-chatdata` (or symlink this repo there).
- Sheet diagnostics (`sheetPerf*`, `lib/sheet-perf-probe.js`) ship **inside** this module — disable the old standalone **sheet-perf-probe** module in the world if you still have it.
- The probe's **render instrumentation is off by default** (it marks/measures every sheet render and adds a libWrapper frame around `_renderHTML`). The on-demand APIs work regardless; turn the hooks on for a measurement run with the `[dev] Sheet perf probe: timing hooks` client setting, or `sheetPerfEnableTimingHooks(true)` in the console.
- `npm test` runs the unit tests of the pure helpers (`tools/test-roll-sheet-options.mjs`, `node --test`); `npm run check` runs `verify` and `test`.
- `npm run verify` runs two static checks: `tools/verify-integration-points.mjs` (dnd4e symbols this module patches still exist) and `tools/verify-module-loads.mjs` (imports the real module graph against a Foundry stub and asserts every libWrapper target registers and every hot-path settings key is declared).

### Test configuration

Perf collect and module E2E use the same Foundry instance. Configure both tool `.env` files for your world:

| Setting | `foundry-e2e` | `foundry-sheet-e2e` |
|---------|---------------|---------------------|
| World id | `FVTT_WORLD` | `FVTT_WORLD` |
| GM join | `E2E_USER_GM` | `E2E_USER_GM` / `FVTT_USER` |
| Benchmark PC | `E2E_ACTOR_PARTY_MEMBER` | `ACTOR_NAME` |

**Party-sheet smoke/regression:** [`Data/tools/foundry-e2e/.env`](../../tools/foundry-e2e/.env.example) — see [`foundry-e2e/README.md`](../../tools/foundry-e2e/README.md).

**Sheet perf collect:** [`Data/tools/foundry-sheet-e2e/.env`](../../tools/foundry-sheet-e2e/.env.example):

```env
FVTT_WORLD=your-world-id
E2E_USER_GM=Gamemaster
ACTOR_NAME=YourPC
FVTT_RELOAD_AFTER_READY=1
LAZY_MODULE_ID=dnd4e-lazy-sheet-chatdata
```

```bash
cd Data/tools/foundry-sheet-e2e && npm run setup   # once
npm run collect   # → reports/sheet-perf-collect-*.json
```

JSON includes `lazyModuleReport` (semver from `module.json`, git commit, client `game.modules` version).

Module E2E fixtures (if you use party-sheet tests): [`dnd4e-party-sheet/e2e/README.md`](../dnd4e-party-sheet/e2e/README.md).

## Versioning

The **`version`** field in **`module.json`** is what Foundry reads. Root **`package.json`** mirrors the same semver for tooling (`lazyModuleReport.disk.packageJson` in collect). Bump both together after code changes before measuring; compare runs via git commits and collect JSON.

## Performance workflow

One change at a time, compare collect before/after, log results; if metrics regress, investigate or revert before the next step. See [docs/PERF-WORKFLOW.md](docs/PERF-WORKFLOW.md) and the log [docs/PERF-RESULTS.md](docs/PERF-RESULTS.md).

## Releases

Tag a commit with **`v*.*.*`** (e.g. `v0.10.0`). The tag **must** match `version` in `module.json` (without the leading `v`). The [Release workflow](.github/workflows/release.yml) builds `module.zip` (top-level folder `dnd4e-lazy-sheet-chatdata/`) and uploads **`module.json`** + **`module.zip`** to the GitHub Release; both files set `manifest` / `download` to that tag’s asset URLs (Foundry can install from the release `module.json` URL).

**Install from GitHub (after a release exists):** in Foundry, paste the manifest URL from the release page, e.g. `https://github.com/Sigiller/dnd4e-lazy-sheet-chatdata/releases/latest/download/module.json` (or the same path under a specific tag for a pinned version).
