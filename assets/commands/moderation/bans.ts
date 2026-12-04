import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import { FlattenActions, GetActiveBan, GetModProfiles } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { FormatAction, MakePages, SendPages } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("bans")
		.setDescription("See the latest bans")
		.addBooleanOption((option) =>
			option
				.setName("active")
				.setDescription("Only show bans that are active right now")
				.setRequired(false),
		);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const onlyActive = interaction.options.getBoolean("active") ?? false;

	const profiles = await GetModProfiles(interaction.guild.id, ["softban"]);

	// the case number of every ban that is active right now
	const BanKey = (userId: string, number: number) => `${userId}:${number}`;
	const activeBans = new Set<string>();
	for (const profile of profiles) {
		const ban = GetActiveBan({ moderation: profile.actions });
		if (ban) activeBans.add(BanKey(profile.userId, ban.number));
	}
	const IsActive = (entry: { userId: string; number: number }) => activeBans.has(BanKey(entry.userId, entry.number));

	const entries = FlattenActions(profiles)
		.filter((entry) => entry.action.type === "softban" && !entry.action.voided)
		.filter((entry) => !onlyActive || IsActive(entry))
		.slice(0, 100);

	if (entries.length === 0) {
		await interaction.editReply(Info(onlyActive ? "Nobody is banned right now." : "No bans found."));
		return;
	}

	const pages = MakePages(
		entries.map((entry) => `${IsActive(entry) ? "🔴" : "⚪"} ${FormatAction(entry, entry.userId)}`),
	);

	await SendPages(interaction, pages, (text, page, total) =>
		new EmbedBuilder()
			.setTitle(onlyActive ? "🔨 Active bans" : "🔨 Latest bans")
			.setDescription(`🔴 active • ⚪ ended\n\n${text}`)
			.setColor(COLORS.error)
			.setFooter({ text: `Page ${page + 1}/${total} • ${entries.length} entries` }),
	);
}
