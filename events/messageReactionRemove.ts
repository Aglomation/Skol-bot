import type { MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";
import { Events } from "discord.js";
import { OnStarReaction } from "../features/starboard.js";

// taking a starboard emoji back can take a message off the starboard
export default {
	name: Events.MessageReactionRemove,
	once: false,
	async execute(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) {
		await OnStarReaction(reaction, user, false);
	},
};
