#!/usr/bin/env node
/** Unit tests for lib/chat-archive/chunks.js: archive file format and the list of files (`node --test`). */

import assert from "node:assert/strict";
import { test } from "node:test";
import { addChunks, chunkFileName, countArchived, describeChunk, emptyIndex, hashText, normalizeIndex, parseChunk, serializeChunk, splitIntoChunks, } from "../lib/chat-archive/chunks.js";
import { ids, message, series } from "./chat-archive-fixtures.mjs";
const START = Date.UTC(2026, 10, 1, 18, 0, 0);
test("splits into consecutive parts", () => {
	assert.deepEqual(splitIntoChunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
	assert.deepEqual(splitIntoChunks([], 3), []);
	assert.deepEqual(splitIntoChunks([1, 2], 0), [[1], [2]]);
});
test("a part also ends when its text would grow past the size limit", () => {
	const items = ["aaaa", "bbbb", "cc", "dddddddddddd", "e"]; // 6, 6, 4, 14, 3 characters as JSON
	assert.deepEqual(splitIntoChunks(items, 10, 12), [["aaaa", "bbbb"], ["cc"], ["dddddddddddd"], ["e"]]);
	assert.deepEqual(splitIntoChunks(items, 10, 100), [items]);
});
test("a chunk survives a round trip with every field", () => {
	const messages = [
		message("b", START + 5, { rolls: ['{"class":"Roll","total":17}'], flags: { dnd4e: { itemData: { name: "Power" } } } }),
		message("a", START, { content: "Привет <b>мир</b>" }),
	];
	const parsed = parseChunk(serializeChunk(messages));
	assert.deepEqual(ids(parsed), ["a", "b"]);
	assert.deepEqual(parsed[1], messages[0]);
	assert.deepEqual(parsed[0], messages[1]);
});
test("parseChunk rejects text that is not an archive and drops broken entries", () => {
	assert.throws(() => parseChunk("not json"));
	assert.throws(() => parseChunk('{"version":1}'));
	assert.throws(() => parseChunk("[]"));
	const text = JSON.stringify({ version: 1, messages: [message("a", START), { _id: "", timestamp: 1 }, { timestamp: 2 }, null, "x"] });
	assert.deepEqual(ids(parseChunk(text)), ["a"]);
});
test("the hash is stable and changes with the text", () => {
	assert.equal(hashText("abc"), hashText("abc"));
	assert.notEqual(hashText("abc"), hashText("abd"));
	assert.match(hashText(""), /^[0-9a-f]{14}$/);
});
test("the file name carries the date and only safe characters", () => {
	assert.equal(chunkFileName(START, "Ab12/..x"), "chat-2026-11-01-Ab12x.json");
});
test("describeChunk records the range, the size and the hash", () => {
	const messages = series(3, START);
	const text = serializeChunk(messages);
	const meta = describeChunk("f.json", messages, text);
	assert.deepEqual(meta, { file: "f.json", count: 3, from: START, to: START + 120_000, chars: text.length, hash: hashText(text) });
});
test("normalizeIndex accepts only well-formed entries, sorted, without repeats", () => {
	const good = { file: "b.json", count: 2, from: 200, to: 300, chars: 10, hash: "h" };
	const older = { file: "a.json", count: 1, from: 100, to: 150, chars: 5, hash: "g" };
	const index = normalizeIndex({ version: 1, chunks: [good, { file: "x" }, older, good, null] });
	assert.deepEqual(index.chunks, [older, good]);
	assert.deepEqual(normalizeIndex(undefined).chunks, []);
	assert.deepEqual(normalizeIndex({ chunks: "no" }).chunks, []);
	assert.deepEqual(normalizeIndex(null), emptyIndex());
});
test("addChunks keeps the index sorted and replaces a file listed twice", () => {
	const a = { file: "a.json", count: 1, from: 100, to: 150, chars: 5, hash: "g" };
	const b = { file: "b.json", count: 2, from: 200, to: 300, chars: 10, hash: "h" };
	const first = addChunks(emptyIndex(), [b]);
	const second = addChunks(first, [a]);
	assert.deepEqual(second.chunks, [a, b]);
	const replaced = addChunks(second, [{ ...a, count: 7 }]);
	assert.equal(replaced.chunks.length, 2);
	assert.equal(countArchived(replaced), 9);
	assert.deepEqual(emptyIndex().chunks, []);
});
