import type { AttachmentBuilder, BaseMessageOptions, Client, Message, PartialMessage } from "discord.js";
import { GetServerConfig } from "./configManager.js";
import { Cut, Plural } from "./format.js";

const QUOTE_LENGTH = 500;
const MAX_MESSAGE_LENGTH = 2000;

export function QuoteMessage(message: Message | PartialMessage): string {
	const text = message.content ? Cut(message.content, QUOTE_LENGTH).replace(/\n/g, "\n> ") : "";
	const files = message.attachments?.size ?? 0;
	return [text ? `> ${text}` : null, files > 0 ? `-# 📎 ${Plural(files, "file")}` : null].filter(Boolean).join("\n");
}

// not for the bot's own messages (panels and so on), those come and go all the time
export async function DeleteAndLog(message: Message, reason: string): Promise<boolean> {
	const deleted = await message.delete().then(
		() => true,
		() => false,
	);
	if (!deleted || !message.guildId) return false;

	const quote = QuoteMessage(message);
	await SendLog(message.client, message.guildId, `🗑️ Deleted a message from <@${message.author.id}> in <#${message.channelId}>: ${reason}${quote ? `\n${quote}` : ""}`);
	return true;
}

/**
 * Mentions are off, so a reason with @everyone or a role can't ping anyone, <@id> still shows the name
 * @returns true if it was sent
 */
export async function SendToChannel(client: Client, channelId: string, message: string | BaseMessageOptions, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channel = client.channels.cache.get(channelId);
	if (!channel?.isTextBased() || !("send" in channel)) return false;

	try {
		const body = typeof message === "string" ? { content: Cut(message, MAX_MESSAGE_LENGTH), files } : message;
		await channel.send({ ...body, allowedMentions: { parse: [] } });
		return true;
	} catch (error) {
		console.error("Could not send to the channel:", error);
		return false;
	}
}

/** For the things staff should see, @returns true if it was sent, false also when the server has no mod log */
export async function SendLog(client: Client, guildId: string, content: string, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channelId = await GetServerConfig(guildId, "logChannel");
	if (!channelId) return false;

	return SendToChannel(client, channelId, content, files);
}

/** For everyday things, they go to the server log, or to the mod log in a server without one */
export async function SendRoutineLog(client: Client, guildId: string, content: string): Promise<boolean> {
	const channelId = (await GetServerConfig(guildId, "serverLogChannel")) ?? (await GetServerConfig(guildId, "logChannel"));
	if (!channelId) return false;

	return SendToChannel(client, channelId, content);
}
