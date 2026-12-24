import type { GuildTextBasedChannel, Message } from "discord.js";
import { PermissionFlagsBits, SnowflakeUtil } from "discord.js";
import { Chunk, Sum } from "./arrays.js";
import { DAY_MS } from "./duration.js";

const PURGE_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages];

// the most discord fetches or bulk deletes at once
const PAGE_SIZE = 100;

const MAX_PAGES = 10;
export const MAX_FETCHED_MESSAGES = MAX_PAGES * PAGE_SIZE;

export const MAX_BULK_DELETE_AGE_MS = 14 * DAY_MS;

export async function FetchRecentMessages(
	channel: GuildTextBasedChannel,
	{ filter = () => true, stop = Infinity, since = 0 }: { filter?: (message: Message) => boolean; stop?: number; since?: number } = {},
): Promise<Message[]> {
	const found: Message[] = [];
	let before: string | undefined;

	for (let page = 0; page < MAX_PAGES && found.length < stop; page++) {
		const fetched = await channel.messages.fetch({ limit: PAGE_SIZE, ...(before ? { before } : {}) });
		if (fetched.size === 0) break;

		for (const message of fetched.values()) {
			if (message.createdTimestamp < since) return found;
			if (filter(message)) found.push(message);
			if (found.length >= stop) return found;
		}

		if (fetched.size < PAGE_SIZE) break;
		before = fetched.last()?.id;
	}

	return found;
}

async function PurgeMessages(channel: GuildTextBasedChannel, userId: string, lastMs: number): Promise<number> {
	try {
		const since = Date.now() - Math.min(lastMs, MAX_BULK_DELETE_AGE_MS);
		const messages = await FetchRecentMessages(channel, { filter: (message) => message.author.id === userId, since });

		let deleted = 0;
		for (const page of Chunk(messages, PAGE_SIZE)) deleted += (await channel.bulkDelete(page, true)).size;

		return deleted;
	} catch (error) {
		console.error(`Failed to purge messages in channel ${channel.id}:`, error);
		return 0;
	}
}

export async function PurgeChannels(channels: GuildTextBasedChannel[], userId: string, lastMs: number): Promise<number> {
	const deleted = channels.map(async (channel) => {
		const botMember = channel.guild.members.me;
		if (!botMember || !channel.permissionsFor(botMember)?.has(PURGE_PERMISSIONS)) return 0;

		const lastMessageAt = channel.lastMessageId ? SnowflakeUtil.timestampFrom(channel.lastMessageId) : null;
		if (lastMessageAt !== null && lastMessageAt < Date.now() - lastMs) return 0;

		return PurgeMessages(channel, userId, lastMs);
	});
	return Sum(await Promise.all(deleted));
}
