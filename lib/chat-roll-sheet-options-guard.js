/**
 * preCreateChatMessage: keep leaked sheet options out of stored rolls.
 *
 * Works on the pending message of the client that creates it, before the data goes to the server,
 * so nothing oversized is stored or sent to the other clients. The cause and the list of removed
 * keys are in lib/roll-sheet-options.js. Remove this file once dnd4e stops passing the dialog's
 * options to rollSave (https://github.com/EndlesNights/dnd4eBeta/issues/481).
 */
import { MODULE_ID } from "../constants.js";
import { cleanRollSources } from "./roll-sheet-options.js";

export function registerChatRollSheetOptionsGuard() {
	Hooks.on("preCreateChatMessage", (message) => {
		if (!game.settings?.get(MODULE_ID, "enabled")) return;
		if (!game.settings.get(MODULE_ID, "stripSheetOptionsFromRolls")) return;

		const result = cleanRollSources(message?._source?.rolls);
		if (!result) return;

		message.updateSource({ rolls: result.rolls });
		console.warn(
			`[${MODULE_ID}] chat-roll-sheet-options-guard: removed sheet options from ${result.cleaned} roll(s), ${Math.round(result.savedChars / 1024)} KB not stored`
		);
	});
}
