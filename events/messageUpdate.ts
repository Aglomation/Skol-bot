import type { Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { RunAutomod } from "../features/automod.js";
import { LogEdited } from "../features/serverLog.js";
import { RecountIfOnBoard } from "../features/starboard.js";

export default {
	name: Events.MessageUpdate,
	once: false,
	async execute(before: Message | PartialMessage, message: Message | PartialMessage) {
		await RecountIfOnBoard(message);

		// pins and link previews count as updates too, only a changed text is an edit
		const edited = before.partial ? message.editedTimestamp !== null : before.content !== message.content;
		if (!edited || message.partial) return;
		await LogEdited(before, message);
		await RunAutomod(message);
	},
};
