/**
 * Chat archive: a line above the oldest chat message. It says how much of the chat is in the
 * archive and loads the next batch on click.
 *
 * In its resting state the bar is the first thing in the scrolled area. While it has something to
 * report (loading, a failed read) it is pinned to the top of the log: core scrolls back to the
 * message the user was reading after every batch, which would otherwise push it out of view.
 */

import { isChatArchiveEnabled } from "./archive-settings.js";
import { loadEarlierInto } from "./chat-log-batch.js";

const BAR_CLASS = "lsc-chat-archive-bar";
const STYLE_ID = "lsc-chat-archive-style";

const STYLE = `
.${BAR_CLASS} {
	/* Core lays the scrolled area out right-to-left to move its scrollbar; the bar reads left-to-right. */
	direction: ltr;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 6px 8px;
	font-size: var(--font-size-12);
	color: var(--color-text-secondary);
	text-align: center;
}
.${BAR_CLASS}[hidden] { display: none; }
.${BAR_CLASS}.pinned {
	position: sticky;
	top: 0;
	z-index: 2;
	/* Fixed colours: the bar lies over chat cards, which are light or dark regardless of the theme. */
	background: rgba(20, 18, 28, 0.92);
	color: #f0f0e0;
	box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
}
.${BAR_CLASS} button {
	flex: 0 1 auto;
	width: auto;
	min-height: 0;
	height: auto;
	padding: 3px 10px;
	font-size: var(--font-size-12);
	line-height: 1.4;
}
.${BAR_CLASS} .failure { color: #ff9d8a; }
`;

/** @type {WeakMap<HTMLElement, () => void>} log element -> unsubscribe */
const subscriptions = new WeakMap();

function ensureStyle() {
	if (document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = STYLE;
	document.head.append(style);
}

/**
 * @param {HTMLElement} bar
 * @param {import("./loader.js").LoaderState} state
 * @param {() => void} onLoad
 */
function renderBar(bar, state, onLoad) {
	const shown = isChatArchiveEnabled() && (state.loading || state.remaining > 0);
	bar.hidden = !shown;
	bar.classList.toggle("pinned", state.loading || state.failed);
	if (!shown) return bar.replaceChildren();
	if (state.loading) {
		const spinner = document.createElement("i");
		spinner.className = "fa-solid fa-spinner fa-spin";
		return bar.replaceChildren(spinner, "Loading earlier messages…");
	}
	const button = document.createElement("button");
	button.type = "button";
	button.textContent = state.failed ? "Try again" : `Load earlier messages (${state.remaining} in the archive)`;
	button.addEventListener("click", onLoad);
	if (!state.failed) return bar.replaceChildren(button);
	const failure = document.createElement("span");
	failure.className = "failure";
	failure.textContent = "The archive could not be read.";
	bar.replaceChildren(failure, button);
}

/**
 * Put the bar above the messages of a chat log. Safe to call on every render of the log.
 * @param {{ element: HTMLElement, renderBatch: (size: number) => Promise<void> }} log
 * @param {import("./loader.js").ArchiveLoader} loader
 */
export function mountArchiveBar(log, loader) {
	const scroll = log.element.querySelector(".chat-scroll");
	if (!scroll || scroll.querySelector(`:scope > .${BAR_CLASS}`)) return;
	ensureStyle();
	const bar = document.createElement("div");
	bar.className = BAR_CLASS;
	scroll.prepend(bar);
	const update = () => renderBar(bar, loader.getState(), () => void loadEarlierInto(log, loader));
	subscriptions.set(log.element, loader.subscribe(update));
	update();
}

/** Stop updating the bar of a chat log that is closing (the popout). @param {{ element: HTMLElement }} log */
export function unmountArchiveBar(log) {
	subscriptions.get(log.element)?.();
	subscriptions.delete(log.element);
}
