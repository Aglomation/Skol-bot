import type { Client, Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";
import { Events } from "discord.js";
import { ForgetPoll } from "../features/poll.js";
import { OnMessageDeleted } from "../features/starboard.js";

// /mod purge deletes many at once, the same as one by one for the starboard and polls
export default {
	name: Events.MessageBulkDelete,
	once: false,
	async execute(messages: ReadonlyCollection<Snowflake, Message | PartialMessage>, client: Client) {
		for (const id of messages.keys()) {
			await OnMessageDeleted(client, id);
			await ForgetPoll(id);
		}
	},
};
