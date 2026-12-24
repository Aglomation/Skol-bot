import type { AttachmentBuilder, BaseMessageOptions, Client, Interaction, Message, PartialMessage } from "discord.js";
import { Sum } from "./arrays.js";
import { Succeeded } from "./async.js";
import { GetServerConfig } from "./configManager.js";
import { SafeError } from "./errorText.js";
import { Cut, Plural } from "./format.js";

const QUOTE_LENGTH = 500;
const MAX_MESSAGE_LENGTH = 2000;

/** A forward has its text in the snapshots, not in content */
export const MessageTexts = (message: Message | PartialMessage): string[] =>
	[
		message.content,
		...(message.messageSnapshots?.map((snapshot) => snapshot.content) ?? []),
		...(message.poll ? [message.poll.question.text, ...message.poll.answers.map((answer) => answer.text)] : []),
		...(message.author?.bot ? message.embeds.flatMap(({ author, title, description, fields }) => [author?.name, title, description, ...fields.map(({ name }) => name)]) : []),
	].filter((text) => !!text) as string[];

export function QuoteMessage(message: Message | PartialMessage): string {
	const text = Cut(MessageTexts(message).join("\n"), QUOTE_LENGTH).replace(/\n/g, "\n> ");
	const files = Sum([message, ...(message.messageSnapshots?.values() ?? [])].map(({ attachments }) => attachments?.size ?? 0));
	return [text ? `> ${text}` : null, files > 0 ? `-# 📎 ${Plural(files, "file")}` : null].filter(Boolean).join("\n");
}

export async function DeleteAndLog(message: Message, reason: string): Promise<boolean> {
	if (!(await Succeeded(message.delete())) || !message.guildId) return false;

	const quote = QuoteMessage(message);
	await SendLog(message.client, message.guildId, `🗑️ Deleted a message from <@${message.author.id}> in <#${message.channelId}>: ${reason}${quote ? `\n${quote}` : ""}`);
	return true;
}

export async function SendToChannel(client: Client, channelId: string, message: string | BaseMessageOptions, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channel = client.channels.cache.get(channelId);
	if (!channel?.isTextBased() || !("send" in channel)) return false;

	try {
		const body = typeof message === "string" ? { content: Cut(message, MAX_MESSAGE_LENGTH), files } : message;
		await channel.send(body);
		return true;
	} catch (error) {
		console.error("Could not send to the channel:", SafeError(error));
		return false;
	}
}

export async function SendLog(client: Client, guildId: string, content: string | BaseMessageOptions, files: AttachmentBuilder[] = []): Promise<boolean> {
	const channelId = await GetServerConfig(guildId, "logChannel");
	if (!channelId) return false;

	return SendToChannel(client, channelId, content, files);
}

export const LogAction = (interaction: Interaction<"cached">, what: string, send: typeof SendRoutineLog = SendLog): Promise<boolean> =>
	send(interaction.client, interaction.guild.id, `<@${interaction.user.id}> ${what}`);

export async function SendRoutineLog(client: Client, guildId: string, content: string): Promise<boolean> {
	const channelId = (await GetServerConfig(guildId, "serverLogChannel")) ?? (await GetServerConfig(guildId, "logChannel"));
	if (!channelId) return false;

	return SendToChannel(client, channelId, content);
}
