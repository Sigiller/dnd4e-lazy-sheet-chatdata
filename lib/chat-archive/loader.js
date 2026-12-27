/**
 * Chat archive: this client's view of the archive. Which archived messages are loaded into the
 * chat, and where the next page comes from. One instance serves the sidebar chat log and its
 * popout, because both render the same `game.messages`.
 *
 * @typedef {import("./chunks.js").ArchiveIndex} ArchiveIndex
 * @typedef {{ remaining: number, loading: boolean, failed: boolean }} LoaderState
 *		  remaining: archived messages not shown yet, an estimate until every file has been opened
 */

import { MODULE_ID } from "../../constants.js";
import { countArchived, emptyIndex } from "./chunks.js";
import { hasMessage, insertMessages, messageTimestamp } from "./collection.js";
import { ArchivePager } from "./pager.js";
import { readChunk } from "./storage.js";

/** After a failed read, scrolling does not try again for this long; the button always does. */
const RETRY_PAUSE_MS = 10_000;

/**
 * The id of the oldest message a chat log shows, or null when it shows none.
 * @param {{ element: HTMLElement }} log
 */
export function oldestShownMessageId(log) {
	const top = log.element.querySelector(".chat-scroll .chat-log > .message[data-message-id]");
	return top?.dataset.messageId ?? null;
}

export class ArchiveLoader {
	/** @type {ArchiveIndex} */
	#index = emptyIndex();
	/** @type {ArchivePager | null} */
	#pager = null;
	/** Ids of the archived messages this client put into `game.messages`. @type {Set<string>} */
	#loaded = new Set();
	/** @type {Promise<number> | null} */
	#inFlight = null;
	/** @type {number | null} */
	#failedAt = null;
	/** @type {LoaderState} */
	#state = { remaining: 0, loading: false, failed: false };
	/** @type {Set<() => void>} */
	#listeners = new Set();

	/** @param {() => void} listener @returns {() => void} unsubscribe */
	subscribe(listener) {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** @returns {LoaderState} */
	getState() {
		return this.#state;
	}

	/** True for a message that came from the archive: it is not in the world's database. @param {string} id */
	isArchived(id) {
		return this.#loaded.has(id);
	}

	/** True when no archived message is left to load. */
	get exhausted() {
		return this.#pager?.exhausted ?? true;
	}

	/** Timestamp of the newest archived message not loaded yet; -Infinity when there is none. */
	get newestRemaining() {
		return this.#pager?.newestRemaining ?? -Infinity;
	}

	/** True while scrolling should not start a read: one failed a moment ago. */
	get paused() {
		return this.#failedAt !== null && Date.now() - this.#failedAt < RETRY_PAUSE_MS;
	}

	/** Forget the last failure, so the next request reads again at once. */
	retry() {
		this.#failedAt = null;
		this.#publish();
	}

	/**
	 * Use an archive index: at start-up, and again whenever a run adds files. Reading starts over
	 * from the newest file; a message this client already holds is skipped, not loaded twice.
	 * @param {ArchiveIndex} index
	 */
	useIndex(index) {
		this.#index = index;
		this.#pager = new ArchivePager(index, readChunk, hasMessage);
		this.#failedAt = null;
		this.#publish();
	}

	/**
	 * Load the next page of archived messages into `game.messages`.
	 * Calls made while a page is loading share that load.
	 * @param {number} size
	 * @returns {Promise<number>} how many messages were added
	 * @throws when an archive file cannot be read
	 */
	loadEarlier(size) {
		this.#inFlight ??= this.#load(size).finally(() => {
			this.#inFlight = null;
			this.#publish();
		});
		this.#publish();
		return this.#inFlight;
	}

	/** @param {number} size */
	async #load(size) {
		const pager = this.#pager;
		if (!pager || pager.exhausted) return 0;
		try {
			const added = insertMessages(await pager.next(size));
			for (const { id } of added) this.#loaded.add(id);
			this.#failedAt = null;
			// A page normally holds messages older than everything the log shows, and core renders
			// them when the log is scrolled further up. After a run on another client, a page can
			// instead hold messages from the middle of what the log already shows: those are
			// posted in place (core finds the position by timestamp and updates the popout too).
			const log = ui.chat;
			const top = log?.rendered ? oldestShownMessageId(log) : null;
			const shownFrom = top === null ? null : messageTimestamp(top);
			if (shownFrom !== null) {
				for (const message of added) {
					if (message.timestamp > shownFrom) await log.postOne(message.document, { scroll: false, notify: false });
				}
			}
			return added.length;
		} catch (error) {
			this.#failedAt = Date.now();
			console.warn(`[${MODULE_ID}] chat archive: could not read the archive`, error);
			throw error;
		}
	}

	#publish() {
		const total = countArchived(this.#index);
		const remaining = this.exhausted ? 0 : Math.max(1, Math.min(this.#pager?.remaining ?? 0, total - this.#loaded.size));
		const next = { remaining, loading: this.#inFlight !== null, failed: this.#failedAt !== null };
		const previous = this.#state;
		if (previous.remaining === next.remaining && previous.loading === next.loading && previous.failed === next.failed) return;
		this.#state = next;
		for (const listener of this.#listeners) listener();
	}
}
