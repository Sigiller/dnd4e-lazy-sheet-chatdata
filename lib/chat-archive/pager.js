/**
 * Chat archive: walks the archive from the newest message to the oldest, a page at a time.
 * Pure, no Foundry globals.
 *
 * @typedef {import("./policy.js").MessageSource} MessageSource
 * @typedef {import("./chunks.js").ArchiveIndex} ArchiveIndex
 * @typedef {import("./chunks.js").ChunkMeta} ChunkMeta
 */

import { countArchived } from "./chunks.js";

/**
 * One pager serves one client. It remembers every id it has handed out, so a message that sits in
 * two files (a run interrupted between "written" and "deleted" repeats it) shows once.
 */
export class ArchivePager {
	/** @type {readonly ChunkMeta[]} */
	#chunks;
	/** @type {(meta: ChunkMeta) => Promise<MessageSource[]>} */
	#load;
	/** @type {(id: string) => boolean} */
	#isLive;
	#seen = new Set();
	/** Index of the next chunk to open; -1 when every chunk has been opened. */
	#next;
	/** Messages of the open chunk not handed out yet, oldest first. @type {MessageSource[]} */
	#buffer = [];
	#listed;
	#handedOut = 0;
	#skipped = 0;

	/**
	 * @param {ArchiveIndex} index
	 * @param {(meta: ChunkMeta) => Promise<MessageSource[]>} load  reads one archive file, oldest first
	 * @param {(id: string) => boolean} isLive  true for an id the client already holds: not shown twice
	 */
	constructor(index, load, isLive) {
		this.#chunks = index.chunks;
		this.#load = load;
		this.#isLive = isLive;
		this.#next = index.chunks.length - 1;
		this.#listed = countArchived(index);
	}

	/** True when there is nothing more to hand out. */
	get exhausted() {
		return this.#next < 0 && this.#buffer.length === 0;
	}

	/** How many messages are still to come. Exact once every file is open, an upper bound before. */
	get remaining() {
		return Math.max(0, this.#listed - this.#handedOut - this.#skipped);
	}

	/**
	 * Timestamp of the newest message still to come, or -Infinity when there is none. Never too
	 * old: before a file is opened this is the newest message the index lists for it.
	 */
	get newestRemaining() {
		const buffered = this.#buffer[this.#buffer.length - 1];
		if (buffered) return buffered.timestamp;
		return this.#chunks[this.#next]?.to ?? -Infinity;
	}

	/**
	 * The next page: up to `size` messages older than everything handed out before, oldest first.
	 * An empty page means the archive is exhausted.
	 * @param {number} size
	 * @returns {Promise<MessageSource[]>}
	 * @throws when an archive file cannot be read; the pager stays where it was, so a retry works
	 */
	async next(size) {
		const want = Math.max(1, Math.floor(size));
		const page = [];
		while (page.length < want) {
			if (this.#buffer.length === 0) {
				if (this.#next < 0) break;
				const meta = this.#chunks[this.#next];
				const messages = await this.#load(meta);
				// The file may hold fewer messages than the index says: correct the total.
				this.#listed += messages.length - meta.count;
				this.#buffer = messages;
				this.#next -= 1;
				continue;
			}
			const message = this.#buffer.pop();
			if (this.#seen.has(message._id) || this.#isLive(message._id)) {
				this.#skipped += 1;
				continue;
			}
			this.#seen.add(message._id);
			this.#handedOut += 1;
			page.push(message);
		}
		return page.reverse();
	}
}
