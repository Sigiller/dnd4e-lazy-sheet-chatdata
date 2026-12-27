/**
 * Chat archive: the GM window. What is in the world's chat and in the archive, the archiving
 * options, and the manual run. Plain DOM with Foundry's own form classes.
 */

import { MODULE_ID } from "../../constants.js";
import { archiveNow, archiveStatus } from "./archiver.js";
import { getArchiveSettings, onArchiveSettingsChange, setArchiveSettings } from "./archive-settings.js";

/**
 * @param {string} tag
 * @param {Record<string, unknown>} [props]
 * @param {(Node | string)[]} [children]
 */
function el(tag, props = {}, children = []) {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...children);
	return node;
}

/**
 * @param {string} label
 * @param {string} hint
 * @param {HTMLElement} input
 */
function formGroup(label, hint, input) {
	return el("div", { className: "form-group" }, [
		el("label", { textContent: label }),
		// A short field: the label keeps the rest of the row.
		el("div", { className: "form-fields", style: "flex: 0 0 90px; justify-content: flex-end;" }, [input]),
		el("p", { className: "hint", textContent: hint })
	]);
}

/**
 * Build the window's content. The returned `refresh` re-reads the numbers and the options.
 * @param {import("./loader.js").ArchiveLoader} loader
 * @returns {{ root: HTMLElement, refresh: () => void }}
 */
function buildContent(loader) {
	const isArchived = (id) => loader.isArchived(id);
	let running = false;

	const stat = () => el("td", { style: "text-align: right; font-variant-numeric: tabular-nums;" });
	const cells = { live: stat(), livePrivate: stat(), archived: stat(), archivable: stat() };
	const row = (label, cell) => el("tr", {}, [el("td", { textContent: label }), cell]);
	const stats = el("table", { style: "margin: 0;" }, [
		el("tbody", {}, [
			row("Messages in the world's chat", cells.live),
			row("Of them whispers and blind rolls", cells.livePrivate),
			row("In the archive", cells.archived),
			row("Can be archived now", cells.archivable)
		])
	]);

	const keepRecent = el("input", { type: "number", min: "0", step: "1" });
	const minAgeHours = el("input", { type: "number", min: "0", step: "1" });
	const autoArchive = el("input", { type: "checkbox" });
	const button = el("button", { type: "button" });
	const message = el("p", { className: "hint" });

	/** @param {HTMLInputElement} input @param {"keepRecent" | "minAgeHours"} key */
	const commitNumber = (input, key) => {
		const value = Number(input.value);
		if (input.value.trim() !== "" && Number.isFinite(value) && value >= 0) void setArchiveSettings({ [key]: value });
		else refresh();
	};
	keepRecent.addEventListener("change", () => commitNumber(keepRecent, "keepRecent"));
	minAgeHours.addEventListener("change", () => commitNumber(minAgeHours, "minAgeHours"));
	autoArchive.addEventListener("change", () => void setArchiveSettings({ autoArchive: autoArchive.checked }));

	button.addEventListener("click", async () => {
		running = true;
		message.textContent = "Preparing…";
		refresh();
		try {
			const result = await archiveNow(isArchived, ({ done, total }) => {
				message.textContent = `Moved ${done} of ${total}…`;
			});
			message.textContent = `Moved ${result.archived} messages into ${result.files} files.`;
		} catch (error) {
			console.error(`[${MODULE_ID}] chat archive: the run stopped`, error);
			message.textContent = `Stopped: ${error?.message ?? error} Messages already moved stay in the archive.`;
		}
		running = false;
		refresh();
	});

	function refresh() {
		const status = archiveStatus(isArchived);
		const settings = getArchiveSettings();
		cells.live.textContent = String(status.live);
		cells.livePrivate.textContent = String(status.livePrivate);
		cells.archived.textContent = `${status.archived} in ${status.files} files`;
		cells.archivable.textContent = String(status.archivable);
		if (document.activeElement !== keepRecent) keepRecent.value = String(settings.keepRecent);
		if (document.activeElement !== minAgeHours) minAgeHours.value = String(settings.minAgeHours);
		autoArchive.checked = settings.autoArchive;
		for (const input of [keepRecent, minAgeHours, autoArchive]) input.disabled = running;
		button.disabled = running || status.archivable === 0;
		const icon = el("i", { className: running ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-box-archive" });
		button.replaceChildren(icon, ` Archive now (${status.archivable})`);
	}

	const root = el("div", { className: "standard-form" }, [
		stats,
		formGroup(
			"Messages to keep in the world",
			"The newest public messages stay in the world's chat and load with the world. Everything older can be archived.",
			keepRecent
		),
		formGroup(
			"Minimum age, hours",
			"A message younger than this stays in the world, however many newer ones there are.",
			minAgeHours
		),
		formGroup(
			"Archive automatically",
			"When a GM enters the world, move the messages that qualify, if there are at least 50 of them.",
			autoArchive
		),
		button,
		message,
		el("p", {
			className: "hint",
			textContent:
				"Whispers and blind rolls are never archived: an archive file can be read by anyone who has its address."
		})
	]);
	refresh();
	return { root, refresh };
}

/**
 * The window class for `game.settings.registerMenu`. Built on demand: `foundry` is not defined
 * when this file is imported outside Foundry.
 * @param {import("./loader.js").ArchiveLoader} loader
 */
export function createArchiveSettingsApp(loader) {
	const { ApplicationV2 } = foundry.applications.api;

	return class ChatArchiveSettingsApp extends ApplicationV2 {
		static DEFAULT_OPTIONS = {
			id: "lsc-chat-archive-settings",
			tag: "div",
			window: { title: "Chat archive", icon: "fa-solid fa-box-archive" },
			position: { width: 480 }
		};

		/** @type {(() => void) | null} */
		#unsubscribe = null;

		async _renderHTML() {
			return buildContent(loader);
		}

		/** @param {{ root: HTMLElement, refresh: () => void }} result @param {HTMLElement} content */
		_replaceHTML(result, content) {
			content.replaceChildren(result.root);
			this.#unsubscribe?.();
			this.#unsubscribe = onArchiveSettingsChange(result.refresh);
		}

		_onClose(options) {
			this.#unsubscribe?.();
			this.#unsubscribe = null;
			return super._onClose(options);
		}
	};
}
