import { MODULE_ID } from "./constants.js";
import {
	MENU_ARCHIVE,
	SETTING_AUTO,
	SETTING_FEATURE,
	SETTING_INDEX,
	SETTING_KEEP_RECENT,
	SETTING_MIN_AGE,
	SETTING_PENDING,
	notifyArchiveSettingsChanged
} from "./lib/chat-archive/archive-settings.js";
import { emptyIndex } from "./lib/chat-archive/chunks.js";
import { DEFAULT_POLICY } from "./lib/chat-archive/policy.js";
import { getChatArchiveSettingsApp } from "./lib/chat-archive/register.js";

/**
 * World-scoped flags (GM toggles). Each patch file checks `enabled` and its own key.
 * Read on the prep hot path via lib/lazy-prep-settings.js — add new keys to KEYS there.
 */
export function registerModuleSettings() {
	game.settings.register(MODULE_ID, "enabled", {
		name: "Module enabled",
		hint: "Master switch for all optimizations in this package.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "enrichOnExpand", {
		name: "Full enrich when expanding an item row",
		hint: "After itemSummary — full getChatData and DOM update (see lib/item-summary-expand-enrich.js). Rows whose chatData was deferred are always filled on expand regardless of this flag.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "deferCollapsedRowChatData", {
		name: "Collapsed rows: skip getChatData until expanded",
		hint: "During sheet prep — stub instead of getChatData for collapsed rows; data-summary-deferred via render hook; full load on click (module-only, no dnd4e core edits).",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "lazyBiographyPrep", {
		name: "Biography: skip enrich during sheet prep",
		hint: "During _prepareContext — leave biography as raw HTML. Full enrich runs after each render while the Biography tab is shown (lib/actor-sheet-change-tab-hooks.js).",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "lazyPowerCardPrepEnrich", {
		name: "Power card (autoGen): skip enrich during prep",
		hint: "During _prepareContext do not call enrichHTML for detailsText / item descriptions. Rows that render expanded are enriched after paint (lib/render-lazy-rows.js). See lib/prep-skip-enrich-html.js.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "deferOffTabItemChatPrep", {
		name: "[Cold open] Defer non-power getChatData until leaving Powers tab",
		hint: "When the default sheet tab is Powers: first _prepareContext stubs chatData for non-power items (except expanded rows); full sheet re-render after switching to any other tab (lib/actor-sheet-change-tab-hooks.js). Module-only.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "stripSheetOptionsFromRolls", {
		name: "Chat: keep sheet options out of stored rolls",
		hint: "dnd4e 0.9.2–0.9.3 saving throws rolled through the Save dialog store a full copy of the actor (350–550 KB) in the chat message. Removes that copy before the message is created; the roll itself is unchanged. See lib/chat-roll-sheet-options-guard.js.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "enrichHtmlSessionCache", {
		name: "enrichHTML session cache",
		hint: "Short LRU keyed by input hash + actor + secrets, for enrich calls that carry no rollData. See lib/enrich-html-session-cache.js.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	registerChatArchiveSettings();
}

/** Chat archive (lib/chat-archive/): one switch, a GM window, and the data the window edits. */
function registerChatArchiveSettings() {
	game.settings.register(MODULE_ID, SETTING_FEATURE, {
		name: "Chat: load old messages from an archive",
		hint: "Old public chat messages are kept in files of the world instead of its database, so they are not sent to every player when the world loads; the chat log loads them back when it is scrolled to the top. Nothing is archived until a GM runs it from the window below. While this is off, archived messages are not shown. See lib/chat-archive/register.js.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: notifyArchiveSettingsChanged
	});

	game.settings.registerMenu(MODULE_ID, MENU_ARCHIVE, {
		name: "Chat archive",
		label: "Open the chat archive",
		hint: "See how much of the chat is in the world and in the archive, choose what stays in the world, and move older messages into the archive.",
		icon: "fa-solid fa-box-archive",
		type: getChatArchiveSettingsApp(),
		restricted: true
	});

	// The list of archive files, and the files of a run that has not finished.
	for (const key of [SETTING_INDEX, SETTING_PENDING]) {
		game.settings.register(MODULE_ID, key, {
			scope: "world",
			config: false,
			type: Object,
			default: emptyIndex(),
			onChange: notifyArchiveSettingsChanged
		});
	}

	// Edited in the chat archive window.
	game.settings.register(MODULE_ID, SETTING_KEEP_RECENT, {
		scope: "world",
		config: false,
		type: Number,
		default: DEFAULT_POLICY.keepRecent,
		onChange: notifyArchiveSettingsChanged
	});
	game.settings.register(MODULE_ID, SETTING_MIN_AGE, {
		scope: "world",
		config: false,
		type: Number,
		default: DEFAULT_POLICY.minAgeHours,
		onChange: notifyArchiveSettingsChanged
	});
	game.settings.register(MODULE_ID, SETTING_AUTO, {
		scope: "world",
		config: false,
		type: Boolean,
		default: false,
		onChange: notifyArchiveSettingsChanged
	});
}
