import type { Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { RunAutomod } from "../features/automod.js";
import { LogEdited } from "../features/serverLog.js";
import { RecountIfOnBoard } from "../features/starboard.js";
import { MINUTE_MS } from "../utils/duration.js";

export default {
	name: Events.MessageUpdate,
	async execute(before: Message | PartialMessage, message: Message | PartialMessage) {
		await RecountIfOnBoard(message);

		// pins and link previews are updates too, without the old text only a fresh edit time tells them apart
		const edited = before.partial ? Date.now() - (message.editedTimestamp ?? 0) < MINUTE_MS : before.content !== message.content;
		if (!edited || message.partial) return;
		await LogEdited(before, message);
		await RunAutomod(message);
	},
};
