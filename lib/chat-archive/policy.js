/**
 * Chat archive: which messages may leave the world. Pure, no Foundry globals.
 *
 * @typedef {{ _id: string, timestamp: number, whisper?: string[] | null, blind?: boolean | null }} MessageSource
 * @typedef {{ keepRecent: number, minAgeHours: number }} ArchivePolicy
 */

const HOUR_MS = 3_600_000;

/** @type {ArchivePolicy} */
export const DEFAULT_POLICY = { keepRecent: 200, minAgeHours: 24 };

/**
 * True for an object that has the two fields every archived message needs.
 * @param {unknown} value
 * @returns {value is MessageSource}
 */
export function isMessageSource(value) {
	if (typeof value !== "object" || value === null) return false;
	return typeof value._id === "string" && value._id.length > 0 && typeof value.timestamp === "number";
}

/**
 * A message every user may read. Archive files can be fetched by anyone who knows their address,
 * so whispers and blind rolls never leave the world database.
 * @param {MessageSource} message
 */
export function isPublicMessage(message) {
	return !message.blind && !(message.whisper?.length ?? 0);
}

/**
 * Oldest first; the id breaks ties so the order is the same on every run.
 * @param {MessageSource} a
 * @param {MessageSource} b
 */
export function compareByTime(a, b) {
	return a.timestamp - b.timestamp || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);
}

/**
 * The messages to move out of the world, oldest first.
 *
 * Only public messages qualify. The newest `keepRecent` of them stay, and so does everything
 * younger than `minAgeHours`. Both cuts are by time, so the result is always the oldest run of
 * public messages with no gaps: the archive and the world never interleave.
 *
 * @template {MessageSource} T
 * @param {readonly T[]} messages
 * @param {ArchivePolicy} policy
 * @param {number} now
 * @returns {T[]}
 */
export function selectArchivable(messages, policy, now) {
	const keepRecent = Math.max(0, Math.floor(policy.keepRecent));
	const cutoff = now - Math.max(0, policy.minAgeHours) * HOUR_MS;
	const candidates = messages.filter(isPublicMessage).sort(compareByTime);
	const beyondKeep = candidates.slice(0, Math.max(0, candidates.length - keepRecent));
	const firstTooYoung = beyondKeep.findIndex((message) => message.timestamp > cutoff);
	return firstTooYoung === -1 ? beyondKeep : beyondKeep.slice(0, firstTooYoung);
}
