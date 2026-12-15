import { createHash } from "node:crypto";
import type { Client } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, RESTJSONErrorCodes } from "discord.js";
import { Chunk, Sum } from "../utils/arrays.js";
import { COLORS } from "../utils/embeds.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, DiscordTime } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { FetchEmbedAuthor } from "../utils/memberUtils.js";

// Anonymous polls never save who picked what, only the totals and hashes of who voted.
// That is also why an anonymous vote is one pick and can't be changed: nothing knows what it was.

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
	// public polls: user id -> picked option indexes
	votes: Record<string, number[]>;
	// anonymous polls: hashed user ids, and the count per option
	voted?: string[];
	tally?: number[];
};

export type VoteResult = { state: "voted"; picked: string[] } | { state: "removed" } | { state: "full"; max: number } | { state: "already" };

// keyed by the poll's message id
const store = CreateJsonStore<Record<string, Poll>>("./cache/polls.json", () => ({}));

const HashId = (userId: string): string => createHash("sha256").update(userId).digest("hex");

const OptionName = (poll: Poll, index: number): string => poll.options[index] ?? "?";

export const HasVoted = (poll: Poll, userId: string): boolean =>
	poll.anonymous ? !!poll.voted?.includes(HashId(userId)) : userId in poll.votes;

const VoterCount = (poll: Poll): number => (poll.anonymous ? (poll.voted?.length ?? 0) : Object.keys(poll.votes).length);

const ShowsResults = (poll: Poll, ended: boolean): boolean => ended || !poll.hideResults;

export function CountVotes(poll: Poll): number[] {
	if (poll.anonymous) return poll.options.map((_, index) => poll.tally?.[index] ?? 0);
	const picks = Object.values(poll.votes).flat();
	return poll.options.map((_, index) => picks.filter((pick) => pick === index).length);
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

	if (options.length < MIN_OPTIONS) return `A poll needs at least ${MIN_OPTIONS} options, one per line.`;
	if (options.length > MAX_OPTIONS) return `A poll can have ${MAX_OPTIONS} options at most.`;
	if (tooLong) return `Options can be ${MAX_OPTION_LENGTH} characters at most: \`${Cut(tooLong, 40)}\``;
	if (hasDuplicates) return "Two options are the same.";
	return null;
}

/** An ended poll shows the winner and has no buttons. The owner is looked up, not saved, so deleteme (blanking ownerId) removes it */
export async function BuildPollMessage(client: Client, poll: Poll, ended = false) {
	const embed = new EmbedBuilder()
		.setAuthor(poll.ownerId ? await FetchEmbedAuthor(client, poll.guildId, poll.ownerId) : null)
		.setColor(ended ? COLORS.neutral : COLORS.info)
		.setTitle(`📊 ${poll.question}`)
		.setDescription(`${OptionLines(poll, ended)}\n\n${StatusLine(poll, ended)}`);

	return {
		embeds: [embed],
		components: ended ? [] : VoteButtonRows(poll.options),
		allowedMentions: { parse: [] },
	};
}

function OptionLines(poll: Poll, ended: boolean): string {
	const counts = CountVotes(poll);
	const total = Sum(counts);
	const winningCount = Math.max(...counts);

	return poll.options
		.map((option, index) => {
			const count = counts[index] ?? 0;
			const isWinner = ended && count > 0 && count === winningCount;
			const title = `**${index + 1}.** ${isWinner ? `🏆 **${option}**` : option}`;
			return ShowsResults(poll, ended) ? `${title}\n-# ${ResultBar(count, total)}` : title;
		})
		.join("\n");
}

function ResultBar(count: number, total: number): string {
	const share = total > 0 ? count / total : 0;
	const filled = Math.round(share * BAR_LENGTH);
	return `${"▰".repeat(filled)}${"▱".repeat(BAR_LENGTH - filled)} ${Math.round(share * 100)}% · ${count}`;
}

function StatusLine(poll: Poll, ended: boolean): string {
	const voteCount = Sum(CountVotes(poll));
	return [
		ended ? `🗳️ ${voteCount} ${voteCount === 1 ? "vote" : "votes"}` : `🗳️ ${VoterCount(poll)} voted`,
		poll.anonymous && "🕵️ Anonymous",
		!ShowsResults(poll, ended) && "🙈 Results Hidden",
		poll.maxChoices > 1 && `Pick up to ${poll.maxChoices}`,
		ended ? "Ended" : `Ends ${DiscordTime(poll.endsAt, "R")}`,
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
	(await store.Get())[messageId] = poll;
	await store.Save();
}

export async function GetPoll(messageId: string): Promise<Poll | null> {
	return (await store.Get())[messageId] ?? null;
}

export async function GetPolls(guildId: string): Promise<[string, Poll][]> {
	return Object.entries(await store.Get()).filter(([, poll]) => poll.guildId === guildId);
}

export async function ForgetPoll(messageId: string): Promise<void> {
	const all = await store.Get();
	if (!all[messageId]) return;
	delete all[messageId];
	await store.Save();
}

export async function Vote(poll: Poll, userId: string, index: number): Promise<VoteResult> {
	const result = poll.anonymous ? CastAnonymousVote(poll, userId, index) : TogglePick(poll, userId, index);
	if (result.state === "voted" || result.state === "removed") await store.Save();
	return result;
}

function CastAnonymousVote(poll: Poll, userId: string, index: number): VoteResult {
	const voterHash = HashId(userId);
	poll.voted ??= [];
	if (poll.voted.includes(voterHash)) return { state: "already" };

	poll.voted.push(voterHash);
	poll.tally ??= poll.options.map(() => 0);
	poll.tally[index] = (poll.tally[index] ?? 0) + 1;
	return { state: "voted", picked: [OptionName(poll, index)] };
}

function TogglePick(poll: Poll, userId: string, index: number): VoteResult {
	const picks = NextPicks(poll.votes[userId] ?? [], index, poll.maxChoices);
	if (picks === "full") return { state: "full", max: poll.maxChoices };

	if (picks.length === 0) {
		delete poll.votes[userId];
		return { state: "removed" };
	}
	poll.votes[userId] = picks;
	return { state: "voted", picked: picks.map((pick) => OptionName(poll, pick)) };
}

/** Pressing a picked option unpicks it. With one choice a new press replaces the old pick */
function NextPicks(current: number[], pressed: number, maxChoices: number): number[] | "full" {
	if (current.includes(pressed)) return current.filter((pick) => pick !== pressed);
	if (maxChoices === 1) return [pressed];
	if (current.length >= maxChoices) return "full";
	return [...current, pressed].sort((a, b) => a - b);
}

/** @returns false if the message couldn't be edited, the next tick tries again */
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

let ticking = false;
export async function RunPollTick(client: Client, now = Date.now()): Promise<void> {
	if (ticking) return;
	ticking = true;
	try {
		for (const [messageId, poll] of Object.entries(await store.Get())) {
			if (poll.endsAt <= now) await EndPoll(client, messageId, now);
		}
	} finally {
		ticking = false;
	}
}

/** Running polls matching the search, the ones ending first on top */
export async function GetPollChoices(guildId: string, query: string, filter: (poll: Poll) => boolean = () => true) {
	const search = query.toLowerCase();
	return (await GetPolls(guildId))
		.filter(([, poll]) => filter(poll) && poll.question.toLowerCase().includes(search))
		.sort(([, a], [, b]) => a.endsAt - b.endsAt)
		.slice(0, AUTOCOMPLETE_LIMIT)
		.map(([messageId, poll]) => ({ name: Cut(poll.question, 100), value: messageId }));
}

/** For /privacy mydata. What someone picked in an anonymous poll isn't saved, so votedFor is null there */
export async function GetUserPolls(guildId: string, userId: string) {
	return (await GetPolls(guildId))
		.filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId))
		.map(([, poll]) => ({
			question: poll.question,
			made: poll.ownerId === userId,
			voted: HasVoted(poll, userId),
			votedFor: poll.anonymous ? null : (poll.votes[userId] ?? []).map((pick) => OptionName(poll, pick)),
		}));
}

/** For /privacy deleteme. An anonymous vote stays in the totals, since nothing says which one was theirs */
export async function RemoveUserPolls(guildId: string, userId: string): Promise<void> {
	const voterHash = HashId(userId);
	const theirs = (await GetPolls(guildId)).filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId));
	if (theirs.length === 0) return;

	for (const [, poll] of theirs) {
		delete poll.votes[userId];
		if (poll.voted) poll.voted = poll.voted.filter((hash) => hash !== voterHash);
		if (poll.ownerId === userId) poll.ownerId = "";
	}
	await store.Save();
}
