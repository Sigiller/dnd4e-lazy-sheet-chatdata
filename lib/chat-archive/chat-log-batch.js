/**
 * Chat archive: make core's "render the next batch of older messages" reach into the archive.
 *
 * Core calls `ChatLog#renderBatch` on the first render and whenever the log is scrolled to its
 * top, and renders the next older messages of `game.messages`. Whispers and blind rolls of any age
 * stay in the world, so the wrapper cannot simply wait until the log runs out of messages: before
 * each batch it loads archive pages into `game.messages`, by time, until the batch can no longer
 * show a message older than one still waiting in the archive. Core then renders the batch and
 * keeps the scroll position, exactly as it does without an archive. When a page cannot be read,
 * only the part of the batch that stays in order is rendered.
 */

import { isChatArchiveEnabled } from "./archive-settings.js";
import { planBatch } from "./batch-order.js";
import { messageEntries } from "./collection.js";
import { oldestShownMessageId } from "./loader.js";
import { registerLibWrapperFirst } from "../libwrapper-register.js";

/** One call of core's batch rendering loads at most this many archive pages first. */
const MAX_PAGES_PER_BATCH = 20;

/** How many messages core renders per batch. */
export function chatBatchSize() {
	const size = CONFIG.ChatMessage?.batchSize;
	return typeof size === "number" && size > 0 ? size : 100;
}

/**
 * @param {import("./loader.js").ArchiveLoader} loader
 * @returns {boolean} false when libWrapper refused the registration
 */
export function registerChatLogBatchWrapper(loader) {
	return registerLibWrapperFirst(
		"chat-archive renderBatch",
		["foundry.applications.sidebar.tabs.ChatLog.prototype.renderBatch"],
		async function chatArchiveRenderBatch(wrapped, size) {
			if (!isChatArchiveEnabled()) return wrapped(size);
			const plan = () => planBatch(messageEntries(), oldestShownMessageId(this), size, loader.newestRemaining);
			for (let page = 0; page < MAX_PAGES_PER_BATCH; page++) {
				if (!this.rendered || loader.exhausted || !plan().needsArchive) return wrapped(size);
				if (loader.paused) break;
				const loaded = await loader.loadEarlier(size).then(
					() => true,
					() => false
				);
				if (!loaded) break;
			}
			// The archive did not give what the batch needs (the bar above the log says so). Render
			// only the entries that stay in order without it; the rest waits for the next try.
			const { safeSize } = plan();
			if (safeSize > 0) return wrapped(safeSize);
		},
		// MIXED: on a failed read the wrapper may return without calling core at all.
		{ type: libWrapper.MIXED }
	);
}

/**
 * Load the next batch of older messages into a log, as scrolling to its top does.
 * @param {{ element: HTMLElement, renderBatch: (size: number) => Promise<void> }} log
 * @param {import("./loader.js").ArchiveLoader} loader
 */
export async function loadEarlierInto(log, loader) {
	const scroll = log.element.querySelector(".chat-scroll");
	const top = scroll?.querySelector("li.message");
	loader.retry();
	await log.renderBatch(chatBatchSize());
	// Stay on the message that was at the top before the older ones were added above it.
	if (scroll && top?.isConnected) scroll.scrollTop = top.offsetTop;
}
