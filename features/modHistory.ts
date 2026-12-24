import type { ButtonInteraction, CommandInteraction, User, UserContextMenuCommandInteraction } from "discord.js";
import { ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { Row } from "../utils/components.js";
import { MINUTE_MS } from "../utils/duration.js";
import { COLORS, Fail, Info, Ok } from "../utils/embeds.js";
import { Cut, DiscordTime, JoinInChunks, Plural } from "../utils/format.js";
import type { ModAction, ModActionType, NumberedAction } from "../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute, Numbered } from "../utils/moderationManager.js";
import { Clamp } from "../utils/numbers.js";
import { DATABASE_ERROR, GetProfileStrict } from "../utils/profileManager.js";
import { CountRecentWarns, WARN_RULE, WARN_WINDOW_DAYS } from "./warnLimit.js";

export const TYPE_INFO: Record<ModActionType, { label: string; color: number }> = {
	warn: { label: "Warn", color: 0xFFA500 },
	mute: { label: "Mute", color: COLORS.orange },
	unmute: { label: "Unmute", color: COLORS.success },
	kick: { label: "Kick", color: 0xD35400 },
	softban: { label: "Ban", color: COLORS.error },
	unban: { label: "Unban", color: COLORS.success },
	note: { label: "Note", color: COLORS.grey },
};

export const PUNISHMENTS: ModActionType[] = ["warn", "mute", "kick", "softban"];

export const UntilText = ({ until }: ModAction): string => (until ? `until ${DiscordTime(until)}` : "forever");

export function FormatAction({ number, action }: NumberedAction, { userId, forStaff = true }: { userId?: string; forStaff?: boolean } = {}): string {
	const facts = [
		`**#${number}** **${TYPE_INFO[action.type].label}**`,
		userId && `<@${userId}>`,
		DiscordTime(action.at, "R"),
		forStaff && (action.by ? `<@${action.by}>` : "unknown"),
	];
	let text = `${facts.filter(Boolean).join(" • ")}\n> ${Cut(action.reason || "No reason", 250)}\n`;

	const extra: string[] = [];
	if (action.until !== undefined) {
		if (action.until === null) extra.push("never ends");
		else extra.push(`${action.until > Date.now() ? "ends" : "ended"} ${DiscordTime(action.until)}`);
	}
	if (forStaff && action.dm === false) extra.push("dm failed");
	if (extra.length > 0) text += `-# ${extra.join(" • ")}\n`;

	if (action.voided) {
		const { by, at, reason } = action.voided;
		text += forStaff ? `-# 🚫 voided by <@${by}> ${DiscordTime(at, "R")}: ${Cut(reason, 100)}\n` : "-# 🚫 voided, it doesn't count\n";
		text = text.replace(/^(.*)\n/, "~~$1~~\n");
	}

	return text;
}

export function CountByType(actions: ModAction[]): Record<ModActionType, number> {
	const counts: Record<ModActionType, number> = { warn: 0, mute: 0, unmute: 0, kick: 0, softban: 0, unban: 0, note: 0 };
	for (const { type, voided } of actions) if (!voided) counts[type]++;
	return counts;
}

const MAX_PAGE_LENGTH = 3000;

export const MakePages = (lines: string[], maxLines = 6): string[] => JoinInChunks(lines, MAX_PAGE_LENGTH, "\n", maxLines);

export async function SendPages(interaction: CommandInteraction | ButtonInteraction, embed: EmbedBuilder, pages: string[], footer: string): Promise<void> {
	let page = 0;

	const PageButton = (id: string, emoji: string, disabled: boolean) =>
		new ButtonBuilder().setCustomId(`${id}:${interaction.id}`).setEmoji(emoji).setStyle(ButtonStyle.Secondary).setDisabled(disabled);
	const Buttons = (stopped = false) =>
		Row(PageButton("modprev", "⬅️", stopped || page === 0), PageButton("modnext", "➡️", stopped || page === pages.length - 1));
	const CurrentPage = () => ({
		embeds: [embed.setDescription(pages[page]).setFooter({ text: `Page ${page + 1}/${pages.length} • ${footer}` })],
		components: pages.length > 1 ? [Buttons()] : [],
	});

	const message = await interaction.editReply(CurrentPage());
	if (pages.length <= 1) return;

	const collector = message.createMessageComponentCollector({
		componentType: ComponentType.Button,
		time: 2 * MINUTE_MS,
		filter: (i) => i.user.id === interaction.user.id && i.customId.endsWith(interaction.id),
	});

	collector.on("collect", async (i) => {
		// two fast clicks can come before the button is turned off
		page = Clamp(page + (i.customId.startsWith("modprev") ? -1 : 1), 0, pages.length - 1);
		await i.update(CurrentPage());
	});

	collector.on("end", async () => {
		await interaction.editReply({ components: [Buttons(true)] }).catch(() => null);
	});
}

export async function ShowHistory(
	interaction: GuildCommandInteraction | UserContextMenuCommandInteraction<"cached">,
	user: User,
	type: ModActionType | null = null,
	showVoided = false,
): Promise<void> {
	const profile = await GetProfileStrict(user.id, interaction.guild.id).catch(() => undefined);
	if (profile === undefined) {
		await interaction.editReply(Fail(DATABASE_ERROR));
		return;
	}
	const actions = profile?.moderation ?? [];

	if (actions.length === 0) {
		await interaction.editReply(Info(`**${user.tag}** has no moderation history.`));
		return;
	}

	const entries = Numbered(profile)
		.filter((entry) => (showVoided || !entry.action.voided) && (!type || entry.action.type === type))
		.reverse();

	if (entries.length === 0) {
		await interaction.editReply(Info(`Nothing to show for **${user.tag}** with those filters.`));
		return;
	}

	const counts = CountByType(actions);
	const summary = [...PUNISHMENTS, "note" as const]
		.filter((type) => counts[type] > 0)
		.map((type) => Plural(counts[type], TYPE_INFO[type].label.toLowerCase()))
		.join(" • ");

	const mute = GetActiveMute(profile);
	const ban = GetActiveBan(profile);
	const header = [
		summary || "No actions",
		mute && `**Muted** ${UntilText(mute.action)} (case #${mute.number})`,
		ban && `**Banned** ${UntilText(ban.action)} (case #${ban.number})`,
	]
		.filter(Boolean)
		.join("\n");
	const pages = MakePages(entries.map((entry) => FormatAction(entry))).map((page) => `${header}\n\n${page}`);

	const embed = new EmbedBuilder()
		.setAuthor({ name: `History for ${user.tag}`, iconURL: user.displayAvatarURL() })
		.setColor(ban ? COLORS.error : mute ? TYPE_INFO.mute.color : COLORS.info);
	await SendPages(interaction, embed, pages, `${entries.length} entries • ${user.id}`);
}

export async function ShowOwnHistory(interaction: GuildCommandInteraction | ButtonInteraction, guildId: string): Promise<void> {
	const profile = await GetProfileStrict(interaction.user.id, guildId).catch(() => undefined);
	if (profile === undefined) {
		await interaction.editReply(Fail(DATABASE_ERROR));
		return;
	}

	// notes are only for the staff
	const entries = Numbered(profile)
		.filter(({ action }) => action.type !== "note")
		.reverse();
	if (entries.length === 0) {
		await interaction.editReply(Ok("You have no warnings or other punishments."));
		return;
	}

	const header = `**${Plural(CountRecentWarns(profile?.moderation ?? []), "warning")}** in the last ${WARN_WINDOW_DAYS} days\n-# ${WARN_RULE}`;
	const pages = MakePages(entries.map((entry) => FormatAction(entry, { forStaff: false }))).map((page) => `${header}\n\n${page}`);

	const embed = new EmbedBuilder().setTitle("Your history").setColor(COLORS.info);
	await SendPages(interaction, embed, pages, Plural(entries.length, "entry", "entries"));
}
