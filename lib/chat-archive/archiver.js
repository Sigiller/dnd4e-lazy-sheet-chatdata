/**
 * Chat archive: the run that moves old public messages out of the world into archive files.
 * GM only.
 *
 * @typedef {import("./chunks.js").ChunkMeta} ChunkMeta
 * @typedef {{ live: number, livePrivate: number, archivable: number, archived: number, files: number }} ArchiveStatus
 * @typedef {{ done: number, total: number }} ArchiveProgress
 * @typedef {{ archived: number, files: number }} ArchiveResult
 */

import { MODULE_ID } from "../../constants.js";
import {
	getArchiveIndex,
	getArchiveSettings,
	getPendingChunks,
	setArchiveIndex,
	setPendingChunks
} from "./archive-settings.js";
import { addChunks, chunkFileName, countArchived, describeChunk, serializeChunk, splitIntoChunks } from "./chunks.js";
import { messageSources } from "./collection.js";
import { isPublicMessage, selectArchivable } from "./policy.js";
import { ensureArchiveDirectory, writeChunk } from "./storage.js";

/** An archive file ends at this many messages or at this much text, whichever comes first. */
const CHUNK_MAX_MESSAGES = 200;
const CHUNK_MAX_CHARS = 1_500_000;
/** Messages are deleted from the world this many at a time. */
const DELETE_BATCH = 100;

/** @type {Promise<ArchiveResult> | null} */
let running = null;

/**
 * Numbers for the settings window.
 * @param {(id: string) => boolean} isArchived  true for a message this client loaded from the
 *		archive: it is not in the world
 * @returns {ArchiveStatus}
 */
export function archiveStatus(isArchived) {
	const live = messageSources(isArchived);
	const index = getArchiveIndex();
	return {
		live: live.length,
		livePrivate: live.filter((message) => !isPublicMessage(message)).length,
		archivable: selectArchivable(live, getArchiveSettings(), Date.now()).length,
		archived: countArchived(index),
		files: index.chunks.length
	};
}

/**
 * Finish a run that stopped half way: its files are complete, so list them in the index. A message
 * the run did not delete then sits in both places; the chat shows it once.
 */
export async function recoverPendingArchive() {
	const pending = getPendingChunks();
	if (pending.length === 0) return;
	await setArchiveIndex(addChunks(getArchiveIndex(), pending));
	await setPendingChunks([]);
	console.warn(`[${MODULE_ID}] chat archive: finished an interrupted run, ${pending.length} file(s) added to the index`);
}

/** @param {readonly string[]} ids */
async function deleteMessages(ids) {
	for (let start = 0; start < ids.length; start += DELETE_BATCH) {
		await CONFIG.ChatMessage.documentClass.deleteDocuments(ids.slice(start, start + DELETE_BATCH));
	}
}

/**
 * @param {(id: string) => boolean} isArchived
 * @param {(progress: ArchiveProgress) => void} [onProgress]
 * @returns {Promise<ArchiveResult>}
 */
async function run(isArchived, onProgress) {
	await recoverPendingArchive();
	const selected = selectArchivable(messageSources(isArchived), getArchiveSettings(), Date.now());
	if (selected.length === 0) return { archived: 0, files: 0 };

	await ensureArchiveDirectory();
	const parts = splitIntoChunks(selected, CHUNK_MAX_MESSAGES, CHUNK_MAX_CHARS);
	/** @type {ChunkMeta[]} */
	const written = [];
	let done = 0;
	onProgress?.({ done, total: selected.length });
	try {
		for (const part of parts) {
			const text = serializeChunk(part);
			const meta = describeChunk(chunkFileName(part[0].timestamp, foundry.utils.randomID(16)), part, text);
			// A message leaves the world only after its file is stored, read back and written down.
			await writeChunk(meta, text);
			written.push(meta);
			await setPendingChunks(written);
			await deleteMessages(part.map((message) => message._id));
			done += part.length;
			onProgress?.({ done, total: selected.length });
		}
	} finally {
		// One index update per run: every client then starts reading the archive over once.
		if (written.length > 0) {
			await setArchiveIndex(addChunks(getArchiveIndex(), written));
			await setPendingChunks([]);
		}
	}
	return { archived: done, files: written.length };
}

/**
 * Move the messages the settings select out of the world's chat into archive files. GM only.
 * A second call during a run returns the run in progress.
 *
 * @param {(id: string) => boolean} isArchived  true for a message this client loaded from the archive
 * @param {(progress: ArchiveProgress) => void} [onProgress]
 * @returns {Promise<ArchiveResult>}
 * @throws when a file cannot be written; messages already moved stay in the archive
 */
export function archiveNow(isArchived, onProgress) {
	if (!game.user?.isGM) return Promise.reject(new Error(`[${MODULE_ID}] only a GM can archive the chat`));
	running ??= run(isArchived, onProgress).finally(() => {
		running = null;
	});
	return running;
}
