/** Message fixtures shared by the chat archive unit tests. */

export const HOUR = 3_600_000;
/** A public message with the given id and timestamp. */
export function message(id, timestamp, extra = {}) {
	return { _id: id, timestamp, content: `text of ${id}`, whisper: [], blind: false, ...extra };
}
/** `count` public messages one minute apart, oldest first, ids `m000`, `m001`, … */
export function series(count, start, prefix = "m") {
	return Array.from({ length: count }, (_, i) => message(`${prefix}${String(i).padStart(3, "0")}`, start + i * 60_000));
}
export function ids(messages) {
	return messages.map((entry) => entry._id);
}
