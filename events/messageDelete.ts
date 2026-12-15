import type { Client, Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { ForgetPoll } from "../features/poll.js";
import { OnMessageDeleted } from "../features/starboard.js";

// a deleted message takes its starboard post with it, a deleted starboard post isn't posted again, a deleted poll takes its votes
export default {
	name: Events.MessageDelete,
	once: false,
	async execute(message: Message | PartialMessage, client: Client) {
		await OnMessageDeleted(client, message.id);
		await ForgetPoll(message.id);
	},
};
