import type { AttachmentBuilder, Client, Message, PartialMessage } from "discord.js";
import { GetServerConfig } from "./configManager.js";
import { Cut } from "./format.js";

// how much of a deleted message is shown in the log
const QUOTE_LENGTH = 500;

/** What a message said as a quote for the log, with how many files it had */
export function QuoteMessage(message: Message | PartialMessage): string {
	const text = message.content ? Cut(message.content, QUOTE_LENGTH).replace(/\n/g, "\n> ") : "";
	const files = message.attachments?.size ?? 0;
	return [text ? `> ${text}` : null, files > 0 ? `-# 📎 ${files} file${files === 1 ? "" : "s"}` : null].filter(Boolean).join("\n");
}

/**
 * Deletes someone's message and says in the log channel who wrote it, where, why and what it said
 * Not for the bot's own messages (panels and so on), those come and go all the time
 * Nothing is logged if it couldn't be deleted
 */
export async function DeleteAndLog(message: Message, reason: string): Promise<void> {
	const deleted = await message.delete().then(
		() => true,
		() => false,
	);
	if (!deleted || !message.guildId) return;

	const quote = QuoteMessage(message);
	await SendLog(message.client, message.guildId, `🗑️ Deleted a message from <@${message.author.id}> in <#${message.channelId}>: ${reason}${quote ? `\n${quote}` : ""}`);
}

// discord doesn't take messages over 2000 characters
const MAX_LENGTH = 2000;

/**
 * Sends a message in a channel, mentions are turned off so a reason with @everyone or a role cant ping anyone, <@id> still shows the name
 * A message that is too long is cut, it would not be sent at all otherwise
 * @returns true if it was sent
 */
export async function SendToChannel(client: Client, channelId: string, content: string, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channel = client.channels.cache.get(channelId);
	if (!channel?.isTextBased() || !("send" in channel)) return false;

	const text = content.length > MAX_LENGTH ? `${content.slice(0, MAX_LENGTH - 1)}…` : content;

	try {
		await channel.send({ content: text, files, allowedMentions: { parse: [] } });
		return true;
	} catch (error) {
		console.error("Could not send to the channel:", error);
		return false;
	}
}

/**
 * Sends a message in the log channel of the server, does nothing if there isnt one
 * @returns true if it was sent
 */
export async function SendLog(client: Client, guildId: string, content: string, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channelId = await GetServerConfig(guildId, "logChannel");
	if (!channelId) return false;

	return SendToChannel(client, channelId, content, files);
}
