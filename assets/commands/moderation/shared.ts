import type { ChatInputCommandInteraction, Guild, User } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	EmbedBuilder,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import { COLORS } from "../../../utils/embeds.js";
import type { ModAction, ModActionType, NumberedAction } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";

export const DAY_MS = 24 * 60 * 60 * 1000;

export const TYPE_INFO: Record<ModActionType, { emoji: string; label: string; color: number }> = {
	warn: { emoji: "⚠️", label: "Warn", color: 0xFFA500 },
	mute: { emoji: "🔇", label: "Mute", color: 0xE67E22 },
	unmute: { emoji: "🔊", label: "Unmute", color: COLORS.success },
	softban: { emoji: "🔨", label: "Ban", color: COLORS.error },
	unban: { emoji: "🕊️", label: "Unban", color: COLORS.success },
	note: { emoji: "📝", label: "Note", color: 0x95A5A6 },
};

// Used for the choices in the commands
export const TYPE_CHOICES = (Object.keys(TYPE_INFO) as ModActionType[]).map((type) => ({
	name: TYPE_INFO[type].label,
	value: type,
}));

/**
 * Defers the reply and checks that they can moderate, the lookup commands all start like this
 * @returns The guild, or null if the command should stop
 */
export async function StartLookup(interaction: ChatInputCommandInteraction): Promise<Guild | null> {
	if (!interaction.guild) return null;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return null;
	return interaction.guild;
}

/**
 * Discord timestamp, shows in everyones own timezone
 */
export function Time(ms: number, style: "f" | "R" | "d" = "f"): string {
	return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

// how long an active mute or ban lasts, null means it never ends
export const UntilText = (until: number | null | undefined) => (until ? `until ${Time(until)}` : "forever");

export const PageFooter = (page: number, total: number, ...extra: string[]) =>
	[`Page ${page + 1}/${total}`, ...extra].join(" • ");

function Shorten(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Makes one history entry into text
 * @param userId Pass this to show who it was done to (for lists with many users)
 */
export function FormatAction(entry: NumberedAction, userId?: string): string {
	const { number, action } = entry;
	const info = TYPE_INFO[action.type];

	let text = `**#${number}** ${info.emoji} **${info.label}**`;
	if (userId) text += ` • <@${userId}>`;
	text += ` • ${Time(action.at, "R")} • ${action.by ? `<@${action.by}>` : "unknown"}\n`;
	text += `> ${Shorten(action.reason || "No reason", 250)}\n`;

	const extra: string[] = [];
	if (action.until !== undefined) {
		if (action.until === null) extra.push("never ends");
		else extra.push(`${action.until > Date.now() ? "ends" : "ended"} ${Time(action.until)}`);
	}
	if (action.dm === false) extra.push("dm failed");
	if (extra.length > 0) text += `-# ${extra.join(" • ")}\n`;

	if (action.voided) {
		text += `-# 🚫 voided by <@${action.voided.by}> ${Time(action.voided.at, "R")}: ${Shorten(action.voided.reason, 100)}\n`;
		// strike through the main line so voided cases are easy to see
		text = text.replace(/^(.*)\n/, "~~$1~~\n");
	}

	return text;
}

/**
 * The dm a user gets about a moderation action
 * @param fields Short lines like Reason or Ends, shown under the title
 */
export function ModDm(
	color: number,
	title: string,
	fields: { name: string; value: string; inline?: boolean }[],
	footer = "Reply here to reach the staff.",
): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(color)
		.setTitle(title)
		.addFields(fields.map((field) => ({ ...field, value: field.value.slice(0, 1024) })))
		.setFooter({ text: footer });
}

/**
 * DMs the user about a moderation action
 * @param about Logs a warning with this word when the dm fails, like "ban"
 * @returns If the dm arrived, it is saved with the case
 */
export async function SendModDm(user: User, embed: EmbedBuilder, about?: string): Promise<boolean> {
	return user
		.send({ embeds: [embed] })
		.then(() => true)
		.catch(() => {
			if (about) console.warn(`Could not send DM to ${user.tag} (${user.id}) about their ${about}.`);
			return false;
		});
}

/**
 * Counts the actions that arent voided
 */
export function CountByType(actions: ModAction[]): Record<ModActionType, number> {
	const counts: Record<ModActionType, number> = { warn: 0, mute: 0, unmute: 0, softban: 0, unban: 0, note: 0 };
	for (const action of actions) {
		if (!action.voided) counts[action.type]++;
	}
	return counts;
}

/**
 * Splits lines into pages that fit in an embed
 */
export function MakePages(lines: string[], maxChars = 3000, maxLines = 6): string[] {
	const pages: string[] = [];
	let current: string[] = [];
	let length = 0;

	for (const line of lines) {
		if (current.length > 0 && (length + line.length > maxChars || current.length >= maxLines)) {
			pages.push(current.join("\n"));
			current = [];
			length = 0;
		}
		current.push(line);
		length += line.length + 1;
	}
	if (current.length > 0) pages.push(current.join("\n"));

	return pages;
}

/**
 * Sends the pages with previous/next buttons, they stop working after 2 minutes
 */
export async function SendPages(
	interaction: ChatInputCommandInteraction,
	pages: string[],
	makeEmbed: (text: string, page: number, total: number) => EmbedBuilder,
): Promise<void> {
	let page = 0;

	const buttons = (disabled = false) =>
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`modprev:${interaction.id}`)
				.setEmoji("⬅️")
				.setStyle(ButtonStyle.Secondary)
				.setDisabled(disabled || page === 0),
			new ButtonBuilder()
				.setCustomId(`modnext:${interaction.id}`)
				.setEmoji("➡️")
				.setStyle(ButtonStyle.Secondary)
				.setDisabled(disabled || page === pages.length - 1),
		);

	const message = await interaction.editReply({
		embeds: [makeEmbed(pages[0], 0, pages.length)],
		components: pages.length > 1 ? [buttons()] : [],
	});
	if (pages.length <= 1) return;

	const collector = message.createMessageComponentCollector({
		componentType: ComponentType.Button,
		time: 2 * 60 * 1000,
		filter: (i) => i.user.id === interaction.user.id && i.customId.endsWith(interaction.id),
	});

	collector.on("collect", async (i) => {
		page += i.customId.startsWith("modprev") ? -1 : 1;
		await i.update({
			embeds: [makeEmbed(pages[page], page, pages.length)],
			components: [buttons()],
		});
	});

	collector.on("end", async () => {
		await interaction.editReply({ components: [buttons(true)] }).catch(() => null);
	});
}
