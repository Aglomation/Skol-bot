import type { Attachment, Client, GuildTextBasedChannel, Message, MessageReaction, PartialMessage, PartialMessageReaction, PartialUser, User } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, RESTJSONErrorCodes, StickerFormatType } from "discord.js";
import { GetFullServerConfig } from "../utils/configManager.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, DiscordTime, MessageLink, Plural } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendRoutineLog } from "../utils/logChannel.js";
import { EmbedAuthor } from "../utils/memberUtils.js";
import { IsPublicChannel } from "../utils/permissions.js";
import { FetchReactionUsers } from "../utils/reactions.js";

const STAR = "⭐";
export const DEFAULT_THRESHOLD = 5;
const OTHER_REACTIONS_SHOWN = 3;
const DISCORD_GALLERY_SIZE = 4;
const COLOR_AT_THRESHOLD = [0xff, 0xf3, 0xc4];
const COLOR_AT_4X_THRESHOLD = [0xff, 0xac, 0x33];
const REACTION_BURST_WAIT_MS = 1500;

type StarEntry = {
	guildId: string;
	channelId: string;
	authorId: string;
	boardChannelId: string;
	// null once the staff or /privacy deleteme took the post down, so it is never posted again
	postId: string | null;
	points: number;
	extras: string;
	editedAt: number | null;
};
const entriesByMessageId = CreateJsonStore<Record<string, StarEntry>>("./cache/starboard.json", () => ({}));

// some clients send ⭐ with a variation selector (U+FE0F)
export const IsStar = (emoji: { id: string | null; name: string | null }): boolean => !emoji.id && emoji.name?.replace(/\uFE0F/g, "") === STAR;

export const CountPoints = (reactors: { id: string; bot: boolean }[], authorId: string): number =>
	reactors.filter((user) => !user.bot && user.id !== authorId).length;

export function ExtraReactions(reactions: { text: string; count: number }[]): string {
	return reactions
		.filter((reaction) => reaction.count > 0)
		.sort((a, b) => b.count - a.count)
		.slice(0, OTHER_REACTIONS_SHOWN)
		.map((reaction) => `${reaction.text} ${reaction.count}`)
		.join(" ");
}

export function StarColor(points: number, threshold: number): number {
	const progress = Math.min(1, Math.max(0, (points - threshold) / (threshold * 3)));
	const [red, green, blue] = COLOR_AT_THRESHOLD.map((start, i) => Math.round(start + ((COLOR_AT_4X_THRESHOLD[i] ?? start) - start) * progress));
	return ((red ?? 0) << 16) | ((green ?? 0) << 8) | (blue ?? 0);
}

export function StarEmoji(points: number, threshold: number): string {
	if (points >= threshold * 4) return "💫";
	if (points >= threshold * 2) return "🌟";
	return "⭐";
}

// spoiler images are left out, an embed would show them uncovered
export function FindImages(message: Message): string[] {
	const files = message.attachments.filter((file) => !!file.contentType?.startsWith("image/") && !file.spoiler).map((file) => file.url);
	if (files.length > 0) return files.slice(0, DISCORD_GALLERY_SIZE);

	// lottie stickers are animations an embed can't show
	const sticker = message.stickers.find((candidate) => candidate.format !== StickerFormatType.Lottie);
	if (sticker) return [sticker.url];

	const embed = message.embeds.find((candidate) => candidate.image?.url || candidate.thumbnail?.url);
	const url = embed?.image?.url ?? embed?.thumbnail?.url;
	return url ? [url] : [];
}

function FileLink(file: Attachment): string {
	const kind = file.contentType?.split("/")[0];
	const icon = kind === "video" ? "🎞️" : kind === "audio" ? "🎵" : kind === "image" ? "🖼️" : "📄";
	const link = `${icon} [${Cut(file.name, 50).replace(/[[\]]/g, "")}](${file.url})`;
	return file.spoiler ? `||${link}||` : link;
}

async function BuildPost(message: Message, points: number, threshold: number, extras: string) {
	const embed = new EmbedBuilder()
		.setColor(StarColor(points, threshold))
		.setAuthor(EmbedAuthor(message.member ?? message.author))
		.setDescription(message.content ? Cut(message.content, 4000) : null)
		.setTimestamp(message.createdAt);

	// embeds with the same link are put together as one gallery
	const images = FindImages(message);
	const gallery = images.slice(1).map((url) => new EmbedBuilder().setURL(message.url).setImage(url));
	if (images[0]) embed.setURL(message.url).setImage(images[0]);

	if (message.reference?.messageId) {
		const replied = await message.fetchReference().catch(() => null);
		if (replied) {
			embed.addFields({ name: `↩️ Replying to ${Cut((replied.member ?? replied.author).displayName, 80)}`, value: Cut(replied.content || "*A picture or file*", 200) });
		}
	}

	const others = message.attachments.filter((file) => !images.includes(file.url));
	if (others.size > 0) embed.addFields({ name: "📎 Files", value: Cut(others.map(FileLink).join("\n"), 1024) });

	const jump = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Jump to message").setURL(message.url);
	return {
		content: [`${StarEmoji(points, threshold)} **__${points}__**`, extras || null, `<#${message.channelId}>`, DiscordTime(message.createdTimestamp, "R")].filter(Boolean).join(" · "),
		embeds: [embed, ...gallery],
		components: [new ActionRowBuilder<ButtonBuilder>().addComponents(jump)],
		allowedMentions: { parse: [] },
	};
}

async function DeletePost(client: Client, entry: StarEntry): Promise<boolean> {
	const board = client.channels.cache.get(entry.boardChannelId);
	if (!entry.postId || !board?.isTextBased()) return false;
	return board.messages.delete(entry.postId).then(
		() => true,
		() => false,
	);
}

// forgotten before the post is deleted, so the delete event doesn't read it as the staff taking it down
async function TakeOff(client: Client, messageId: string, why?: string): Promise<void> {
	const all = await entriesByMessageId.Get();
	const entry = all[messageId];
	if (!entry) return;
	delete all[messageId];
	await entriesByMessageId.Save();

	if ((await DeletePost(client, entry)) && why) {
		const link = MessageLink(entry.guildId, entry.channelId, messageId);
		await SendRoutineLog(client, entry.guildId, `⭐ Removed [a message](${link}) by <@${entry.authorId}> from the starboard: ${why}`);
	}
}

export async function UpdateStarboard(client: Client, guildId: string, channelId: string, messageId: string): Promise<void> {
	const config = await GetFullServerConfig(guildId);
	const all = await entriesByMessageId.Get();
	const entry = all[messageId];
	if (entry && !entry.postId) return;

	// a post stays in the channel it was made in, also when /config points somewhere else now
	const boardId = entry?.boardChannelId ?? config?.starboardChannel;
	if (!boardId || channelId === boardId) return;
	const board = client.channels.cache.get(boardId);
	if (!board?.isSendable() || board.isDMBased()) {
		const boardWasDeleted = entry && !board;
		if (boardWasDeleted) await TakeOff(client, messageId);
		return;
	}

	const source = client.channels.cache.get(channelId);
	if (!source?.isTextBased() || source.isDMBased()) return;
	// a staff channel or ticket would leak to the board otherwise
	if (!entry && !IsPublicChannel(source as GuildTextBasedChannel, config?.verifiedRoleId ?? null)) return;

	const message = await source.messages.fetch(messageId).catch(() => null);
	if (!message?.inGuild()) return;

	const threshold = config?.starboardThreshold ?? DEFAULT_THRESHOLD;
	const star = message.reactions.cache.find((reaction) => IsStar(reaction.emoji));

	// fetching who reacted is only worth it when discord's count, bots included, could reach the limit
	const points = !star || star.count < threshold ? 0 : CountPoints(await FetchReactionUsers(star), message.author.id);

	if (points < threshold) {
		await TakeOff(client, messageId, `it dropped below **${Plural(threshold, "point")}**.`);
		return;
	}
	const extras = ExtraReactions(
		message.reactions.cache.filter((reaction) => !IsStar(reaction.emoji)).map((reaction) => ({ text: reaction.emoji.toString(), count: reaction.count })),
	);
	const editedAt = message.editedTimestamp;
	const postIsUpToDate = entry && entry.points === points && entry.extras === extras && entry.editedAt === editedAt;
	if (postIsUpToDate) return;

	const post = await BuildPost(message, points, threshold, extras);
	if (entry?.postId) {
		try {
			await board.messages.edit(entry.postId, post);
		} catch (error) {
			// deleted while the bot was offline counts as the staff taking it down
			if (!IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
			entry.postId = null;
		}
		entry.points = points;
		entry.extras = extras;
		entry.editedAt = editedAt;
		await entriesByMessageId.Save();
		return;
	}

	const sent = await board.send(post);
	// the original was deleted while it was being posted, the post goes too
	if (!(await source.messages.fetch(messageId).catch(() => null))) {
		await sent.delete().catch(() => null);
		return;
	}
	all[messageId] = { guildId, channelId, authorId: message.author.id, boardChannelId: boardId, postId: sent.id, points, extras, editedAt };
	await entriesByMessageId.Save();
}

// one update per message at a time, a change during one runs it again after
const running = new Set<string>();
const again = new Set<string>();

export function QueueStarboardUpdate(client: Client, guildId: string, channelId: string, messageId: string): void {
	if (running.has(messageId)) {
		again.add(messageId);
		return;
	}
	running.add(messageId);

	(async () => {
		do {
			again.delete(messageId);
			await new Promise((resolve) => setTimeout(resolve, REACTION_BURST_WAIT_MS));
			await UpdateStarboard(client, guildId, channelId, messageId).catch((error) => console.error("Could not update the starboard:", SafeError(error)));
		} while (again.has(messageId));
	})().finally(() => running.delete(messageId));
}

async function IsOnBoardOrBeingCounted(messageId: string): Promise<boolean> {
	if (running.has(messageId)) return true;
	const entry = (await entriesByMessageId.Get())[messageId];
	return !!entry?.postId;
}

// the post mirrors the message, so any change (an edit, any reaction) counts a message on the board again
export async function RecountIfOnBoard(message: Message | PartialMessage): Promise<boolean> {
	if (!message.guildId || !(await IsOnBoardOrBeingCounted(message.id))) return false;
	QueueStarboardUpdate(message.client, message.guildId, message.channelId, message.id);
	return true;
}

export async function OnStarReaction(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser, added: boolean): Promise<void> {
	const message = reaction.message;
	if ((await RecountIfOnBoard(message)) || !added || !message.guildId) return;
	const starCounts = !user.bot && user.id !== message.author?.id && IsStar(reaction.emoji);
	if (!starCounts) return;
	QueueStarboardUpdate(message.client, message.guildId, message.channelId, message.id);
}

export async function OnMessageDeleted(client: Client, messageId: string): Promise<void> {
	const all = await entriesByMessageId.Get();

	if (all[messageId]) {
		await TakeOff(client, messageId, "the message was deleted.");
		return;
	}

	const entryOfDeletedPost = Object.values(all).find((entry) => entry.postId === messageId);
	if (entryOfDeletedPost) {
		entryOfDeletedPost.postId = null;
		await entriesByMessageId.Save();
	}
}

// the entry stays without a post or an author, so new reactions don't post it again
export async function RemoveUserStarboard(client: Client, guildId: string, userId: string): Promise<void> {
	const all = await entriesByMessageId.Get();
	const theirs = Object.values(all).filter((entry) => entry.guildId === guildId && entry.authorId === userId);
	if (theirs.length === 0) return;

	const postsToDelete = theirs.map((entry) => ({ ...entry }));
	for (const entry of theirs) {
		entry.authorId = "";
		entry.postId = null;
	}
	await entriesByMessageId.Save();
	for (const post of postsToDelete) await DeletePost(client, post);
}

export async function GetUserStarboard(guildId: string, userId: string): Promise<{ channelId: string; messageId: string }[]> {
	return Object.entries(await entriesByMessageId.Get())
		.filter(([, entry]) => entry.guildId === guildId && entry.authorId === userId && entry.postId)
		.map(([messageId, entry]) => ({ channelId: entry.channelId, messageId }));
}
