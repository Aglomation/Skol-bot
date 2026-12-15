import type { Attachment, Client, GuildTextBasedChannel, Message, MessageReaction, PartialMessage, PartialMessageReaction, PartialUser, User } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, RESTJSONErrorCodes, StickerFormatType } from "discord.js";
import { GetFullServerConfig } from "../utils/configManager.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Cut, DiscordTime, MessageLink } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendLog } from "../utils/logChannel.js";
import { IsPublicChannel } from "../utils/permissions.js";
import { FetchReactionUsers } from "../utils/reactions.js";

// Messages that get enough ⭐ are posted in the starboard channel, and taken off again when they drop under the limit
// The post also shows the message's other top reactions (🔥 7). Bots and the author's own ⭐ don't count

const STAR = "⭐";
// how many of the other reactions the post shows
const MAX_EXTRAS = 3;
// discord shows up to 4 pictures of one message as a gallery
const MAX_IMAGES = 4;
export const DEFAULT_THRESHOLD = 5;
// the bar goes from pale to gold as the points grow, gold from four times the limit
const PALE = [0xff, 0xf3, 0xc4];
const GOLD = [0xff, 0xac, 0x33];
// a burst of reactions is counted once, after it calms down
const SETTLE_MS = 1500;

/**
 * postId is the message in the starboard channel, points and extras what it shows
 * postId null: the post was taken down (by the staff or /privacy deleteme), it isn't posted again
 */
type StarEntry = {
	guildId: string;
	channelId: string;
	authorId: string;
	boardChannelId: string;
	postId: string | null;
	points: number;
	extras: string;
	editedAt: number | null;
};
const store = CreateJsonStore<Record<string, StarEntry>>("./cache/starboard.json", () => ({}));

/** ⭐, also when it is sent as "⭐️" (with the variation selector) */
export const IsStar = (emoji: { id: string | null; name: string | null }): boolean => !emoji.id && emoji.name?.replace(/\uFE0F/g, "") === STAR;

/** The ⭐ that count: without bots and the author */
export const CountPoints = (reactors: { id: string; bot: boolean }[], authorId: string): number =>
	reactors.filter((user) => !user.bot && user.id !== authorId).length;

/** The other reactions with the most people, like "🔥 7 😂 3". The counts are discord's own, so everyone is in them */
export function ExtraReactions(reactions: { text: string; count: number }[]): string {
	return reactions
		.filter((reaction) => reaction.count > 0)
		.sort((a, b) => b.count - a.count)
		.slice(0, MAX_EXTRAS)
		.map((reaction) => `${reaction.text} ${reaction.count}`)
		.join(" ");
}

/** The color of the post's bar, pale at the limit and gold at four times it (when 💫 shows) */
export function StarColor(points: number, threshold: number): number {
	const progress = Math.min(1, Math.max(0, (points - threshold) / (threshold * 3)));
	const [red, green, blue] = PALE.map((start, i) => Math.round(start + ((GOLD[i] ?? start) - start) * progress));
	return ((red ?? 0) << 16) | ((green ?? 0) << 8) | (blue ?? 0);
}

/** ⭐ under twice the limit, then 🌟, then 💫 from four times it */
export function StarEmoji(points: number, threshold: number): string {
	if (points >= threshold * 4) return "💫";
	if (points >= threshold * 2) return "🌟";
	return "⭐";
}

/**
 * The pictures the post shows: the message's own (not spoilers, those would be shown uncovered),
 * else a sticker, else the picture of a link (a gif, a tweet)
 */
export function FindImages(message: Message): string[] {
	const files = message.attachments.filter((file) => !!file.contentType?.startsWith("image/") && !file.spoiler).map((file) => file.url);
	if (files.length > 0) return files.slice(0, MAX_IMAGES);

	// lottie stickers are animations an embed can't show
	const sticker = message.stickers.find((candidate) => candidate.format !== StickerFormatType.Lottie);
	if (sticker) return [sticker.url];

	const embed = message.embeds.find((candidate) => candidate.image?.url || candidate.thumbnail?.url);
	const url = embed?.image?.url ?? embed?.thumbnail?.url;
	return url ? [url] : [];
}

/** A file as a link with what kind it is, a spoiler stays hidden behind || */
function FileLink(file: Attachment): string {
	const kind = file.contentType?.split("/")[0];
	const icon = kind === "video" ? "🎞️" : kind === "audio" ? "🎵" : kind === "image" ? "🖼️" : "📄";
	const link = `${icon} [${Cut(file.name, 50).replace(/[[\]]/g, "")}](${file.url})`;
	return file.spoiler ? `||${link}||` : link;
}

async function BuildPost(message: Message, points: number, threshold: number, extras: string) {
	const author = message.member?.displayName ?? message.author.displayName;
	const embed = new EmbedBuilder()
		.setColor(StarColor(points, threshold))
		.setAuthor({ name: author, iconURL: message.author.displayAvatarURL() })
		.setDescription(message.content ? Cut(message.content, 4000) : null)
		.setTimestamp(message.createdAt);

	// embeds with the same link are put together as one gallery
	const images = FindImages(message);
	const gallery = images.slice(1).map((url) => new EmbedBuilder().setURL(message.url).setImage(url));
	if (images[0]) embed.setURL(message.url).setImage(images[0]);

	// what it answered, so the post makes sense on its own
	if (message.reference?.messageId) {
		const replied = await message.fetchReference().catch(() => null);
		if (replied) {
			const name = replied.member?.displayName ?? replied.author.displayName;
			embed.addFields({ name: `↩️ Replying to ${Cut(name, 80)}`, value: Cut(replied.content || "*A picture or file*", 200) });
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

/** Deletes an entry's post, false if there was none or it couldn't be deleted */
async function DeletePost(client: Client, entry: StarEntry): Promise<boolean> {
	const board = client.channels.cache.get(entry.boardChannelId);
	if (!entry.postId || !board?.isTextBased()) return false;
	return board.messages.delete(entry.postId).then(
		() => true,
		() => false,
	);
}

/**
 * Takes a message off the board, it is forgotten first so the delete event doesn't read it as the staff deleting the post
 * @param why For the log channel, left out when it is gone anyway (the starboard channel was deleted)
 */
async function TakeOff(client: Client, messageId: string, why?: string): Promise<void> {
	const all = await store.Get();
	const entry = all[messageId];
	if (!entry) return;
	delete all[messageId];
	await store.Save();

	if ((await DeletePost(client, entry)) && why) {
		const link = MessageLink(entry.guildId, entry.channelId, messageId);
		await SendLog(client, entry.guildId, `⭐ Took [a message](${link}) by <@${entry.authorId}> off the starboard: ${why}`);
	}
}

/** Counts the points again and puts the message on the board, updates it, or takes it off */
export async function UpdateStarboard(client: Client, guildId: string, channelId: string, messageId: string): Promise<void> {
	const config = await GetFullServerConfig(guildId);
	const all = await store.Get();
	const entry = all[messageId];
	if (entry && !entry.postId) return;

	// a post stays in the channel it was made in, also when /config points somewhere else now
	const boardId = entry?.boardChannelId ?? config?.starboardChannel;
	if (!boardId || channelId === boardId) return;
	const board = client.channels.cache.get(boardId);
	if (!board?.isSendable() || board.isDMBased()) {
		// that starboard channel was deleted, its posts went with it
		if (entry && !board) await TakeOff(client, messageId);
		return;
	}

	const source = client.channels.cache.get(channelId);
	if (!source?.isTextBased() || source.isDMBased()) return;
	// only messages everyone can read, a staff channel or ticket would leak to the board otherwise (checked before anything is fetched)
	if (!entry && !IsPublicChannel(source as GuildTextBasedChannel, config?.verifiedRoleId ?? null)) return;

	const message = await source.messages.fetch(messageId).catch(() => null);
	if (!message?.inGuild()) return;

	const threshold = config?.starboardThreshold ?? DEFAULT_THRESHOLD;
	const star = message.reactions.cache.find((reaction) => IsStar(reaction.emoji));

	// discord's count is known without asking who reacted, a count under the limit can never make enough points
	const points = !star || star.count < threshold ? 0 : CountPoints(await FetchReactionUsers(star), message.author.id);

	if (points < threshold) {
		// not the exact points, those aren't counted when the total is already too low
		await TakeOff(client, messageId, `it dropped below **${threshold}** point${threshold === 1 ? "" : "s"}.`);
		return;
	}
	const extras = ExtraReactions(
		message.reactions.cache.filter((reaction) => !IsStar(reaction.emoji)).map((reaction) => ({ text: reaction.emoji.toString(), count: reaction.count })),
	);
	// nothing that is shown changed
	const editedAt = message.editedTimestamp;
	if (entry && entry.points === points && entry.extras === extras && entry.editedAt === editedAt) return;

	const post = await BuildPost(message, points, threshold, extras);
	if (entry?.postId) {
		try {
			await board.messages.edit(entry.postId, post);
		} catch (error) {
			// deleted while the bot was offline, that counts as the staff taking it down
			if (!IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
			entry.postId = null;
		}
		entry.points = points;
		entry.extras = extras;
		entry.editedAt = editedAt;
		await store.Save();
		return;
	}

	const sent = await board.send(post);
	// the original was deleted while it was being posted, the post goes too
	if (!(await source.messages.fetch(messageId).catch(() => null))) {
		await sent.delete().catch(() => null);
		return;
	}
	all[messageId] = { guildId, channelId, authorId: message.author.id, boardChannelId: boardId, postId: sent.id, points, extras, editedAt };
	await store.Save();
}

// one update per message at a time, a reaction during one runs it again after
const running = new Set<string>();
const again = new Set<string>();

/** Counts a message again soon, call it on every star reaction change */
export function QueueStarboardUpdate(client: Client, guildId: string, channelId: string, messageId: string): void {
	if (running.has(messageId)) {
		again.add(messageId);
		return;
	}
	running.add(messageId);

	(async () => {
		do {
			again.delete(messageId);
			await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
			await UpdateStarboard(client, guildId, channelId, messageId).catch((error) => console.error("Could not update the starboard:", SafeError(error)));
		} while (again.has(messageId));
	})().finally(() => running.delete(messageId));
}

/** A message that is on the board now, or being counted */
async function IsTracked(messageId: string): Promise<boolean> {
	if (running.has(messageId)) return true;
	const entry = (await store.Get())[messageId];
	return !!entry?.postId;
}

/**
 * For a message on the board, any change counts it again: reactions (the post shows the other ones too), an edit, reactions cleared
 * @returns false if it isn't on the board
 */
export async function RecountIfTracked(message: Message | PartialMessage): Promise<boolean> {
	if (!message.guildId || !(await IsTracked(message.id))) return false;
	QueueStarboardUpdate(message.client, message.guildId, message.channelId, message.id);
	return true;
}

/**
 * For a reaction added or taken away by someone
 * Any other message than one on the board only on a ⭐ that was added, by someone whose ⭐ counts
 */
export async function OnStarReaction(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser, added: boolean): Promise<void> {
	const message = reaction.message;
	if ((await RecountIfTracked(message)) || !added || !message.guildId) return;
	if (user.bot || user.id === message.author?.id || !IsStar(reaction.emoji)) return;
	QueueStarboardUpdate(message.client, message.guildId, message.channelId, message.id);
}

/**
 * A deleted message: the original takes its post with it, a post the staff deleted is never posted again
 */
export async function OnMessageDeleted(client: Client, messageId: string): Promise<void> {
	const all = await store.Get();

	if (all[messageId]) {
		await TakeOff(client, messageId, "the message was deleted.");
		return;
	}

	const posted = Object.values(all).find((entry) => entry.postId === messageId);
	if (posted) {
		posted.postId = null;
		await store.Save();
	}
}

/**
 * For /privacy deleteme: their posts come off the board and don't come back
 * Only the message id stays (with no post and without who wrote it), so new reactions don't post it again
 */
export async function RemoveUserStarboard(client: Client, guildId: string, userId: string): Promise<void> {
	const all = await store.Get();
	const theirs = Object.values(all).filter((entry) => entry.guildId === guildId && entry.authorId === userId);
	if (theirs.length === 0) return;

	// copies, so the posts are still known after the entries are emptied
	const posts = theirs.map((entry) => ({ ...entry }));
	for (const entry of theirs) {
		entry.authorId = "";
		entry.postId = null;
	}
	await store.Save();
	for (const post of posts) await DeletePost(client, post);
}

/** Their messages that are on the board, for /privacy mydata */
export async function GetUserStarboard(guildId: string, userId: string): Promise<{ channelId: string; messageId: string }[]> {
	return Object.entries(await store.Get())
		.filter(([, entry]) => entry.guildId === guildId && entry.authorId === userId && entry.postId)
		.map(([messageId, entry]) => ({ channelId: entry.channelId, messageId }));
}
