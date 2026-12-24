import type { MessageReaction, PartialMessageReaction } from "discord.js";
import { Events } from "discord.js";
import { RecountIfOnBoard } from "../features/starboard.js";

export default {
	name: Events.MessageReactionRemoveEmoji,
	async execute(reaction: MessageReaction | PartialMessageReaction) {
		await RecountIfOnBoard(reaction.message);
	},
};
