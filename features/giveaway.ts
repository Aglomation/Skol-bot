import { randomInt } from "node:crypto";
import type { Client, Guild, GuildMember, GuildTextBasedChannel } from "discord.js";
import { AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, EmbedBuilder, escapeMaskedLink, PermissionFlagsBits, RESTJSONErrorCodes } from "discord.js";
import { Chunk } from "../utils/arrays.js";
import { OneAtATime } from "../utils/async.js";
import { FetchMessageChannel } from "../utils/channels.js";
import { FindChoices, ToChoice } from "../utils/choices.js";
import { LayoutMessage, Row, Text, TextWithPicture } from "../utils/components.js";
import { DAY_MS, HOUR_MS, RoughDuration } from "../utils/duration.js";
import { COLORS, Info } from "../utils/embeds.js";
import { IsDiscordError } from "../utils/errorText.js";
import { Cut, DiscordTime, Mentions, MessageLink, Plural } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendLog, SendRoutineLog } from "../utils/logChannel.js";
import { FetchEmbedAuthor } from "../utils/memberUtils.js";
import { MayUse } from "../utils/permissions.js";

export const GIVEAWAY_BUTTON_ID = "giveaway";

const KEEP_ENDED_MS = 7 * DAY_MS; // so it can be rerolled
const MAX_EMBED_LIST_LENGTH = 4000;
const GIVE_UP_AFTER_MS = 4 * HOUR_MS;
export const MAX_WINNERS = 20;
export const GIVEAWAY_LENGTH = { min: 1000, max: 60 * DAY_MS };
export const DURATION_HELP = "Use a duration between 1 second and 60 days, like `30m`, `2h` or `1d`.";

export const COLOR_ACTIVE = COLORS.warning;
const COLOR_ENDED = COLORS.grey;

export type Giveaway = {
	messageId: string;
	channelId: string;
	guildId: string;
	ownerId: string;
	prize: string;
	winnerCount: number;
	endsAt: number;
	roleId: string | null;
	entrants: string[];
	endedAt: number | null;
	winnerIds: string[];
};

const store = CreateJsonStore<{ giveaways: Giveaway[] }>("./cache/giveaways.json", () => ({ giveaways: [] }));

const DrawAlone = OneAtATime();

export async function GetGiveaways(guildId?: string): Promise<Giveaway[]> {
	return (await store.Get()).giveaways.filter((giveaway) => !guildId || giveaway.guildId === guildId);
}

async function Forget(isGone: (giveaway: Giveaway) => boolean): Promise<void> {
	const data = await store.Get();
	const kept = data.giveaways.filter((giveaway) => !isGone(giveaway));
	if (kept.length === data.giveaways.length) return;

	data.giveaways = kept;
	await store.Save();
}

export const IsActive = (giveaway: Giveaway): boolean => giveaway.endedAt === null;

export const GiveawayLink = (giveaway: Giveaway): string => MessageLink(giveaway.guildId, giveaway.channelId, giveaway.messageId);

export async function FindGiveaway(guildId: string, input: string): Promise<Giveaway | null> {
	const messageId = input.trim().match(/\d+$/)?.[0];
	return (await GetGiveaways(guildId)).find((giveaway) => giveaway.messageId === messageId) ?? null;
}

export async function GetGiveawayChoices(guildId: string, kind: "active" | "ended" | "all", query: string) {
	const giveaways = (await GetGiveaways(guildId))
		.filter((giveaway) => kind === "all" || (kind === "active") === IsActive(giveaway))
		.sort((a, b) => Number(IsActive(b)) - Number(IsActive(a)) || (IsActive(a) ? a.endsAt - b.endsAt : (b.endedAt ?? 0) - (a.endedAt ?? 0)));

	return FindChoices(
		giveaways,
		query,
		(giveaway) => `${giveaway.prize} ${giveaway.messageId}`,
		(giveaway) => ToChoice(`${Cut(giveaway.prize, 70)} (${IsActive(giveaway) ? `ends in ${RoughDuration(giveaway.endsAt - Date.now())}` : "ended"})`, giveaway.messageId),
	);
}

export const CanManageGiveaway = async (member: GuildMember, giveaway: Giveaway): Promise<boolean> =>
	member.id === giveaway.ownerId || (await MayUse(member, PermissionFlagsBits.Administrator));

function DescribeGiveaway(giveaway: Giveaway): string {
	const host = `Hosted by <@${giveaway.ownerId}>`;
	if (!IsActive(giveaway)) {
		const result = giveaway.winnerIds.length > 0 ? `**Won by** ${Mentions(giveaway.winnerIds)}` : "Nobody won, there were no valid entries";
		return `${result}\n-# ${giveaway.entrants.length} entered · ${host} · Ended ${DiscordTime(giveaway.endedAt ?? giveaway.endsAt, "R")}`;
	}

	const lines = [`Ends ${DiscordTime(giveaway.endsAt, "R")} · ${DiscordTime(giveaway.endsAt)}`, `${Plural(giveaway.winnerCount, "winner")} · ${host}`];
	if (giveaway.roleId) lines.push(`Only for <@&${giveaway.roleId}>`);
	return lines.join("\n");
}

export async function BuildGiveawayMessage(client: Client, giveaway: Giveaway) {
	const active = IsActive(giveaway);
	const host = await FetchEmbedAuthor(client, giveaway.guildId, giveaway.ownerId);
	const texts = [`### ${escapeMaskedLink(giveaway.prize)}`, DescribeGiveaway(giveaway)];

	const box = new ContainerBuilder().setAccentColor(active ? COLOR_ACTIVE : COLOR_ENDED);
	if (host?.iconURL) box.addSectionComponents(TextWithPicture(host.iconURL, ...texts));
	else box.addTextDisplayComponents(texts.map(Text));

	if (active) {
		const enter = new ButtonBuilder().setCustomId(GIVEAWAY_BUTTON_ID).setEmoji("🎉").setLabel(`Enter (${giveaway.entrants.length})`).setStyle(ButtonStyle.Primary);
		box.addActionRowComponents(Row(enter));
	}
	return LayoutMessage(box);
}

export function BuildEntriesReply(giveaway: Giveaway) {
	if (giveaway.entrants.length === 0) return Info("Nobody has entered this giveaway yet.");

	const mentions = Mentions(giveaway.entrants);
	if (mentions.length > MAX_EMBED_LIST_LENGTH) {
		return {
			...Info(`${giveaway.entrants.length} people entered, too many to list here.\n-# Their ids are in the file.`),
			files: [new AttachmentBuilder(Buffer.from(giveaway.entrants.join("\n")), { name: "entries.txt" })],
		};
	}

	return {
		embeds: [
			new EmbedBuilder()
				.setTitle(`Entries for ${giveaway.prize}`)
				.setDescription(mentions)
				.setFooter({ text: `${giveaway.entrants.length} entered` })
				.setColor(IsActive(giveaway) ? COLOR_ACTIVE : COLOR_ENDED),
		],
	};
}

export async function StartGiveaway(
	channel: GuildTextBasedChannel,
	input: { ownerId: string; prize: string; endsAt: number; winnerCount: number; roleId: string | null },
): Promise<Giveaway> {
	const giveaway: Giveaway = { ...input, messageId: "", channelId: channel.id, guildId: channel.guild.id, entrants: [], endedAt: null, winnerIds: [] };

	const message = await channel.send(await BuildGiveawayMessage(channel.client, giveaway));

	giveaway.messageId = message.id;
	(await store.Get()).giveaways.push(giveaway);
	await store.Save();
	return giveaway;
}

type EntryResult = { state: "entered" | "left" } | { state: "blocked"; reason: string };

export async function ToggleGiveawayEntry(giveaway: Giveaway, member: GuildMember): Promise<EntryResult> {
	if (!IsActive(giveaway)) return { state: "blocked", reason: "This giveaway has ended." };
	if (Date.now() >= giveaway.endsAt) return { state: "blocked", reason: "Time's up. The winners are drawn in a moment." };
	if (giveaway.roleId && !member.roles.cache.has(giveaway.roleId)) return { state: "blocked", reason: `Only members with <@&${giveaway.roleId}> can enter.` };
	if (member.id === giveaway.ownerId) return { state: "blocked", reason: "You can't enter your own giveaway." };

	// nothing is awaited before the save, so two presses at once can't both think they were first
	const entered = giveaway.entrants.includes(member.id);
	giveaway.entrants = entered ? giveaway.entrants.filter((id) => id !== member.id) : [...giveaway.entrants, member.id];
	await store.Save();

	return { state: entered ? "left" : "entered" };
}

function Shuffle(ids: string[]): string[] {
	const shuffled = [...ids];
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
	}
	return shuffled;
}

async function DrawWinners(guild: Guild, giveaway: Giveaway, count: number, exclude: string[]): Promise<string[]> {
	const entrants = Shuffle(giveaway.entrants.filter((id) => !exclude.includes(id)));
	const canWin = (member: GuildMember | undefined) => !!member && (!giveaway.roleId || member.roles.cache.has(giveaway.roleId));

	const winners: string[] = [];
	for (const ids of Chunk(entrants, 100)) {
		// not caught, so a failed lookup is tried again later instead of ending it as if nobody could win
		const members = await guild.members.fetch({ user: ids });
		winners.push(...ids.filter((id) => canWin(members.get(id))));
		if (winners.length >= count) break;
	}

	return winners.slice(0, count);
}

async function Announce(channel: GuildTextBasedChannel, giveaway: Giveaway, winners: string[], again: boolean): Promise<void> {
	const content =
		winners.length === 0
			? `Nobody won **${giveaway.prize}**, there were no valid entries.`
			: `${again ? "New winner" : "Congratulations"} ${Mentions(winners)}! You won **${giveaway.prize}**!`;

	await channel
		.send({
			content,
			reply: { messageReference: giveaway.messageId, failIfNotExists: false },
			allowedMentions: { users: winners },
		})
		.catch((error) => console.error("Could not announce a giveaway:", error));
}

async function GiveUp(client: Client, giveaway: Giveaway): Promise<string[]> {
	giveaway.endedAt = Date.now();
	await store.Save();
	await SendLog(client, giveaway.guildId, `Couldn't end the giveaway for **${giveaway.prize}**, its message or channel was deleted.`);
	return [];
}

export async function FinishGiveaway(client: Client, giveaway: Giveaway): Promise<string[] | null> {
	if (!IsActive(giveaway)) return null;

	return DrawAlone<string[] | null>(giveaway.messageId, null, async () => {
		try {
			return await DrawAndAnnounce(client, giveaway);
		} catch (error) {
			if (!IsDiscordError(error, RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.UnknownMessage)) throw error;
			return GiveUp(client, giveaway);
		}
	});
}

async function DrawAndAnnounce(client: Client, giveaway: Giveaway): Promise<string[]> {
	const channel = await FetchMessageChannel(client, giveaway.channelId);
	if (!channel) return GiveUp(client, giveaway);

	const message = await channel.messages.fetch(giveaway.messageId);
	const winners = await DrawWinners(channel.guild, giveaway, giveaway.winnerCount, []);

	// saved before the announcement, so an error after this can't make it draw new winners
	giveaway.winnerIds = winners;
	giveaway.endedAt = Date.now();
	await store.Save();

	await message.edit(await BuildGiveawayMessage(client, giveaway)).catch((error) => console.error("Could not edit a giveaway:", error));
	await Announce(channel, giveaway, winners, false);
	await SendRoutineLog(client, giveaway.guildId, `The giveaway for **${giveaway.prize}** ended. Winners: ${winners.length > 0 ? Mentions(winners) : "nobody"}. ${GiveawayLink(giveaway)}`);
	return winners;
}

export async function RerollGiveaway(client: Client, giveaway: Giveaway, count: number): Promise<string[]> {
	const winners = await DrawAlone<string[] | null>(giveaway.messageId, null, () => DrawAgain(client, giveaway, count));
	if (!winners) throw new Error("It's already being drawn, wait a moment.");
	return winners;
}

async function DrawAgain(client: Client, giveaway: Giveaway, count: number): Promise<string[]> {
	const channel = await FetchMessageChannel(client, giveaway.channelId);
	if (!channel) return [];

	const winners = await DrawWinners(channel.guild, giveaway, count, giveaway.winnerIds);
	if (winners.length === 0) return [];

	giveaway.winnerIds.push(...winners);
	await store.Save();
	await Announce(channel, giveaway, winners, true);
	await SendRoutineLog(client, giveaway.guildId, `The giveaway for **${giveaway.prize}** was rerolled. New winners: ${Mentions(winners)}. ${GiveawayLink(giveaway)}`);
	return winners;
}

export async function CancelGiveaway(client: Client, giveaway: Giveaway): Promise<void> {
	const channel = await FetchMessageChannel(client, giveaway.channelId).catch(() => null);
	await channel?.messages.delete(giveaway.messageId).catch(() => null);

	await Forget((other) => other === giveaway);
}

export async function ExtendGiveaway(client: Client, giveaway: Giveaway, durationMs: number): Promise<void> {
	giveaway.endsAt += durationMs;
	await store.Save();

	const channel = await FetchMessageChannel(client, giveaway.channelId).catch(() => null);
	await channel?.messages.edit(giveaway.messageId, await BuildGiveawayMessage(client, giveaway)).catch(() => null);
}

export async function RemoveUserFromGiveaways(guildId: string, userId: string): Promise<void> {
	let changed = false;
	for (const giveaway of await GetGiveaways(guildId)) {
		if (giveaway.winnerIds.includes(userId) || giveaway.entrants.includes(userId)) {
			giveaway.winnerIds = giveaway.winnerIds.filter((id) => id !== userId);
			giveaway.entrants = giveaway.entrants.filter((id) => id !== userId);
			changed = true;
		}
	}

	if (changed) await store.Save();
}

export async function GiveawayUserIds(guildId: string): Promise<string[]> {
	return (await GetGiveaways(guildId)).flatMap((giveaway) => [...giveaway.entrants, ...giveaway.winnerIds]);
}

export async function RunGiveawayTick(client: Client): Promise<void> {
	const now = Date.now();
	await Forget((giveaway) => giveaway.endedAt !== null && now - giveaway.endedAt > KEEP_ENDED_MS);

	for (const giveaway of (await GetGiveaways()).filter(IsActive)) {
		if (now < giveaway.endsAt) continue;

		try {
			await FinishGiveaway(client, giveaway);
		} catch (error) {
			console.error("Could not end a giveaway:", error);
			if (now - giveaway.endsAt < GIVE_UP_AFTER_MS) continue;

			giveaway.endedAt = now;
			await store.Save();
			await SendLog(client, giveaway.guildId, `Couldn't end the giveaway for **${giveaway.prize}**. Use \`/giveaway reroll\` or pick the winners by hand: ${GiveawayLink(giveaway)}`);
		}
	}
}
