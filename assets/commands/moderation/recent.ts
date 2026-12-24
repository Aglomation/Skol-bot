import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { FormatAction, MakePages, SendPages } from "../../../features/modHistory.js";
import { DAY_MS } from "../../../utils/duration.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import type { ModActionType } from "../../../utils/moderationManager.js";
import { FlattenActions, GetModProfiles } from "../../../utils/moderationManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { DaysOption, DEFAULT_DAYS, TypeOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("recent")
		.setDescription("See the latest moderation actions in the server")
		.addStringOption(TypeOption)
		.addUserOption((option) =>
			option
				.setName("moderator")
				.setDescription("Only show what this moderator did")
				.setRequired(false),
		)
		.addIntegerOption(DaysOption("look"));

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const type = interaction.options.getString("type") as ModActionType | null;
	const moderator = interaction.options.getUser("moderator");
	const days = interaction.options.getInteger("days") ?? DEFAULT_DAYS;
	const since = Date.now() - days * DAY_MS;

	const profiles = await GetModProfiles(interaction.guild.id, type ? [type] : undefined);

	const entries = FlattenActions(profiles)
		.filter(({ action }) => !action.voided && action.at >= since)
		.filter(({ action }) => (!type || action.type === type) && (!moderator || action.by === moderator.id))
		.slice(0, 100);

	if (entries.length === 0) {
		await interaction.editReply(Info(`No actions in the last **${days}** days with those filters.`));
		return;
	}

	const pages = MakePages(entries.map((entry) => FormatAction(entry, { userId: entry.userId })));
	const embed = new EmbedBuilder().setTitle("Recent moderation actions").setColor(COLORS.info);
	await SendPages(interaction, embed, pages, `${entries.length} entries • last ${days} days`);
}
