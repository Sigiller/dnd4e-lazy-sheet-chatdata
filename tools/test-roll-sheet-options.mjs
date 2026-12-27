#!/usr/bin/env node
/**
 * Unit tests for lib/roll-sheet-options.js (`node --test`). The fixtures mirror what dnd4e 0.9.3
 * stores: a healthy saving throw, and one rolled through SaveThrowDialog with the sheet options
 * spread into the roll.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
	SHEET_OPTION_KEYS,
	cleanRollSource,
	cleanRollSources,
	hasSheetOptions,
	stripSheetOptions
} from "../lib/roll-sheet-options.js";

/** Options a saving throw needs; they must survive the cleanup. */
const ROLL_OPTIONS = {
	expression: "1d20 + @bonus",
	originalFormula: "(1d20)",
	bonuses: { feat: [], item: [], power: [], race: [], untyped: [] },
	parts: ["1d20"],
	expressionArr: ["1d20"],
	formulaInnerData: {},
	dc: "10",
	effectSave: true,
	effectId: "abcdefgh12345678",
	saveDC: 10,
	saveAgainst: "1",
	bonus: "",
	d20: "",
	messageMode: "public"
};

/** What `{ ...this.options }` of the dnd4e SaveThrowDialog adds. */
const SHEET_OPTIONS = {
	document: { _id: "actor00000000001", name: "PC", items: Array.from({ length: 50 }, (_, i) => ({ _id: `item${i}`, system: { text: "x".repeat(200) } })) },
	window: { frame: true, title: "", icon: "", controls: [], resizable: false },
	actions: {},
	form: { closeOnSubmit: true, submitOnChange: false },
	position: { width: 420, height: "auto" },
	classes: ["dnd4e", "actor-save-throw", "standard-form", "default"],
	tag: "form",
	sheetConfig: true,
	viewPermission: 1,
	editPermission: 3,
	canCreate: false,
	id: "save-throw",
	uniqueId: "17"
};

const roll = (options) => ({
	class: "RollWithOriginalExpression",
	options,
	dice: [],
	formula: "(1d20)",
	terms: [{ class: "Die", number: 1, faces: 20, results: [{ result: 11, active: true }], evaluated: true }],
	total: 11,
	evaluated: true
});

test("hasSheetOptions: healthy options are not a leak", () => {
	assert.equal(hasSheetOptions(ROLL_OPTIONS), false);
	assert.equal(hasSheetOptions({}), false);
	assert.equal(hasSheetOptions(undefined), false);
	assert.equal(hasSheetOptions(null), false);
	assert.equal(hasSheetOptions("document"), false);
});

test("hasSheetOptions: a string or null `document` is not a leak", () => {
	assert.equal(hasSheetOptions({ document: "Actor.abc" }), false);
	assert.equal(hasSheetOptions({ document: null }), false);
});

test("hasSheetOptions: a serialized document, or window + position, is a leak", () => {
	assert.equal(hasSheetOptions({ document: { _id: "a" } }), true);
	assert.equal(hasSheetOptions({ window: {}, position: {} }), true);
	assert.equal(hasSheetOptions({ window: {} }), false);
});

test("stripSheetOptions: removes every sheet key and keeps the roll's own options", () => {
	const options = { ...SHEET_OPTIONS, ...ROLL_OPTIONS };
	const removed = stripSheetOptions(options);
	assert.deepEqual(options, ROLL_OPTIONS);
	assert.deepEqual([...removed].sort(), Object.keys(SHEET_OPTIONS).sort());
	for (const key of removed) assert.ok(SHEET_OPTION_KEYS.includes(key));
});

test("stripSheetOptions: a healthy roll keeps keys that share a name with sheet options", () => {
	const options = { ...ROLL_OPTIONS, id: "my-roll", classes: ["x"] };
	assert.deepEqual(stripSheetOptions(options), []);
	assert.equal(options.id, "my-roll");
	assert.deepEqual(options.classes, ["x"]);
});

test("cleanRollSource: leaked JSON string comes back as a smaller JSON string", () => {
	const raw = JSON.stringify(roll({ ...SHEET_OPTIONS, ...ROLL_OPTIONS }));
	const result = cleanRollSource(raw);
	assert.ok(result);
	assert.equal(typeof result.roll, "string");
	assert.deepEqual(JSON.parse(result.roll), roll(ROLL_OPTIONS));
	assert.equal(result.savedChars, raw.length - result.roll.length);
	assert.ok(result.savedChars > 10000);
});

test("cleanRollSource: healthy, malformed and non-roll input is left alone", () => {
	assert.equal(cleanRollSource(JSON.stringify(roll(ROLL_OPTIONS))), null);
	assert.equal(cleanRollSource('{"options":{"document":{'), null);
	assert.equal(cleanRollSource('"document"'), null);
	assert.equal(cleanRollSource('["window", "document"]'), null);
	assert.equal(cleanRollSource(JSON.stringify({ formula: "1d20", total: 3 })), null);
	assert.equal(cleanRollSource(undefined), null);
	assert.equal(cleanRollSource(42), null);
});

test("cleanRollSource: an object comes back as a new object, the input is untouched", () => {
	const input = roll({ ...SHEET_OPTIONS, ...ROLL_OPTIONS });
	const result = cleanRollSource(input);
	assert.ok(result);
	assert.deepEqual(result.roll, roll(ROLL_OPTIONS));
	assert.ok("document" in input.options);
});

test("cleanRollSources: only the leaked rolls change, order is kept", () => {
	const healthy = JSON.stringify(roll(ROLL_OPTIONS));
	const leaked = JSON.stringify(roll({ ...SHEET_OPTIONS, ...ROLL_OPTIONS }));
	const result = cleanRollSources([healthy, leaked, healthy]);
	assert.ok(result);
	assert.equal(result.cleaned, 1);
	assert.equal(result.rolls.length, 3);
	assert.equal(result.rolls[0], healthy);
	assert.equal(result.rolls[2], healthy);
	assert.deepEqual(JSON.parse(result.rolls[1]), roll(ROLL_OPTIONS));
	assert.equal(result.savedChars, leaked.length - result.rolls[1].length);
});

test("cleanRollSources: null when there is nothing to do", () => {
	assert.equal(cleanRollSources([JSON.stringify(roll(ROLL_OPTIONS))]), null);
	assert.equal(cleanRollSources([]), null);
	assert.equal(cleanRollSources(undefined), null);
});
