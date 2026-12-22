import type { Message } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { RateLimit } from "../utils/rateLimit.js";
import { Warn } from "../utils/embeds.js";
import { DeleteAndLog, QuoteMessage, SendLog } from "../utils/logChannel.js";
import { IsStaff } from "../utils/permissions.js";
import { CreateWordFilter } from "../utils/wordFilter.js";
import { ALLOWED_WORDS, FLAGGED_WORDS, MUTE_WORDS, REMOVED_WORDS, WARN_WORDS } from "./automodWords.js";
import { IsTicketChannel } from "./tickets.js";
import { AutoMute, GiveWarning } from "./warnLimit.js";

// strictest first, a message gets the first level it has a word from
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

/** @returns the message, together with the tiny ones the same person sent just before it */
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

const INSTANT_MUTE_MS = 24 * 60 * 60 * 1000;

// someone spamming gets every message handled, but only one mute or warning, DM and note to staff a minute
const punishments = RateLimit(60 * 1000);
const removalDms = RateLimit(60 * 1000);
const staffNotes = RateLimit(60 * 1000);

type Texts = (string | null | undefined)[];

/** @returns what was found in any of the texts, null if there is nothing or the server has the automod off */
async function FindMatch(guildId: string, texts: Texts): Promise<Match | null> {
	if ((await GetServerConfig(guildId, "automod")) === false) return null;

	const text = texts.filter(Boolean).join("\n");
	for (const { level, find } of LEVELS) {
		const word = find(text);
		if (word) return { level, word };
	}
	return null;
}

/** @returns a word in any of the texts that the bot must not post, null if there is none */
export async function FindBlockedWord(guildId: string, ...texts: Texts): Promise<string | null> {
	const match = await FindMatch(guildId, texts);
	return match && match.level !== "flag" ? match.word : null;
}

async function TellStaff(message: Message, word: string): Promise<void> {
	if (!message.guildId || !staffNotes.Try(`${message.guildId}:${message.author.id}`)) return;

	const note = `Check this message from <@${message.author.id}> in <#${message.channelId}>, matched \`${word}\` and was left up: [jump](${message.url})`;
	await SendLog(message.client, message.guildId, `${note}\n${QuoteMessage(message)}`);
}

/**
 * Mutes or warns for, removes or flags a message, depending on the words in it
 * Staff and tickets are left alone (a report can quote what someone said)
 * @returns true if it was removed
 */
export async function RunAutomod(message: Message): Promise<boolean> {
	if (!message.guildId || message.author.bot || message.webhookId || message.system) return false;

	const together = WithEarlierPieces(message);
	// a forwarded message has its text in the snapshot
	const texts = [message.content, ...(message.messageSnapshots?.map((snapshot) => snapshot.content) ?? [])];
	if (together.length > 1) {
		const contents = together.map((piece) => piece.content);
		texts.push(contents.join(" "), contents.join(""));
	}

	const match = await FindMatch(message.guildId, texts);
	if (!match) return false;

	const member = message.member ?? (await message.guild?.members.fetch(message.author.id).catch(() => null));
	if (member && (await IsStaff(member))) return false;

	const ticketCategory = await GetServerConfig(message.guildId, "ticketCategory");
	if (ticketCategory && !message.channel.isDMBased() && IsTicketChannel(message.channel, ticketCategory)) return false;

	pieces.delete(`${message.channelId}:${message.author.id}`);
	if (match.level === "flag") {
		await TellStaff(message, match.word);
		return false;
	}

	// if the message has the word by itself, the earlier ones are innocent
	const alone = await FindBlockedWord(message.guildId, message.content);
	const earlier = alone ? [] : together.slice(0, -1);
	const across = earlier.length > 0 ? ` over ${together.length} messages` : "";
	if (!(await DeleteAndLog(message, `automod, matched \`${match.word}\`${across}`))) return false;
	for (const piece of earlier) await piece.delete().catch(() => null);

	const writer = `${message.guildId}:${message.author.id}`;
	if (match.level === "remove") {
		if (removalDms.Try(writer)) {
			const text = `Your message in **${message.guild?.name}** was removed, it has words that aren't allowed there.\n-# Think that's wrong? Reply here and staff will see it.`;
			await message.author.send(Warn(text)).catch(() => null);
		}
	} else if (message.guild && punishments.Try(`${writer}:${match.level}`)) {
		const reason = `Automod removed a message with "${match.word}"`;
		if (match.level === "mute") {
			const muted = !!member && (await AutoMute(member, INSTANT_MUTE_MS, reason)) !== false;
			const problem = muted ? "" : "⚠️ I couldn't mute them. ";
			await SendLog(message.client, message.guild.id, `${problem}The rules say permanent ban for this, check <@${message.author.id}>'s message and use \`/mod ban\`.`);
		} else {
			const { caseNumber } = await GiveWarning({ guild: message.guild, user: message.author, member: member ?? null, reason, by: message.client.user.id });
			const note = caseNumber === null ? "but the warning couldn't be saved" : `and was warned (case #${caseNumber})`;
			await SendLog(message.client, message.guild.id, `<@${message.author.id}> had that message removed ${note}.`);
		}
	}
	return true;
}
