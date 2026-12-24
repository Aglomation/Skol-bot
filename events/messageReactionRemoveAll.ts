import type { Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { RecountIfOnBoard } from "../features/starboard.js";

export default {
	name: Events.MessageReactionRemoveAll,
	async execute(message: Message | PartialMessage) {
		await RecountIfOnBoard(message);
	},
};
