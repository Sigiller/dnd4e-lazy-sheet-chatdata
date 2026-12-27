/**
 * Chat archive: the rules that keep the chat log in order of time while archive pages come in.
 * Pure, no Foundry globals.
 *
 * What the rules need to know about a message held by the client:
 * @typedef {object} TimedEntry
 * @property {string} id
 * @property {number} timestamp
 * @property {boolean} visible  whether the current user sees the message in the log
 */

/**
 * Merge archived messages into the client's list, keeping it ordered by time.
 *
 * `existing` keeps its own order, whatever it is; each added item goes in front of the first
 * existing item that is not older than it. So an archived message never lands behind a message of
 * the same moment that the log may already show.
 *
 * @template T
 * @param {readonly T[]} existing
 * @param {readonly T[]} added          ordered oldest first
 * @param {(item: T) => number} time
 * @returns {T[]}
 */
export function mergeByTime(existing, added, time) {
	const merged = [];
	let next = 0;
	for (const item of existing) {
		while (next < added.length && time(added[next]) <= time(item)) merged.push(added[next++]);
		merged.push(item);
	}
	while (next < added.length) merged.push(added[next++]);
	return merged;
}

/**
 * Check core's next batch of older messages against what is still in the archive.
 *
 * Core renders the `size` entries that precede the oldest one it has dealt with. That one is not
 * exposed, so this works from the oldest message in the log (`topId`) and assumes core has also
 * passed every hidden message right before it: the batch is then never judged safer than it is.
 *
 * @param {readonly TimedEntry[]} entries  the client's messages in collection order
 * @param {string | null} topId            id of the oldest message shown in the log; null when empty
 * @param {number} size                    how many entries the batch covers
 * @param {number} newestRemaining         timestamp of the newest archived message not loaded yet;
 *                                         -Infinity when nothing is left in the archive
 * @returns {{ needsArchive: boolean, safeSize: number }}
 *          needsArchive: the batch would show a message older than one still waiting in the archive;
 *          safeSize: how many entries, counted back from where the batch starts, are in order now
 */
export function planBatch(entries, topId, size, newestRemaining) {
	const wanted = Math.max(1, Math.floor(size));
	let end = entries.length;
	if (topId !== null) {
		const index = entries.findIndex((entry) => entry.id === topId);
		if (index >= 0) end = index;
	}
	while (end > 0 && entries[end - 1].visible === false) end -= 1;
	let safeSize = 0;
	while (safeSize < wanted) {
		const entry = entries[end - 1 - safeSize];
		if (!entry || entry.timestamp < newestRemaining) break;
		safeSize += 1;
	}
	// Short of the wanted size, the batch either meets an entry older than the archive's newest
	// message or runs out of entries; both call for the archive, if it has anything left.
	return { needsArchive: safeSize < wanted && newestRemaining > -Infinity, safeSize };
}
