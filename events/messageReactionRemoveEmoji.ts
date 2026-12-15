import type { MessageReaction, PartialMessageReaction } from "discord.js";
import { Events } from "discord.js";
import { RecountIfTracked } from "../features/starboard.js";

// a mod removing every reaction of one emoji at once
export default {
	name: Events.MessageReactionRemoveEmoji,
	once: false,
	async execute(reaction: MessageReaction | PartialMessageReaction) {
		await RecountIfTracked(reaction.message);
	},
};
