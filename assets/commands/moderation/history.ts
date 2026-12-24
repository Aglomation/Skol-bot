import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { ShowHistory } from "../../../features/modHistory.js";
import type { ModActionType } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { TypeOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("history")
		.setDescription("See everything the moderators have done to a user")
		.addUserOption(UserOption("User to look up"))
		.addStringOption(TypeOption)
		.addBooleanOption((option) =>
			option
				.setName("voided")
				.setDescription("Also show voided cases")
				.setRequired(false),
		);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	await ShowHistory(
		interaction,
		interaction.options.getUser("user", true),
		interaction.options.getString("type") as ModActionType | null,
		interaction.options.getBoolean("voided") ?? false,
	);
}
