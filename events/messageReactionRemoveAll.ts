import type { Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { RecountIfTracked } from "../features/starboard.js";

// a mod removing every reaction at once
export default {
	name: Events.MessageReactionRemoveAll,
	once: false,
	async execute(message: Message | PartialMessage) {
		await RecountIfTracked(message);
	},
};
