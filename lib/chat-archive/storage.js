/**
 * Chat archive: reading and writing the archive files of the world.
 *
 * @typedef {import("./policy.js").MessageSource} MessageSource
 * @typedef {import("./chunks.js").ChunkMeta} ChunkMeta
 */

import { MODULE_ID } from "../../constants.js";
import { hashText, parseChunk } from "./chunks.js";

/** Folder inside the world's own directory that holds the archive files. */
const ARCHIVE_FOLDER = "chat-archive";
const SOURCE = "data";

function filePicker() {
	return foundry.applications.apps.FilePicker.implementation;
}

/** The archive folder, relative to the user data directory. */
export function archiveDirectory() {
	return `worlds/${game.world.id}/${ARCHIVE_FOLDER}`;
}

/** @param {string} file */
function chunkUrl(file) {
	return foundry.utils.getRoute(`${archiveDirectory()}/${file}`);
}

/** Create the archive folder if the world does not have it yet. GM only. */
export async function ensureArchiveDirectory() {
	const directory = archiveDirectory();
	try {
		await filePicker().browse(SOURCE, directory);
		return;
	} catch {
		// The folder does not exist yet.
	}
	await filePicker().createDirectory(SOURCE, directory);
}

/**
 * Write one archive file and read it back.
 * @param {ChunkMeta} meta
 * @param {string} text
 * @throws when the upload is refused or the stored file differs from `text`
 */
export async function writeChunk(meta, text) {
	const file = new File([text], meta.file, { type: "application/json" });
	const result = await filePicker().upload(SOURCE, archiveDirectory(), file, {}, { notify: false });
	if (!result?.path) throw new Error(`[${MODULE_ID}] the server refused the upload of ${meta.file}`);
	const response = await fetch(chunkUrl(meta.file), { cache: "no-store" });
	if (!response.ok) throw new Error(`[${MODULE_ID}] ${meta.file} cannot be read back (HTTP ${response.status})`);
	const stored = await response.text();
	if (stored.length !== meta.chars || hashText(stored) !== meta.hash) {
		throw new Error(`[${MODULE_ID}] ${meta.file} was stored with different content`);
	}
}

/**
 * Read the messages of one archive file, oldest first.
 *
 * A file that is gone or is no longer an archive file gives no messages: waiting will not bring
 * it back, and the files before it must stay reachable. The console says which file it was.
 *
 * @param {ChunkMeta} meta
 * @returns {Promise<MessageSource[]>}
 * @throws when the server cannot be reached or answers with an error other than "not found":
 *		 trying again may work
 */
export async function readChunk(meta) {
	const response = await fetch(chunkUrl(meta.file));
	if (response.status === 404) {
		console.error(`[${MODULE_ID}] chat archive: ${meta.file} is missing, its ${meta.count} messages cannot be shown`);
		return [];
	}
	if (!response.ok) throw new Error(`[${MODULE_ID}] ${meta.file} cannot be read (HTTP ${response.status})`);
	const text = await response.text();
	if (text.length !== meta.chars || hashText(text) !== meta.hash) {
		console.warn(`[${MODULE_ID}] chat archive: ${meta.file} differs from what was archived; using it as it is`);
	}
	try {
		return parseChunk(text);
	} catch (error) {
		console.error(`[${MODULE_ID}] chat archive: ${meta.file} is damaged, its ${meta.count} messages cannot be shown`, error);
		return [];
	}
}
