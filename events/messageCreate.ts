import type { Message } from "discord.js";
import { AttachmentBuilder, Events, PermissionFlagsBits } from "discord.js";
import { RunAutomod } from "../features/automod.js";
import { OnChannelMessage } from "../features/sticky.js";
import { HandleFormAnswer } from "../features/verify/form.js";
import { Succeeded } from "../utils/async.js";
import { GetServerConfig } from "../utils/configManager.js";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../utils/duration.js";
import { DeleteAndLog, SendLog, SendToChannel } from "../utils/logChannel.js";
import { AddModAction } from "../utils/moderationManager.js";
import { PurgeChannels } from "../utils/purgeMessages.js";
import { RateLimit } from "../utils/rateLimit.js";

// on the official server, a DM has no server whose log channel it could go to
const PRIVATE_LOG_CHANNEL_ID = "1499149296203993169";

const forwarded = RateLimit(MINUTE_MS, 5);

async function ForwardDirectMessage(message: Message): Promise<void> {
	const { author, attachments, client } = message;
	if (author.bot || !forwarded.Try(author.id)) return;

	const from = `DM received from ${author.username} (${author.id}):`;
	const fileCount = attachments.size > 0 ? `\n(${attachments.size} attachment(s))` : "";
	const files = attachments.map(({ url, name }) => new AttachmentBuilder(url, { name }));
	let sent = await SendToChannel(client, PRIVATE_LOG_CHANNEL_ID, `${from}\n${message.content}${fileCount}`, files);

	// a file that is too big fails the whole message, the links go first because the end is cut when it gets too long
	if (!sent && attachments.size > 0) {
		const links = attachments.map(({ url }) => url).join("\n");
		sent = await SendToChannel(client, PRIVATE_LOG_CHANNEL_ID, `${from}\n${links}\n${message.content}`);
	}

	if (sent) await message.react("📩").catch(() => null);
}

const HONEYPOT_MUTE_MS = 3 * DAY_MS;
const HONEYPOT_REASON = "Honeypot triggered";

// a spam bot sends many messages at once, they are all handled by the first one
const springs = RateLimit(MINUTE_MS);

async function SpringHoneypot(message: Message<true>): Promise<void> {
	const { author, client, guild } = message;
	if (author.bot || message.webhookId) return;

	const member = message.member ?? (await guild.members.fetch(author.id).catch(() => null));
	if (member?.permissions.has(PermissionFlagsBits.Administrator)) return;

	if (!springs.Try(`${guild.id}:${author.id}`)) {
		await message.delete().catch(() => null);
		return;
	}

	await SendLog(client, guild.id, `Honeypot triggered by <@${author.id}>! Wiping messages`);

	if (member && (await Succeeded(member.timeout(HONEYPOT_MUTE_MS, HONEYPOT_REASON)))) {
		await AddModAction(author.id, guild.id, { type: "mute", by: client.user.id, reason: HONEYPOT_REASON, until: Date.now() + HONEYPOT_MUTE_MS });
	} else {
		await SendLog(client, guild.id, `I couldn't time out <@${author.id}>, their messages are still wiped.`);
	}
	await message.delete().catch(() => null);

	const channels = [...guild.channels.cache.values()].filter((channel) => channel.isTextBased());
	const deleted = await PurgeChannels(channels, author.id, HOUR_MS);
	// + 1 for the message in the honeypot
	await SendLog(client, guild.id, `Honeypot wipe complete. Wiped ${deleted + 1} messages from <@${author.id}>.`);
}

// Might make this a server config option later
const ADMIN_ONLY_CHANNEL_ID = "1498834244854878209";

export default {
	name: Events.MessageCreate,
	once: false,
	async execute(message: Message) {
		if (!message.inGuild()) {
			await ForwardDirectMessage(message);
			return;
		}

		if (message.channelId === (await GetServerConfig(message.guildId, "honeypotChannel"))) {
			await SpringHoneypot(message);
			return;
		}

		if (await RunAutomod(message)) return;
		await OnChannelMessage(message);
		await HandleFormAnswer(message);

		if (message.channelId === ADMIN_ONLY_CHANNEL_ID && !message.member?.permissions.has(PermissionFlagsBits.Administrator)) {
			await DeleteAndLog(message, "only admins can write there.");
		}
	},
};
