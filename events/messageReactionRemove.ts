import type { MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";
import { Events } from "discord.js";
import { OnStarReaction } from "../features/starboard.js";

export default {
	name: Events.MessageReactionRemove,
	once: false,
	async execute(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) {
		await OnStarReaction(reaction, user, false);
	},
};
