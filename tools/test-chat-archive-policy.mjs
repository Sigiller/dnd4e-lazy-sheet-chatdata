#!/usr/bin/env node
/** Unit tests for lib/chat-archive/policy.js: which messages may leave the world (`node --test`). */

import assert from "node:assert/strict";
import { test } from "node:test";
import { isPublicMessage, selectArchivable } from "../lib/chat-archive/policy.js";
import { HOUR, ids, message, series } from "./chat-archive-fixtures.mjs";
const NOW = Date.UTC(2026, 11, 27, 20, 0, 0);
test("a whisper or a blind roll is not public", () => {
	assert.equal(isPublicMessage(message("a", NOW)), true);
	assert.equal(isPublicMessage(message("b", NOW, { whisper: ["user1"] })), false);
	assert.equal(isPublicMessage(message("c", NOW, { blind: true })), false);
	assert.equal(isPublicMessage(message("d", NOW, { whisper: null, blind: null })), true);
	assert.equal(isPublicMessage({ _id: "e", timestamp: NOW }), true);
});
test("keeps the newest messages and archives the rest, oldest first", () => {
	const messages = series(10, NOW - 100 * HOUR);
	const selected = selectArchivable(messages, { keepRecent: 4, minAgeHours: 0 }, NOW);
	assert.deepEqual(ids(selected), ["m000", "m001", "m002", "m003", "m004", "m005"]);
});
test("input order does not matter", () => {
	const messages = series(6, NOW - 100 * HOUR).reverse();
	const selected = selectArchivable(messages, { keepRecent: 2, minAgeHours: 0 }, NOW);
	assert.deepEqual(ids(selected), ["m000", "m001", "m002", "m003"]);
});
test("a message younger than the minimum age stays", () => {
	const old = series(5, NOW - 100 * HOUR, "old");
	const fresh = series(5, NOW - 2 * HOUR, "new");
	const selected = selectArchivable([...old, ...fresh], { keepRecent: 2, minAgeHours: 24 }, NOW);
	assert.deepEqual(ids(selected), ["old000", "old001", "old002", "old003", "old004"]);
});
test("private messages never leave and do not count towards the kept ones", () => {
	const messages = [
		message("w1", NOW - 90 * HOUR, { whisper: ["gm"] }),
		message("p1", NOW - 80 * HOUR),
		message("b1", NOW - 70 * HOUR, { blind: true, whisper: ["gm"] }),
		message("p2", NOW - 60 * HOUR),
		message("p3", NOW - 50 * HOUR),
		message("w2", NOW - 40 * HOUR, { whisper: ["gm"] }),
	];
	const selected = selectArchivable(messages, { keepRecent: 1, minAgeHours: 0 }, NOW);
	assert.deepEqual(ids(selected), ["p1", "p2"]);
});
test("nothing to archive when the chat is within the limit", () => {
	const messages = series(5, NOW - 100 * HOUR);
	assert.deepEqual(selectArchivable(messages, { keepRecent: 5, minAgeHours: 0 }, NOW), []);
	assert.deepEqual(selectArchivable(messages, { keepRecent: 50, minAgeHours: 0 }, NOW), []);
	assert.deepEqual(selectArchivable([], { keepRecent: 0, minAgeHours: 0 }, NOW), []);
});
test("keepRecent 0 archives every public message old enough", () => {
	const messages = series(3, NOW - 100 * HOUR);
	assert.equal(selectArchivable(messages, { keepRecent: 0, minAgeHours: 1 }, NOW).length, 3);
});
test("bad policy numbers are treated as zero", () => {
	const messages = series(3, NOW - 100 * HOUR);
	assert.equal(selectArchivable(messages, { keepRecent: -5, minAgeHours: -1 }, NOW).length, 3);
});
test("the cut is by time, whatever order the messages come in", () => {
	const messages = [message("a", NOW - 50 * HOUR), message("b", NOW - HOUR), message("c", NOW - 40 * HOUR)];
	const selected = selectArchivable(messages, { keepRecent: 0, minAgeHours: 24 }, NOW);
	assert.deepEqual(ids(selected), ["a", "c"]);
});
