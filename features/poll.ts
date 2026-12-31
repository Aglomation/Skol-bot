import { createHash } from "node:crypto";
import type { APIEmbedField, Client, EmbedAuthorOptions } from "discord.js";
import { ButtonBuilder, ButtonStyle, ContainerBuilder, EmbedBuilder, escapeMarkdown, escapeMaskedLink, RESTJSONErrorCodes } from "discord.js";
import { Sum } from "../utils/arrays.js";
import { BotEmoji } from "../utils/botEmojis.js";
import { FetchMessageChannel } from "../utils/channels.js";
import { FindChoices, ToChoice } from "../utils/choices.js";
import { ButtonRows, LayoutMessage, Text, TextWithButton, TextWithPicture } from "../utils/components.js";
import { DAY_MS } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, DiscordTime, Plural, SplitList } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { FetchEmbedAuthor } from "../utils/memberUtils.js";
import { DrawPng, PNG_SIZE } from "../utils/png.js";

export const POLL_BUTTON_ID = "poll";
export const MAX_OPTIONS = 25;
const MAX_OPTION_LENGTH = 100;
export const MAX_QUESTION_LENGTH = 250;
export const DEFAULT_DURATION_MS = DAY_MS;
export const MAX_DURATION_MS = 30 * DAY_MS;

const MIN_OPTIONS = 2;
// more than this doesn't fit in the new kind of post, those polls are embeds with numbered buttons
const MAX_OPTIONS_WITH_VOTE_BUTTON = 10;
const BAR_LENGTH = 8;
const BAR_RADIUS = 15;
const BAR_EMPTY_COLOR = 0x4a4b53;
const TEXT_BAR_LENGTH = 10;
const GIVE_UP_EDITING_AFTER_MS = DAY_MS;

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

// for polls saved before the rename, remove this once they have ended (30 days at most)
type OldPoll = Poll & { votes?: Record<string, number[]>; voted?: string[] };
function RenameOldVotes(polls: Record<string, Poll>): Record<string, Poll> {
	for (const poll of Object.values(polls) as OldPoll[]) {
		poll.picks ??= poll.votes ?? {};
		poll.voterHashes ??= poll.voted;
		delete poll.votes;
		delete poll.voted;
	}
	return polls;
}

const pollsByMessageId = CreateJsonStore<Record<string, Poll>>("./cache/polls.json", () => ({}), RenameOldVotes);

const HashId = (userId: string): string => createHash("sha256").update(userId).digest("hex");

export const HasVoted = (poll: Poll, userId: string): boolean =>
	poll.anonymous ? !!poll.voterHashes?.includes(HashId(userId)) : userId in poll.picks;

const VoterCount = (poll: Poll): number => (poll.anonymous ? (poll.voterHashes?.length ?? 0) : Object.keys(poll.picks).length);

export const CanSeeVoters = (poll: Poll, isAdmin: boolean): boolean => !poll.anonymous && (!poll.hideResults || isAdmin);

const ShowsResults = (poll: Poll, ended: boolean): boolean => ended || !poll.hideResults;

export function CountVotes(poll: Poll): number[] {
	if (poll.anonymous) return poll.tally ?? [];
	const allPicks = Object.values(poll.picks).flat();
	return poll.options.map((_, index) => allPicks.filter((pick) => pick === index).length);
}

export function ParseOptions(text: string): string[] | Problem {
	const options = SplitList(text);
	return OptionsProblem(options) ?? options;
}

function OptionsProblem(options: string[]): Problem | null {
	const tooLong = options.find((option) => option.length > MAX_OPTION_LENGTH);
	const hasDuplicates = new Set(options.map((option) => option.toLowerCase())).size !== options.length;

	if (options.length < MIN_OPTIONS) return `Add at least ${MIN_OPTIONS} options, one per line.`;
	if (options.length > MAX_OPTIONS) return `Polls can have ${MAX_OPTIONS} options at most.`;
	if (tooLong) return `This option is over ${MAX_OPTION_LENGTH} characters: \`${Cut(tooLong, 40)}\``;
	if (hasDuplicates) return "Two of the options are the same.";
	return null;
}

// the owner's name is looked up and not saved, so /privacy deleteme can take it off the message
export async function BuildPollMessage(client: Client<true>, poll: Poll, ended = false) {
	const owner = poll.ownerId ? await FetchEmbedAuthor(client, poll.guildId, poll.ownerId) : null;
	return poll.options.length <= MAX_OPTIONS_WITH_VOTE_BUTTON ? BuildLayoutPoll(client, poll, ended, owner) : BuildEmbedPoll(poll, ended, owner);
}

async function BuildLayoutPoll(client: Client<true>, poll: Poll, ended: boolean, owner: EmbedAuthorOptions | null) {
	const box = new ContainerBuilder().setAccentColor(ended ? COLORS.neutral : COLORS.info);
	const question = `### 📊 ${escapeMaskedLink(poll.question)}`;
	if (owner?.iconURL) box.addSectionComponents(TextWithPicture(owner.iconURL, `-# ${escapeMarkdown(owner.name)}`, question));
	else box.addTextDisplayComponents(Text(question));

	const bar = await LoadBar(client);
	const results = ShowsResults(poll, ended) ? Results(poll, ended) : null;
	for (const [index, option] of poll.options.entries()) {
		const result = results?.[index];
		const name = `**${escapeMaskedLink(option)}**${result?.isWinner ? " 🏆" : ""}`;
		const text = result ? `${name}\n${DrawBar(bar, result.share)} ${ResultText(result)}` : name;
		if (ended) box.addTextDisplayComponents(Text(text));
		else box.addSectionComponents(TextWithButton(text, VoteButton(index, "Vote")));
	}

	box.addTextDisplayComponents(Text(`-# ${FooterText(poll, ended)} ${DiscordTime(poll.endsAt, "R")}`));
	return LayoutMessage(box);
}

function BuildEmbedPoll(poll: Poll, ended: boolean, owner: EmbedAuthorOptions | null) {
	const embed = new EmbedBuilder()
		.setAuthor(owner)
		.setColor(ended ? COLORS.neutral : COLORS.info)
		.setTitle(`📊 ${poll.question}`)
		.setFooter({ text: FooterText(poll, ended) })
		.setTimestamp(poll.endsAt);

	if (ShowsResults(poll, ended)) embed.addFields(ResultFields(poll, ended));
	else embed.setDescription(poll.options.map((option, index) => `**${index + 1}.** ${option}`).join("\n"));

	return {
		embeds: [embed],
		components: ended ? [] : ButtonRows(poll.options.map((_, index) => VoteButton(index, String(index + 1)))),
	};
}

const VoteButton = (index: number, label: string): ButtonBuilder =>
	new ButtonBuilder().setCustomId(`${POLL_BUTTON_ID}:${index}`).setStyle(ButtonStyle.Secondary).setLabel(label);

type Result = { count: number; share: number; isWinner: boolean };

function Results(poll: Poll, ended: boolean): Result[] {
	const counts = CountVotes(poll);
	const total = Sum(counts);
	const winningCount = Math.max(...counts);
	return counts.map((count) => ({ count, share: total > 0 ? count / total : 0, isWinner: ended && count > 0 && count === winningCount }));
}

const ResultText = ({ share, count }: Result): string => `**${Math.round(share * 100)}%** · ${Plural(count, "vote")}`;

function ResultFields(poll: Poll, ended: boolean): APIEmbedField[] {
	return Results(poll, ended).map((result, index) => {
		const filled = Math.round(result.share * TEXT_BAR_LENGTH);
		const bar = `\`${"█".repeat(filled)}${"░".repeat(TEXT_BAR_LENGTH - filled)}\``;
		return { name: `${index + 1}. ${poll.options[index]}${result.isWinner ? " 🏆" : ""}`, value: `${bar} ${ResultText(result)}` };
	});
}

type BarPart = "left" | "middle" | "right";
type Bar = Record<"filled" | "empty", Record<BarPart, string>>;

function BarOpacity(part: BarPart, x: number, y: number): number {
	const last = PNG_SIZE - 1;
	const intoRoundEnd = part === "left" ? BAR_RADIUS - x : part === "right" ? x - (last - BAR_RADIUS) : 0;
	return BAR_RADIUS + 0.5 - Math.hypot(Math.max(intoRoundEnd, 0), y - last / 2);
}

// a post has room for 4000 characters and every emoji counts with its whole name, so the names are short
async function LoadBar(client: Client<true>): Promise<Bar> {
	const Load = async (letter: string, color: number) => ({
		left: await BotEmoji(client, `${letter}l`, () => DrawPng(color, (x, y) => BarOpacity("left", x, y))),
		middle: await BotEmoji(client, `${letter}m`, () => DrawPng(color, (x, y) => BarOpacity("middle", x, y))),
		right: await BotEmoji(client, `${letter}r`, () => DrawPng(color, (x, y) => BarOpacity("right", x, y))),
	});
	return { filled: await Load("b", COLORS.info), empty: await Load("e", BAR_EMPTY_COLOR) };
}

function DrawBar(bar: Bar, share: number): string {
	const filled = Math.round(share * BAR_LENGTH);
	return Array.from({ length: BAR_LENGTH }, (_, index) => {
		const part = index === 0 ? "left" : index === BAR_LENGTH - 1 ? "right" : "middle";
		return bar[index < filled ? "filled" : "empty"][part];
	}).join("");
}

// the time comes after it: "Ends in 2 hours"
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

export async function SavePoll(messageId: string, poll: Poll): Promise<void> {
	(await pollsByMessageId.Get())[messageId] = poll;
	await pollsByMessageId.Save();
}

export async function GetPoll(messageId: string): Promise<Poll | null> {
	return (await pollsByMessageId.Get())[messageId] ?? null;
}

export async function FindPoll(guildId: string, messageId: string): Promise<Poll | null> {
	const poll = await GetPoll(messageId);
	return poll?.guildId === guildId ? poll : null;
}

async function GetPolls(guildId: string): Promise<[string, Poll][]> {
	return Object.entries(await pollsByMessageId.Get()).filter(([, poll]) => poll.guildId === guildId);
}

export async function ForgetPoll(messageId: string): Promise<void> {
	const all = await pollsByMessageId.Get();
	if (!all[messageId]) return;
	delete all[messageId];
	await pollsByMessageId.Save();
}

export async function Vote(poll: Poll, userId: string, index: number): Promise<VoteResult> {
	const result = poll.anonymous ? CastAnonymousVote(poll, userId, index) : TogglePick(poll, userId, index);
	if (result.state === "voted" || result.state === "removed") await pollsByMessageId.Save();
	return result;
}

// only saves the total and a hash of who voted, so the vote can't be changed later
function CastAnonymousVote(poll: Poll, userId: string, index: number): VoteResult {
	const voterHash = HashId(userId);
	poll.voterHashes ??= [];
	if (poll.voterHashes.includes(voterHash)) return { state: "already" };

	poll.voterHashes.push(voterHash);
	poll.tally ??= poll.options.map(() => 0);
	poll.tally[index]++;
	return { state: "voted", picked: [poll.options[index]] };
}

function TogglePick(poll: Poll, userId: string, index: number): VoteResult {
	const picks = NextPicks(poll.picks[userId] ?? [], index, poll.maxChoices);
	if (picks === "full") return { state: "full", max: poll.maxChoices };

	if (picks.length === 0) {
		delete poll.picks[userId];
		return { state: "removed" };
	}
	poll.picks[userId] = picks;
	return { state: "voted", picked: picks.map((pick) => poll.options[pick]) };
}

function NextPicks(current: number[], pressed: number, maxChoices: number): number[] | "full" {
	if (current.includes(pressed)) return current.filter((pick) => pick !== pressed);
	if (maxChoices === 1) return [pressed];
	if (current.length >= maxChoices) return "full";
	return [...current, pressed].sort((a, b) => a - b);
}

export async function EndPoll(client: Client<true>, messageId: string): Promise<void> {
	const poll = await GetPoll(messageId);
	if (!poll) return;

	if (poll.endsAt > Date.now()) {
		poll.endsAt = Date.now();
		await pollsByMessageId.Save();
	}

	const failed = (await UpdatePollMessage(client, messageId, poll, true)) === "failed";
	const givenUp = Date.now() - poll.endsAt >= GIVE_UP_EDITING_AFTER_MS;
	if (!failed || givenUp) await ForgetPoll(messageId);
}

async function UpdatePollMessage(client: Client<true>, messageId: string, poll: Poll, ended: boolean): Promise<"shown" | "gone" | "failed"> {
	try {
		const channel = await FetchMessageChannel(client, poll.channelId);
		if (!channel) return "gone";
		await channel.messages.edit(messageId, await BuildPollMessage(client, poll, ended));
		return "shown";
	} catch (error) {
		if (IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.MissingAccess)) return "gone";
		console.error("Could not update a poll message:", SafeError(error));
		return "failed";
	}
}

export async function RunPollTick(client: Client<true>): Promise<void> {
	// made before anyone votes, a vote has to be answered within 3 seconds
	await LoadBar(client);

	for (const [messageId, poll] of Object.entries(await pollsByMessageId.Get())) {
		if (poll.endsAt <= Date.now()) await EndPoll(client, messageId);
	}
}

export async function GetPollChoices(guildId: string, query: string, filter: (poll: Poll) => boolean) {
	const polls = (await GetPolls(guildId)).filter(([, poll]) => filter(poll)).sort(([, a], [, b]) => a.endsAt - b.endsAt);
	return FindChoices(polls, query, ([, poll]) => poll.question, ([messageId, poll]) => ToChoice(poll.question, messageId));
}

export async function GetUserPolls(guildId: string, userId: string) {
	return (await GetPolls(guildId))
		.filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId))
		.map(([, poll]) => ({
			question: poll.question,
			made: poll.ownerId === userId,
			voted: HasVoted(poll, userId),
			votedFor: poll.anonymous ? null : (poll.picks[userId] ?? []).map((pick) => poll.options[pick]),
		}));
}

// an anonymous vote stays in the tally, nothing says which one was theirs
export async function RemoveUserPolls(client: Client<true>, guildId: string, userId: string): Promise<void> {
	const voterHash = HashId(userId);
	const theirs = (await GetPolls(guildId)).filter(([, poll]) => poll.ownerId === userId || HasVoted(poll, userId));
	if (theirs.length === 0) return;

	for (const [, poll] of theirs) {
		delete poll.picks[userId];
		if (poll.voterHashes) poll.voterHashes = poll.voterHashes.filter((hash) => hash !== voterHash);
		if (poll.ownerId === userId) poll.ownerId = "";
	}
	await pollsByMessageId.Save();

	for (const [messageId, poll] of theirs) await UpdatePollMessage(client, messageId, poll, Date.now() >= poll.endsAt);
}
