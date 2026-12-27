/**
 * Chat archive: the world settings it keeps, read and written in one place.
 * Registration lives in settings.js with the module's other settings.
 *
 * @typedef {import("./chunks.js").ArchiveIndex} ArchiveIndex
 * @typedef {import("./chunks.js").ChunkMeta} ChunkMeta
 * @typedef {{ keepRecent: number, minAgeHours: number, autoArchive: boolean }} ArchiveSettings
 */

import { MODULE_ID } from "../../constants.js";
import { normalizeIndex } from "./chunks.js";
import { DEFAULT_POLICY } from "./policy.js";

export const SETTING_FEATURE = "chatArchive";
export const SETTING_INDEX = "chatArchiveIndex";
export const SETTING_PENDING = "chatArchivePending";
export const SETTING_KEEP_RECENT = "chatArchiveKeepRecent";
export const SETTING_MIN_AGE = "chatArchiveMinAgeHours";
export const SETTING_AUTO = "chatArchiveAuto";
export const MENU_ARCHIVE = "chatArchiveMenu";

/** @type {Set<() => void>} */
const listeners = new Set();

/** Tell every subscriber that the index or an option changed. Wired to the settings' onChange. */
export function notifyArchiveSettingsChanged() {
	for (const listener of listeners) listener();
}

/**
 * Run a callback whenever the archive index or one of its options changes on this client.
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function onArchiveSettingsChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** True when the module and its chat archive are switched on. */
export function isChatArchiveEnabled() {
	return Boolean(game.settings.get(MODULE_ID, "enabled") && game.settings.get(MODULE_ID, SETTING_FEATURE));
}

/** @param {unknown} value @param {number} fallback */
function nonNegative(value, fallback) {
	const number = typeof value === "number" ? value : Number(value);
	return Number.isFinite(number) && number >= 0 ? number : fallback;
}

/** The list of archive files every client reads. @returns {ArchiveIndex} */
export function getArchiveIndex() {
	return normalizeIndex(game.settings.get(MODULE_ID, SETTING_INDEX));
}

/** @param {ArchiveIndex} index */
export async function setArchiveIndex(index) {
	await game.settings.set(MODULE_ID, SETTING_INDEX, normalizeIndex(index));
}

/** Files written by a run that has not finished: their messages may be half deleted. @returns {ChunkMeta[]} */
export function getPendingChunks() {
	return normalizeIndex(game.settings.get(MODULE_ID, SETTING_PENDING)).chunks;
}

/** @param {readonly ChunkMeta[]} chunks */
export async function setPendingChunks(chunks) {
	await game.settings.set(MODULE_ID, SETTING_PENDING, normalizeIndex({ chunks }));
}

/** @returns {ArchiveSettings} */
export function getArchiveSettings() {
	return {
		keepRecent: Math.floor(nonNegative(game.settings.get(MODULE_ID, SETTING_KEEP_RECENT), DEFAULT_POLICY.keepRecent)),
		minAgeHours: nonNegative(game.settings.get(MODULE_ID, SETTING_MIN_AGE), DEFAULT_POLICY.minAgeHours),
		autoArchive: Boolean(game.settings.get(MODULE_ID, SETTING_AUTO))
	};
}

/** @param {Partial<ArchiveSettings>} patch */
export async function setArchiveSettings(patch) {
	const current = getArchiveSettings();
	if (patch.keepRecent !== undefined) {
		await game.settings.set(MODULE_ID, SETTING_KEEP_RECENT, Math.floor(nonNegative(patch.keepRecent, current.keepRecent)));
	}
	if (patch.minAgeHours !== undefined) {
		await game.settings.set(MODULE_ID, SETTING_MIN_AGE, nonNegative(patch.minAgeHours, current.minAgeHours));
	}
	if (patch.autoArchive !== undefined) await game.settings.set(MODULE_ID, SETTING_AUTO, Boolean(patch.autoArchive));
}
