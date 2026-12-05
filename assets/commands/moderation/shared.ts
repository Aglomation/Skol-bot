import type { CommandInteraction, User } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	EmbedBuilder,
} from "discord.js";
import { COLORS, Fail, Info } from "../../../utils/embeds.js";
import type { ModAction, ModActionType, NumberedAction } from "../../../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute } from "../../../utils/moderationManager.js";
import { GetProfileStrict } from "../../../utils/profileManager.js";

export const TYPE_INFO: Record<ModActionType, { emoji: string; label: string; color: number }> = {
	warn: { emoji: "⚠️", label: "Warn", color: 0xFFA500 },
	mute: { emoji: "🔇", label: "Mute", color: 0xE67E22 },
	unmute: { emoji: "🔊", label: "Unmute", color: COLORS.success },
	kick: { emoji: "👢", label: "Kick", color: 0xD35400 },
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
 * Discord timestamp, shows in everyones own timezone
 */
export function Time(ms: number, style: "f" | "F" | "R" | "d" = "f"): string {
	return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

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
 * Counts the actions that arent voided
 */
export function CountByType(actions: ModAction[]): Record<ModActionType, number> {
	const counts: Record<ModActionType, number> = { warn: 0, mute: 0, unmute: 0, kick: 0, softban: 0, unban: 0, note: 0 };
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
	interaction: CommandInteraction,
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

/**
 * The moderation history of a user with page buttons, for /moderation history and the right-click menu
 * Needs a deferred reply
 * @param type Only show this type
 * @param showVoided Also show the voided cases
 */
export async function ShowHistory(
	interaction: CommandInteraction,
	user: User,
	guildId: string,
	type: ModActionType | null = null,
	showVoided = false,
): Promise<void> {
	const profile = await GetProfileStrict(user.id, guildId).catch(() => undefined);
	if (profile === undefined) {
		await interaction.editReply(Fail("Couldn't read the database, try again in a moment."));
		return;
	}
	const actions = profile?.moderation ?? [];

	if (actions.length === 0) {
		await interaction.editReply(Info(`**${user.tag}** has no moderation history.`));
		return;
	}

	// the case number is the position in the full list, so number before filtering
	const entries: NumberedAction[] = actions
		.map((action, index) => ({ number: index + 1, action }))
		.filter((entry) => (showVoided || !entry.action.voided) && (!type || entry.action.type === type))
		.reverse();

	if (entries.length === 0) {
		await interaction.editReply(Info(`Nothing to show for **${user.tag}** with those filters.`));
		return;
	}

	// short summary at the top
	const counts = CountByType(actions);
	const summary = (["warn", "mute", "kick", "softban", "note"] as const)
		.filter((type) => counts[type] > 0)
		.map((type) => `${TYPE_INFO[type].emoji} ${counts[type]} ${TYPE_INFO[type].label.toLowerCase()}${counts[type] === 1 ? "" : "s"}`)
		.join(" • ");

	const status: string[] = [];
	const mute = GetActiveMute(profile);
	const ban = GetActiveBan(profile);
	if (mute) status.push(`🔇 **Muted** ${mute.action.until ? `until ${Time(mute.action.until)}` : "forever"} (case #${mute.number})`);
	if (ban) status.push(`🔨 **Banned** ${ban.action.until ? `until ${Time(ban.action.until)}` : "forever"} (case #${ban.number})`);

	const header = [summary || "No actions", ...status].join("\n");
	const pages = MakePages(entries.map((entry) => FormatAction(entry)));

	await SendPages(interaction, pages, (text, page, total) =>
		new EmbedBuilder()
			.setAuthor({ name: `History for ${user.tag}`, iconURL: user.displayAvatarURL() })
			.setDescription(`${header}\n\n${text}`)
			.setColor(ban ? COLORS.error : mute ? TYPE_INFO.mute.color : COLORS.info)
			.setFooter({ text: `Page ${page + 1}/${total} • ${entries.length} entries • ${user.id}` }),
	);
}
