import type { ButtonInteraction, ChatInputCommandInteraction, GuildTextBasedChannel, ModalSubmitInteraction } from "discord.js";
import {
	ButtonBuilder,
	ButtonStyle,
	FileUploadBuilder,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputStyle,
} from "discord.js";
import { Row } from "../utils/components.js";
import { COLORS, Fail } from "../utils/embeds.js";
import { CouldNot } from "../utils/errorText.js";
import { HexColor } from "../utils/format.js";
import { SendLog } from "../utils/logChannel.js";
import { AskWithModal, TextInput } from "../utils/modals.js";
import { Respond } from "../utils/respond.js";
import type { ImageSlot, Sticky, StickyChanges, StickyImage } from "./sticky.js";
import {
	BuildStickyMessage,
	DEFAULT_FOOTER,
	DeleteImageFiles,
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

export const STICKY_BUTTON_ID = "sticky";
type EditorPart = "text" | "look";

const NO_FOOTER = "-";

const COLOR_NAMES: Record<string, number> = {
	red: COLORS.error, röd: COLORS.error,
	orange: COLORS.orange,
	yellow: COLORS.warning, gul: COLORS.warning,
	green: COLORS.success, grön: COLORS.success,
	teal: 0x1abc9c, turkos: 0x1abc9c,
	blue: 0x3498db, blå: 0x3498db,
	blurple: COLORS.info,
	purple: 0x9b59b6, lila: 0x9b59b6,
	pink: 0xff73b3, rosa: 0xff73b3,
	white: 0xffffff, vit: 0xffffff,
	grey: COLORS.grey, gray: COLORS.grey, grå: COLORS.grey,
	black: 0x23272a, svart: 0x23272a,
};

function ParseColor(text: string): number | null | undefined {
	const typed = text.trim().toLowerCase();
	if (!typed || typed === "default") return null;
	if (Object.hasOwn(COLOR_NAMES, typed)) return COLOR_NAMES[typed];

	const hex = typed.replace(/^#/, "");
	if (/^[0-9a-f]{6}$/.test(hex)) return Number.parseInt(hex, 16);
	if (/^[0-9a-f]{3}$/.test(hex)) return Number.parseInt([...hex].map((digit) => digit + digit).join(""), 16);
	return undefined;
}

const PictureText = (image: StickyImage | null | undefined): string => (!image ? "" : "url" in image ? image.url : `📎 ${image.name}`);

function TextModal(sticky: Sticky | null): ModalBuilder {
	const text = TextInput("text", TextInputStyle.Paragraph, { maxLength: MAX_STICKY_TEXT, value: sticky?.text, required: true });
	const footer = sticky?.footer === undefined ? "" : (sticky.footer ?? NO_FOOTER);

	return new ModalBuilder()
		.setTitle("Sticky message")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Title")
				.setDescription("Optional, shown in bold at the top")
				.setTextInputComponent(TextInput("title", TextInputStyle.Short, { maxLength: MAX_STICKY_TITLE, value: sticky?.title })),
			new LabelBuilder()
				.setLabel("Text")
				.setDescription("Markdown works, like **bold**, # headings and -# small text")
				.setTextInputComponent(text),
			new LabelBuilder()
				.setLabel("Footer")
				.setDescription(`Small text at the bottom. Empty is the default, ${NO_FOOTER} is no footer`)
				.setTextInputComponent(TextInput("footer", TextInputStyle.Short, { maxLength: MAX_STICKY_FOOTER, value: footer, placeholder: DEFAULT_FOOTER })),
		);
}

function PictureLabels(slot: ImageSlot, current: StickyImage | null | undefined, where: string): LabelBuilder[] {
	const upload = new FileUploadBuilder().setCustomId(`${slot}File`).setMinValues(0).setMaxValues(1).setRequired(false);
	return [
		new LabelBuilder()
			.setLabel(slot === "image" ? "Big image" : "Thumbnail")
			.setDescription(`A link, ${where}. Empty it to remove the picture`)
			.setTextInputComponent(TextInput(`${slot}Link`, TextInputStyle.Short, { maxLength: 2000, value: PictureText(current), placeholder: "https://..." })),
		new LabelBuilder()
			.setLabel(slot === "image" ? "Or upload the big image" : "Or upload the thumbnail")
			.setDescription(`png, jpg, gif or webp, at most ${MAX_IMAGE_MB} MB. Replaces the link`)
			.setFileUploadComponent(upload),
	];
}

function LookModal(sticky: Sticky): ModalBuilder {
	return new ModalBuilder()
		.setTitle("Sticky look")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Color")
				.setDescription("Like #FF73B3, or blue, pink, green... Empty is the default")
				.setTextInputComponent(TextInput("color", TextInputStyle.Short, { maxLength: 20, value: sticky.color == null ? "" : HexColor(sticky.color), placeholder: HexColor(STICKY_COLOR) })),
			...PictureLabels("image", sticky.image, "shown under the text"),
			...PictureLabels("thumbnail", sticky.thumbnail, "small in the top right corner"),
		);
}

async function BuildEditor(channelId: string, sticky: Sticky) {
	const buttons = Row(
		new ButtonBuilder().setCustomId(`${STICKY_BUTTON_ID}:text:${channelId}`).setLabel("Text").setStyle(ButtonStyle.Primary),
		new ButtonBuilder().setCustomId(`${STICKY_BUTTON_ID}:look:${channelId}`).setLabel("Color & images").setStyle(ButtonStyle.Secondary),
	);

	return {
		content: `-# Preview, the sticky is live in <#${channelId}>. \`/admin sticky remove\` takes it away.`,
		...(await BuildStickyMessage(sticky)),
		components: [buttons],
	};
}

function ReadText(submitted: ModalSubmitInteraction): StickyChanges | Problem {
	const text = submitted.fields.getTextInputValue("text").trim();
	if (!text) return "The text is empty.";

	const footer = submitted.fields.getTextInputValue("footer").trim();
	return {
		title: submitted.fields.getTextInputValue("title").trim() || null,
		text,
		footer: footer === NO_FOOTER ? null : footer || undefined,
	};
}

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
	// these stop working after about a day
	if (IsDiscordLink(url)) return SaveStickyImage(channelId, slot, url.href, url.pathname.split("/").at(-1) || slot);
	return { url: url.href };
}

async function ReadLook(submitted: ModalSubmitInteraction, sticky: Sticky, channelId: string): Promise<StickyChanges | Problem> {
	const color = ParseColor(submitted.fields.getTextInputValue("color"));
	if (color === undefined) return "Write the color like `#FF73B3` or a name like `blue`.";

	const image = await ReadPicture(submitted, "image", sticky.image, channelId);
	if (typeof image === "string") return image;
	const thumbnail = await ReadPicture(submitted, "thumbnail", sticky.thumbnail, channelId);
	if (typeof thumbnail === "string") {
		// the image was saved already, but isn't used now
		if (image !== sticky.image) await DeleteImageFiles(image);
		return thumbnail;
	}

	return { color, image, thumbnail };
}

export async function EditSticky(interaction: ChatInputCommandInteraction | ButtonInteraction, channel: GuildTextBasedChannel, part: EditorPart) {
	const sticky = await GetSticky(channel.id);
	if (part === "look" && !sticky) {
		await Respond(interaction, Fail(`<#${channel.id}> has no sticky message anymore.`));
		return;
	}

	const submitted = await AskWithModal(interaction, part === "look" && sticky ? LookModal(sticky) : TextModal(sticky));
	if (!submitted) return;

	const fromEditor = submitted.isFromMessage();
	if (fromEditor) await submitted.deferUpdate();
	else await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	// from the editor, editReply would replace the editor itself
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
		await ShowProblem(CouldNot("save the sticky message", error)).catch(() => null);
	}
}

async function LogChange(userId: string, channel: GuildTextBasedChannel, part: EditorPart, existed: boolean) {
	const what = !existed ? "set" : part === "text" ? "changed the text of" : "changed the look of";
	await SendLog(channel.client, channel.guild.id, `<@${userId}> ${what} the sticky message in <#${channel.id}>.`);
}
