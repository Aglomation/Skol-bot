import type { Attachment, Client, Message, MessageReaction, PartialMessage, PartialMessageReaction, PartialUser, User } from "discord.js";
import { AttachmentBuilder, AttachmentFlags, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageReferenceType, RESTJSONErrorCodes, StickerFormatType } from "discord.js";
import { Succeeded, Wait } from "../utils/async.js";
import { Row } from "../utils/components.js";
import { GetFullServerConfig } from "../utils/configManager.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, DiscordTime, MessageLink, Plural } from "../utils/format.js";
import { MaxFileSize } from "../utils/guilds.js";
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
		.sort((a, b) => b.count - a.count)
		.slice(0, OTHER_REACTIONS_SHOWN)
		.map((reaction) => `${reaction.text} ${reaction.count}`)
		.join(" ");
}

export function StarColor(points: number, threshold: number): number {
	const progress = Math.min((points - threshold) / (threshold * 3), 1);
	const [red, green, blue] = COLOR_AT_THRESHOLD.map((start, i) => Math.round(start + (COLOR_AT_4X_THRESHOLD[i] - start) * progress));
	return (red << 16) | (green << 8) | blue;
}

export function StarEmoji(points: number, threshold: number): string {
	if (points >= threshold * 4) return "💫";
	if (points >= threshold * 2) return "🌟";
	return "⭐";
}

// discord marks spoilers with a flag, discord.js only knows the older SPOILER_ in the file name
const IsSpoiler = (file: Attachment): boolean => file.spoiler || file.flags.has(AttachmentFlags.IsSpoiler);
const IsImage = (file: Attachment): boolean => !!file.contentType?.startsWith("image/");

// spoiler images are left out, an embed would show them uncovered
export function FindImages(message: Message): string[] {
	const files = message.attachments.filter((file) => IsImage(file) && !IsSpoiler(file)).map((file) => file.url);
	if (files.length > 0) return files.slice(0, DISCORD_GALLERY_SIZE);

	// lottie stickers are animations an embed can't show
	const sticker = message.stickers.find((candidate) => candidate.format !== StickerFormatType.Lottie);
	if (sticker) return [sticker.url];

	const embed = message.embeds.find((candidate) => candidate.image?.url || candidate.thumbnail?.url);
	const url = embed?.image?.url ?? embed?.thumbnail?.url;
	return url ? [url] : [];
}

// uploaded next to the embed, that is the only place they can be blurred
const SpoilerImages = (message: Message<true>): AttachmentBuilder[] =>
	message.attachments
		.filter((file) => IsImage(file) && IsSpoiler(file) && file.size <= MaxFileSize(message.guild))
		.map(({ url, name }) => new AttachmentBuilder(url, { name }).setSpoiler(true));

function FileLink(file: Attachment): string {
	const kind = file.contentType?.split("/")[0];
	const icon = kind === "video" ? "🎞️" : kind === "audio" ? "🎵" : kind === "image" ? "🖼️" : "📄";
	const link = `${icon} [${Cut(file.name, 50).replace(/[[\]]/g, "")}](${file.url})`;
	return IsSpoiler(file) ? `||${link}||` : link;
}

// cutting a text can take the end of a spoiler with it, which would show it
const ClosedSpoilers = (text: string) => ((text.match(/\|\|/g)?.length ?? 0) % 2 === 0 ? text : `${text}||`);

async function BuildPost(message: Message, points: number, threshold: number, extras: string) {
	const forwarded = message.reference?.type === MessageReferenceType.Forward;
	const text = forwarded ? message.messageSnapshots.first()?.content : message.content;
	const embed = new EmbedBuilder()
		.setColor(StarColor(points, threshold))
		.setAuthor(EmbedAuthor(message.member ?? message.author))
		.setDescription(text || null)
		.setTimestamp(message.createdAt);

	// embeds with the same link are put together as one gallery
	const images = FindImages(message);
	const gallery = images.slice(1).map((url) => new EmbedBuilder().setURL(message.url).setImage(url));
	if (images[0]) embed.setURL(message.url).setImage(images[0]);

	if (message.reference?.messageId && !forwarded) {
		const replied = await message.fetchReference().catch(() => null);
		if (replied) {
			embed.addFields({ name: `↩️ Replying to ${(replied.member ?? replied.author).displayName}`, value: ClosedSpoilers(Cut(replied.content || "*A picture or file*", 200)) });
		}
	}

	const others = message.attachments.filter((file) => !images.includes(file.url));
	if (others.size > 0) embed.addFields({ name: "📎 Files", value: Cut(others.map(FileLink).join("\n"), 1024) });

	const jump = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Jump to message").setURL(message.url);
	return {
		content: [`${StarEmoji(points, threshold)} **__${points}__**`, extras, `<#${message.channelId}>`, DiscordTime(message.createdTimestamp, "R")].filter(Boolean).join(" · "),
		embeds: [embed, ...gallery],
		components: [Row(jump)],
	};
}

async function DeletePost(client: Client, entry: StarEntry): Promise<boolean> {
	const board = client.channels.cache.get(entry.boardChannelId);
	if (!entry.postId || !board?.isTextBased()) return false;
	return Succeeded(board.messages.delete(entry.postId));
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

async function CountReactions(message: Message, threshold: number): Promise<Pick<StarEntry, "points" | "extras" | "editedAt">> {
	const reactions = message.reactions.cache;
	const star = reactions.find((reaction) => IsStar(reaction.emoji));
	const others = reactions.filter((reaction) => !IsStar(reaction.emoji)).map(({ emoji, count }) => ({ text: emoji.toString(), count }));

	return {
		// discord's count includes bots, so below the threshold there is no need to fetch who reacted
		points: !star || star.count < threshold ? 0 : CountPoints(await FetchReactionUsers(star), message.author.id),
		extras: ExtraReactions(others),
		editedAt: message.editedTimestamp,
	};
}

export async function UpdateStarboard(client: Client, guildId: string, channelId: string, messageId: string): Promise<void> {
	const config = await GetFullServerConfig(guildId);
	const all = await entriesByMessageId.Get();
	const entry = all[messageId];
	if (entry && !entry.postId) return;

	const boardId = entry?.boardChannelId ?? config?.starboardChannel;
	if (!boardId || channelId === boardId) return;
	const board = client.channels.cache.get(boardId);
	if (!board?.isSendable()) {
		const boardWasDeleted = entry && !board;
		if (boardWasDeleted) await TakeOff(client, messageId);
		return;
	}

	const source = client.channels.cache.get(channelId);
	if (!source?.isTextBased() || source.isDMBased()) return;
	// a staff channel or ticket would leak to the board otherwise
	if (!entry && !IsPublicChannel(source, config?.verifiedRoleId ?? null)) return;

	const message = await source.messages.fetch(messageId).catch(() => null);
	if (!message) return;

	const threshold = config?.starboardThreshold ?? DEFAULT_THRESHOLD;
	const counted = await CountReactions(message, threshold);

	if (counted.points < threshold) {
		await TakeOff(client, messageId, `it dropped below **${Plural(threshold, "point")}**.`);
		return;
	}
	const postIsUpToDate = entry && entry.points === counted.points && entry.extras === counted.extras && entry.editedAt === counted.editedAt;
	if (postIsUpToDate) return;

	const post = await BuildPost(message, counted.points, threshold, counted.extras);
	if (entry?.postId) {
		try {
			await board.messages.edit(entry.postId, post);
		} catch (error) {
			if (!IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
			entry.postId = null;
		}
		Object.assign(entry, counted);
		await entriesByMessageId.Save();
		return;
	}

	const sent = await board.send({ ...post, files: SpoilerImages(message) });
	// the original was deleted while it was being posted
	if (!(await source.messages.fetch(messageId).catch(() => null))) {
		await sent.delete().catch(() => null);
		return;
	}
	all[messageId] = { guildId, channelId, authorId: message.author.id, boardChannelId: boardId, postId: sent.id, ...counted };
	await entriesByMessageId.Save();
}

const running = new Set<string>();
const changedWhileRunning = new Set<string>();

function QueueStarboardUpdate(client: Client, guildId: string, channelId: string, messageId: string): void {
	if (running.has(messageId)) {
		changedWhileRunning.add(messageId);
		return;
	}
	running.add(messageId);

	(async () => {
		do {
			changedWhileRunning.delete(messageId);
			await Wait(REACTION_BURST_WAIT_MS);
			await UpdateStarboard(client, guildId, channelId, messageId).catch((error) => console.error("Could not update the starboard:", SafeError(error)));
		} while (changedWhileRunning.has(messageId));
	})().finally(() => running.delete(messageId));
}

async function IsOnBoardOrBeingCounted(messageId: string): Promise<boolean> {
	if (running.has(messageId)) return true;
	const entry = (await entriesByMessageId.Get())[messageId];
	return !!entry?.postId;
}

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
