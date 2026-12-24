import type { Guild, GuildMember, Message } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { DAY_MS, MINUTE_MS } from "../utils/duration.js";
import { Warn } from "../utils/embeds.js";
import { DeleteAndLog, MessageTexts, QuoteMessage, SendLog } from "../utils/logChannel.js";
import { AddModAction } from "../utils/moderationManager.js";
import { IsStaff } from "../utils/permissions.js";
import { RateLimit } from "../utils/rateLimit.js";
import { CreateWordFilter } from "../utils/wordFilter.js";
import { ALLOWED_WORDS, FLAGGED_WORDS, MUTE_WORDS, REMOVED_WORDS, WARN_WORDS } from "./automodWords.js";
import { IsTicketChannel } from "./tickets/ticket.js";
import { AutoMute, GiveWarning } from "./warnLimit.js";

// strictest first, only the first level with a match counts
const LEVELS = [
	{ level: "mute", find: CreateWordFilter(MUTE_WORDS, ALLOWED_WORDS) },
	{ level: "warn", find: CreateWordFilter(WARN_WORDS, ALLOWED_WORDS) },
	{ level: "remove", find: CreateWordFilter(REMOVED_WORDS, ALLOWED_WORDS) },
	{ level: "flag", find: CreateWordFilter(FLAGGED_WORDS, ALLOWED_WORDS) },
] as const;

type Match = { level: (typeof LEVELS)[number]["level"]; word: string };

// "k", "y", "s" sent as three messages
const PIECE_LENGTH = 3;
const PIECE_WINDOW_MS = 30 * 1000;
const MAX_REMEMBERED = 500;
const pieces = new Map<string, Message[]>();

function WithEarlierPieces(message: Message): Message[] {
	const key = `${message.channelId}:${message.author.id}`;
	if (message.content.trim().length > PIECE_LENGTH) {
		pieces.delete(key);
		return [message];
	}

	const earlier = (pieces.get(key) ?? []).filter((old) => old.id !== message.id && message.createdTimestamp - old.createdTimestamp < PIECE_WINDOW_MS);
	const together = [...earlier, message];
	if (pieces.size >= MAX_REMEMBERED) pieces.clear();
	pieces.set(key, together);
	return together;
}

const INSTANT_MUTE_MS = DAY_MS;

const punishments = RateLimit(MINUTE_MS);
const removalDms = RateLimit(MINUTE_MS);
const staffNotes = RateLimit(MINUTE_MS);

type Texts = (string | null | undefined)[];

async function FindMatch(guildId: string, texts: Texts): Promise<Match | null> {
	if ((await GetServerConfig(guildId, "automod")) === false) return null;

	const text = texts.filter(Boolean).join("\n");
	for (const { level, find } of LEVELS) {
		const word = find(text);
		if (word) return { level, word };
	}
	return null;
}

export const BLOCKED_WORD_TEXT = "That has words that aren't allowed here.";

export async function FindBlockedWord(guildId: string, ...texts: Texts): Promise<string | null> {
	const match = await FindMatch(guildId, texts);
	return match && match.level !== "flag" ? match.word : null;
}

async function TellStaff(message: Message, word: string): Promise<void> {
	if (!message.guildId || !staffNotes.Try(`${message.guildId}:${message.author.id}`)) return;

	const note = `Check this message from <@${message.author.id}> in <#${message.channelId}>, matched \`${word}\` and was left up: [jump](${message.url})`;
	await SendLog(message.client, message.guildId, `${note}\n${QuoteMessage(message)}`);
}

async function Punish(message: Message, guild: Guild, member: GuildMember | null, { level, word }: Match): Promise<void> {
	const { author: user, client } = message;
	const writer = `${guild.id}:${user.id}`;

	if (level === "remove") {
		if (!removalDms.Try(writer)) return;
		const text = `Your message in **${guild.name}** was removed, it has words that aren't allowed there.\n-# Think that's wrong? Reply here and staff will see it.`;
		await user.send(Warn(text)).catch(() => null);
		return;
	}

	if (!punishments.Try(`${writer}:${level}`)) return;
	const reason = `Automod removed a message with "${word}"`;

	if (level === "warn") {
		const { caseNumber } = await GiveWarning({ guild, user, member, reason, by: client.user.id });
		const note = caseNumber === null ? "but the warning couldn't be saved" : `and was warned (case #${caseNumber})`;
		await SendLog(client, guild.id, `<@${user.id}> had that message removed ${note}.`);
		return;
	}

	const muted = !!member && (await AutoMute(member, INSTANT_MUTE_MS, reason)) !== false;
	if (!muted) await AddModAction(user.id, guild.id, { type: "note", by: client.user.id, reason: `${reason}, I couldn't mute them` });
	const problem = muted ? "" : "⚠️ I couldn't mute them. ";
	await SendLog(client, guild.id, `${problem}The rules say permanent ban for this, check <@${user.id}>'s message and use \`/mod ban\`.`);
}

export async function RunAutomod(message: Message): Promise<boolean> {
	if (!message.guildId || message.author.bot || message.webhookId || message.system) return false;

	const together = WithEarlierPieces(message);
	const own = MessageTexts(message);
	const texts = [...own];
	if (together.length > 1) {
		const contents = together.map((piece) => piece.content);
		texts.push(contents.join(" "), contents.join(""));
	}

	const match = await FindMatch(message.guildId, texts);
	if (!match) return false;

	const member = message.member ?? (await message.guild?.members.fetch(message.author.id).catch(() => null)) ?? null;
	if (member && (await IsStaff(member))) return false;

	// a report in a ticket can quote what someone said
	const ticketCategory = await GetServerConfig(message.guildId, "ticketCategory");
	if (ticketCategory && !message.channel.isDMBased() && IsTicketChannel(message.channel, ticketCategory)) return false;

	pieces.delete(`${message.channelId}:${message.author.id}`);
	if (match.level === "flag") {
		await TellStaff(message, match.word);
		return false;
	}

	const foundWithoutEarlier = await FindBlockedWord(message.guildId, ...own);
	const earlier = foundWithoutEarlier ? [] : together.slice(0, -1);
	const across = earlier.length > 0 ? ` over ${together.length} messages` : "";
	if (!(await DeleteAndLog(message, `automod, matched \`${match.word}\`${across}`))) {
		await TellStaff(message, match.word);
		return false;
	}
	for (const piece of earlier) await piece.delete().catch(() => null);

	if (message.guild) await Punish(message, message.guild, member, match);
	return true;
}
