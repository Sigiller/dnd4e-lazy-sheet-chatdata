/**
 * Pure helpers: remove leaked sheet options from serialized rolls. No Foundry globals here, so
 * tools/test-roll-sheet-options.mjs can run them under plain Node.
 *
 * dnd4e 0.9.2 / 0.9.3: SaveThrowDialog.#onSubmit calls
 * `actor.rollSave(event, form, { ...this.options, ...saveData })`, and rollSave puts those options
 * into the roll. `this.options` of a DocumentSheetV2 holds `document` (the actor with every item)
 * and the window configuration, so one saving throw stores 350–550 KB in `rolls[].options`.
 * Upstream: https://github.com/EndlesNights/dnd4eBeta/issues/481
 */

/**
 * Keys of ApplicationV2 / DocumentSheetV2 options. None of them means anything to a roll.
 * Removed only from a roll that carries a leak (see {@link hasSheetOptions}): a healthy roll
 * could have its own `id` or `classes`.
 */
export const SHEET_OPTION_KEYS = Object.freeze([
	"document",
	"window",
	"actions",
	"form",
	"position",
	"classes",
	"tag",
	"sheetConfig",
	"ownershipConfig",
	"viewPermission",
	"editPermission",
	"canCreate",
	"canImport",
	"id",
	"uniqueId"
]);

/** Cheap test on the raw JSON before parsing it: every leak has one of these keys. */
const LEAK_MARKERS = ['"document"', '"window"'];

/** @param {unknown} value */
function isPlainObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * True when roll options look like a spread of sheet options: a serialized document, or the
 * window + position pair that every ApplicationV2 has.
 * @param {unknown} options
 */
export function hasSheetOptions(options) {
	if (!isPlainObject(options)) return false;
	if (isPlainObject(options.document)) return true;
	return isPlainObject(options.window) && isPlainObject(options.position);
}

/**
 * Remove the sheet keys from roll options in place.
 * @param {unknown} options
 * @returns {string[]} the keys that were removed (empty when there was no leak)
 */
export function stripSheetOptions(options) {
	if (!hasSheetOptions(options)) return [];
	const removed = [];
	for (const key of SHEET_OPTION_KEYS) {
		if (!(key in options)) continue;
		delete options[key];
		removed.push(key);
	}
	return removed;
}

/**
 * Clean one entry of `ChatMessage#_source.rolls`.
 * @param {unknown} raw  a roll as stored: a JSON string (v14 JSONField), or roll data as an object
 * @returns {{ roll: unknown, removed: string[], savedChars: number } | null} null when nothing
 *   changed; `roll` has the type that came in
 */
export function cleanRollSource(raw) {
	const isString = typeof raw === "string";
	if (isString && !LEAK_MARKERS.some((marker) => raw.includes(marker))) return null;
	if (!isString && !isPlainObject(raw)) return null;

	let data;
	try {
		data = isString ? JSON.parse(raw) : structuredClone(raw);
	} catch {
		return null;
	}
	if (!isPlainObject(data)) return null;

	const removed = stripSheetOptions(data.options);
	if (!removed.length) return null;

	const json = JSON.stringify(data);
	const before = isString ? raw.length : JSON.stringify(raw).length;
	return { roll: isString ? json : data, removed, savedChars: before - json.length };
}

/**
 * Clean every roll of a message.
 * @param {unknown} rolls  `ChatMessage#_source.rolls`
 * @returns {{ rolls: unknown[], cleaned: number, savedChars: number } | null} null when no roll
 *   changed
 */
export function cleanRollSources(rolls) {
	if (!Array.isArray(rolls) || !rolls.length) return null;
	let cleaned = 0;
	let savedChars = 0;
	const next = rolls.map((raw) => {
		const result = cleanRollSource(raw);
		if (!result) return raw;
		cleaned += 1;
		savedChars += result.savedChars;
		return result.roll;
	});
	return cleaned ? { rolls: next, cleaned, savedChars } : null;
}
