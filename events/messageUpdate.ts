import type { Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { RecountIfTracked } from "../features/starboard.js";

// an edited message on the starboard gets its post edited too
export default {
	name: Events.MessageUpdate,
	once: false,
	async execute(_old: Message | PartialMessage, message: Message | PartialMessage) {
		await RecountIfTracked(message);
	},
};
