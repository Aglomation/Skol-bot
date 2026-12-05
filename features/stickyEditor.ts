import type { ButtonInteraction, ChatInputCommandInteraction, GuildTextBasedChannel, ModalSubmitInteraction } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	FileUploadBuilder,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";
import { Fail } from "../utils/embeds.js";
import { ExplainError } from "../utils/errorText.js";
import { SendLog } from "../utils/logChannel.js";
import type { ImageSlot, Sticky, StickyChanges, StickyImage } from "./sticky.js";
import {
	BuildStickyMessage,
	DEFAULT_FOOTER,
	DeleteImageFile,
	GetSticky,
	IsDiscordLink,
	MAX_IMAGE_MB,
	MAX_STICKY_FOOTER,
	MAX_STICKY_TEXT,
	MAX_STICKY_TITLE,
	SaveStickyImage,
	STICKY_COLOR,
	UpdateSticky,
} from "./sticky.js";

/**
 * The editor of a sticky: a preview only the admin sees, with buttons for a form with the text and one with the look
 * The buttons are sticky:text:<channel id> and sticky:look:<channel id>
 */

export const STICKY_BUTTON_ID = "sticky";
export type EditorPart = "text" | "look";

// the time to fill in a form, after that its answer isn't waited for anymore
const MODAL_TIMEOUT_MS = 15 * 60 * 1000;
// what the footer field takes for "no footer"
const NO_FOOTER = "-";

const COLOR_NAMES: Record<string, number> = {
	red: 0xe74c3c, röd: 0xe74c3c,
	orange: 0xe67e22,
	yellow: 0xf1c40f, gul: 0xf1c40f,
	green: 0x2ecc71, grön: 0x2ecc71,
	teal: 0x1abc9c, turkos: 0x1abc9c,
	blue: 0x3498db, blå: 0x3498db,
	blurple: 0x5865f2,
	purple: 0x9b59b6, lila: 0x9b59b6,
	pink: 0xff73b3, rosa: 0xff73b3,
	white: 0xffffff, vit: 0xffffff,
	grey: 0x95a5a6, gray: 0x95a5a6, grå: 0x95a5a6,
	black: 0x23272a, svart: 0x23272a,
};

/**
 * "#5865F2", "5865f2", "#58f" or a name like "blue"
 * @returns The color, null for the default (empty), undefined if it isn't a color
 */
export function ParseColor(text: string): number | null | undefined {
	const typed = text.trim().toLowerCase();
	if (!typed || typed === "default") return null;
	if (Object.hasOwn(COLOR_NAMES, typed)) return COLOR_NAMES[typed];

	const hex = typed.replace(/^#/, "");
	if (/^[0-9a-f]{6}$/.test(hex)) return Number.parseInt(hex, 16);
	if (/^[0-9a-f]{3}$/.test(hex)) return Number.parseInt([...hex].map((digit) => digit + digit).join(""), 16);
	return undefined;
}

const ColorText = (color: number | null | undefined) => (color == null ? "" : `#${color.toString(16).padStart(6, "0").toUpperCase()}`);

/** What the link field shows for a picture: the link, or the name of the uploaded file */
const PictureText = (image: StickyImage | null | undefined): string => (!image ? "" : "url" in image ? image.url : `📎 ${image.name}`);

function TextInput(customId: string, style: TextInputStyle, maxLength: number, value: string, placeholder?: string): TextInputBuilder {
	const input = new TextInputBuilder().setCustomId(customId).setStyle(style).setMaxLength(maxLength).setRequired(false);
	if (value) input.setValue(value);
	if (placeholder) input.setPlaceholder(placeholder);
	return input;
}

function TextModal(customId: string, sticky: Sticky | null): ModalBuilder {
	const text = TextInput("text", TextInputStyle.Paragraph, MAX_STICKY_TEXT, sticky?.text ?? "").setRequired(true);
	const footer = sticky?.footer === undefined ? "" : (sticky.footer ?? NO_FOOTER);

	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle("📌 Sticky message")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Title")
				.setDescription("Optional, shown in bold at the top")
				.setTextInputComponent(TextInput("title", TextInputStyle.Short, MAX_STICKY_TITLE, sticky?.title ?? "")),
			new LabelBuilder()
				.setLabel("Text")
				.setDescription("Markdown works, like **bold**, # headings and -# small text")
				.setTextInputComponent(text),
			new LabelBuilder()
				.setLabel("Footer")
				.setDescription(`Small text at the bottom. Empty is the default, ${NO_FOOTER} is no footer`)
				.setTextInputComponent(TextInput("footer", TextInputStyle.Short, MAX_STICKY_FOOTER, footer, DEFAULT_FOOTER)),
		);
}

function PictureLabels(slot: ImageSlot, current: StickyImage | null | undefined, where: string): LabelBuilder[] {
	const upload = new FileUploadBuilder().setCustomId(`${slot}File`).setMinValues(0).setMaxValues(1).setRequired(false);
	return [
		new LabelBuilder()
			.setLabel(slot === "image" ? "Big image" : "Thumbnail")
			.setDescription(`A link, ${where}. Empty it to remove the picture`)
			.setTextInputComponent(TextInput(`${slot}Link`, TextInputStyle.Short, 2000, PictureText(current), "https://...")),
		new LabelBuilder()
			.setLabel(slot === "image" ? "Or upload the big image" : "Or upload the thumbnail")
			.setDescription(`png, jpg, gif or webp, at most ${MAX_IMAGE_MB} MB. Replaces the link`)
			.setFileUploadComponent(upload),
	];
}

function LookModal(customId: string, sticky: Sticky): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle("🎨 Sticky look")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Color")
				.setDescription("Like #FF73B3, or blue, pink, green... Empty is the default")
				.setTextInputComponent(TextInput("color", TextInputStyle.Short, 20, ColorText(sticky.color), ColorText(STICKY_COLOR))),
			...PictureLabels("image", sticky.image, "shown under the text"),
			...PictureLabels("thumbnail", sticky.thumbnail, "small in the top right corner"),
		);
}

/** The preview with the buttons, only the admin sees it */
export async function BuildEditor(channelId: string, sticky: Sticky) {
	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId(`${STICKY_BUTTON_ID}:text:${channelId}`).setLabel("Text").setEmoji("✏️").setStyle(ButtonStyle.Primary),
		new ButtonBuilder().setCustomId(`${STICKY_BUTTON_ID}:look:${channelId}`).setLabel("Color & images").setEmoji("🎨").setStyle(ButtonStyle.Secondary),
	);

	return {
		content: `-# 👀 Preview, the sticky is live in <#${channelId}>. \`/admin sticky remove\` takes it away.`,
		...(await BuildStickyMessage(sticky)),
		// the pictures of the preview before are replaced, not added to
		attachments: [],
		components: [buttons],
		allowedMentions: { parse: [] },
	};
}

function ReadText(submitted: ModalSubmitInteraction): StickyChanges | string {
	const text = submitted.fields.getTextInputValue("text").trim();
	if (!text) return "The text is empty.";

	const footer = submitted.fields.getTextInputValue("footer").trim();
	return {
		title: submitted.fields.getTextInputValue("title").trim() || null,
		text,
		footer: footer === NO_FOOTER ? null : footer || undefined,
	};
}

/** The picture of one slot from the form: an upload wins over the link, an unchanged field keeps what was there */
async function ReadPicture(submitted: ModalSubmitInteraction, slot: ImageSlot, current: StickyImage | null | undefined, channelId: string) {
	const upload = submitted.fields.getUploadedFiles(`${slot}File`)?.first();
	if (upload) {
		if (upload.size > MAX_IMAGE_MB * 1024 * 1024) return `The ${slot} is too big, the most is ${MAX_IMAGE_MB} MB.`;
		return SaveStickyImage(channelId, slot, upload.url, upload.name);
	}

	const link = submitted.fields.getTextInputValue(`${slot}Link`).trim();
	if (!link) return null;
	if (current && link === PictureText(current)) return current;

	const url = URL.canParse(link) ? new URL(link) : null;
	if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return `The ${slot} link has to start with https://`;
	// discord's links to uploads stop working after about a day, those are downloaded like an upload
	if (IsDiscordLink(url)) return SaveStickyImage(channelId, slot, url.href, url.pathname.split("/").at(-1) || slot);
	return { url: url.href };
}

async function ReadLook(submitted: ModalSubmitInteraction, sticky: Sticky, channelId: string): Promise<StickyChanges | string> {
	const color = ParseColor(submitted.fields.getTextInputValue("color"));
	if (color === undefined) return "Write the color like `#FF73B3` or a name like `blue`.";

	const image = await ReadPicture(submitted, "image", sticky.image, channelId);
	if (typeof image === "string") return image;
	const thumbnail = await ReadPicture(submitted, "thumbnail", sticky.thumbnail, channelId);
	if (typeof thumbnail === "string") {
		// the image was saved already, but isn't used now
		if (image !== sticky.image) await DeleteImageFile(image);
		return thumbnail;
	}

	return { color, image, thumbnail };
}

/**
 * Opens the form for the text or the look, saves the answer and shows the editor
 * From the command a new editor is sent, from its buttons the editor that is there changes
 */
export async function EditSticky(interaction: ChatInputCommandInteraction | ButtonInteraction, channel: GuildTextBasedChannel, part: EditorPart) {
	const sticky = await GetSticky(channel.id);
	if (part === "look" && !sticky) {
		await interaction.reply({ ...Fail(`<#${channel.id}> has no sticky message anymore.`), flags: MessageFlags.Ephemeral });
		return;
	}

	// the form is the first answer, so this can't be deferred
	const customId = `stickymodal:${interaction.id}`;
	await interaction.showModal(part === "look" && sticky ? LookModal(customId, sticky) : TextModal(customId, sticky));

	const submitted = await interaction.awaitModalSubmit({ time: MODAL_TIMEOUT_MS, filter: (modal) => modal.customId === customId }).catch(() => null);
	if (!submitted) return;

	const fromEditor = submitted.isFromMessage();
	if (fromEditor) await submitted.deferUpdate();
	else await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	// from the editor the problem comes as its own message so the editor stays, from the command it is the answer
	const ShowProblem = (text: string) =>
		fromEditor ? submitted.followUp({ ...Fail(text), flags: MessageFlags.Ephemeral }) : submitted.editReply(Fail(text));

	try {
		// it may have been removed while the form was open
		const current = await GetSticky(channel.id);
		const changes = part === "text" ? ReadText(submitted) : current ? await ReadLook(submitted, current, channel.id) : "The sticky message was removed.";
		if (typeof changes === "string") {
			await ShowProblem(changes);
			return;
		}

		const saved = await UpdateSticky(channel, changes, interaction.user.id);
		if (!saved) return;
		await submitted.editReply(await BuildEditor(channel.id, saved));
		await LogChange(interaction.user.id, channel, part, !!current);
	} catch (error) {
		console.error("Could not save the sticky message:", error);
		await ShowProblem(`Couldn't save it: ${ExplainError(error)}`).catch(() => null);
	}
}

async function LogChange(userId: string, channel: GuildTextBasedChannel, part: EditorPart, existed: boolean) {
	const what = !existed ? "set" : part === "text" ? "changed the text of" : "changed the look of";
	await SendLog(channel.client, channel.guild.id, `<@${userId}> ${what} the sticky message in <#${channel.id}>.`);
}
