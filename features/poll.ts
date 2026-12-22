import { createHash } from "node:crypto";
import type { APIEmbedField, Client } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, RESTJSONErrorCodes } from "discord.js";
import { Chunk, Sum } from "../utils/arrays.js";
import { COLORS } from "../utils/embeds.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, Plural } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { FetchEmbedAuthor } from "../utils/memberUtils.js";

// Anonymous polls never save who picked what, only the totals and hashes of who voted,
// so an anonymous vote is one pick and final: nothing knows what it was to change it.

export const POLL_BUTTON_ID = "poll";
export const MAX_OPTIONS = 25;
export const MAX_OPTION_LENGTH = 100;
export const MAX_QUESTION_LENGTH = 250;
export const DEFAULT_DURATION_MS = 24 * 60 * 60 * 1000;
export const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

const MIN_OPTIONS = 2;
const BAR_LENGTH = 10;
const BUTTONS_PER_ROW = 5;
const MAX_OPTIONS_WITH_TEXT_BUTTONS = 5;
const BUTTON_TEXT_LENGTH = 70;
const AUTOCOMPLETE_LIMIT = 25;
const GIVE_UP_EDITING_AFTER_MS = 24 * 60 * 60 * 1000;

export type Poll = {
	guildId: string;
	channelId: string;
	ownerId: string;
	question: string;
	options: string[];
	maxChoices: number;
	anonymous: boolean;
	hideResults: boolean;
	endsAt: number;
	picks: Record<string, number[]>;
	voterHashes?: string[];
	tally?: number[];
};

export type VoteResult = { state: "voted"; picked: string[] } | { state: "removed" } | { state: "full"; max: number } | { state: "already" };

const pollsByMessageId = CreateJsonStore<Record<string, Poll>>("./cache/polls.json", () => ({}));

// polls saved before votes/voted were renamed to picks/voterHashes, safe to remove once those have ended (30 days at most)
type OldPoll = Poll & { votes?: Record<string, number[]>; voted?: string[] };
async function AllPolls(): Promise<Record<string, Poll>> {
	const all = await pollsByMessageId.Get();
	for (const poll of Object.values(all) as OldPoll[]) {
		poll.picks ??= poll.votes ?? {};
		poll.voterHashes ??= poll.voted;
		delete poll.votes;
		delete poll.voted;
	}
	return all;
}

const HashId = (userId: string): string => createHash("sha256").update(userId).digest("hex");

const OptionName = (poll: Poll, index: number): string => poll.options[index] ?? "?";

export const HasVoted = (poll: Poll, userId: string): boolean =>
	poll.anonymous ? !!poll.voterHashes?.includes(HashId(userId)) : userId in poll.picks;

const VoterCount = (poll: Poll): number => (poll.anonymous ? (poll.voterHashes?.length ?? 0) : Object.keys(poll.picks).length);

/** Who picked what would show a hidden poll's numbers early, admins may still look */
export const CanSeeVoters = (poll: Poll, isAdmin: boolean): boolean => !poll.anonymous && (!poll.hideResults || isAdmin);

const ShowsResults = (poll: Poll, ended: boolean): boolean => ended || !poll.hideResults;

export function CountVotes(poll: Poll): number[] {
	if (poll.anonymous) return poll.options.map((_, index) => poll.tally?.[index] ?? 0);
	const allPicks = Object.values(poll.picks).flat();
	return poll.options.map((_, index) => allPicks.filter((pick) => pick === index).length);
}

/** @returns the options, one per line, or what is wrong with them */
export function ParseOptions(text: string): string[] | string {
	const options = text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
	return OptionsProblem(options) ?? options;
}

function OptionsProblem(options: string[]): string | null {
	const tooLong = options.find((option) => option.length > MAX_OPTION_LENGTH);
	const hasDuplicates = new Set(options.map((option) => option.toLowerCase())).size !== options.length;

	if (options.length < MIN_OPTIONS) return `Add at least ${MIN_OPTIONS} options, one per line.`;
	if (options.length > MAX_OPTIONS) return `Polls can have ${MAX_OPTIONS} options at most.`;
	if (tooLong) return `This option is over ${MAX_OPTION_LENGTH} characters: \`${Cut(tooLong, 40)}\``;
	if (hasDuplicates) return "Two of the options are the same.";
	return null;
}

// the owner is looked up instead of saved, so /privacy deleteme (which blanks ownerId) also takes them off the message
export async function BuildPollMessage(client: Client, poll: Poll, ended = false) {
	const embed = new EmbedBuilder()
		.setAuthor(poll.ownerId ? await FetchEmbedAuthor(client, poll.guildId, poll.ownerId) : null)
		.setColor(ended ? COLORS.neutral : COLORS.info)
		.setTitle(`📊 ${poll.question}`)
		.setFooter({ text: FooterText(poll, ended) })
		.setTimestamp(poll.endsAt);

	if (ShowsResults(poll, ended)) embed.addFields(ResultFields(poll, ended));
	else embed.setDescription(poll.options.map((option, index) => `**${index + 1}.** ${option}`).join("\n"));

	return {
		embeds: [embed],
		components: ended ? [] : VoteButtonRows(poll.options),
		allowedMentions: { parse: [] },
	};
}

function ResultFields(poll: Poll, ended: boolean): APIEmbedField[] {
	const counts = CountVotes(poll);
	const total = Sum(counts);
	const winningCount = Math.max(...counts);

	return poll.options.map((option, index) => {
		const count = counts[index] ?? 0;
		const isWinner = ended && count > 0 && count === winningCount;
		return { name: `${index + 1}. ${option}${isWinner ? " 🏆" : ""}`, value: ResultBar(count, total) };
	});
}

function ResultBar(count: number, total: number): string {
	const share = total > 0 ? count / total : 0;
	const filled = Math.round(share * BAR_LENGTH);
	return `\`${"█".repeat(filled)}${"░".repeat(BAR_LENGTH - filled)}\` **${Math.round(share * 100)}%** · ${Plural(count, "vote")}`;
}

// the embed's timestamp follows, so "Ends" reads as "Ends • Today at 18:00"
function FooterText(poll: Poll, ended: boolean): string {
	return [
		ended ? Plural(Sum(CountVotes(poll)), "vote") : `${VoterCount(poll)} voted`,
		poll.anonymous && "Anonymous",
		!ShowsResults(poll, ended) && "Results hidden until it ends",
		poll.maxChoices > 1 && `Pick up to ${poll.maxChoices}`,
		ended ? "Poll closed" : "Ends",
	]
		.filter(Boolean)
		.join(" · ");
}

function VoteButtonRows(options: string[]): ActionRowBuilder<ButtonBuilder>[] {
	const textFits = options.length <= MAX_OPTIONS_WITH_TEXT_BUTTONS;
	const buttons = options.map((option, index) =>
		new ButtonBuilder()
			.setCustomId(`${POLL_BUTTON_ID}:${index}`)
			.setStyle(ButtonStyle.Secondary)
			.setLabel(textFits ? `${index + 1}. ${Cut(option, BUTTON_TEXT_LENGTH)}` : String(index + 1)),
	);
	return Chunk(buttons, BUTTONS_PER_ROW).map((row) => new ActionRowBuilder<ButtonBuilder>().addComponents(row));
}

export async function SavePoll(messageId: string, poll: Poll): Promise<void> {
	(await AllPolls())[messageId] = poll;
	await pollsByMessageId.Save();
}

export async function GetPoll(messageId: string): Promise<Poll | null> {
	return (await AllPolls())[messageId] ?? null;
}

export async function GetPolls(guildId: string): Promise<[string, Poll][]> {
	return Object.entries(await AllPolls()).filter(([, poll]) => poll.guildId === guildId);
}

export async function ForgetPoll(messageId: string): Promise<void> {
	const all = await AllPolls();
	if (!all[messageId]) return;
	delete all[messageId];
	await pollsByMessageId.Save();
}

export async function Vote(poll: Poll, userId: string, index: number): Promise<VoteResult> {
	const result = poll.anonymous ? CastAnonymousVote(poll, userId, index) : TogglePick(poll, userId, index);
	if (result.state === "voted" || result.state === "removed") await pollsByMessageId.Save();
	return result;
}

function CastAnonymousVote(poll: Poll, userId: string, index: number): VoteResult {
	const voterHash = HashId(userId);
	poll.voterHashes ??= [];
	if (poll.voterHashes.includes(voterHash)) return { state: "already" };

	poll.voterHashes.push(voterHash);
	poll.tally ??= poll.options.map(() => 0);
	poll.tally[index] = (poll.tally[index] ?? 0) + 1;
	return { state: "voted", picked: [OptionName(poll, index)] };
}

function TogglePick(poll: Poll, userId: string, index: number): VoteResult {
	const picks = NextPicks(poll.picks[userId] ?? [], index, poll.maxChoices);
	if (picks === "full") return { state: "full", max: poll.maxChoices };

	if (picks.length === 0) {
		delete poll.picks[userId];
		return { state: "removed" };
	}
	poll.picks[userId] = picks;
	return { state: "voted", picked: picks.map((pick) => OptionName(poll, pick)) };
}

function NextPicks(current: number[], pressed: number, maxChoices: number): number[] | "full" {
	if (current.includes(pressed)) return current.filter((pick) => pick !== pressed);
	if (maxChoices === 1) return [pressed];
	if (current.length >= maxChoices) return "full";
	return [...current, pressed].sort((a, b) => a - b);
}

/** @returns false if the message couldn't be edited yet, the next tick tries again */
export async function EndPoll(client: Client, messageId: string, now = Date.now()): Promise<boolean> {
	const poll = await GetPoll(messageId);
	if (!poll) return true;

	const failed = (await ShowFinalResults(client, messageId, poll)) === "failed";
	const givenUp = now - poll.endsAt >= GIVE_UP_EDITING_AFTER_MS;
	if (failed && !givenUp) return false;

	await ForgetPoll(messageId);
	return true;
}

async function ShowFinalResults(client: Client, messageId: string, poll: Poll): Promise<"shown" | "gone" | "failed"> {
	try {
		const channel = await client.channels.fetch(poll.channelId);
		if (!channel?.isTextBased()) return "gone";
		await channel.messages.edit(messageId, await BuildPollMessage(client, poll, true));
		return "shown";
	} catch (error) {
		if (IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.MissingAccess)) return "gone";
		console.error("Could not end a poll:", SafeError(error));
		return "failed";
	}
}

export async function RunPollTick(client: Client, now = Date.now()): Promise<void> {
	for (const [messageId, poll] of Object.entries(await AllPolls())) {
		if (poll.endsAt <= now) await EndPoll(client, messageId, now);
	}
}

export async function GetPollChoices(guildId: string, query: string, filter: (poll: Poll) => boolean = () => true) {
	const search = query.toLowerCase();
	return (await GetPolls(guildId))
		.filter(([, poll]) => filter(poll) && poll.question.toLowerCase().includes(search))
		.sort(([, a], [, b]) => a.endsAt - b.endsAt)
		.slice(0, AUTOCOMPLETE_LIMIT)
		.map(([messageId, poll]) => ({ name: Cut(poll.question, 100), value: messageId }));
}

export async function GetUserPolls(guildId: string, userId: string) {
	return (await GetPolls(guildId))
		.filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId))
		.map(([, poll]) => ({
			question: poll.question,
			made: poll.ownerId === userId,
			voted: HasVoted(poll, userId),
			votedFor: poll.anonymous ? null : (poll.picks[userId] ?? []).map((pick) => OptionName(poll, pick)),
		}));
}

// an anonymous vote stays in the tally, nothing says which one was theirs
export async function RemoveUserPolls(guildId: string, userId: string): Promise<void> {
	const voterHash = HashId(userId);
	const theirs = (await GetPolls(guildId)).filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId));
	if (theirs.length === 0) return;

	for (const [, poll] of theirs) {
		delete poll.picks[userId];
		if (poll.voterHashes) poll.voterHashes = poll.voterHashes.filter((hash) => hash !== voterHash);
		if (poll.ownerId === userId) poll.ownerId = "";
	}
	await pollsByMessageId.Save();
}
