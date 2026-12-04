import type { GuildTextBasedChannel, Message } from "discord.js";
import { PermissionFlagsBits, SnowflakeUtil } from "discord.js";

const PURGE_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages];

// discord fetches and bulk deletes 100 messages at a time at most
const PAGE_SIZE = 100;

// so at most 1000 messages are looked through in one channel
const MAX_PAGES = 10;

const DEFAULT_PURGE_MS = 60 * 60 * 1000;

// discord only bulk deletes messages younger than 14 days
export const BULK_DELETE_LIMIT_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * The newest messages of a channel, newest first, fetched from discord (the cache only has what came in since the bot started)
 * @param stop Stops fetching once it has this many matching messages
 * @param since Stops fetching once the messages are older than this
 */
export async function FetchRecentMessages(
	channel: GuildTextBasedChannel,
	filter: (message: Message) => boolean,
	stop: number,
	since: number,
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

/**
 * Deletes the messages of a user from the last while in a channel (14 days at most, discord doesn't bulk delete older ones)
 * @returns How many messages were deleted
 */
async function PurgeMessages(
	channel: GuildTextBasedChannel,
	targetUserId: string,
	deleteOlderThanMs = DEFAULT_PURGE_MS,
): Promise<number> {
	try {
		const cutoff = Date.now() - Math.min(deleteOlderThanMs, BULK_DELETE_LIMIT_MS);
		const messages = await FetchRecentMessages(channel, (message) => message.author.id === targetUserId, Infinity, cutoff);

		// bulkDelete takes 100 messages at most, sending more fails and deletes nothing
		let deleted = 0;
		const ids = messages.map((message) => message.id);
		for (let start = 0; start < ids.length; start += PAGE_SIZE) {
			deleted += (await channel.bulkDelete(ids.slice(start, start + PAGE_SIZE), true)).size;
		}

		return deleted;
	} catch (error) {
		console.error(`Failed to purge messages in channel ${channel.id}:`, error);
		return 0;
	}
}

/**
 * PurgeMessages in many channels at once
 * @returns How many were deleted in each channel
 */
export async function PurgeChannels(
	channels: GuildTextBasedChannel[],
	targetUserId: string,
	deleteOlderThanMs = DEFAULT_PURGE_MS,
) {
	const purgePromises = channels.map(async (channel) => {
		// channels the bot can't read or clean up would only fill the console with errors
		const botMember = channel.guild.members.me;
		if (!botMember || !channel.permissionsFor(botMember)?.has(PURGE_PERMISSIONS)) return 0;

		// nothing was sent in this channel in that time, so there is nothing to delete
		if (channel.lastMessageId && SnowflakeUtil.timestampFrom(channel.lastMessageId) < Date.now() - deleteOlderThanMs) return 0;

		return await PurgeMessages(channel, targetUserId, deleteOlderThanMs);
	});

	// deletes in parallel
	return await Promise.all(purgePromises);
}
