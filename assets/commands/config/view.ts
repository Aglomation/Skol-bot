import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { BuildSettingsPanel } from "../../../features/settingsPanel.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("view")
		.setDescription("See and change the server settings");

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;
	await interaction.editReply(await BuildSettingsPanel(interaction.guild.id));
}
