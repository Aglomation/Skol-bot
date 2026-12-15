import type { MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";
import { Events } from "discord.js";
import { OnStarReaction } from "../features/starboard.js";

// a starboard emoji can put a message on the starboard
export default {
	name: Events.MessageReactionAdd,
	once: false,
	async execute(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) {
		await OnStarReaction(reaction, user, true);
	},
};
