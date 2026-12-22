import type { Client, Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";
import { Events } from "discord.js";
import { LogBulkDeleted } from "../features/serverLog.js";
import { ForgetMessage } from "./messageDelete.js";

export default {
	name: Events.MessageBulkDelete,
	once: false,
	async execute(messages: ReadonlyCollection<Snowflake, Message | PartialMessage>, client: Client) {
		for (const id of messages.keys()) await ForgetMessage(client, id);
		await LogBulkDeleted([...messages.values()]);
	},
};
