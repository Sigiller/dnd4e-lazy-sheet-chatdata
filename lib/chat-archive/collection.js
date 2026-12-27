/**
 * Chat archive: the only place that touches `game.messages`.
 *
 * `game.messages` is used as the plain Map it extends. The collection's own `set` and `delete`
 * also edit the list of sources the server sent; archived messages are not part of that list, so
 * this file goes through the Map methods.
 *
 * @typedef {import("./policy.js").MessageSource} MessageSource
 * @typedef {import("./batch-order.js").TimedEntry} TimedEntry
 * @typedef {{ id: string, timestamp: number, document: ChatMessage }} AddedMessage
 */

import { MODULE_ID } from "../../constants.js";
import { mergeByTime } from "./batch-order.js";

/** True when the client holds a message with this id, from the world or from the archive. @param {string} id */
export function hasMessage(id) {
	return game.messages?.has(id) ?? false;
}

/** The client's messages in collection order, as the ordering rules read them. @returns {TimedEntry[]} */
export function messageEntries() {
	const entries = [];
	for (const [id, document] of game.messages?.entries() ?? []) {
		entries.push({ id, timestamp: document.timestamp, visible: document.visible });
	}
	return entries;
}

/** The time of a message the client holds, or null when it holds none with this id. @param {string} id */
export function messageTimestamp(id) {
	return game.messages?.get(id)?.timestamp ?? null;
}

/**
 * The stored data of every message that `skip` does not exclude. The objects are not copies.
 * @param {(id: string) => boolean} skip
 * @returns {MessageSource[]}
 */
export function messageSources(skip) {
	const sources = [];
	for (const [id, document] of game.messages?.entries() ?? []) {
		if (!skip(id)) sources.push(document._source);
	}
	return sources;
}

/**
 * Put archived messages into `game.messages` by time, as documents that exist in memory only.
 * Core's chat log then renders them like any older message of the world.
 *
 * @param {readonly MessageSource[]} sources  archived messages, oldest first
 * @returns {AddedMessage[]} the messages added; one the client already holds or one that fails
 *		  validation is skipped
 */
export function insertMessages(sources) {
	const map = game.messages;
	if (!map) return [];
	const MessageClass = CONFIG.ChatMessage.documentClass;
	/** @type {AddedMessage[]} */
	const added = [];
	for (const source of sources) {
		if (map.has(source._id)) continue;
		try {
			const document = new MessageClass(source);
			added.push({ id: source._id, timestamp: document.timestamp, document });
		} catch (error) {
			console.warn(`[${MODULE_ID}] chat archive: message ${source._id} is not valid and was skipped`, error);
		}
	}
	if (added.length === 0) return [];
	/** @type {AddedMessage[]} */
	const existing = [];
	for (const [id, document] of map.entries()) existing.push({ id, timestamp: document.timestamp, document });
	const merged = mergeByTime(existing, added, (message) => message.timestamp);
	// A Map keeps insertion order: empty it and fill it again in the merged order. No await in
	// between, so nothing ever sees the collection half empty.
	for (const { id } of existing) Map.prototype.delete.call(map, id);
	for (const { id, document } of merged) Map.prototype.set.call(map, id, document);
	return added;
}
