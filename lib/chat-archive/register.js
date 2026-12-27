/**
 * Chat archive: old public chat messages live in files of the world instead of its database, and
 * the chat log loads them back a batch at a time when it is scrolled to the top. Foundry sends
 * every message of the world to every client on load, so this is what keeps a long campaign's
 * world payload from growing with its chat. Not specific to dnd4e.
 *
 * Files: policy / chunks / pager / batch-order are pure rules with unit tests; storage, collection
 * and archiver do the I/O; chat-log-batch wraps core's ChatLog; archive-bar and
 * archive-settings-app are the UI.
 */

import { MODULE_ID } from "../../constants.js";
import { mountArchiveBar, unmountArchiveBar } from "./archive-bar.js";
import {
	getArchiveIndex,
	getArchiveSettings,
	isChatArchiveEnabled,
	onArchiveSettingsChange
} from "./archive-settings.js";
import { createArchiveSettingsApp } from "./archive-settings-app.js";
import { archiveNow, archiveStatus, recoverPendingArchive } from "./archiver.js";
import { registerChatLogBatchWrapper } from "./chat-log-batch.js";
import { ArchiveLoader } from "./loader.js";

/** The automatic run waits this long after the world is ready, and skips a smaller haul. */
const AUTO_ARCHIVE_DELAY_MS = 15_000;
const AUTO_ARCHIVE_MIN_MESSAGES = 50;

const loader = new ArchiveLoader();
const isArchived = (id) => loader.isArchived(id);

/** The GM window class, for the settings menu. */
export function getChatArchiveSettingsApp() {
	return createArchiveSettingsApp(loader);
}

/** Archive without being asked, when the option is on and enough messages qualify. */
async function autoArchive() {
	if (!isChatArchiveEnabled() || !getArchiveSettings().autoArchive) return;
	if (archiveStatus(isArchived).archivable < AUTO_ARCHIVE_MIN_MESSAGES) return;
	try {
		const result = await archiveNow(isArchived);
		if (result.archived > 0) {
			ui.notifications.info(`Chat archive: ${result.archived} older messages moved out of the world.`);
		}
	} catch (error) {
		console.error(`[${MODULE_ID}] chat archive: automatic archiving stopped`, error);
		ui.notifications.warn("Chat archive: automatic archiving stopped. See the console (F12).");
	}
}

/** Call on `init`, after the settings are registered and before the chat log renders. */
export function registerChatArchive() {
	let index = JSON.stringify(getArchiveIndex());
	loader.useIndex(getArchiveIndex());
	// The listener also fires for the options; reading starts over only when the file list changed.
	onArchiveSettingsChange(() => {
		const current = JSON.stringify(getArchiveIndex());
		if (current === index) return;
		index = current;
		loader.useIndex(getArchiveIndex());
	});

	registerChatLogBatchWrapper(loader);

	Hooks.on("renderChatLog", (log) => mountArchiveBar(log, loader));
	Hooks.on("closeChatLog", (log) => unmountArchiveBar(log));

	// An archived message is not in the world's database: it cannot be deleted from there.
	Hooks.on("renderChatMessageHTML", (message, html) => {
		if (!loader.isArchived(message.id)) return;
		html.classList.add("lsc-chat-archived");
		html.querySelector('[data-action="deleteMessage"]')?.remove();
	});

	Hooks.once("ready", () => {
		// One GM does the housekeeping, so two GMs never archive the same messages.
		if (!game.users.activeGM?.isSelf) return;
		recoverPendingArchive().catch((error) => {
			console.error(`[${MODULE_ID}] chat archive: could not finish an interrupted run`, error);
		});
		setTimeout(() => void autoArchive(), AUTO_ARCHIVE_DELAY_MS);
	});
}
