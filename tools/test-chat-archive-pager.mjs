#!/usr/bin/env node
/** Unit tests for lib/chat-archive/pager.js: paging through the archive, newest first (`node --test`). */

import assert from "node:assert/strict";
import { test } from "node:test";
import { addChunks, describeChunk, emptyIndex, serializeChunk } from "../lib/chat-archive/chunks.js";
import { ArchivePager } from "../lib/chat-archive/pager.js";
import { ids, series } from "./chat-archive-fixtures.mjs";
const START = Date.UTC(2026, 10, 1, 18, 0, 0);
const DAY = 86_400_000;
/** An archive of the given chunks; `opened` records which files were read, in order. */
function store(chunks) {
	const files = new Map();
	let index = emptyIndex();
	chunks.forEach((messages, i) => {
		const file = `chunk-${i}.json`;
		files.set(file, messages);
		index = addChunks(index, [describeChunk(file, messages, serializeChunk(messages))]);
	});
	const opened = [];
	return {
		index,
		opened,
		load: async (meta) => {
			opened.push(meta.file);
			const messages = files.get(meta.file);
			if (!messages)
				throw new Error(`missing ${meta.file}`);
			return [...messages];
		},
	};
}
const never = () => false;
test("hands out pages from the newest message backwards, each page oldest first", async () => {
	const a = series(5, START, "a");
	const b = series(5, START + DAY, "b");
	const { index, load, opened } = store([a, b]);
	const pager = new ArchivePager(index, load, never);
	assert.equal(pager.remaining, 10);
	assert.deepEqual(ids(await pager.next(3)), ["b002", "b003", "b004"]);
	assert.deepEqual(opened, ["chunk-1.json"]);
	assert.deepEqual(ids(await pager.next(3)), ["a004", "b000", "b001"]);
	assert.deepEqual(opened, ["chunk-1.json", "chunk-0.json"]);
	assert.equal(pager.remaining, 4);
	assert.deepEqual(ids(await pager.next(10)), ["a000", "a001", "a002", "a003"]);
	assert.equal(pager.exhausted, true);
	assert.equal(pager.remaining, 0);
	assert.deepEqual(await pager.next(10), []);
});
test("a file is opened only when its messages are needed", async () => {
	const { index, load, opened } = store([series(4, START, "a"), series(4, START + DAY, "b")]);
	const pager = new ArchivePager(index, load, never);
	await pager.next(4);
	assert.deepEqual(opened, ["chunk-1.json"]);
	assert.equal(pager.exhausted, false);
});
test("a message still in the world's chat is skipped", async () => {
	const a = series(4, START, "a");
	const { index, load } = store([a]);
	const live = new Set(["a003", "a001"]);
	const pager = new ArchivePager(index, load, (id) => live.has(id));
	assert.deepEqual(ids(await pager.next(10)), ["a000", "a002"]);
	assert.equal(pager.remaining, 0);
});
test("a message stored in two files is shown once", async () => {
	const a = series(4, START, "a");
	const { index, load } = store([a.slice(0, 3), a.slice(1)]);
	const pager = new ArchivePager(index, load, never);
	const all = [...(await pager.next(2)), ...(await pager.next(10))];
	assert.deepEqual(ids(all).sort(), ["a000", "a001", "a002", "a003"]);
	assert.equal(pager.exhausted, true);
});
test("a failed read leaves the pager where it was, so a retry works", async () => {
	const { index, load } = store([series(3, START, "a"), series(3, START + DAY, "b")]);
	let fail = true;
	const flaky = async (meta) => {
		if (meta.file === "chunk-0.json" && fail)
			throw new Error("network");
		return load(meta);
	};
	const pager = new ArchivePager(index, flaky, never);
	assert.deepEqual(ids(await pager.next(3)), ["b000", "b001", "b002"]);
	await assert.rejects(pager.next(3), /network/);
	assert.equal(pager.exhausted, false);
	fail = false;
	assert.deepEqual(ids(await pager.next(3)), ["a000", "a001", "a002"]);
});
test("the count follows the files when the index is wrong", async () => {
	const { index, load } = store([series(3, START, "a")]);
	const wrong = { version: 1, chunks: index.chunks.map((meta) => ({ ...meta, count: 10 })) };
	const pager = new ArchivePager(wrong, load, never);
	assert.equal(pager.remaining, 10);
	await pager.next(1);
	assert.equal(pager.remaining, 2);
});
test("newestRemaining follows the pages", async () => {
	const a = series(3, START, "a");
	const b = series(3, START + DAY, "b");
	const { index, load } = store([a, b]);
	const pager = new ArchivePager(index, load, never);
	assert.equal(pager.newestRemaining, START + DAY + 120_000);
	await pager.next(2);
	assert.equal(pager.newestRemaining, START + DAY);
	await pager.next(1);
	assert.equal(pager.newestRemaining, START + 120_000);
	await pager.next(3);
	assert.equal(pager.newestRemaining, -Infinity);
});
test("an empty archive is exhausted from the start", async () => {
	const pager = new ArchivePager(emptyIndex(), async () => [], never);
	assert.equal(pager.exhausted, true);
	assert.equal(pager.newestRemaining, -Infinity);
	assert.deepEqual(await pager.next(5), []);
});
