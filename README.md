# dnd4e Lazy Sheet ChatData

Foundry VTT **14** module for **dnd4e** 0.9.x: faster first actor-sheet open by deferring `getChatData` / part of `enrichHTML` for collapsed rows and related patches under `lib/*`. Requires **lib-wrapper**.

Repository: https://github.com/Sigiller/dnd4e-lazy-sheet-chatdata

## Chat guard: saving throws without the actor copy

dnd4e 0.9.2–0.9.3 passes the Save dialog's own options to `rollSave`, so every saving throw rolled through the dialog stores the whole actor (350–550 KB) in `rolls[].options` of its chat message ([dnd4eBeta#481](https://github.com/EndlesNights/dnd4eBeta/issues/481)). `lib/chat-roll-sheet-options-guard.js` removes those keys on `preCreateChatMessage`, before the message is stored; the formula, the dice and the total stay as they were. It logs one console warning per cleaned message. World setting **Chat: keep sheet options out of stored rolls** (on by default). It does not touch messages that already exist. Remove the guard once the system is fixed.

## Chat archive: old messages load when the chat is scrolled up

Foundry sends every chat message of the world to every client when the world loads, and the client builds a document for each one, so a long campaign pays for its whole chat history on every load. `lib/chat-archive/` moves old public messages out of the world database into files, and the chat log reads them back a batch at a time when it is scrolled to the top. World setting **Chat: load old messages from an archive** (on by default). Nothing is archived until a GM runs it.

- **Archiving** (GM): Configure Settings → **Open the chat archive**. The newest public messages stay in the world (200 by default), and so does every message younger than the minimum age (24 hours by default). Everything older goes to JSON files in `worlds/<world>/chat-archive/`, up to 200 messages or 1.5 MB per file. Each file is read back and compared before its messages are deleted from the world. The list of files is a world setting, so every client has it. **Archive automatically** (off by default) repeats this when a GM enters the world and at least 50 messages qualify.
- **Whispers and blind rolls are never archived.** Foundry serves files of the world folder to anyone who has their address, so only messages every player may read go into files. The file names carry a random token.
- **Reading** (every client): `lib/chat-archive/chat-log-batch.js` wraps `ChatLog#renderBatch`. Before core renders a batch of older messages, it loads the next archive page into `game.messages`, in order of time, as documents that exist in memory only; core then renders them and keeps the scroll position. Old whispers that stayed in the world appear at their own place among the archived messages.
- A line above the oldest message shows how many messages are still in the archive, with a button that loads the next batch. It is pinned to the top of the log while a page is loading or after a read has failed.

Limits:

- An archived message is read-only. It is not in the world database, so its delete button is removed, and a card button that updates the message (not one that only reads it) fails.
- "Flush chat log" deletes the messages of the world. It does not touch the archive.
- Nothing moves archived messages back into the world. The files are plain JSON: `{ "version": 1, "messages": [ …message data… ] }`.
- If a run stops half way, the files it wrote are listed the next time a GM enters the world. A message that was written but not deleted is then in both places; the chat shows it once.
- A file that is missing or damaged is skipped, and the console names it. A read that fails for another reason (no network) can be tried again from the line above the chat.
- A client that is connected while a GM archives sees the archived messages leave its chat log. It gets them back by scrolling up.

## Development

- Install the module under `Data/modules/dnd4e-lazy-sheet-chatdata` (or symlink this repo there).
- Sheet diagnostics (`sheetPerf*`, `lib/sheet-perf-probe.js`) ship **inside** this module — disable the old standalone **sheet-perf-probe** module in the world if you still have it.
- The probe's **render instrumentation is off by default** (it marks/measures every sheet render and adds a libWrapper frame around `_renderHTML`). The on-demand APIs work regardless; turn the hooks on for a measurement run with the `[dev] Sheet perf probe: timing hooks` client setting, or `sheetPerfEnableTimingHooks(true)` in the console.
- `npm test` runs the unit tests of the pure helpers (`tools/test-*.mjs`, `node --test`): the roll cleanup and the chat archive rules (what to archive, file format, paging, keeping the log in order). `npm run check` runs `verify` and `test`.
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
