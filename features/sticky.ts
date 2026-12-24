import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import type { Client, GuildTextBasedChannel, Message } from "discord.js";
import { AttachmentBuilder, EmbedBuilder, RESTJSONErrorCodes } from "discord.js";
import { InOrder } from "../utils/async.js";
import { COLORS } from "../utils/embeds.js";
import { IsDiscordError, SafeError } from "../utils/errorText.js";
import { Download } from "../utils/http.js";
import { CreateJsonStore } from "../utils/jsonStore.js";

// discord's links to uploads stop working after about a day, so those are kept as a file
export type StickyImage = { url: string } | { file: string; name: string };
export type ImageSlot = "image" | "thumbnail";

export type Sticky = {
	guildId: string;
	title: string | null;
	text: string;
	// undefined is the default footer, null is no footer
	footer?: string | null;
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
// an embed holds 6000 characters in all
export const MAX_STICKY_FOOTER = 500;
export const MAX_IMAGE_MB = 5;
const REPOST_DELAY_MS = 5000;
const IMAGE_FOLDER = "./cache/stickies";
const IMAGE_TYPES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp" };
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

export async function SaveStickyImage(channelId: string, slot: ImageSlot, link: string, name: string): Promise<StickyImage | Problem> {
	const url = new URL(link);
	if (!IsDiscordLink(url)) return `The ${slot} has to be an upload or a link.`;

	try {
		const response = await Download<ArrayBuffer>(url.href, { responseType: "arraybuffer", maxContentLength: MAX_IMAGE_MB * 1024 * 1024 });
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

export async function DeleteImageFiles(...images: (StickyImage | null | undefined)[]): Promise<void> {
	for (const image of images) {
		if (image && "file" in image) await unlink(join(IMAGE_FOLDER, image.file)).catch(() => null);
	}
}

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

// two reposts at once would both delete the same old message and both post a new one
const ChangeInOrder = InOrder();

const Repost = (channel: GuildTextBasedChannel): Promise<void> =>
	ChangeInOrder(channel.id, () => PostAgain(channel)).catch((error) => console.error("Sticky message:", SafeError(error)));

async function PostAgain(channel: GuildTextBasedChannel): Promise<void> {
	const all = await store.Get();
	const sticky = all[channel.id];
	if (!sticky) return;

	if (sticky.messageId) await channel.messages.delete(sticky.messageId).catch(() => null);

	try {
		const message = await channel.send(await BuildStickyMessage(sticky));
		// removed or replaced while it was being sent
		if (all[channel.id] !== sticky) {
			await message.delete().catch(() => null);
			return;
		}
		sticky.messageId = message.id;
	} catch (error) {
		if (IsDiscordError(error, RESTJSONErrorCodes.UnknownChannel)) {
			delete all[channel.id];
			await DeleteImageFiles(sticky.image, sticky.thumbnail);
		} else {
			console.error(`Could not post the sticky message in ${channel.id}:`, SafeError(error));
		}
	}
	await store.Save();
}

export type StickyChanges = Partial<Pick<Sticky, "title" | "text" | "footer" | "color" | "image" | "thumbnail">>;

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
		if (old?.[slot] && slot in changes && JSON.stringify(old[slot]) !== JSON.stringify(sticky[slot])) await DeleteImageFiles(old[slot]);
	}

	await Repost(channel);
	return sticky;
}

export const RemoveSticky = (client: Client, channelId: string): Promise<boolean> => ChangeInOrder(channelId, () => RemoveNow(client, channelId));

async function RemoveNow(client: Client, channelId: string): Promise<boolean> {
	const all = await store.Get();
	const sticky = all[channelId];
	if (!sticky) return false;

	delete all[channelId];
	await store.Save();
	clearTimeout(repostTimers.get(channelId));
	repostTimers.delete(channelId);
	await DeleteImageFiles(sticky.image, sticky.thumbnail);

	const channel = client.channels.cache.get(channelId);
	if (sticky.messageId && channel?.isTextBased() && "guild" in channel) await channel.messages.delete(sticky.messageId).catch(() => null);
	return true;
}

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
