import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import type { ModActionType } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { ShowHistory, TYPE_CHOICES } from "./shared.js";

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

	await ShowHistory(
		interaction,
		interaction.options.getUser("user", true),
		interaction.guild.id,
		interaction.options.getString("type") as ModActionType | null,
		interaction.options.getBoolean("voided") ?? false,
	);
}
