import type { Client, Message, PartialMessage } from "discord.js";
import { Events } from "discord.js";
import { ForgetPoll } from "../features/poll.js";
import { LogDeleted } from "../features/serverLog.js";
import { OnMessageDeleted } from "../features/starboard.js";

export async function ForgetMessage(client: Client, messageId: string): Promise<void> {
	await OnMessageDeleted(client, messageId);
	await ForgetPoll(messageId);
}

export default {
	name: Events.MessageDelete,
	once: false,
	async execute(message: Message | PartialMessage, client: Client) {
		await ForgetMessage(client, message.id);
		await LogDeleted(message);
	},
};
