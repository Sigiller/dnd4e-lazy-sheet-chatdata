#!/usr/bin/env node
/** Unit tests for lib/chat-archive/batch-order.js: keeping the chat log in order of time (`node --test`). */

import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeByTime, planBatch } from "../lib/chat-archive/batch-order.js";
const entry = (id, timestamp, visible = true) => ({ id, timestamp, visible });
const time = (item) => item.timestamp;
const idsOf = (items) => items.map((item) => item.id).join(" ");
test("archived messages go in by time, between the messages the client holds", () => {
	const existing = [entry("w1", 10), entry("w2", 40), entry("r1", 100), entry("r2", 110)];
	const added = [entry("a1", 5), entry("a2", 20), entry("a3", 30), entry("a4", 50)];
	assert.equal(idsOf(mergeByTime(existing, added, time)), "a1 w1 a2 a3 w2 a4 r1 r2");
});
test("an archived message of the same moment goes in front", () => {
	const merged = mergeByTime([entry("live", 10)], [entry("old", 10)], time);
	assert.equal(idsOf(merged), "old live");
});
test("merging into an empty list, or nothing into a list", () => {
	assert.equal(idsOf(mergeByTime([], [entry("a", 1), entry("b", 2)], time)), "a b");
	assert.equal(idsOf(mergeByTime([entry("x", 1)], [], time)), "x");
});
test("the order of the existing messages is left alone", () => {
	const existing = [entry("late", 50), entry("early", 20)];
	assert.equal(idsOf(mergeByTime(existing, [entry("a", 30)], time)), "a late early");
});
test("an empty log: the first batch is counted from the end", () => {
	const entries = [entry("a", 1), entry("b", 2), entry("c", 3), entry("d", 4)];
	assert.deepEqual(planBatch(entries, null, 2, 3), { needsArchive: false, safeSize: 2 });
	assert.deepEqual(planBatch(entries, null, 3, 3), { needsArchive: true, safeSize: 2 });
	assert.deepEqual(planBatch(entries, null, 2, 9), { needsArchive: true, safeSize: 0 });
});
test("a batch that runs out of entries needs the archive while it has messages", () => {
	const entries = [entry("a", 5), entry("b", 6)];
	assert.deepEqual(planBatch(entries, null, 3, 2), { needsArchive: true, safeSize: 2 });
	assert.deepEqual(planBatch([], null, 3, 2), { needsArchive: true, safeSize: 0 });
	assert.deepEqual(planBatch(entries, null, 3, -Infinity), { needsArchive: false, safeSize: 2 });
	assert.deepEqual(planBatch([], null, 3, -Infinity), { needsArchive: false, safeSize: 0 });
});
test("the next batch is counted from the oldest message in the log", () => {
	const entries = [entry("a", 1), entry("b", 2), entry("c", 3), entry("d", 4), entry("e", 5)];
	assert.deepEqual(planBatch(entries, "d", 2, 2), { needsArchive: false, safeSize: 2 });
	assert.deepEqual(planBatch(entries, "d", 2, 3), { needsArchive: true, safeSize: 1 });
	assert.deepEqual(planBatch(entries, "a", 2, 0), { needsArchive: true, safeSize: 0 });
});
test("hidden messages right before the oldest shown one count as already passed", () => {
	const entries = [entry("a", 1), entry("b", 2), entry("h1", 3, false), entry("h2", 4, false), entry("top", 5)];
	assert.deepEqual(planBatch(entries, "top", 1, 2), { needsArchive: false, safeSize: 1 });
	assert.deepEqual(planBatch(entries, "top", 2, 2), { needsArchive: true, safeSize: 1 });
});
test("an unknown top message is treated as an empty log", () => {
	const entries = [entry("a", 1), entry("b", 2)];
	assert.deepEqual(planBatch(entries, "gone", 1, 2), { needsArchive: false, safeSize: 1 });
});
test("a message of the same moment as the archive's newest one is safe", () => {
	assert.deepEqual(planBatch([entry("a", 50)], null, 1, 50), { needsArchive: false, safeSize: 1 });
});
test("loading one page is enough to keep the next batch in order", () => {
	// Old whispers stay in the world; the archive holds the public messages around them.
	const live = [entry("w1", 10), entry("w2", 30), entry("r1", 100), entry("r2", 110), entry("r3", 120)];
	const archive = [entry("a1", 5), entry("a2", 15), entry("a3", 20), entry("a4", 40), entry("a5", 50), entry("a6", 60)];
	const size = 3;
	// First batch: r1 r2 r3, all newer than the archive.
	assert.equal(planBatch(live, null, size, 60).needsArchive, false);
	// Second batch would render w1 w2 before a4 a5 a6: nothing of it is safe, the newest page goes in first.
	assert.deepEqual(planBatch(live, "r1", size, 60), { needsArchive: true, safeSize: 0 });
	const afterPage = mergeByTime(live, archive.slice(3), time);
	assert.equal(idsOf(afterPage), "w1 w2 a4 a5 a6 r1 r2 r3");
	assert.deepEqual(planBatch(afterPage, "r1", size, 20), { needsArchive: false, safeSize: 3 });
	// Third batch, counted from a4, would render w1 w2 before a2 a3: only w2 is safe, the next page goes in.
	assert.deepEqual(planBatch(afterPage, "a4", size, 20), { needsArchive: true, safeSize: 1 });
	const afterSecond = mergeByTime(afterPage, archive.slice(0, 3), time);
	assert.equal(idsOf(afterSecond), "a1 w1 a2 a3 w2 a4 a5 a6 r1 r2 r3");
	assert.deepEqual(planBatch(afterSecond, "a4", size, -Infinity), { needsArchive: false, safeSize: 3 });
});
