import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import type { ModActionType, NumberedAction } from "../../../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { CountByType, FormatAction, MakePages, SendPages, Time, TYPE_CHOICES, TYPE_INFO } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("history")
		.setDescription("See everything the moderators have done to a user")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to look up").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("type")
				.setDescription("Only show one type")
				.setRequired(false)
				.addChoices(...TYPE_CHOICES),
		)
		.addBooleanOption((option) =>
			option
				.setName("voided")
				.setDescription("Also show voided cases")
				.setRequired(false),
		);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const user = interaction.options.getUser("user", true);
	const type = interaction.options.getString("type") as ModActionType | null;
	const showVoided = interaction.options.getBoolean("voided") ?? false;

	const profile = await GetProfile(user.id, interaction.guild.id);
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
