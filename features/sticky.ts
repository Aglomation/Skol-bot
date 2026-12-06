import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import axios from "axios";
import type { Client, GuildTextBasedChannel, Message } from "discord.js";
import { AttachmentBuilder, EmbedBuilder, RESTJSONErrorCodes } from "discord.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { USER_AGENT } from "../utils/format.js";

/**
 * A picture in a sticky: a link, or a file an admin uploaded
 * Discord's own links to uploads stop working after about a day, so uploads are kept in cache/stickies and sent along every time
 */
export type StickyImage = { url: string } | { file: string; name: string };
export type ImageSlot = "image" | "thumbnail";

/** A message that stays at the bottom of a channel: it is posted again under every new message */
export type Sticky = {
	guildId: string;
	title: string | null;
	text: string;
	// undefined is the default footer, null is no footer
	footer?: string | null;
	// undefined or null is the default color
	color?: number | null;
	image?: StickyImage | null;
	thumbnail?: StickyImage | null;
	messageId: string | null;
	setBy: string;
};

export const STICKY_COLOR = COLORS.info;
export const DEFAULT_FOOTER = "📌 Sticky message";
export const MAX_STICKY_TITLE = 256;
export const MAX_STICKY_TEXT = 4000;
// an embed holds 6000 characters in all, the title and the text already take 4256 of them
export const MAX_STICKY_FOOTER = 500;
export const MAX_IMAGE_MB = 5;
// a busy chat would get a new sticky for every message, it waits until the chat is quiet for a moment
const REPOST_DELAY_MS = 5000;
const IMAGE_FOLDER = "./cache/stickies";
const IMAGE_TYPES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp" };
// only discord's own files are downloaded, every other link is shown as it is
const DISCORD_CDN = ["cdn.discordapp.com", "media.discordapp.net"];

const store = CreateJsonStore<Record<string, Sticky>>("./cache/stickies.json", () => ({}));
const repostTimers = new Map<string, NodeJS.Timeout>();

export async function GetSticky(channelId: string): Promise<Sticky | null> {
	return (await store.Get())[channelId] ?? null;
}

export async function GetGuildStickies(guildId: string): Promise<[string, Sticky][]> {
	return Object.entries(await store.Get()).filter(([, sticky]) => sticky.guildId === guildId);
}

export const IsDiscordLink = (url: URL): boolean => DISCORD_CDN.includes(url.hostname);

/**
 * Downloads a picture from discord and keeps it, for an upload or a link to one
 * @returns The picture, or why it couldn't be saved
 */
export async function SaveStickyImage(channelId: string, slot: ImageSlot, link: string, name: string): Promise<StickyImage | string> {
	const url = new URL(link);
	if (!IsDiscordLink(url)) return `The ${slot} has to be an upload or a link.`;

	try {
		const response = await axios.get<ArrayBuffer>(url.href, {
			responseType: "arraybuffer",
			timeout: 20000,
			maxContentLength: MAX_IMAGE_MB * 1024 * 1024,
			headers: { "User-Agent": USER_AGENT },
		});
		const extension = IMAGE_TYPES[String(response.headers["content-type"] ?? "").split(";")[0].trim()];
		if (!extension) return `The ${slot} has to be a png, jpg, gif or webp picture.`;

		await mkdir(IMAGE_FOLDER, { recursive: true });
		const file = `${channelId}-${slot}-${Date.now()}${extension}`;
		await writeFile(join(IMAGE_FOLDER, file), Buffer.from(response.data));
		return { file, name: name.slice(0, 100) };
	} catch (error) {
		if (error instanceof Error && error.message.includes("maxContentLength")) return `The ${slot} is too big, the most is ${MAX_IMAGE_MB} MB.`;
		console.error(`Could not download the sticky ${slot}:`, SafeError(error));
		return `Couldn't download the ${slot}, try again.`;
	}
}

/** Deletes the file of an uploaded picture, for one that is replaced or wasn't used after all */
export async function DeleteImageFile(image: StickyImage | null | undefined): Promise<void> {
	if (image && "file" in image) await unlink(join(IMAGE_FOLDER, image.file)).catch(() => null);
}

/** The embed and the uploaded pictures that go with it, a picture whose file is gone is left out */
export async function BuildStickyMessage(sticky: Sticky): Promise<{ embeds: EmbedBuilder[]; files: AttachmentBuilder[] }> {
	const files: AttachmentBuilder[] = [];
	const Picture = async (slot: ImageSlot): Promise<string | null> => {
		const image = sticky[slot];
		if (!image) return null;
		if ("url" in image) return image.url;

		const name = `${slot}${extname(image.file)}`;
		const data = await readFile(join(IMAGE_FOLDER, image.file)).catch(() => null);
		if (!data) return null;
		files.push(new AttachmentBuilder(data, { name }));
		return `attachment://${name}`;
	};

	const footer = sticky.footer === undefined ? DEFAULT_FOOTER : sticky.footer;
	const embed = new EmbedBuilder()
		.setColor(sticky.color ?? STICKY_COLOR)
		.setTitle(sticky.title)
		.setDescription(sticky.text)
		.setImage(await Picture("image"))
		.setThumbnail(await Picture("thumbnail"))
		.setFooter(footer ? { text: footer } : null);

	return { embeds: [embed], files };
}

// one repost at a time per channel, two at once would both delete the same old message and both post a new one
const reposting = new Map<string, Promise<void>>();

/** Removes the old sticky and posts it again at the bottom, a channel that is gone forgets its sticky */
function Repost(channel: GuildTextBasedChannel): Promise<void> {
	const next = (reposting.get(channel.id) ?? Promise.resolve())
		.then(() => PostAgain(channel))
		.catch((error) => console.error("Sticky message:", SafeError(error)));
	reposting.set(channel.id, next);
	next.finally(() => {
		if (reposting.get(channel.id) === next) reposting.delete(channel.id);
	});
	return next;
}

async function PostAgain(channel: GuildTextBasedChannel): Promise<void> {
	const all = await store.Get();
	const sticky = all[channel.id];
	if (!sticky) return;

	if (sticky.messageId) await channel.messages.delete(sticky.messageId).catch(() => null);

	try {
		// nobody is pinged, it is posted again and again
		const message = await channel.send({ ...(await BuildStickyMessage(sticky)), allowedMentions: { parse: [] } });
		// removed or replaced while it was being sent, then this one shouldn't stay
		if (all[channel.id] !== sticky) {
			await message.delete().catch(() => null);
			return;
		}
		sticky.messageId = message.id;
	} catch (error) {
		const code = (error as { code?: number }).code;
		if (code === RESTJSONErrorCodes.UnknownChannel) {
			delete all[channel.id];
			await DeleteImageFile(sticky.image);
			await DeleteImageFile(sticky.thumbnail);
		} else {
			console.error(`Could not post the sticky message in ${channel.id}:`, SafeError(error));
		}
	}
	await store.Save();
}

export type StickyChanges = Partial<Pick<Sticky, "title" | "text" | "footer" | "color" | "image" | "thumbnail">>;

/**
 * Sets or changes the sticky of a channel and posts it right away, a picture that is replaced has its file deleted
 * @returns The sticky, null if the channel has none and no text was given
 */
export async function UpdateSticky(channel: GuildTextBasedChannel, changes: StickyChanges, setBy: string): Promise<Sticky | null> {
	const all = await store.Get();
	const old = all[channel.id];
	if (!old && !changes.text) return null;

	const sticky: Sticky = {
		...(old ?? { guildId: channel.guild.id, title: null, text: "", messageId: null }),
		...changes,
		setBy,
	} as Sticky;
	all[channel.id] = sticky;
	await store.Save();

	for (const slot of ["image", "thumbnail"] as const) {
		if (old?.[slot] && slot in changes && JSON.stringify(old[slot]) !== JSON.stringify(sticky[slot])) await DeleteImageFile(old[slot]);
	}

	await Repost(channel);
	return sticky;
}

/** @returns false if the channel had no sticky */
export async function RemoveSticky(client: Client, channelId: string): Promise<boolean> {
	// a repost that is running could post it again after this, it is waited for
	await reposting.get(channelId);
	const all = await store.Get();
	const sticky = all[channelId];
	if (!sticky) return false;

	delete all[channelId];
	await store.Save();
	clearTimeout(repostTimers.get(channelId));
	repostTimers.delete(channelId);
	await DeleteImageFile(sticky.image);
	await DeleteImageFile(sticky.thumbnail);

	const channel = client.channels.cache.get(channelId);
	if (sticky.messageId && channel?.isTextBased() && "guild" in channel) await channel.messages.delete(sticky.messageId).catch(() => null);
	return true;
}

/**
 * Called for every message in a server: in a channel with a sticky, it is posted again once the chat has been quiet for a moment
 * The bot's own messages don't count, otherwise the sticky would answer itself forever
 */
export async function OnChannelMessage(message: Message): Promise<void> {
	if (!message.inGuild() || message.author.id === message.client.user.id) return;
	if (repostTimers.has(message.channelId) || !(await GetSticky(message.channelId))) return;

	const channel = message.channel;
	repostTimers.set(
		message.channelId,
		setTimeout(() => {
			repostTimers.delete(channel.id);
			void Repost(channel);
		}, REPOST_DELAY_MS),
	);
}
