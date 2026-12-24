import type { Client, GuildTextBasedChannel, Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";
import { Events } from "discord.js";
import { LogBulkDeleted } from "../features/serverLog.js";
import { ForgetMessage } from "./messageDelete.js";

export default {
	name: Events.MessageBulkDelete,
	async execute(messages: ReadonlyCollection<Snowflake, Message | PartialMessage>, _channel: GuildTextBasedChannel, client: Client) {
		for (const id of messages.keys()) await ForgetMessage(client, id);
		await LogBulkDeleted([...messages.values()]);
	},
};
