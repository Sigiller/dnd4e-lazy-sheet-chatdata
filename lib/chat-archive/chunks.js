/**
 * Chat archive: the format of an archive file and of the list of files. Pure, no Foundry globals.
 *
 * @typedef {import("./policy.js").MessageSource} MessageSource
 *
 * One archive file, as the index describes it:
 * @typedef {object} ChunkMeta
 * @property {string} file   File name inside the archive directory.
 * @property {number} count
 * @property {number} from   Timestamp of the oldest message in the file.
 * @property {number} to     Timestamp of the newest message in the file.
 * @property {number} chars  Length of the file text.
 * @property {string} hash   Hash of the file text, to tell a damaged file from a good one.
 *
 * The list of archive files, oldest first. Stored in a world setting, so every client has it:
 * @typedef {{ version: number, chunks: ChunkMeta[] }} ArchiveIndex
 */

import { compareByTime, isMessageSource } from "./policy.js";

export const INDEX_VERSION = 1;
export const CHUNK_VERSION = 1;

/** @returns {ArchiveIndex} */
export function emptyIndex() {
	return { version: INDEX_VERSION, chunks: [] };
}

/**
 * Split messages into consecutive parts for archive files. A part ends when it holds `maxCount`
 * messages or when the next message would take its text over `maxChars`; a single message larger
 * than `maxChars` gets a part of its own.
 *
 * @template T
 * @param {readonly T[]} items
 * @param {number} maxCount
 * @param {number} [maxChars]
 * @returns {T[][]}
 */
export function splitIntoChunks(items, maxCount, maxChars = Infinity) {
	const limit = Math.max(1, Math.floor(maxCount));
	const parts = [];
	let part = [];
	let chars = 0;
	for (const item of items) {
		const size = Number.isFinite(maxChars) ? JSON.stringify(item).length : 0;
		if (part.length > 0 && (part.length >= limit || chars + size > maxChars)) {
			parts.push(part);
			part = [];
			chars = 0;
		}
		part.push(item);
		chars += size;
	}
	if (part.length > 0) parts.push(part);
	return parts;
}

/**
 * The text of an archive file. Messages are stored oldest first.
 * @param {readonly MessageSource[]} messages
 */
export function serializeChunk(messages) {
	return JSON.stringify({ version: CHUNK_VERSION, messages: [...messages].sort(compareByTime) });
}

/**
 * Read the text of an archive file.
 * @param {string} text
 * @returns {MessageSource[]} oldest first; entries that are not messages are dropped
 * @throws when the text is not an archive file
 */
export function parseChunk(text) {
	const parsed = JSON.parse(text);
	const messages = typeof parsed === "object" && parsed !== null ? parsed.messages : undefined;
	if (!Array.isArray(messages)) throw new Error("Not a chat archive file: no messages array");
	return messages.filter(isMessageSource).sort(compareByTime);
}

/**
 * cyrb53: a fast 53-bit string hash. It detects a damaged file; it is not a security measure.
 * @param {string} text
 */
export function hashText(text) {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/**
 * File name for a chunk. The date makes the folder readable; the random token makes the address
 * impossible to guess, since Foundry serves world files without asking who is asking.
 * @param {number} from   timestamp of the oldest message
 * @param {string} token
 */
export function chunkFileName(from, token) {
	const day = new Date(from).toISOString().slice(0, 10);
	return `chat-${day}-${token.replace(/[^a-z0-9]/gi, "")}.json`;
}

/**
 * Describe a chunk for the index.
 * @param {string} file
 * @param {readonly MessageSource[]} messages  must not be empty
 * @param {string} text                        the file text
 * @returns {ChunkMeta}
 */
export function describeChunk(file, messages, text) {
	const times = messages.map((message) => message.timestamp);
	return {
		file,
		count: messages.length,
		from: Math.min(...times),
		to: Math.max(...times),
		chars: text.length,
		hash: hashText(text)
	};
}

/** @param {unknown} value @returns {value is ChunkMeta} */
function isChunkMeta(value) {
	if (typeof value !== "object" || value === null) return false;
	return (
		typeof value.file === "string" &&
		value.file.length > 0 &&
		typeof value.count === "number" &&
		typeof value.from === "number" &&
		typeof value.to === "number" &&
		typeof value.chars === "number" &&
		typeof value.hash === "string"
	);
}

/** @param {readonly ChunkMeta[]} chunks */
function sortChunks(chunks) {
	return [...chunks].sort((a, b) => a.from - b.from || a.to - b.to || (a.file < b.file ? -1 : 1));
}

/**
 * Turn whatever the setting holds into a valid index: bad entries dropped, oldest first.
 * @param {unknown} raw
 * @returns {ArchiveIndex}
 */
export function normalizeIndex(raw) {
	const chunks = typeof raw === "object" && raw !== null ? raw.chunks : undefined;
	if (!Array.isArray(chunks)) return emptyIndex();
	const seen = new Set();
	const valid = [];
	for (const entry of chunks) {
		if (!isChunkMeta(entry) || seen.has(entry.file)) continue;
		seen.add(entry.file);
		const { file, count, from, to, chars, hash } = entry;
		valid.push({ file, count, from, to, chars, hash });
	}
	return { version: INDEX_VERSION, chunks: sortChunks(valid) };
}

/**
 * A new index with the given chunks added. A chunk whose file is already listed replaces it.
 * @param {ArchiveIndex} index
 * @param {readonly ChunkMeta[]} added
 * @returns {ArchiveIndex}
 */
export function addChunks(index, added) {
	const files = new Set(added.map((meta) => meta.file));
	return {
		version: INDEX_VERSION,
		chunks: sortChunks([...index.chunks.filter((meta) => !files.has(meta.file)), ...added])
	};
}

/** How many messages the index lists. @param {ArchiveIndex} index */
export function countArchived(index) {
	return index.chunks.reduce((total, meta) => total + meta.count, 0);
}
